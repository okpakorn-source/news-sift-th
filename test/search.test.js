import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NewsSearchError, searchNews } from '../src/index.js';

const apiKey = 'FAKE-FOR-OFFLINE-TEST';
const ok = () => Response.json({ results: [] });

test('one bounded lite request, fixed endpoint and local filtering', async () => {
  let calls = 0;
  const result = await searchNews('รถไฟ', {
    apiKey, hours: 3, limit: 6, domains: ['example.org'],
    fetchImpl: async (url, init) => {
      calls++;
      assert.equal(url, 'https://api.exa.ai/search');
      assert.equal(init.method, 'POST');
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers['x-api-key'], apiKey);
      const body = JSON.parse(init.body);
      assert.equal(body.query, 'ข่าวภาษาไทยเกี่ยวกับ รถไฟ');
      assert.equal(body.type,'lite');
      assert.equal(body.numResults, 6);
      assert.deepEqual(body.contents, {highlights:true});
      assert.deepEqual(body.includeDomains, ['example.org']);
      assert.equal(Date.parse(body.endPublishedDate) - Date.parse(body.startPublishedDate), 10800000);
      return Response.json({ results: ['example.org','notexample.org'].map(host => ({
        title:'รถไฟ', url:'https://' + host, publishedDate:body.startPublishedDate
      }))});
    }
  });
  assert.equal(calls, 1);
  assert.equal(result.stories.length, 1);
  assert.equal(result.stories[0].source, 'example.org');
  assert.ok(!JSON.stringify(result).includes(apiKey));
});

test('English query hint without a domain filter', async () => {
  let body;
  await searchNews('rail', { apiKey, language:'en', fetchImpl: async (_, init) => {
    body = JSON.parse(init.body);
    return ok();
  }});
  assert.equal(body.query, 'English news reports about rail');
  assert.equal('includeDomains' in body, false);
});

test('invalid inputs never reach the network', async () => {
  let calls = 0;
  const base = { apiKey, fetchImpl: async () => { calls++; return ok(); } };
  for (const invalid of [{language:'xx'}, {hours:0},{hours:745},{limit:11},{limit:1.5},
    {domains:['*.org']}, {timeoutMs:-1}, {apiKey:' '}]) {
    await assert.rejects(searchNews('hello', { ...base, ...invalid }));
  }
  await assert.rejects(searchNews('  ', base));
  assert.equal(calls, 0);
});

test('HTTP errors preserve status, omit the error body and never retry', async () => {
  for (const status of [401,402,429,500]) {
    let count = 0;
    await assert.rejects(searchNews('rail',{apiKey, fetchImpl: async () => {
      count++;
      return new Response(apiKey,{status});
    }}), err => err instanceof NewsSearchError && err.status === status && !err.message.includes(apiKey));
    assert.equal(count, 1);
  }
});

test('malformed payloads and network errors are recognizable and redacted', async () => {
  for (const fetchImpl of [async () => Response.json({}), async () => new Response('oops'),
    async () => { throw new Error(apiKey); }]) {
    await assert.rejects(searchNews('rail',{apiKey, fetchImpl}),
      err => err instanceof NewsSearchError && !err.message.includes(apiKey));
  }
});

test('already aborted calls do not dispatch', async () => {
  let called = false;
  await assert.rejects(searchNews('a', {apiKey, signal: AbortSignal.abort(),
    fetchImpl: async () => { called = true; return ok(); } }), /cancelled/);
  assert.equal(called, false);
});

test('deadline cancels an in-flight request', async () => {
  const fetchImpl = (_, {signal}) => new Promise((resolve, reject) => {
    const pending = setTimeout(() => resolve(ok()), 500);
    signal.addEventListener('abort', () => { clearTimeout(pending); reject(signal.reason); }, {once:true});
  });
  await assert.rejects(searchNews('rail',{apiKey, timeoutMs:10, fetchImpl}), /timed out/);
});
