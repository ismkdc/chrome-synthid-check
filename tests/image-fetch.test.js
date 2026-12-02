const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchImageBytes } = require('../src/background/image-fetch.js');

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const ok = (bytes, type = 'image/png') => async () => new Response(bytes, { status: 200, headers: { 'content-type': type } });

test('fetches an HTTP image and derives mime/extension/filename', async () => {
  const r = await fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(png), now: () => 123 });
  assert.equal(r.mime, 'image/png');
  assert.equal(r.ext, 'png');
  assert.equal(r.filename, 'synthid-check-123.png');
  assert.deepEqual(r.bytes, png);
});

test('decodes a base64 data URL', async () => {
  const b64 = Buffer.from(jpeg).toString('base64');
  const r = await fetchImageBytes({ url: `data:image/jpeg;base64,${b64}`, pageUrl: 'https://x.test/', now: () => 1 });
  assert.equal(r.mime, 'image/jpeg');
  assert.equal(r.source, 'data');
  assert.deepEqual(r.bytes, jpeg);
});

test('rejects HTML served as an image', async () => {
  const html = new TextEncoder().encode('<!doctype html><html>nope</html>');
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(html, 'image/png') }),
    (e) => e.code === 'not_image'
  );
});

test('rejects images over maxBytes before and during the body read', async () => {
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(png), maxBytes: 4 }),
    (e) => e.code === 'too_large'
  );
  const big = new Uint8Array(100).fill(1);
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(big), maxBytes: 10 }),
    (e) => e.code === 'too_large'
  );
});

test('maps 404 to http_error and abort to timeout', async () => {
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: async () => new Response('no', { status: 404 }) }),
    (e) => e.code === 'http_error'
  );
  const hang = (url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: hang, timeoutMs: 5 }),
    (e) => e.code === 'timeout'
  );
});

test('rejects blob: and invalid schemes', async () => {
  await assert.rejects(fetchImageBytes({ url: 'blob:https://x.test/abc', pageUrl: 'https://x.test/' }), (e) => e.code === 'unsupported_scheme');
  await assert.rejects(fetchImageBytes({ url: 'file:///tmp/a.png', pageUrl: 'https://x.test/' }), (e) => e.code === 'invalid_url');
});
