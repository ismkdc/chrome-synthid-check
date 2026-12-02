const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSrcset, pickLargestCandidate } = require('../src/shared/srcset.js');

test('parses width and density descriptors', () => {
  assert.deepEqual(parseSrcset('a.jpg 300w, b.jpg 1200w'), [
    { url: 'a.jpg', width: 300, density: null },
    { url: 'b.jpg', width: 1200, density: null }
  ]);
  assert.deepEqual(parseSrcset('a.jpg 1x, b.jpg 2x'), [
    { url: 'a.jpg', width: null, density: 1 },
    { url: 'b.jpg', width: null, density: 2 }
  ]);
});

test('picks the largest width candidate and resolves relative URLs', () => {
  assert.equal(
    pickLargestCandidate('small.jpg 300w, large.jpg 1200w', 'https://example.com/page'),
    'https://example.com/large.jpg'
  );
});

test('falls back to density, then the first candidate', () => {
  assert.equal(pickLargestCandidate('a.jpg 1x, b.jpg 3x', 'https://e.com/'), 'https://e.com/b.jpg');
  assert.equal(pickLargestCandidate('only.jpg', 'https://e.com/x/y'), 'https://e.com/x/only.jpg');
  assert.equal(pickLargestCandidate('', 'https://e.com/'), null);
});
