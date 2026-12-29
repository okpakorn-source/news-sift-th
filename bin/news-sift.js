#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { searchNews, siftNews, toMarkdown } from '../src/index.js';

const help = `news-sift-th "topic" [--language th|en] [--hours 24] [--limit 10]
             [--domain example.com ...] [--timeout 4000] [--markdown]
news-sift-th --demo [--markdown]

Live searches use EXA_API_KEY from the environment. The demo runs offline.
--hours accepts 1–744, --limit accepts 1–10, --timeout is in milliseconds.`;

async function run() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, demo: { type: 'boolean' },
      markdown: { type: 'boolean' }, hours: { type: 'string' },
      limit: { type: 'string' }, timeout: { type: 'string' },
      language: { type: 'string' }, domain: { type: 'string', multiple: true }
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
    if (v.timeout !== undefined || v.language !== undefined) throw new Error('Timeout and language apply only to live searches');
    const fixture = new URL('../examples/demo.json', import.meta.url);
    const { now, results } = JSON.parse(await readFile(fixture, 'utf8'));
    digest = siftNews(results, { ...options, now: new Date(now) });
  } else {
    digest = await searchNews(positionals[0], {
      ...options, language: v.language, timeoutMs: v.timeout === undefined ? 4000 : Number(v.timeout)
    });
  }
  console.log(v.markdown ? toMarkdown(digest) : JSON.stringify(digest, null, 2));
}

run().catch(err => {
  console.error(err.code?.startsWith('ERR_PARSE_ARGS') ? help : err.message);
  process.exitCode = 1;
});
