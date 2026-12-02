(function (root) {
  'use strict';

  const constants = typeof require === 'function'
    ? require('../shared/constants.js')
    : root.SynthIDCheck;

  const INJECT_FILES = [
    'shared/constants.js',
    'shared/base64.js',
    'shared/result-parser.js',
    'content/synthid-selectors.js',
    'content/synthid.js'
  ];

  function createWorkerAdapter({ chromeApi, storage, setTimer, clearTimer, logger = console }) {
    const tabs = chromeApi.tabs;
    const windows = chromeApi.windows;

    async function ping(tabId) {
      try {
        const response = await tabs.sendMessage(tabId, { type: 'WORKER_PING' }, { frameId: 0 });
        if (response && response.ok) return { ok: true, blocking: response.blocking || null };
        return { ok: false, blocking: null };
      } catch (_) {
        return { ok: false, blocking: null };
      }
    }

    async function inject(tabId) {
      try {
        await chromeApi.scripting.executeScript({ target: { tabId }, files: INJECT_FILES });
        return true;
      } catch (error) {
        logger.warn('worker injection failed', error);
        return false;
      }
    }

    function waitForComplete(tabId) {
      return new Promise((resolve, reject) => {
        let elapsed = 0;
        const check = async () => {
          try {
            const tab = await tabs.get(tabId);
            if (!tab || tab.status === 'complete') {
              resolve(tab);
              return;
            }
          } catch (error) {
            reject(error);
            return;
          }
          elapsed += 250;
          if (elapsed >= constants.LIMITS.WORKER_READY_TIMEOUT_MS) {
            reject(new Error('Worker tab did not finish loading'));
            return;
          }
          setTimer(check, 250);
        };
        check();
      });
    }

    async function ensureReady(tabId) {
      let result = await ping(tabId);
      if (result.ok) return result;
      await inject(tabId);
      result = await ping(tabId);
      if (!result.ok) throw new Error('Worker content script is not reachable');
      return result;
    }

    async function ensureWorkerTab() {
      const stored = await storage.get(constants.STORAGE_KEYS.WORKER_TAB_ID);
      const storedId = stored && stored[constants.STORAGE_KEYS.WORKER_TAB_ID];

      if (storedId) {
        try {
          const tab = await tabs.get(storedId);
          if (tab && typeof tab.url === 'string' && tab.url.startsWith('https://synthid.com')) {
            const ready = await ensureReady(storedId);
            return { tabId: storedId, blocking: ready.blocking };
          }
        } catch (_) {
          // Fall through to creating a fresh worker tab.
        }
      }

      const tab = await tabs.create({ url: constants.WORKER_URL, active: false });
      await tabs.update(tab.id, { autoDiscardable: false });
      await storage.set({ [constants.STORAGE_KEYS.WORKER_TAB_ID]: tab.id });
      await waitForComplete(tab.id);
      const ready = await ensureReady(tab.id);
      return { tabId: tab.id, blocking: ready.blocking };
    }

    async function resetToHome(tabId) {
      await tabs.update(tabId, { url: constants.WORKER_URL });
      await waitForComplete(tabId);
      await ensureReady(tabId);
    }

    async function sendRunCheck(tabId, payload) {
      let response;
      try {
        response = await tabs.sendMessage(tabId, { type: 'RUN_CHECK', payload }, { frameId: 0 });
      } catch (error) {
        let tab = null;
        try { tab = await tabs.get(tabId); } catch (_) { /* ignore */ }
        if (tab && typeof tab.url === 'string' && tab.url.includes('-detection')) {
          return { started: true, navigationStarted: true };
        }
        await inject(tabId);
        response = await tabs.sendMessage(tabId, { type: 'RUN_CHECK', payload }, { frameId: 0 });
      }
      if (!response || response.started !== true) {
        throw new Error('Worker did not start the check');
      }
      return response;
    }

    async function focus(tabId) {
      await tabs.update(tabId, { active: true });
      const tab = await tabs.get(tabId);
      if (tab && Number.isInteger(tab.windowId)) {
        await windows.update(tab.windowId, { focused: true });
      }
    }

    async function isAlive(tabId) {
      try {
        await tabs.get(tabId);
        return true;
      } catch (_) {
        return false;
      }
    }

    return { ensureWorkerTab, resetToHome, sendRunCheck, focus, isAlive };
  }

  const api = { createWorkerAdapter };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
