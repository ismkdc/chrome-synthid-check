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

const { upgradeImageUrl, extractCssUrl, hasBackgroundTwin, isPointInRect } = require('../src/content/image-candidate.js');

test('upgrades Twitter media URLs to the original size', () => {
  assert.equal(
    upgradeImageUrl('https://pbs.twimg.com/media/GabcXYZ?format=jpg&name=small'),
    'https://pbs.twimg.com/media/GabcXYZ?format=jpg&name=orig'
  );
  assert.equal(
    upgradeImageUrl('https://pbs.twimg.com/media/GabcXYZ?format=png&name=900x900'),
    'https://pbs.twimg.com/media/GabcXYZ?format=png&name=orig'
  );
  assert.equal(upgradeImageUrl('https://pbs.twimg.com/media/GabcXYZ.jpg:small'), 'https://pbs.twimg.com/media/GabcXYZ.jpg:orig');
  assert.equal(upgradeImageUrl('https://pbs.twimg.com/media/GabcXYZ.jpg'), 'https://pbs.twimg.com/media/GabcXYZ.jpg:orig');
});

test('leaves other URLs and Twitter avatars alone', () => {
  assert.equal(upgradeImageUrl('https://e.com/a.jpg?name=small'), 'https://e.com/a.jpg?name=small');
  assert.equal(
    upgradeImageUrl('https://pbs.twimg.com/profile_images/1/abc_normal.jpg'),
    'https://pbs.twimg.com/profile_images/1/abc_normal.jpg'
  );
  assert.equal(upgradeImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
});

test('resolveImageUrl applies the Twitter upgrade', () => {
  assert.equal(
    resolveImageUrl({ src: 'https://pbs.twimg.com/media/Q?format=jpg&name=small' }, 'https://x.com/home'),
    'https://pbs.twimg.com/media/Q?format=jpg&name=orig'
  );
});

test('extracts URLs from CSS background-image values', () => {
  assert.equal(extractCssUrl('url("https://pbs.twimg.com/media/Q?format=jpg&name=small")'), 'https://pbs.twimg.com/media/Q?format=jpg&name=small');
  assert.equal(extractCssUrl("url('a.jpg')"), 'a.jpg');
  assert.equal(extractCssUrl('url(a.jpg)'), 'a.jpg');
  assert.equal(extractCssUrl('none'), null);
  assert.equal(extractCssUrl(''), null);
});

function fakeEl(tag, { src = '', bg = 'none' } = {}) {
  return { tagName: tag, src, currentSrc: src, _bg: bg, parentElement: null };
}

test('detects an invisible <img> drawn by a sibling background (Twitter/React Native Web)', () => {
  const parent = { children: [] };
  const bgDiv = fakeEl('DIV', { bg: 'url("https://pbs.twimg.com/media/Q?format=jpg&name=small")' });
  const img = fakeEl('IMG', { src: 'https://pbs.twimg.com/media/Q?format=jpg&name=small' });
  parent.children.push(bgDiv, img);
  bgDiv.parentElement = parent;
  img.parentElement = parent;
  const getStyle = (el) => ({ backgroundImage: el._bg });
  assert.equal(hasBackgroundTwin(img, getStyle), true);

  bgDiv._bg = 'url("https://pbs.twimg.com/media/OTHER?format=jpg")';
  assert.equal(hasBackgroundTwin(img, getStyle), false);
  img.parentElement = null;
  assert.equal(hasBackgroundTwin(img, getStyle), false);
});

test('point in rect', () => {
  const r = { left: 10, top: 10, right: 110, bottom: 60 };
  assert.equal(isPointInRect(50, 30, r), true);
  assert.equal(isPointInRect(5, 30, r), false);
  assert.equal(isPointInRect(50, 61, r), false);
});
