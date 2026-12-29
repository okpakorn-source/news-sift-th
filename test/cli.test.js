import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/news-sift.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [bin, ...args],
  { encoding: 'utf8', env: { ...process.env, EXA_API_KEY: '' } });

test('offline CLI emits machine-readable JSON without a key', () => {
  const {status,stdout} = run('--demo','--limit','2');
  assert.equal(status,0);
  assert.equal(JSON.parse(stdout).stories.length,2);
});

test('human-readable mode supports domain filtering', () => {
  const {stdout} = run('--demo','--domain','local.example.org','--markdown');
  assert.match(stdout,/Community group/);
  assert.doesNotMatch(stdout,/daily\.example/);
});

test('missing key and unsupported options fail without writing data to stdout', () => {
  for (const args of [['test'],['--bad-option'],['--demo','topic']]) {
    const result = run(...args);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.ok(result.stderr);
  }
});
