(function (root) {
  'use strict';

  const constants = typeof require === 'function'
    ? require('../shared/constants.js')
    : root.SynthIDCheck;

  const INJECT_FILES = [
    'src/shared/constants.js',
    'src/shared/base64.js',
    'src/shared/result-parser.js',
    'src/content/synthid-selectors.js',
    'src/content/synthid-auth.js',
    'src/content/synthid.js'
  ];

  const MAIN_WORLD_FILE = 'src/content/synthid-main.js';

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
        await chromeApi.scripting.executeScript({ target: { tabId }, files: [MAIN_WORLD_FILE], world: 'MAIN' });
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

    const KEYS = constants.STORAGE_KEYS;

    async function readState() {
      const stored = (await storage.get([KEYS.WORKER_TAB_ID, KEYS.WORKER_WINDOW_ID, KEYS.WORKER_SHOWN])) || {};
      return {
        tabId: stored[KEYS.WORKER_TAB_ID] || null,
        windowId: stored[KEYS.WORKER_WINDOW_ID] || null,
        shown: stored[KEYS.WORKER_SHOWN] === true
      };
    }

    async function forget() {
      await storage.set({
        [KEYS.WORKER_TAB_ID]: null,
        [KEYS.WORKER_WINDOW_ID]: null,
        [KEYS.WORKER_SHOWN]: false
      });
    }

    async function ensureWorkerTab() {
      const state = await readState();

      if (state.tabId) {
        try {
          const tab = await tabs.get(state.tabId);
          if (tab && typeof tab.url === 'string' && tab.url.startsWith('https://synthid.com')) {
            const ready = await ensureReady(state.tabId);
            return { tabId: state.tabId, blocking: ready.blocking };
          }
        } catch (_) {
          // Fall through to creating a fresh worker window.
        }
      }

      // The worker lives in its own minimized window so it never shows up
      // among the user's tabs; release() closes it again when the queue drains.
      const win = await windows.create({
        url: constants.WORKER_URL,
        type: 'normal',
        state: 'minimized',
        focused: false
      });
      const tab = win && Array.isArray(win.tabs) ? win.tabs[0] : null;
      if (!tab || !Number.isInteger(tab.id)) throw new Error('Worker window has no tab');
      await storage.set({
        [KEYS.WORKER_TAB_ID]: tab.id,
        [KEYS.WORKER_WINDOW_ID]: win.id,
        [KEYS.WORKER_SHOWN]: false
      });
      await tabs.update(tab.id, { autoDiscardable: false });
      await waitForComplete(tab.id);
      const ready = await ensureReady(tab.id);
      return { tabId: tab.id, blocking: ready.blocking };
    }

    async function release() {
      const state = await readState();
      if (!state.tabId) return;
      // A worker the user was asked to look at (sign-in, terms, "open" button)
      // stays open until they close it themselves.
      if (state.shown) return;

      let tab = null;
      try { tab = await tabs.get(state.tabId); } catch (_) { tab = null; }
      if (tab) {
        try {
          let closeWindow = false;
          if (state.windowId && tab.windowId === state.windowId) {
            const inWindow = await tabs.query({ windowId: state.windowId });
            closeWindow = Array.isArray(inWindow) && inWindow.length === 1;
          }
          if (closeWindow) await windows.remove(state.windowId);
          else await tabs.remove(state.tabId);
        } catch (error) {
          logger.warn('worker release failed', error);
        }
      }
      await forget();
    }

    // The user signed in on the worker page we brought up: hide it again.
    async function hideAfterSignIn(tabId, { busy = false } = {}) {
      const state = await readState();
      if (!state.tabId || state.tabId !== tabId) return 'ignored';
      await storage.set({ [KEYS.WORKER_SHOWN]: false });
      if (!busy) {
        await release();
        return 'closed';
      }
      try {
        const tab = await tabs.get(tabId);
        if (tab && state.windowId && tab.windowId === state.windowId) {
          await windows.update(state.windowId, { state: 'minimized' });
        }
      } catch (error) {
        logger.warn('worker minimize failed', error);
      }
      return 'minimized';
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
      await storage.set({ [KEYS.WORKER_SHOWN]: true });
      await tabs.update(tabId, { active: true });
      const tab = await tabs.get(tabId);
      if (tab && Number.isInteger(tab.windowId)) {
        await windows.update(tab.windowId, { state: 'normal', focused: true });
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

    return { ensureWorkerTab, resetToHome, sendRunCheck, focus, isAlive, release, hideAfterSignIn };
  }

  const api = { createWorkerAdapter };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
