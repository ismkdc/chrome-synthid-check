(function (root) {
  'use strict';

  const MIME_TO_EXT = Object.freeze({
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'image/gif': 'gif',
    'image/bmp': 'bmp',
    'image/tiff': 'tiff',
    'image/heic': 'heic',
    'image/heif': 'heif'
  });

  function ascii(bytes, start, end) {
    let out = '';
    for (let i = start; i < end && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function startsWithAscii(bytes, text) {
    if (bytes.length < text.length) return false;
    for (let i = 0; i < text.length; i++) {
      if (bytes[i] !== text.charCodeAt(i)) return false;
    }
    return true;
  }

  function isHtml(bytes) {
    const head = ascii(bytes, 0, Math.min(bytes.length, 512)).trim().toLowerCase();
    return head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('<?xml') || head.startsWith('<svg');
  }

  function normalizeContentType(contentType) {
    if (typeof contentType !== 'string') return '';
    return contentType.split(';')[0].trim().toLowerCase();
  }

  function detectImageType(bytes, contentType) {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return null;
    if (isHtml(bytes)) return null;

    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { mime: 'image/jpeg', ext: 'jpg' };
    }
    if (bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
      return { mime: 'image/png', ext: 'png' };
    }
    if (startsWithAscii(bytes, 'GIF87a') || startsWithAscii(bytes, 'GIF89a')) {
      return { mime: 'image/gif', ext: 'gif' };
    }
    if (bytes.length >= 12 && startsWithAscii(bytes, 'RIFF') && ascii(bytes, 8, 12) === 'WEBP') {
      return { mime: 'image/webp', ext: 'webp' };
    }
    if (startsWithAscii(bytes, 'BM')) {
      return { mime: 'image/bmp', ext: 'bmp' };
    }
    if (bytes.length >= 4 && bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) {
      return { mime: 'image/tiff', ext: 'tiff' };
    }
    if (bytes.length >= 4 && bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a) {
      return { mime: 'image/tiff', ext: 'tiff' };
    }

    if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') {
      const brand = ascii(bytes, 8, 12).toLowerCase();
      if (brand === 'avif' || brand === 'avis') return { mime: 'image/avif', ext: 'avif' };
      if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') {
        return { mime: 'image/heic', ext: 'heic' };
      }
      if (brand === 'mif1' || brand === 'msf1') return { mime: 'image/heif', ext: 'heif' };
    }

    const type = normalizeContentType(contentType);
    if (MIME_TO_EXT[type]) return { mime: type, ext: MIME_TO_EXT[type] };
    return null;
  }

  function extForMime(mime) {
    return MIME_TO_EXT[normalizeContentType(mime)] || null;
  }

  function isSupportedImageMime(mime) {
    return Boolean(extForMime(mime));
  }

  const api = { detectImageType, extForMime, isSupportedImageMime };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
