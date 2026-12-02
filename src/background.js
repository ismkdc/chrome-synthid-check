importScripts(
  'shared/constants.js',
  'shared/settings.js',
  'shared/image-type.js',
  'shared/base64.js',
  'background/image-fetch.js',
  'background/queue.js',
  'background/runner.js',
  'background/worker-tab.js',
  'background/debug-log.js'
);

const {
  MESSAGE,
  STATUS,
  DEFAULT_SETTINGS,
  LIMITS,
  STORAGE_KEYS,
  normalizeSettings,
  createWorkerAdapter,
  CheckQueue,
  createRunner,
  fetchImageBytes,
  bytesToBase64,
  createDebugLog
} = globalThis.SynthIDCheck;

const debugLog = createDebugLog({
  storage: {
    get: (key) => chrome.storage.session.get(key),
    set: (value) => chrome.storage.session.set(value)
  },
  now: Date.now
});

function debug(event, data) {
  debugLog.add(event, data).catch(() => {});
}

// Inspect from the service worker console:
//   await debugDump()   → copy the output into a bug report
globalThis.debugDump = async () => JSON.stringify(await debugLog.get(), null, 2);

const sessionStore = {
  get: (key) => chrome.storage.session.get(key),
  set: (value) => chrome.storage.session.set(value)
};

const worker = createWorkerAdapter({
  chromeApi: chrome,
  storage: sessionStore,
  setTimer: setTimeout,
  clearTimer: clearTimeout,
  logger: console
});

const queue = new CheckQueue({
  maxPending: LIMITS.MAX_QUEUE,
  ttlMs: LIMITS.QUEUE_TTL_MS,
  now: Date.now
});

async function sendToTab(tabId, frameId, message) {
  if (message && message.type === MESSAGE.CHECK_RESULT && message.result) {
    debug('bg_result_sent', {
      status: message.result.status,
      errorCode: message.result.errorCode || null,
      reason: message.result.reason || null
    });
  }
  try {
    return await chrome.tabs.sendMessage(tabId, message, { frameId: frameId || 0 });
  } catch (_) {
    return null;
  }
}

function sanitizeLastResult(result) {
  if (!result) return null;
  return {
    status: result.status || STATUS.UNREADABLE,
    confidence: result.confidence || null,
    errorCode: result.errorCode || null,
    at: result.at || Date.now()
  };
}

function updateStatus(status) {
  const lastResult = sanitizeLastResult(status.lastResult);
  chrome.storage.session.set({
    lastStatus: {
      queueLength: status.queueLength || 0,
      activeCheckId: status.activeCheckId || null,
      lastResult,
      at: Date.now()
    }
  }).catch(() => {});
}

const runner = createRunner({
  queue,
  fetchImage: (item) => fetchImageBytes({
    url: item.url,
    pageUrl: item.pageUrl,
    timeoutMs: LIMITS.IMAGE_FETCH_TIMEOUT_MS
  }),
  ensureWorkerTab: async () => {
    try {
      const result = await worker.ensureWorkerTab();
      debug('bg_worker_ready', { tabId: result.tabId, blocking: result.blocking || null });
      return result;
    } catch (error) {
      debug('bg_worker_failed', { error: String(error) });
      throw error;
    }
  },
  resetWorkerTab: (tabId) => {
    debug('bg_worker_reset', { tabId });
    return worker.resetToHome(tabId);
  },
  sendRunCheck: (tabId, payload) => {
    debug('bg_run_check', { tabId, mime: payload.mime });
    return worker.sendRunCheck(tabId, payload);
  },
  focusWorkerTab: (tabId) => {
    debug('bg_worker_focus', { tabId });
    return worker.focus(tabId);
  },
  releaseWorker: () => {
    debug('bg_worker_release', {});
    return worker.release();
  },
  sendToTab,
  isTabAlive: (tabId) => worker.isAlive(tabId),
  updateStatus,
  toBase64: bytesToBase64,
  now: Date.now,
  setTimer: setTimeout,
  clearTimer: clearTimeout,
  uuid: () => crypto.randomUUID(),
  logger: console,
  resultTimeoutMs: LIMITS.RESULT_TIMEOUT_MS,
  heartbeatTimeoutMs: LIMITS.HEARTBEAT_TIMEOUT_MS,
  minGapMs: LIMITS.MIN_GAP_MS
});

async function getSettings() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return normalizeSettings(stored[STORAGE_KEYS.SETTINGS]);
}

async function ensureDefaults() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  if (!stored[STORAGE_KEYS.SETTINGS]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
  }
}

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'synthid-check-image',
      title: 'AI Check this image',
      contexts: ['image']
    }, () => { void chrome.runtime.lastError; });
  });
}

