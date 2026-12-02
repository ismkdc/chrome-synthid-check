const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, flush } = require('./helpers/runner-harness.js');
const { LIMITS } = require('../src/shared/constants.js');

const req = (over = {}) => ({ url: 'https://x.test/a.png', imageKey: 'a', pageUrl: 'https://x.test/', origin: 'hover', ...over });
const sender = { tab: { id: 5 }, frameId: 0 };

test('result timeout produces an error and clears the queue', async () => {
  const h = createHarness({ resultTimeoutMs: 1_000, heartbeatTimeoutMs: 5_000 });
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(1_001);
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'timeout');
  assert.equal(h.queue.active, null);
});

test('missing heartbeat produces a heartbeat timeout', async () => {
  const h = createHarness();
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(LIMITS.HEARTBEAT_TIMEOUT_MS + 1);
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'timeout');
  assert.equal(sent[3].result.errorCode, 'heartbeat_timeout');
});

test('progress resets the heartbeat watchdog', async () => {
  const h = createHarness();
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(10_000);
  await h.runner.handleWorkerMessage({ type: 'CHECK_PROGRESS', checkId: r.checkId });
  h.tick(10_000);
  assert.equal(h.calls.some(c => c[0] === 'send'), false);
});

test('sign-in blocking focuses the worker, clears pending and does not auto-resume', async () => {
  const h = createHarness({ ensureWorkerTab: async () => ({ tabId: 77, blocking: 'signin_required' }) });
  const r1 = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await h.runner.accept(req({ imageKey: '2', url: 'https://x.test/2.png' }), sender);
  await flush();
  assert.ok(h.calls.some(c => c[0] === 'focus' && c[1] === 77));
  assert.equal(h.queue.pendingCount, 0);
  assert.equal(h.queue.active, null);
  const sent = h.calls.filter(c => c[0] === 'send');
  assert.equal(sent.find(c => c[3].checkId === r1.checkId)[3].result.status, 'signin_required');
  assert.equal(h.calls.some(c => c[0] === 'run'), false);
});

test('fetch failure produces an error and advances the queue', async () => {
  const h = createHarness({ fetchImage: async () => { const e = new Error('no'); e.code = 'not_image'; throw e; } });
  const r = await h.runner.accept(req(), sender);
  await flush();
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'error');
  assert.equal(sent[3].result.errorCode, 'not_image');
});

test('source close cancels pending and finishes active without sending', async () => {
  const h = createHarness({ fetchImage: () => new Promise(() => {}) });
  await h.runner.accept(req(), sender);
  await flush();
  await h.runner.cancelForSource(5, 0);
  assert.equal(h.queue.active, null);
  assert.equal(h.queue.pendingCount, 0);
});

test('late result with unknown checkId is ignored', async () => {
  const h = createHarness();
  await h.runner.accept(req(), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: 'nope', result: { status: 'detected' } });
  assert.ok(h.queue.active);
});

test('a blocked check keeps the worker open for the user', async () => {
  const h = createHarness({
    ensureWorkerTab: async () => ({ tabId: 77, blocking: 'signin_required' }),
    releaseWorker: async (tabId) => h.calls.push(['release', tabId])
  });
  await h.runner.accept(req(), sender);
  await flush();
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  assert.ok(h.calls.some(c => c[0] === 'focus' && c[1] === 77));
  assert.equal(h.calls.some(c => c[0] === 'release'), false);
});
