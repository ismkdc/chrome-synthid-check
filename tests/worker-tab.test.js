const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkerAdapter } = require('../src/background/worker-tab.js');
const { WORKER_URL } = require('../src/shared/constants.js');

function makeHarness({ storedId = null, tabUrl = WORKER_URL, pingFails = 0 } = {}) {
  const calls = [];
  const store = new Map();
  if (storedId) store.set('synthidWorkerTabId', storedId);
  let timerId = 0;
  const timers = new Map();
  let clock = 0;
  let tab = storedId ? { id: storedId, url: tabUrl, status: 'complete', windowId: 1 } : null;
  let pings = 0;
  const windowTabs = new Map([[1, storedId ? [storedId] : []]]);
  const chromeApi = {
    tabs: {
      async get(id) {
        if (!tab || tab.id !== id) throw new Error('no tab');
        return { ...tab };
      },
      async create(opts) {
        calls.push(['create', opts]);
        tab = { id: 9, url: opts.url, status: 'complete', windowId: 1 };
        return { ...tab };
      },
      async update(id, opts) {
        calls.push(['update', id, opts]);
        if (opts.url) tab = { ...tab, url: opts.url, status: 'complete' };
        return { ...tab };
      },
      async remove(id) {
        calls.push(['removeTab', id]);
        if (tab && tab.id === id) tab = null;
      },
      async query(q) {
        return (windowTabs.get(q.windowId) || []).map((id) => ({ id, windowId: q.windowId }));
      },
      async sendMessage(id, msg) {
        calls.push(['send', id, msg.type]);
        if (msg.type === 'WORKER_PING') {
          pings++;
          if (pings <= pingFails) throw new Error('no receiver');
          return { ok: true, blocking: null };
        }
        return { started: true };
      }
    },
    scripting: {
      async executeScript(opts) { calls.push(['inject', opts.target.tabId]); return []; }
    },
    windows: {
      async create(opts) {
        calls.push(['createWindow', opts]);
        tab = { id: 9, url: opts.url, status: 'complete', windowId: 2 };
        windowTabs.set(2, [9]);
        return { id: 2, tabs: [{ ...tab }] };
      },
      async update(id, opts) { calls.push(['window', id, opts.focused, opts.state]); },
      async remove(id) {
        calls.push(['removeWindow', id]);
        if (tab && tab.windowId === id) tab = null;
        windowTabs.delete(id);
      }
    }
  };
  const storage = {
    async get(keys) {
      const out = {};
      for (const key of [].concat(keys)) if (store.has(key)) out[key] = store.get(key);
      return out;
    },
    async set(obj) { for (const [k, v] of Object.entries(obj)) store.set(k, v); }
  };
  const adapter = createWorkerAdapter({
    chromeApi,
    storage,
    setTimer: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    logger: { warn() {}, debug() {} }
  });
  return {
    adapter,
    calls,
    store,
    chromeApi,
    tick(ms) {
      clock += ms;
      for (let i = 0; i < 100; i++) {
        for (const [id, t] of [...timers]) {
          if (t.at <= clock) { timers.delete(id); t.fn(); }
        }
        if (tab && tab.status === 'loading') tab.status = 'complete';
      }
    },
    setTab(t) { tab = t; },
    setWindowTabs(id, ids) { windowTabs.set(id, ids); }
  };
}

test('creates the worker in a minimized, unfocused window and pings it', async () => {
  const h = makeHarness();
  const res = await h.adapter.ensureWorkerTab();
  assert.equal(res.tabId, 9);
  assert.equal(h.store.get('synthidWorkerTabId'), 9);
  assert.equal(h.store.get('synthidWorkerWindowId'), 2);
  const created = h.calls.find(c => c[0] === 'createWindow');
  assert.ok(created);
  assert.equal(created[1].url, WORKER_URL);
  assert.equal(created[1].state, 'minimized');
  assert.equal(created[1].focused, false);
  assert.equal(h.calls.some(c => c[0] === 'create'), false);
  assert.ok(h.calls.some(c => c[0] === 'send' && c[2] === 'WORKER_PING'));
});

test('release closes the window it created and forgets the worker', async () => {
  const h = makeHarness();
  await h.adapter.ensureWorkerTab();
  await h.adapter.release();
  assert.ok(h.calls.some(c => c[0] === 'removeWindow' && c[1] === 2));
  assert.equal(h.store.get('synthidWorkerTabId'), null);
  assert.equal(h.store.get('synthidWorkerWindowId'), null);
});

