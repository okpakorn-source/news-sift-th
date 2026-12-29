import { exa, serper, tavily, NewsSearchError } from './providers.js';
import { searchRSS } from './feeds.js';
import { filters, siftNews, siftSources } from './sift.js';

export { NewsSearchError };

const services = { exa, serper, tavily, rss: searchRSS };
const credentials = { exa: 'EXA_API_KEY', serper: 'SERPER_API_KEY', tavily: 'TAVILY_API_KEY' };

function prepare(topic, options, sources) {
  const { language = 'th', timeoutMs = 4000, hours = 24, signal, fetchImpl = globalThis.fetch } = options;
  if (typeof topic !== 'string' || !topic.trim() || topic.length > 500) {
    throw new TypeError('Supply a topic of 1–500 characters');
  }
  if (!['th', 'en'].includes(language)) throw new TypeError('language must be th or en');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new RangeError('timeoutMs must be 1–60000');
  }
  if (!Array.isArray(sources) || !sources.length ||
      Array.from(sources).some(s => typeof s !== 'string' || !Object.hasOwn(services, s))) {
    throw new TypeError('Choose one or more sources from exa, serper, tavily, rss');
  }
  // Validate the whole plan before sending any potentially billable request.
  const plan = [...new Set(sources)].map(source => {
    if (source === 'rss') return { source };
    const name = credentials[source];
    const key = options.keys?.[source] ?? (source === 'exa' ? options.apiKey : undefined) ?? process.env[name];
    if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key)) {
      throw new NewsSearchError('Set ' + name + ' on the server');
    }
    return { source, key: key.trim() };
  });
  const now = new Date();
  const f = filters({ ...options, now });
  const timer = AbortSignal.timeout(timeoutMs);
  const deadline = signal ? AbortSignal.any([signal, timer]) : timer;
  if (deadline.aborted) throw new NewsSearchError('Search cancelled');
  const shared = { ...f, hours, language, fetchImpl, signal: deadline };
  return { now, f, timer, plan, shared };
}

function failure(error, timer) {
  if (timer.aborted) return new NewsSearchError('Search timed out');
  if (error instanceof NewsSearchError) return error;
  return new NewsSearchError('Could not read the search response');
}

// Keep the original API and response shape for existing Exa users.
export async function searchNews(topic, options = {}) {
  const { shared, plan, timer, now } = prepare(topic, options, ['exa']);
  try {
    const { rows } = await exa(topic.trim(), { ...shared, key: plan[0].key });
    shared.signal.throwIfAborted();
    return siftNews(rows, { ...shared, now });
  } catch (error) {
    if (options.signal?.aborted) throw new NewsSearchError('Search cancelled');
    throw failure(error, timer);
  }
}

// This follows the newsroom source collector: parallel searches, isolated
// failures, then one quality filter and one deduplication pass across sources.
export async function collectNews(topic, options = {}) {
  const { f, plan, shared, timer } = prepare(topic, options, options.sources ?? ['rss']);
  const tasks = plan.map(async ({ source, key }) => {
    const batch = await services[source](topic.trim(), { ...shared, key });
    shared.signal.throwIfAborted();
    return { source, ...batch };
  });
  const results = await Promise.allSettled(tasks);
  if (options.signal?.aborted) throw new NewsSearchError('Search cancelled');
  const batches = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!batches.length) {
    if (plan.length === 1) throw failure(results[0].reason, timer);
    throw new NewsSearchError(timer.aborted ? 'Search timed out' : 'All news sources failed');
  }
  const sources = results.map((r, i) => {
    if (r.status === 'fulfilled') {
      const { source, rows, failedFeeds = 0 } = r.value;
      return { source, status: failedFeeds ? 'partial' : 'ok', received: rows.length, failedFeeds };
    }
    const error = r.reason;
    return { source: plan[i].source, status: 'failed', received: 0,
      ...(error instanceof NewsSearchError && error.status ? { httpStatus: error.status } : {}) };
  });
  return { ...siftSources(batches, f), sources };
}
