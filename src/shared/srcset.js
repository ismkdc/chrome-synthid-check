(function (root) {
  'use strict';

  function parseSrcset(srcset) {
    if (typeof srcset !== 'string' || !srcset.trim()) return [];
    const out = [];
    const text = srcset;
    let i = 0;

    while (i < text.length) {
      while (i < text.length && (text[i] === ',' || /\s/.test(text[i]))) i++;
      if (i >= text.length) break;

      const urlStart = i;
      while (i < text.length && !/\s/.test(text[i])) i++;
      const url = text.slice(urlStart, i);

      while (i < text.length && /\s/.test(text[i])) i++;
      const descriptorStart = i;
      while (i < text.length && text[i] !== ',') i++;
      const descriptor = text.slice(descriptorStart, i).trim();
      if (text[i] === ',') i++;

      if (!url) continue;

      let width = null;
      let density = null;
      if (descriptor) {
        for (const part of descriptor.split(/\s+/)) {
          if (/^\d+w$/.test(part)) width = Number.parseInt(part, 10);
          else if (/^\d+(?:\.\d+)?x$/.test(part)) density = Number.parseFloat(part);
        }
      }
      out.push({ url, width, density });
    }

    return out;
  }

  function pickLargestCandidate(srcset, baseUrl) {
    const candidates = parseSrcset(srcset);
    if (candidates.length === 0) return null;

    const withWidth = candidates.filter((candidate) => candidate.width !== null);
    let chosen;
    if (withWidth.length > 0) {
      chosen = withWidth.reduce((best, candidate) => (candidate.width > best.width ? candidate : best));
    } else {
      const withDensity = candidates.filter((candidate) => candidate.density !== null);
      chosen = withDensity.length > 0
        ? withDensity.reduce((best, candidate) => (candidate.density > best.density ? candidate : best))
        : candidates[0];
    }

    try {
      return new URL(chosen.url, baseUrl).href;
    } catch (_) {
      return null;
    }
  }

  const api = { parseSrcset, pickLargestCandidate };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
