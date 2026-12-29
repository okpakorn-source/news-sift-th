// One server-side request per selected service, with separate credentials.
// Resources, query strings and provider response bodies stay out of errors.
export class NewsSearchError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'NewsSearchError';
    this.status = status;
  }
}

async function post(url, label, header, body, { fetchImpl, signal }) {
  const response = await fetchImpl(url, {
    method: 'POST', redirect: 'error', credentials: 'omit', signal,
    headers: { 'content-type': 'application/json', ...header },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const code = Number.isInteger(response.status) ? response.status : undefined;
    throw new NewsSearchError(label + ' returned HTTP ' + (code ?? 'error'), code);
  }
  const data = await response.json();
  // Reject a response that reflects the request credential, even in a headline.
  const key = header['x-api-key'] ?? header.authorization.slice(7);
  if (key.length >= 8 && JSON.stringify(data).includes(key)) {
    throw new NewsSearchError('Unexpected provider response');
  }
  return data;
}

export async function exa(topic, options) {
  const { language, limit, key, since, until, domains } = options;
  const query = (language === 'th' ? 'ข่าวภาษาไทยเกี่ยวกับ ' : 'English news reports about ') + topic;
  const payload = await post('https://api.exa.ai/search', 'Exa', { 'x-api-key': key }, {
    query, type: 'lite', numResults: limit,
    startPublishedDate: since, endPublishedDate: until,
    contents: { highlights: true },
    ...(domains.length ? { includeDomains: domains } : {})
  }, options);
  if (!Array.isArray(payload?.results)) throw new NewsSearchError('Missing Exa results array');
  return { rows: payload.results };
}

// Serper News can return localized relative times. Unknown dates stay missing.
function publicationTime(value, until) {
  if (typeof value !== 'string') return '';
  const s = value.trim().toLowerCase().replace(/[๐-๙]/g, c => String(c.charCodeAt(0) - 0x0e50));
  if (/^(just now|เมื่อสักครู่)$/.test(s)) return until;
  const m = s.match(/^(?:เมื่อ\s*)?(\d+)\s*(seconds?|minutes?|hours?|days?|weeks?|วินาที|นาที|ชั่วโมง|ชม\.|วัน|สัปดาห์)\s*(?:ago|ที่แล้ว|ก่อน|ที่ผ่านมา)$/);
  if (!m) return s.includes('ที่แล้ว') ? '' : value;
  const unit = m[2];
  const scale = /^(second|วินาที)/.test(unit) ? 1 : /^(minute|นาที)/.test(unit) ? 60
    : /^(hour|ชั่วโมง|ชม)/.test(unit) ? 3600 : /^(day|วัน)/.test(unit) ? 86400 : 604800;
  const seconds = Number(m[1]) * scale;
  return seconds <= 744 * 3600 ? new Date(Date.parse(until) - seconds * 1000).toISOString() : '';
}

// Adapt the newsroom field mappings without carrying the raw result into the digest.
function normalizeArticle(row, until) {
  const excerpt = row?.snippet || row?.summary || row?.description || row?.content;
  return {
    title: row?.title || row?.headline,
    url: row?.link || row?.url,
    publishedDate: publicationTime(row?.published_date || row?.publishedDate || row?.date || row?.publishedAt, until),
    highlights: [excerpt]
  };
}

export async function serper(query, options) {
  const { language, limit, key, until, hours } = options;
  const body = {
    q: query, gl: language === 'th' ? 'th' : 'us', hl: language, num: limit,
    tbs: hours <= 1 ? 'qdr:h' : hours <= 24 ? 'qdr:d' : hours <= 168 ? 'qdr:w' : 'qdr:m'
  };
  const payload = await post('https://google.serper.dev/news', 'Serper', { 'x-api-key': key }, body, options);
  if (!Array.isArray(payload?.news)) throw new NewsSearchError('Missing Serper news array');
  return { rows: payload.news.map(r => normalizeArticle(r, until)) };
}

export async function tavily(query, options) {
  const { key, limit, domains, since, until } = options;
  const payload = await post('https://api.tavily.com/search', 'Tavily', { authorization: 'Bearer ' + key }, {
    query, topic: 'news', search_depth: 'basic', max_results: limit,
    include_answer: false, include_published_date: true, start_date: since.slice(0, 10),
    ...(domains.length ? { include_domains: domains } : {})
  }, options);
  if (!Array.isArray(payload?.results)) throw new NewsSearchError('Missing Tavily results array');
  return { rows: payload.results.map(r => normalizeArticle(r, until)) };
}
