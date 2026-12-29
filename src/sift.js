import { domainToASCII } from 'node:url';

const words = new Intl.Segmenter('th', { granularity: 'word' });
const clean = (s, max) => typeof s === 'string'
  ? s.replace(/[\p{Cc}\u200b\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/gu, ' ').trim().normalize('NFC').slice(0, max)
  : '';

function headlineKey(title) {
  // Match syndicated headlines across punctuation and Thai/Arabic digit variants.
  // Keep word order and every number. A near match is not a duplicate.
  const text = title.normalize('NFKC').toLowerCase()
    .replace(/[๐-๙]/gu, c => String(c.charCodeAt(0) - 0x0e50));
  return [...words.segment(text)].filter(w => w.isWordLike).map(w => w.segment).join(' ');
}

function validDomain(domain) {
  if (typeof domain !== 'string' || /[\s/:?#@%\\]/u.test(domain)) return '';
  const host = domainToASCII(domain).toLowerCase();
  if (!host.includes('.') || host.length > 253 || /^\d+(\.\d+)*$/.test(host)) return '';
  return host.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))
    ? host : '';
}

function canonical(raw, domains) {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw) || raw.length > 4096) return;
  let url;
  try { url = new URL(raw); } catch { return; }
  const host = validDomain(url.hostname);
  if (!host || url.username || url.password) return;
  if (/(?:[?&#])(?:access_token|token|api_key|secret|password|auth|signature)=/i.test(url.hash)) return;
  if (domains.length && !domains.some(d => host === d || host.endsWith('.' + d))) return;
  // Preserve article IDs, repeated query parameters and client-side routes.
  for (const name of [...url.searchParams.keys()]) {
    if (/(?:^|[-_])(?:token|key|api[-_]?key|secret|password|signature|auth|session|jwt|access[-_]?token|sig)$/i.test(name)) return;
    if (/^(utm_.*|gclid|fbclid|msclkid|mc_cid|mc_eid)$/i.test(name)) url.searchParams.delete(name);
  }
  if (!/^#!?\//.test(url.hash)) url.hash = '';
  return { url: url.href, source: host.replace(/^www\./, '') };
}

export function filters({ hours = 24, limit = 10, domains = [], now = new Date() } = {}) {
  if (!Number.isInteger(hours) || hours < 1 || hours > 744) throw new RangeError('hours must be 1–744');
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new RangeError('limit must be 1–10');
  if (!Array.isArray(domains) || domains.length > 20) throw new TypeError('Use up to 20 hostnames');
  const hosts = [...new Set(domains.map(validDomain))];
  if (hosts.includes('')) throw new TypeError('Use bare hostnames such as example.com');
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new TypeError('Invalid clock');
  return { since: new Date(now.getTime() - hours * 3600000).toISOString(),
    until: now.toISOString(), limit, domains: hosts };
}

function report(row, f) {
  const link = canonical(row?.url, f.domains);
  const title = clean(row?.title, 500);
  if (!link || !title || typeof row.publishedDate !== 'string') return;
  const stamp = Date.parse(row.publishedDate);
  if (!Number.isFinite(stamp)) return;
  const published = new Date(stamp).toISOString();
  if (published < f.since || published > f.until) return;
  const highlights = Array.isArray(row.highlights) ? row.highlights : [];
  const excerpt = clean(highlights.find(h => clean(h, 320)), 320);
  return { ...link, title, published, excerpt };
}

export function siftNews(rows, options) {
  if (!Array.isArray(rows)) throw new TypeError('Expected an array of Exa results');
  const f = filters(options);
  return group(rows.map(row => report(row, f)).filter(Boolean), f, rows.length);
}

export function siftSources(batches, f) {
  const reports = [];
  let received = 0;
  for (const { source, rows } of batches) {
    received += rows.length;
    for (const row of rows) {
      const article = report(row, f);
      if (article) reports.push({ ...article, via: [source] });
    }
  }
  return group(reports, f, received);
}

function group(reports, f, received) {
  reports.sort((a, b) => b.published.localeCompare(a.published));
  const urls = new Map();
  const byHeadline = new Map();
  for (const article of reports) {
    const existing = urls.get(article.url);
    if (existing) {
      if (article.via && !existing.via.includes(article.via[0])) existing.via.push(article.via[0]);
      continue;
    }
    urls.set(article.url, article);
    const key = headlineKey(article.title) || article.url;
    if (!byHeadline.has(key)) byHeadline.set(key, []);
    byHeadline.get(key).push(article);
  }

  // Prefer a different publisher on each first pass, then fill from each host in turn.
  const counts = new Map();
  const groups = [];
  for (const [lead, ...alsoReportedBy] of byHeadline.values()) {
    const round = counts.get(lead.source) || 0;
    counts.set(lead.source, round + 1);
    groups.push({ round, story: { ...lead, alsoReportedBy } });
  }
  groups.sort((a, b) => a.round - b.round);
  const stories = groups.slice(0, f.limit).map(({ story }, i) => ({ id: i + 1, ...story }));
  return { since: f.since, until: f.until, received, stories };
}

const bangkok = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short'
});
const escapeMd = s => s.replace(/[\\`*_\[\]()<>!|#~&]/g, '\\$&');
const linkMd = a => '[' + escapeMd(a.source) + '](<' + a.url + '>)';

export function toMarkdown(digest) {
  const local = date => bangkok.format(new Date(date));
  const lines = ['# News Sift TH', '', local(digest.since) + ' – ' + local(digest.until) + ' (Asia/Bangkok)', ''];
  if (!digest.stories.length) lines.push('No matching reports in this time window.');
  for (const s of digest.stories) {
    lines.push('## ' + s.id + '. ' + escapeMd(s.title), '', linkMd(s) + ' · ' + local(s.published), '');
    if (s.excerpt) lines.push('> ' + escapeMd(s.excerpt), '');
    if (s.alsoReportedBy.length) lines.push('Matching headline · ' + s.alsoReportedBy.map(linkMd).join(' · '), '');
  }
  return lines.join('\n').trimEnd();
}
