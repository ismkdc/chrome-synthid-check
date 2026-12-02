importScripts(
  'shared/constants.js',
  'shared/settings.js',
  'shared/image-type.js',
  'shared/base64.js',
  'background/image-fetch.js',
  'background/queue.js',
  'background/runner.js',
  'background/worker-tab.js'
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
  bytesToBase64
} = globalThis.SynthIDCheck;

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
  fetchImage: (item) => fetchImageBytes({ url: item.url, pageUrl: item.pageUrl }),
  ensureWorkerTab: () => worker.ensureWorkerTab(),
  resetWorkerTab: (tabId) => worker.resetToHome(tabId),
  sendRunCheck: (tabId, payload) => worker.sendRunCheck(tabId, payload),
  focusWorkerTab: (tabId) => worker.focus(tabId),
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
      title: 'Bu görseli SynthID ile kontrol et',
      contexts: ['image']
    }, () => { void chrome.runtime.lastError; });
  });
}

async function getPopupStatus() {
  const settings = await getSettings();
  const runtimeStatus = runner.getStatus();
  const stored = await chrome.storage.session.get('lastStatus');
  const storedStatus = stored.lastStatus || {};
  const lastResult = runtimeStatus.lastResult || storedStatus.lastResult || null;
  const workerTabId = (await chrome.storage.session.get(STORAGE_KEYS.WORKER_TAB_ID))[STORAGE_KEYS.WORKER_TAB_ID] || null;

  let workerState = 'closed';
  if (workerTabId && await worker.isAlive(workerTabId)) {
    workerState = 'ready';
  } else if (lastResult && (lastResult.status === STATUS.SIGNIN_REQUIRED || lastResult.status === STATUS.TERMS_REQUIRED)) {
    workerState = lastResult.status;
  }

  return {
    settings,
    queueLength: runtimeStatus.queueLength || storedStatus.queueLength || 0,
    activeCheckId: runtimeStatus.activeCheckId || storedStatus.activeCheckId || null,
    lastResult,
    workerTabId,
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
    runner.accept(message.request, sender)
      .then(sendResponse)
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
    worker.ensureWorkerTab()
      .then(async ({ tabId, blocking }) => {
        await worker.focus(tabId);
        sendResponse({ ok: true, tabId, blocking: blocking || null });
      })
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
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
