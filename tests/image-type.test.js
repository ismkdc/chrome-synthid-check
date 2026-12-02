const test = require('node:test');
const assert = require('node:assert/strict');
const { detectImageType } = require('../src/shared/image-type.js');

const bytes = (...b) => new Uint8Array(b);

test('detects JPEG, PNG, GIF, WebP, BMP and TIFF by magic bytes', () => {
  assert.equal(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0)).mime, 'image/jpeg');
  assert.equal(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).mime, 'image/png');
  assert.equal(detectImageType(new TextEncoder().encode('GIF89a')).mime, 'image/gif');
  assert.equal(detectImageType(new TextEncoder().encode('RIFFxxxxWEBP')).mime, 'image/webp');
  assert.equal(detectImageType(bytes(0x42, 0x4d, 0, 0)).mime, 'image/bmp');
  assert.equal(detectImageType(bytes(0x49, 0x49, 0x2a, 0x00)).mime, 'image/tiff');
});

test('uses a supported content type only when bytes are not HTML', () => {
  assert.equal(detectImageType(new Uint8Array([1, 2, 3]), 'image/png').mime, 'image/png');
  const html = new TextEncoder().encode('<!doctype html><html>not an image</html>');
  assert.equal(detectImageType(html, 'image/png'), null);
});

test('rejects unknown bytes and SVG', () => {
  assert.equal(detectImageType(new Uint8Array([1, 2, 3]), 'text/plain'), null);
  assert.equal(detectImageType(new TextEncoder().encode('<svg xmlns="...">'), 'image/svg+xml'), null);
});