let signedInSinceBlock = false;

async function getPopupStatus() {
  const settings = await getSettings();
  const runtimeStatus = runner.getStatus();
  const stored = await chrome.storage.session.get('lastStatus');
  const storedStatus = stored.lastStatus || {};
  const lastResult = runtimeStatus.lastResult || storedStatus.lastResult || null;
  const workerTabId = (await chrome.storage.session.get(STORAGE_KEYS.WORKER_TAB_ID))[STORAGE_KEYS.WORKER_TAB_ID] || null;
  const blocked = Boolean(lastResult) &&
    (lastResult.status === STATUS.SIGNIN_REQUIRED || lastResult.status === STATUS.TERMS_REQUIRED);

  // A block wins over "ready": the worker window stays open while the user
  // signs in, until the sign-in is seen on the page.
  let workerState = 'closed';
  if (blocked && !signedInSinceBlock) workerState = lastResult.status;
  else if (workerTabId && await worker.isAlive(workerTabId)) workerState = 'ready';

  return {
    settings,
    queueLength: runtimeStatus.queueLength || storedStatus.queueLength || 0,
    activeCheckId: runtimeStatus.activeCheckId || storedStatus.activeCheckId || null,
    lastResult,
    workerState
  };
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch(() => {});
  createContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  ensureDefaults().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === MESSAGE.CHECK_IMAGE) {
    signedInSinceBlock = false;
    runner.accept(message.request, sender)
      .then((result) => {
        debug('bg_accept', {
          accepted: Boolean(result && result.accepted),
          error: result && result.error ? result.error : null,
          duplicate: Boolean(result && result.duplicate),
          position: result && typeof result.position === 'number' ? result.position : null
        });
        sendResponse(result);
      })
      .catch((error) => sendResponse({ accepted: false, error: String(error) }));
    return true;
  }

  if (message.type === MESSAGE.GET_STATUS) {
    getPopupStatus()
      .then(sendResponse)
      .catch((error) => sendResponse({ error: String(error) }));
    return true;
  }

  if (message.type === MESSAGE.OPEN_WORKER) {
    debug('bg_open_worker', {});
    worker.ensureWorkerTab()
      .then(async ({ tabId, blocking }) => {
        await worker.focus(tabId);
        sendResponse({ ok: true, tabId, blocking: blocking || null });
      })
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === MESSAGE.DEBUG_LOG) {
    if (sender && typeof sender.url === 'string' && sender.url.startsWith('https://synthid.com/')) {
      debug(message.event, Object.assign({ tabId: sender.tab ? sender.tab.id : null }, message.data));
    }
    return false;
  }

  if (message.type === MESSAGE.WORKER_SIGNED_IN) {
    if (sender && sender.tab && typeof sender.url === 'string' && sender.url.startsWith('https://synthid.com/')) {
      signedInSinceBlock = true;
      const busy = Boolean(runner.getStatus().activeCheckId);
      worker.hideAfterSignIn(sender.tab.id, { busy })
        .then((outcome) => debug('bg_worker_signed_in', { tabId: sender.tab.id, outcome }))
        .catch(() => {});
    }
    return false;
  }

  if (message.type === MESSAGE.CHECK_PROGRESS || message.type === MESSAGE.CHECK_RESULT) {
    if (sender && typeof sender.url === 'string' && sender.url.startsWith('https://synthid.com/')) {
      runner.handleWorkerMessage(message).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'synthid-check-image') return;
  if (!info.srcUrl || !tab || !Number.isInteger(tab.id)) return;
  const frameId = info.frameId || 0;
  runner.accept(
    {
      url: info.srcUrl,
      imageKey: info.srcUrl,
      pageUrl: info.pageUrl || tab.url,
      origin: 'context'
    },
    { tab: { id: tab.id }, frameId }
  ).then((result) => {
    if (result && result.accepted) {
      sendToTab(tab.id, frameId, {
        type: MESSAGE.CHECK_ACCEPTED,
        checkId: result.checkId,
        url: info.srcUrl,
        origin: 'context'
      });
    }
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  runner.cancelForSource(tabId).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url && changeInfo.url.startsWith('https://synthid.com/')) {
    debug('bg_synthid_navigation', { tabId, path: new URL(changeInfo.url).pathname });
  }
  if (changeInfo.status === 'loading' && changeInfo.url) {
    runner.cancelForSource(tabId).catch(() => {});
  }
});

chrome.storage.session.set({
  lastStatus: {
    queueLength: 0,
    activeCheckId: null,
    lastResult: null,
    at: Date.now()
  }
}).catch(() => {});
