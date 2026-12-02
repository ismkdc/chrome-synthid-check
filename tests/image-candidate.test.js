const test = require('node:test');
const assert = require('node:assert/strict');
const { isCandidateImageData, resolveImageUrl, makeImageKey } = require('../src/content/image-candidate.js');

const base = { naturalWidth: 800, naturalHeight: 600, renderedWidth: 500, renderedHeight: 375, alt: 'photo', isSvg: false, hidden: false };

test('accepts a large visible raster image', () => {
  assert.equal(isCandidateImageData(base, 96), true);
});

test('rejects small natural size, small rendered size, empty alt, SVG and hidden images', () => {
  assert.equal(isCandidateImageData({ ...base, naturalWidth: 60, naturalHeight: 60 }, 96), false);
  assert.equal(isCandidateImageData({ ...base, renderedWidth: 60, renderedHeight: 45 }, 96), false);
  assert.equal(isCandidateImageData({ ...base, alt: '' }, 96), false);
  assert.equal(isCandidateImageData({ ...base, isSvg: true }, 96), false);
  assert.equal(isCandidateImageData({ ...base, hidden: true }, 96), false);
});

test('resolves currentSrc, largest srcset, lazy attributes and data URLs', () => {
  assert.equal(resolveImageUrl({ currentSrc: 'https://e.com/current.jpg', src: 'https://e.com/src.jpg' }, 'https://e.com/'), 'https://e.com/current.jpg');
  assert.equal(resolveImageUrl({ srcset: 'a.jpg 300w, b.jpg 1200w', src: 'a.jpg' }, 'https://e.com/page'), 'https://e.com/b.jpg');
  assert.equal(resolveImageUrl({ dataset: { src: '/lazy.jpg' }, src: '' }, 'https://e.com/page'), 'https://e.com/lazy.jpg');
  assert.equal(resolveImageUrl({ src: 'data:image/png;base64,AAAA' }, 'https://e.com/'), 'data:image/png;base64,AAAA');
});

test('makes stable keys for URL and inline images', () => {
  assert.equal(makeImageKey({ url: 'https://e.com/a.jpg', pageUrl: 'https://e.com/', index: 0 }), 'https://e.com/a.jpg');
  assert.equal(makeImageKey({ url: 'blob:https://e.com/abc', pageUrl: 'https://e.com/', index: 3 }), 'https://e.com/#inline-3');
});
