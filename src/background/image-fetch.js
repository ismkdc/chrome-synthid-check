(function (root) {
  'use strict';

  const imageType = typeof require === 'function'
    ? require('../shared/image-type.js')
    : root.SynthIDCheck;
  const base64 = typeof require === 'function'
    ? require('../shared/base64.js')
    : root.SynthIDCheck;

  class ImageFetchError extends Error {
    constructor(code, message, cause) {
      super(message);
      this.name = 'ImageFetchError';
      this.code = code;
      if (cause) this.cause = cause;
    }
  }

  function isAbortError(error, signal) {
    return Boolean(signal && signal.aborted) || (error && error.name === 'AbortError');
  }

  function parseDataUrl(url, maxBytes) {
    const comma = url.indexOf(',');
    if (comma < 0) throw new ImageFetchError('invalid_url', 'Malformed data URL');
    const metadata = url.slice(5, comma);
    const payload = url.slice(comma + 1);
    const parts = metadata.split(';');
    const contentType = parts[0] || 'text/plain';
    const isBase64 = parts.some((part) => part.toLowerCase() === 'base64');

    let bytes;
    try {
      if (isBase64) {
        bytes = base64.base64ToBytes(payload);
      } else {
        bytes = new TextEncoder().encode(decodeURIComponent(payload));
      }
    } catch (error) {
      throw new ImageFetchError('invalid_url', 'Malformed data URL', error);
    }

    if (bytes.length > maxBytes) {
      throw new ImageFetchError('too_large', 'Image is too large');
    }

    const type = imageType.detectImageType(bytes, contentType);
    if (!type) throw new ImageFetchError('not_image', 'Response is not a supported image');
    return { bytes, type, source: 'data' };
  }

  async function readBody(response, maxBytes, controller) {
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ImageFetchError('too_large', 'Image is too large');
    }

    if (!response.body) {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > maxBytes) throw new ImageFetchError('too_large', 'Image is too large');
      return new Uint8Array(buffer);
    }

    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (_) { /* ignore */ }
          throw new ImageFetchError('too_large', 'Image is too large');
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof ImageFetchError) throw error;
      if (isAbortError(error, controller.signal)) {
        throw new ImageFetchError('timeout', 'Image fetch timed out', error);
      }
      throw new ImageFetchError('network', 'Image body could not be read', error);
    }

    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }

  async function fetchImageBytes({
    url,
    pageUrl,
    fetchImpl = fetch,
    timeoutMs = 20_000,
    maxBytes = 20 * 1024 * 1024,
    now = Date.now
  }) {
    let parsed;
    try {
      parsed = new URL(url, pageUrl);
    } catch (error) {
      throw new ImageFetchError('invalid_url', 'Invalid image URL', error);
    }

    if (parsed.protocol === 'data:') {
      const { bytes, type, source } = parseDataUrl(parsed.href, maxBytes);
      return {
        bytes,
        mime: type.mime,
        ext: type.ext,
        filename: `synthid-check-${now()}.${type.ext}`,
        source
      };
    }

    if (parsed.protocol === 'blob:') {
      throw new ImageFetchError('unsupported_scheme', 'Blob URLs must be read by the page content script');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new ImageFetchError('invalid_url', 'Unsupported image URL scheme');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response;
      try {
        response = await fetchImpl(parsed.href, {
          credentials: 'omit',
          referrer: pageUrl,
          referrerPolicy: 'strict-origin-when-cross-origin',
          signal: controller.signal
        });
      } catch (error) {
        if (isAbortError(error, controller.signal)) {
          throw new ImageFetchError('timeout', 'Image fetch timed out', error);
        }
        throw new ImageFetchError('network', 'Image could not be fetched', error);
      }

      if (!response.ok) {
        throw new ImageFetchError('http_error', `Image returned HTTP ${response.status}`);
      }

      const bytes = await readBody(response, maxBytes, controller);
      const type = imageType.detectImageType(bytes, response.headers.get('content-type'));
      if (!type) throw new ImageFetchError('not_image', 'Response is not a supported image');

      return {
        bytes,
        mime: type.mime,
        ext: type.ext,
        filename: `synthid-check-${now()}.${type.ext}`,
        source: 'url'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const api = { fetchImageBytes, ImageFetchError };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
