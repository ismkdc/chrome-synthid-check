(function (root) {
  'use strict';

  const srcsetTools = typeof require === 'function'
    ? require('../shared/srcset.js')
    : root.SynthIDCheck;

  function isCandidateImageData({ naturalWidth, naturalHeight, renderedWidth, renderedHeight, alt, isSvg, hidden }, minSize) {
    return naturalWidth >= minSize &&
      naturalHeight >= minSize &&
      renderedWidth >= minSize &&
      renderedHeight >= minSize &&
      typeof alt === 'string' && alt.trim().length > 0 &&
      !isSvg &&
      !hidden;
  }

  function extractCssUrl(value) {
    const match = /url\(\s*(['"]?)(.*?)\1\s*\)/.exec(typeof value === 'string' ? value : '');
    return match && match[2] ? match[2] : null;
  }

  function sameImageUrl(a, b) {
    try {
      const ua = new URL(a, 'https://invalid.local/');
      const ub = new URL(b, 'https://invalid.local/');
      return ua.origin === ub.origin && ua.pathname === ub.pathname;
    } catch (_) {
      return false;
    }
  }

  // React Native Web (Twitter/X) paints photos as a background-image on a
  // sibling <div> and keeps the real <img> at opacity 0 underneath.
  function hasBackgroundTwin(img, getStyle) {
    const parent = img && img.parentElement;
    const src = img && (img.currentSrc || img.src);
    if (!parent || !src) return false;
    for (const el of parent.children) {
      if (el === img) continue;
      const url = extractCssUrl(getStyle(el).backgroundImage);
      if (url && sameImageUrl(url, src)) return true;
    }
    return false;
  }

  function isPointInRect(x, y, rect) {
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function upgradeImageUrl(value) {
    let url;
    try { url = new URL(value); } catch (_) { return value; }
    if (url.hostname !== 'pbs.twimg.com' || !url.pathname.startsWith('/media/')) return value;
    if (url.searchParams.has('name') || url.searchParams.has('format')) {
      url.searchParams.set('name', 'orig');
      return url.href;
    }
    const legacy = /^(\/media\/[^/:]+\.[a-z0-9]+)(?::[a-z0-9]+)?$/i.exec(url.pathname);
    if (legacy) {
      url.pathname = `${legacy[1]}:orig`;
      return url.href;
    }
    return value;
  }

  function isCandidateImage(img, minSize) {
    if (!img || img.tagName !== 'IMG') return false;
    const rect = typeof img.getBoundingClientRect === 'function'
      ? img.getBoundingClientRect()
      : { width: 0, height: 0 };
    const src = img.currentSrc || img.src || '';
    const isSvg = /\.svg(?:[?#]|$)/i.test(src) || /^data:image\/svg\+xml/i.test(src);
    let hidden = Boolean(img.hidden);
    if (!hidden && typeof img.getClientRects === 'function') {
      hidden = img.getClientRects().length === 0;
    }
    if (!hidden && typeof getComputedStyle === 'function') {
      const style = getComputedStyle(img);
      hidden = style.display === 'none' || style.visibility === 'hidden' ||
        (Number(style.opacity) === 0 && !hasBackgroundTwin(img, getComputedStyle));
    }
    return isCandidateImageData({
      naturalWidth: img.naturalWidth || 0,
      naturalHeight: img.naturalHeight || 0,
      renderedWidth: rect.width || 0,
      renderedHeight: rect.height || 0,
      alt: img.alt || '',
      isSvg,
      hidden
    }, minSize);
  }

  function resolveImageUrl(img, baseUrl) {
    if (!img) return null;

    let value = null;
    if (typeof img.srcset === 'string' && img.srcset.trim()) {
      value = srcsetTools.pickLargestCandidate(img.srcset, baseUrl);
    }
    if (!value && img.currentSrc) value = img.currentSrc;
    if (!value && img.src) value = img.src;
    if (!value && img.dataset) {
      value = img.dataset.src || img.dataset.original || img.dataset.lazySrc || null;
    }
    if (!value || typeof value !== 'string') return null;

    if (value.startsWith('data:') || value.startsWith('blob:')) return value;
    try {
      return upgradeImageUrl(new URL(value, baseUrl).href);
    } catch (_) {
      return null;
    }
  }

  function makeImageKey({ url, pageUrl, index }) {
    if (typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:'))) {
      return `${pageUrl}#inline-${index}`;
    }
    return url;
  }

  const api = {
    isCandidateImageData,
    isCandidateImage,
    resolveImageUrl,
    makeImageKey,
    upgradeImageUrl,
    extractCssUrl,
    hasBackgroundTwin,
    isPointInRect
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
