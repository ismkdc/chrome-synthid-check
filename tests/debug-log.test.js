const test = require('node:test');
const assert = require('node:assert/strict');
const { createDebugLog, sanitizeDebugData } = require('../src/background/debug-log.js');

function memoryStore() {
  const data = {};
  return {
    data,
    async get(key) { return key in data ? { [key]: data[key] } : {}; },
    async set(obj) { Object.assign(data, obj); }
  };
}

test('appends events in order and keeps only the newest entries', async () => {
  const store = memoryStore();
  let t = 0;
  const log = createDebugLog({ storage: store, now: () => ++t, max: 3 });
  await Promise.all([1, 2, 3, 4, 5].map((n) => log.add('e', { n })));
  const entries = await log.get();
  assert.deepEqual(entries.map((e) => e.data.n), [3, 4, 5]);
  assert.equal(entries[0].event, 'e');
  assert.equal(typeof entries[0].at, 'number');
});

test('clear empties the log', async () => {
  const store = memoryStore();
  const log = createDebugLog({ storage: store, now: () => 1 });
  await log.add('a');
  await log.clear();
  assert.deepEqual(await log.get(), []);
});

test('never stores URLs, image data or long text', () => {
  const out = sanitizeDebugData({
    status: 'detected',
    url: 'https://example.com/a.jpg',
    pageUrl: 'https://example.com/',
    base64: 'AAAA',
    path: '/image-detection',
    text: 'x'.repeat(1000),
    nested: { a: 1 }
  });
  assert.equal(out.status, 'detected');
  assert.equal(out.path, '/image-detection');
  assert.equal('url' in out, false);
  assert.equal('pageUrl' in out, false);
  assert.equal('base64' in out, false);
  assert.equal('nested' in out, false);
  assert.equal(out.text.length, 300);
});
