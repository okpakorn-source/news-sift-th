import { filters, siftNews } from './sift.js';
export { siftNews, toMarkdown } from './sift.js';

const endpoint = 'https://api.exa.ai/search';

export class NewsSearchError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'NewsSearchError';
    this.status = status;
  }
}

export async function searchNews(topic, options = {}) {
  const { apiKey = process.env.EXA_API_KEY, language = 'th', timeoutMs = 4000,
    signal, fetchImpl = globalThis.fetch } = options;
  if (typeof topic !== 'string' || !topic.trim() || topic.length > 500) {
    throw new TypeError('Supply a topic of 1–500 characters');
  }
  if (!['th', 'en'].includes(language)) throw new TypeError('language must be th or en');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new RangeError('timeoutMs must be 1–60000');
  }
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new NewsSearchError('Set EXA_API_KEY on the server');
  const now = new Date();
  const { since, until, limit, domains } = filters({ ...options, now });
  const query = (language === 'th' ? 'ข่าวภาษาไทยเกี่ยวกับ ' : 'English news reports about ') + topic.trim();
  const body = {
    query, type: 'lite', numResults: limit,
    startPublishedDate: since, endPublishedDate: until,
    contents: { highlights: true },
    ...(domains.length ? { includeDomains: domains } : {})
  };
  const timer = AbortSignal.timeout(timeoutMs);
  const deadline = signal ? AbortSignal.any([signal, timer]) : timer;
  let payload;
  try {
    deadline.throwIfAborted();
    const response = await fetchImpl(endpoint, {
      method: 'POST', redirect: 'error', signal: deadline,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey.trim() },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new NewsSearchError('Exa returned HTTP ' + response.status, response.status);
    payload = await response.json();
  } catch (err) {
    if (deadline.aborted) throw new NewsSearchError(timer.aborted ? 'Search timed out' : 'Search cancelled');
    if (err instanceof NewsSearchError) throw err;
    throw new NewsSearchError('Could not read the Exa response');
  }
  if (!Array.isArray(payload?.results)) throw new NewsSearchError('Missing Exa results array');
  return siftNews(payload.results, { hours: options.hours, limit, domains, now });
}
