// Adapted from the maintainer's newsroom RSS collector. Only fixed public feeds
// are fetched. The search phrase stays on this machine for RSS-only requests.
const feeds = {
  th: [
    'https://www.khaosod.co.th/feed',
    'https://www.matichon.co.th/feed',
    'https://www.workpointtoday.com/feed'
  ],
  en: ['https://feeds.bbci.co.uk/news/world/rss.xml']
};

function cleanText(text) {
  if (!text) return '';
  return text
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')  // ลบ CDATA
    .replace(/<[^>]+>/g, '')                     // ลบ HTML tags
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, s) => {
      const n = Number.parseInt(s.replace(/^x/i, ''), /^x/i.test(s) ? 16 : 10);
      return n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .trim();
}

/**
 * Parse RSS/Atom XML ด้วย regex (lightweight — ไม่ต้องใช้ xml parser)
 * ดึง <item> หรือ <entry> tags
 */
export function parseRSSItems(xml) {
  const items = [];
  if (typeof xml !== 'string' || /<!DOCTYPE/i.test(xml)) return items;

  // จับ <item>...</item> หรือ <entry>...</entry>
  const itemRegex = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
  let match;

  while (items.length < 200 && (match = itemRegex.exec(xml)) !== null) {
    const block = match[1];

    // ดึง title
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = cleanText(titleMatch?.[1] || '');

    // ดึง link (รองรับหลายรูปแบบ)
    let link = '';
    const linkTagMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const linkHrefMatch = block.match(/<link[^>]*href=["']([^"']+)["']/i);
    const guidMatch = block.match(/<guid[^>]*>(https?:\/\/[^<]+)<\/guid>/i);
    link = cleanText(linkTagMatch?.[1]) || cleanText(linkHrefMatch?.[1]) || guidMatch?.[1] || '';

    // ดึง pubDate
    const dateMatch = block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) ||
      block.match(/<(?:pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/i);
    const pubDate = cleanText(dateMatch?.[1] || '');

    // ดึง description
    const descMatch = block.match(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i);
    const description = cleanText(descMatch?.[1] || '').slice(0, 300);

    if (title && link) {
      items.push({ title, link, pubDate, description });
    }
  }

  return items;
}

const cache = new Map();
const maxBytes = 2 * 1024 * 1024;

async function readFeed(url, { fetchImpl, signal }) {
  // An injected client must never read from or populate the shared cache.
  const cacheable = fetchImpl === globalThis.fetch;
  const cached = cacheable && cache.get(url);
  if (cached && cached.until > Date.now()) return cached.items;
  const response = await fetchImpl(url, {
    signal, redirect: 'error', credentials: 'omit',
    headers: { accept: 'application/rss+xml, application/atom+xml, application/xml' }
  });
  if (!response.ok || !response.body) throw new Error('Feed unavailable');
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('Feed exceeds size limit');
    chunks.push(chunk);
  }
  const xml = Buffer.concat(chunks).toString('utf8');
  if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml) || /<!DOCTYPE/i.test(xml)) throw new Error('Invalid feed');
  const items = parseRSSItems(xml);
  if (cacheable) cache.set(url, { items, until: Date.now() + 15 * 60_000 });
  return items;
}

export async function searchRSS(keyword, options) {
  const keywordLower = keyword.toLowerCase().normalize('NFC');
  const feedResults = await Promise.allSettled(
    feeds[options.language].map(async url => {
      const items = await readFeed(url, options);
      return items.filter(item => {
        const text = (item.title + ' ' + item.description).toLowerCase().normalize('NFC');
        return text.includes(keywordLower);
      });
    })
  );
  const failedFeeds = feedResults.filter(r => r.status === 'rejected').length;
  if (failedFeeds === feedResults.length) throw new Error('No feed available');
  const rows = feedResults.filter(r => r.status === 'fulfilled')
    .flatMap(r => r.value).map(item => ({
      title: item.title, url: item.link, publishedDate: item.pubDate, highlights: [item.description]
    }));
  return { rows, failedFeeds };
}
