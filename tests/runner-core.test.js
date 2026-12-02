const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, flush } = require('./helpers/runner-harness.js');
const { LIMITS } = require('../src/shared/constants.js');

const req = (over = {}) => ({ url: 'https://x.test/a.png', imageKey: 'a', pageUrl: 'https://x.test/', origin: 'hover', ...over });
const sender = { tab: { id: 5 }, frameId: 0 };

test('accept queues, fetches, ensures worker and sends RUN_CHECK', async () => {
  const h = createHarness();
  const res = await h.runner.accept(req(), sender);
  assert.equal(res.accepted, true);
  await flush();
  const run = h.calls.find(c => c[0] === 'run');
  assert.equal(run[0], 'run');
  assert.equal(run[1], 77);
  assert.equal(run[2].checkId, res.checkId);
  assert.equal(run[2].base64, 'AQID');
  assert.equal(run[2].mime, 'image/png');
});

test('queue full is rejected after one active and three pending checks', async () => {
  const h = createHarness({ fetchImage: () => new Promise(() => {}) });
  await h.runner.accept(req({ url: 'https://x.test/1.png', imageKey: '1' }), sender);
  await flush();
  for (let i = 2; i <= 5; i++) {
    const r = await h.runner.accept(req({ url: `https://x.test/${i}.png`, imageKey: `${i}` }), sender);
    if (i === 5) assert.equal(r.accepted, false);
    else assert.equal(r.accepted, true);
  }
});

test('duplicate image in the same frame returns the existing checkId', async () => {
  const h = createHarness();
  const a = await h.runner.accept(req(), sender);
  await flush();
  const b = await h.runner.accept(req(), sender);
  assert.equal(b.accepted, true);
  assert.equal(b.duplicate, true);
  assert.equal(b.checkId, a.checkId);
});

test('a result is routed to the source tab and the next check starts after the gap', async () => {
  const h = createHarness();
  const first = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await flush();
  const second = await h.runner.accept(req({ imageKey: '2', url: 'https://x.test/2.png' }), sender);
  await flush();
  assert.equal(h.calls.filter(c => c[0] === 'run').length, 1);

  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: first.checkId, result: { status: 'detected' } });
  const sent = h.calls.find(c => c[0] === 'send');
  assert.deepEqual(sent.slice(0, 3), ['send', 5, 0]);
  assert.equal(sent[3].result.status, 'detected');
  assert.equal(sent[3].checkId, first.checkId);
  assert.equal(h.queue.active, null);
  assert.equal(h.runner.getStatus().lastResult.status, 'detected');
  assert.equal(h.calls.filter(c => c[0] === 'run').length, 1);

  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  const runs = h.calls.filter(c => c[0] === 'run');
  assert.equal(runs.length, 2);
  assert.equal(runs[1][2].checkId, second.checkId);
});

test('progress updates status but does not finish', async () => {
  const h = createHarness();
  const first = await h.runner.accept(req(), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_PROGRESS', checkId: first.checkId });
  assert.ok(h.queue.active);
  assert.equal(h.calls.some(c => c[0] === 'send'), false);
});

test('a dead source tab is not uploaded', async () => {
  const h = createHarness({ isTabAlive: async () => false });
  await h.runner.accept(req(), sender);
  await flush();
  assert.equal(h.calls.some(c => c[0] === 'run'), false);
  assert.equal(h.queue.active, null);
});

test('the worker is released once the queue drains, not between back-to-back checks', async () => {
  const h = createHarness({ releaseWorker: async (tabId) => h.calls.push(['release', tabId]) });
  const first = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await flush();
  const second = await h.runner.accept(req({ imageKey: '2', url: 'https://x.test/2.png' }), sender);
  await flush();

  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: first.checkId, result: { status: 'detected' } });
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  assert.equal(h.calls.some(c => c[0] === 'release'), false);

  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: second.checkId, result: { status: 'not_detected' } });
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  assert.deepEqual(h.calls.filter(c => c[0] === 'release'), [['release', 77]]);
});

test('the worker is released after a failed check too', async () => {
  const h = createHarness({ releaseWorker: async (tabId) => h.calls.push(['release', tabId]) });
  await h.runner.accept(req(), sender);
  await flush();
  h.tick(LIMITS.HEARTBEAT_TIMEOUT_MS + 1);
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  assert.deepEqual(h.calls.filter(c => c[0] === 'release'), [['release', 77]]);
});

test('cancelAll releases the worker', async () => {
  const h = createHarness({ releaseWorker: async (tabId) => h.calls.push(['release', tabId]) });
  await h.runner.accept(req(), sender);
  await flush();
  await h.runner.cancelAll('test');
  await flush();
  assert.deepEqual(h.calls.filter(c => c[0] === 'release'), [['release', 77]]);
});

test('the worker is still released when the last queued check fails before reaching it', async () => {
  let n = 0;
  const h = createHarness({
    releaseWorker: async (tabId) => h.calls.push(['release', tabId]),
    fetchImage: async () => {
      n += 1;
      if (n === 2) { const e = new Error('x'); e.code = 'fetch_failed'; throw e; }
      return { bytes: new Uint8Array([1]), mime: 'image/png', ext: 'png', filename: 'x.png' };
    }
  });
  const first = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await flush();
  await h.runner.accept(req({ imageKey: '2', url: 'https://x.test/2.png' }), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: first.checkId, result: { status: 'detected' } });
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  h.tick(LIMITS.MIN_GAP_MS + 1);
  await flush();
  assert.deepEqual(h.calls.filter(c => c[0] === 'release'), [['release', 77]]);
});
