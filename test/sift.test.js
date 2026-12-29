import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { siftNews, toMarkdown } from '../src/index.js';

const now = new Date('2026-06-09T03:00:00Z');
const row = (id, fields = {}) => ({
  title: 'สายรถไฟ ' + id, url: 'https://desk.example.org/p?id=' + id,
  publishedDate: '2026-06-09T02:00:00Z', ...fields
});
const digest = (rows, options) => siftNews(rows, { now, ...options });

test('demo retains other publishers and rotates leads between hosts', async () => {
  const data = JSON.parse(await readFile(new URL('../examples/demo.json', import.meta.url)));
  const before = structuredClone(data.results);
  const output = digest(data.results);
  assert.deepEqual(data.results, before);
  assert.equal(output.received, 6);
  assert.deepEqual(output.stories.map(s => s.source), ['daily.example.org','local.example.org','daily.example.org']);
  assert.equal(output.stories[0].alsoReportedBy[0].source, 'wire.example.org');
  assert.equal(output.stories[0].url, 'https://daily.example.org/city?id=31');
  assert.match(toMarkdown(output), /09:40/);
});

test('Thai numbers, spacing and punctuation match while changed counts stay separate', () => {
  const { stories } = digest([
    row(1, { title: 'แจ้งเตือน ๖ จังหวัด!' }),
    row(2, { title: 'แจ้งเตือน   6 จังหวัด' }),
    row(3, { title: 'แจ้งเตือน 7 จังหวัด' }),
  ]);
  assert.deepEqual(stories.map(s => s.alsoReportedBy.length), [1, 0]);
});

test('drops old, future and invalid dates and keeps both window boundaries', () => {
  const dates = ['2026-06-08T10:00:00+07:00', '2026-06-08T02:59:59Z', null, 'invalid',
    '2026-06-09T03:00:01Z', now.toISOString()];
  const { stories } = digest(dates.map((publishedDate, i) => row(i, { publishedDate })));
  assert.deepEqual(stories.map(s => s.title), ['สายรถไฟ 5','สายรถไฟ 0']);
});

test('rejects malformed reports, credentials and non-web URLs', () => {
  const { stories } = digest([null, {}, row(1, {title: ' '}), ...['javascript:alert(1)', 'file:///tmp/x',
    'https://user:pwd@example.com', 'http://localhost/', 'http://127.0.0.1/', 'bad'].map((url,i) => row(i,{url}))]);
  assert.equal(stories.length, 0);
});

test('domain filters respect dot boundaries and Internationalized Domain Names', () => {
  const items = [row(1), row(2,{url:'https://notexample.org'}), row(3,{url:'https://ไทย.example.com'})];
  assert.deepEqual(digest(items, { domains:['example.org'] }).stories.map(s=>s.title), ['สายรถไฟ 1']);
  assert.deepEqual(digest(items, { domains:['ไทย.example.com'] }).stories.map(s=>s.title), ['สายรถไฟ 3']);
  assert.throws(() => digest(items, { domains:['https://example.org/'] }), /hostnames/);
});

test('keeps distinct IDs and hash routes, removes tracker-only variants', () => {
  const links = ['/?id=1&utm_source=email#top', '/?id=1&fbclid=xyz', '/?id=2', '/#/one', '/#/two'];
  const { stories } = digest(links.map((path, i) => row(i, {url:'https://example.org' + path})));
  assert.equal(stories.length, 4);
  assert.equal(stories[0].url, 'https://example.org/?id=1');
});

test('escapes Markdown and control characters from headlines and highlights', () => {
  const result = digest([row(1,{title:'Breaking\n<img> [click](bad)', highlights:[null,'**Hello**\n## X']})]);
  const md = toMarkdown(result);
  assert.doesNotMatch(md, /<img>|\[click\]\(bad\)|\*\*Hello\*\*|\n## X/);
  assert.match(md, /Asia\/Bangkok/);
  assert.match(toMarkdown(digest([])), /No matching/);
});
