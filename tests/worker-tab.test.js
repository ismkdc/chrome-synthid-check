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
    windows: { async update(id, opts) { calls.push(['window', id, opts.focused]); } }
  };
  const storage = {
    async get(key) { return store.has(key) ? { [key]: store.get(key) } : {}; },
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
    setTab(t) { tab = t; }
  };
}

test('creates, stores and pings a new worker tab', async () => {
  const h = makeHarness();
  const res = await h.adapter.ensureWorkerTab();
  assert.equal(res.tabId, 9);
  assert.equal(h.store.get('synthidWorkerTabId'), 9);
  assert.ok(h.calls.some(c => c[0] === 'create'));
  assert.ok(h.calls.some(c => c[0] === 'send' && c[2] === 'WORKER_PING'));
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
