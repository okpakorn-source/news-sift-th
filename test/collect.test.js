import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectNews, searchNews } from '../src/index.js';
import { parseRSSItems } from '../src/feeds.js';

const keys = { exa: 'dummy-exa', serper: 'dummy-serper', tavily: 'dummy-tavily' };
const date = () => new Date(Date.now() - 120000).toISOString();
const link = 'https://daily.example.org/city?id=5';
const title = 'รถไฟเพิ่มเที่ยววันหยุด ๓ สาย';
const xml = () => '<rss><channel><item><title><![CDATA[' + title + ']]></title>' +
  '<link>' + link + '&amp;utm_source=rss</link><pubDate>' + date() +
  '</pubDate><description><![CDATA[<b>ข่าว</b>]]></description></item></channel></rss>';

test('RSS keeps searches local and works without credentials', async () => {
  let count = 0;
  const digest = await collectNews('รถไฟ', { keys, fetchImpl: async (url, init) => {
    count++;
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.body, undefined);
    assert.deepEqual(Object.keys(init.headers), ['accept']);
    assert.equal(new URL(url).search, '');
    assert.ok(!url.includes('รถไฟ'));
    return new Response(xml());
  }});
  assert.equal(count, 3);
  assert.equal(digest.sources[0].status, 'ok');
  assert.equal(digest.stories.length, 1);
  assert.equal(digest.stories[0].url, link);
  assert.equal(digest.stories[0].excerpt, 'ข่าว');
  assert.deepEqual(digest.stories[0].via, ['rss']);
});

test('Atom uses publication time and alternate link, decodes text and rejects DTDs', () => {
  const entry = '<entry><title>Rail &#x26; road</title><link href="https://a.example.org/news"/>' +
    '<updated>2026-02-01</updated><published>2026-01-01</published><summary>transport</summary></entry>';
  assert.deepEqual(parseRSSItems(entry), [{title:'Rail & road', link:'https://a.example.org/news',
    pubDate:'2026-01-01', description:'transport'}]);
  assert.deepEqual(parseRSSItems('<!DOCTYPE feed>' + entry), []);
});

test('deduplicates services, isolates credentials and preserves URL provenance', async () => {
  const calls = [];
  const digest = await collectNews('รถไฟ', {
    sources: ['exa','serper','tavily','exa'], keys,
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      const headers = init.headers;
      calls.push(url);
      assert.equal(init.redirect,'error');
      assert.ok(!init.body.includes('dummy-'));
      if (url === 'https://api.exa.ai/search') {
        assert.equal(headers['x-api-key'], keys.exa);
        assert.equal(headers.authorization, undefined);
        return Response.json({results:[{url:link,title,publishedDate:date(),rawData:'unused'}]});
      }
      if (url === 'https://google.serper.dev/news') {
        assert.equal(headers['x-api-key'], keys.serper);
        assert.equal(headers.authorization, undefined);
        assert.equal(body.gl, 'th');
        assert.equal(body.q,'รถไฟ');
        return Response.json({news:[{title,link:link+'&fbclid=test',date:'๒ ชั่วโมงที่แล้ว',snippet:'รถไฟ'}]});
      }
      assert.equal(url,'https://api.tavily.com/search');
      assert.equal(headers.authorization,'Bearer ' + keys.tavily);
      assert.equal(headers['x-api-key'],undefined);
      assert.equal(body.topic,'news');
      return Response.json({results:[{title:title.replace('๓','3'),url:'https://two.example.org/news',
        published_date:date(),content:'รถไฟ',private:'unused'}]});
    }
  });
  assert.equal(calls.length,3);
  assert.deepEqual(digest.sources.map(s => s.status), ['ok','ok','ok']);
  assert.equal(digest.stories.length,1);
  const article = digest.stories[0];
  const all = [article, ...article.alsoReportedBy];
  assert.equal(all.length, 2);
  assert.deepEqual(all.find(a => a.url===link).via,['exa','serper']);
  assert.doesNotMatch(JSON.stringify(digest), /unused|dummy-/);
});

test('keeps other services when one fails and suppresses response bodies',async () => {
  const result = await collectNews('travel',{ sources:['serper','exa'],keys,language:'en',
    fetchImpl: async (url, init) => {
      if (url.includes('serper.dev')) {
        assert.equal(JSON.parse(init.body).hl, 'en');
        return Response.json({news:[{title, link, date:'2 hours ago'}, {title,link:link+'x',date:'3 days ago'}]});
      }
      return new Response('do not disclose',{status:429});
    }});
  assert.equal(result.stories.length,1);
  assert.deepEqual(result.sources[1], {source:'exa',status:'failed',received:0,httpStatus:429});
  assert.ok(!JSON.stringify(result).includes('do not disclose'));
});

test('missing keys or unrecognized sources fail before any provider is billed',async () => {
  let calls = 0;
  for (const sources of [[], ['rss','invalid'], ['exa','serper'], ['constructor'], ['__proto__']]) {
    await assert.rejects(collectNews('topic',{ sources,keys:{...keys,serper:''},
      fetchImpl:async () => { calls++; } }));
  }
  assert.equal(calls,0);
});

test('partial feeds work and a total outage is distinct from zero results',async () => {
  const fetchImpl = async url => url.includes('matichon') ? new Response(xml()) : new Response('error',{status:503});
  const d = await collectNews('unrelated',{fetchImpl});
  assert.equal(d.sources[0].failedFeeds,2);
  assert.equal(d.sources[0].status,'partial');
  assert.equal(d.stories.length,0);
  await assert.rejects(collectNews('x',{fetchImpl:async () => new Response('<html>error</html>')}), /Could not read/);
});

test('cancellation propagates and a slow provider does not erase a completed result', async () => {
  const fetchImpl = async (url, { signal }) => {
    if (url.includes('serper.dev')) return Response.json({news:[{title,link,date:'1 hour ago'}]});
    return new Promise((resolve,reject) => {
      const handle = setTimeout(() => resolve(Response.json({results:[]})),500);
      signal.addEventListener('abort', () => {clearTimeout(handle); reject(signal.reason);},{once:true});
    });
  };
  const options = { fetchImpl, sources:['exa','serper'], keys, timeoutMs:25 };
  const d = await collectNews('a', options);
  assert.equal(d.sources[0].status, 'failed');
  assert.equal(d.stories.length,1);
  await assert.rejects(collectNews('a', {...options,signal:AbortSignal.abort()}),/cancelled/);
});

test('does not print reflected credentials or include links containing access parameters', async () => {
  const fetchImpl = async () => Response.json({results:[{title:keys.exa, url:link, publishedDate:date()}]});
  await assert.rejects(searchNews('rail',{apiKey:keys.exa,fetchImpl}),
    err => err.message === 'Unexpected provider response');
  const bad = ['&access_token=abc','&apiKey=abc','&X-Amz-Signature=abc','#/x?auth=abc'];
  const digest = await collectNews('rail',{keys, sources:['exa'],fetchImpl:async () =>
    Response.json({results:bad.map(q=>({title,url:link+q,publishedDate:date()}))})});
  assert.equal(digest.stories.length,0);
});
