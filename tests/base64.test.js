const test = require('node:test');
const assert = require('node:assert/strict');
const { bytesToBase64, base64ToBytes } = require('../src/shared/base64.js');

test('round-trips bytes', () => {
  const input = new Uint8Array([0, 1, 2, 253, 254, 255]);
  assert.deepEqual(base64ToBytes(bytesToBase64(input)), input);
});

test('round-trips 1 MB without stack overflow', () => {
  const input = new Uint8Array(1024 * 1024).map((_, i) => i % 256);
  assert.deepEqual(base64ToBytes(bytesToBase64(input)), input);
});
