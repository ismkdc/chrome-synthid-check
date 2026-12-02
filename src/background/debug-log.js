(function (root) {
  'use strict';

  // A small ring buffer of worker/runner events in chrome.storage.session, so
  // a failed check can be diagnosed after the worker window has closed (its
  // console is gone by then). Holds no images or URLs.

  const KEY = 'debugLog';
  const BLOCKED_KEYS = new Set(['url', 'pageUrl', 'srcUrl', 'base64', 'bytes', 'imageKey']);
  const MAX_TEXT = 300;

  function sanitizeDebugData(data) {
    const out = {};
    if (!data || typeof data !== 'object') return out;
    for (const [key, value] of Object.entries(data)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (typeof value === 'string') out[key] = value.slice(0, MAX_TEXT);
      else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key] = value;
    }
    return out;
  }

  function createDebugLog({ storage, now, max = 200 }) {
    let chain = Promise.resolve();

    function enqueue(task) {
      const run = chain.then(task, task);
      chain = run.catch(() => {});
      return run;
    }

    async function read() {
      const stored = await storage.get(KEY);
      return Array.isArray(stored && stored[KEY]) ? stored[KEY] : [];
    }

    function add(event, data) {
      const entry = { at: now(), event: String(event).slice(0, 60), data: sanitizeDebugData(data) };
      return enqueue(async () => {
        const entries = await read();
        entries.push(entry);
        await storage.set({ [KEY]: entries.slice(-max) });
      });
    }

    function get() {
      return enqueue(read);
    }

    function clear() {
      return enqueue(() => storage.set({ [KEY]: [] }));
    }

    return { add, get, clear };
  }

  const api = { createDebugLog, sanitizeDebugData };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