test('release only closes the worker tab when its window holds other tabs', async () => {
  const h = makeHarness();
  await h.adapter.ensureWorkerTab();
  h.setWindowTabs(2, [9, 10]);
  await h.adapter.release();
  assert.equal(h.calls.some(c => c[0] === 'removeWindow'), false);
  assert.ok(h.calls.some(c => c[0] === 'removeTab' && c[1] === 9));
});

test('release never closes a window the extension did not create', async () => {
  const h = makeHarness({ storedId: 9 });
  await h.adapter.release();
  assert.equal(h.calls.some(c => c[0] === 'removeWindow'), false);
  assert.ok(h.calls.some(c => c[0] === 'removeTab' && c[1] === 9));
});

test('release keeps a worker that was shown to the user', async () => {
  const h = makeHarness();
  const { tabId } = await h.adapter.ensureWorkerTab();
  await h.adapter.focus(tabId);
  assert.ok(h.calls.some(c => c[0] === 'window' && c[1] === 2 && c[2] === true && c[3] === 'normal'));
  await h.adapter.release();
  assert.equal(h.calls.some(c => c[0] === 'removeWindow' || c[0] === 'removeTab'), false);
  assert.equal(h.store.get('synthidWorkerTabId'), 9);
});

test('release tolerates a worker the user already closed', async () => {
  const h = makeHarness();
  await h.adapter.ensureWorkerTab();
  h.setTab(null);
  await h.adapter.release();
  assert.equal(h.store.get('synthidWorkerTabId'), null);
});

test('a new worker after release is minimized again even if the old one was shown', async () => {
  const h = makeHarness();
  const { tabId } = await h.adapter.ensureWorkerTab();
  await h.adapter.focus(tabId);
  h.setTab(null);
  await h.adapter.ensureWorkerTab();
  await h.adapter.release();
  assert.ok(h.calls.some(c => c[0] === 'removeWindow' && c[1] === 2));
});

test('reuses an existing worker tab', async () => {
  const h = makeHarness({ storedId: 9 });
  assert.equal((await h.adapter.ensureWorkerTab()).tabId, 9);
  assert.equal(h.calls.some(c => c[0] === 'create'), false);
});

test('injects the content script when ping fails', async () => {
  const h = makeHarness({ storedId: 9, pingFails: 1 });
  await h.adapter.ensureWorkerTab();
  assert.ok(h.calls.some(c => c[0] === 'inject'));
});

test('focus and reset use the expected chrome calls', async () => {
  const h = makeHarness({ storedId: 9 });
  await h.adapter.resetToHome(9);
  assert.ok(h.calls.some(c => c[0] === 'update' && c[2].url === WORKER_URL));
  await h.adapter.focus(9);
  assert.ok(h.calls.some(c => c[0] === 'window' && c[2] === true));
  assert.equal(h.store.get('synthidWorkerShown'), true);
});

test('sendRunCheck returns a started worker response', async () => {
  const h = makeHarness({ storedId: 9 });
  const response = await h.adapter.sendRunCheck(9, { checkId: 'c1' });
  assert.equal(response.started, true);
});

test('sendRunCheck rejects a worker that did not start', async () => {
  const h = makeHarness({ storedId: 9 });
  h.chromeApi.tabs.sendMessage = async () => ({ started: false, error: 'busy' });
  await assert.rejects(h.adapter.sendRunCheck(9, { checkId: 'c1' }), /did not start/);
});

test('signing in on a shown worker closes it when idle', async () => {
  const h = makeHarness();
  const { tabId } = await h.adapter.ensureWorkerTab();
  await h.adapter.focus(tabId);
  assert.equal(await h.adapter.hideAfterSignIn(tabId, { busy: false }), 'closed');
  assert.ok(h.calls.some(c => c[0] === 'removeWindow' && c[1] === 2));
  assert.equal(h.store.get('synthidWorkerTabId'), null);
});

test('signing in during a check minimizes the worker instead of closing it', async () => {
  const h = makeHarness();
  const { tabId } = await h.adapter.ensureWorkerTab();
  await h.adapter.focus(tabId);
  assert.equal(await h.adapter.hideAfterSignIn(tabId, { busy: true }), 'minimized');
  assert.ok(h.calls.some(c => c[0] === 'window' && c[1] === 2 && c[3] === 'minimized'));
  assert.equal(h.calls.some(c => c[0] === 'removeWindow'), false);
  assert.equal(h.store.get('synthidWorkerShown'), false);
});

test('sign-in on a synthid.com tab that is not the worker is ignored', async () => {
  const h = makeHarness();
  await h.adapter.ensureWorkerTab();
  assert.equal(await h.adapter.hideAfterSignIn(123, { busy: false }), 'ignored');
  assert.equal(h.calls.some(c => c[0] === 'removeWindow' || c[0] === 'removeTab'), false);
});
