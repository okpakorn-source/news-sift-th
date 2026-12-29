#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { collectNews, searchNews, siftNews, toMarkdown } from '../src/index.js';

const help = `news-sift-th "topic" [--language th|en] [--hours 24] [--limit 10]
             [--source rss|exa|serper|tavily ...] [--domain example.com ...]
             [--timeout 4000] [--markdown]
news-sift-th --demo [--markdown]

Default: Exa. Repeat --source to combine services. RSS requires no API key.
Keys come from the server environment. The demo runs offline.
--hours accepts 1–744, --limit accepts 1–10, --timeout is in milliseconds.`;

async function run() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, demo: { type: 'boolean' },
      markdown: { type: 'boolean' }, hours: { type: 'string' },
      limit: { type: 'string' }, timeout: { type: 'string' },
      language: { type: 'string' }, domain: { type: 'string', multiple: true },
      source: { type: 'string', multiple: true }
    }
  });
  if (v.help) return console.log(help);
  if (v.demo ? positionals.length !== 0 : positionals.length !== 1) throw new Error(help);
  const options = {
    hours: v.hours === undefined ? 24 : Number(v.hours),
    limit: v.limit === undefined ? 10 : Number(v.limit),
    domains: v.domain
  };
  let digest;
  if (v.demo) {
    if (v.source) throw new Error('Do not select live sources with --demo');
    if (v.timeout !== undefined || v.language !== undefined) throw new Error('Timeout and language apply only to live searches');
    const fixture = new URL('../examples/demo.json', import.meta.url);
    const { now, results } = JSON.parse(await readFile(fixture, 'utf8'));
    digest = siftNews(results, { ...options, now: new Date(now) });
  } else {
    const search = v.source ? collectNews : searchNews;
    digest = await search(positionals[0], {
      ...options, language: v.language, sources: v.source,
      timeoutMs: v.timeout === undefined ? 4000 : Number(v.timeout)
    });
    for (const item of digest.sources ?? []) {
      if (item.status !== 'ok') console.error(item.source + ' search ' + item.status);
    }
  }
  console.log(v.markdown ? toMarkdown(digest) : JSON.stringify(digest, null, 2));
}

run().catch(err => {
  console.error(err.code?.startsWith('ERR_PARSE_ARGS') ? help : err.message);
  process.exitCode = 1;
});
