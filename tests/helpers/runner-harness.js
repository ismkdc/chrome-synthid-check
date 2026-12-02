const { CheckQueue } = require('../../src/background/queue.js');
const { createRunner } = require('../../src/background/runner.js');
const { LIMITS } = require('../../src/shared/constants.js');

function createHarness(overrides = {}) {
  const calls = [];
  const timers = new Map();
  let timerId = 0;
  let clock = 1000;
  let seq = 0;
  const queue = new CheckQueue({ maxPending: 3, ttlMs: LIMITS.QUEUE_TTL_MS, now: () => clock });
  const deps = {
    queue,
    fetchImage: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png', ext: 'png', filename: 'x.png' }),
    ensureWorkerTab: async () => ({ tabId: 77, blocking: null }),
    resetWorkerTab: async (tabId) => calls.push(['reset', tabId]),
    sendRunCheck: async (tabId, payload) => calls.push(['run', tabId, payload]),
    focusWorkerTab: async (tabId) => calls.push(['focus', tabId]),
    sendToTab: async (tabId, frameId, msg) => calls.push(['send', tabId, frameId, msg]),
    isTabAlive: async () => true,
    updateStatus: (s) => calls.push(['status', s.lastResult ? s.lastResult.status : null]),
    toBase64: () => 'AQID',
    now: () => clock,
    setTimer: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    uuid: () => `check-${++seq}`,
    logger: { warn() {}, debug() {} },
    resultTimeoutMs: LIMITS.RESULT_TIMEOUT_MS,
    heartbeatTimeoutMs: LIMITS.HEARTBEAT_TIMEOUT_MS,
    minGapMs: LIMITS.MIN_GAP_MS,
    ...overrides
  };
  const runner = createRunner(deps);
  return {
    runner,
    deps,
    calls,
    queue,
    timers,
    tick(ms) {
      clock += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= clock) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    setClock(v) { clock = v; },
    getClock() { return clock; }
  };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
};

module.exports = { createHarness, flush };
