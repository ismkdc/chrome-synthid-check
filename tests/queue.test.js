const test = require('node:test');
const assert = require('node:assert/strict');
const { CheckQueue } = require('../src/background/queue.js');

const item = (n, at = 0) => ({ checkId: `c${n}`, key: `k${n}`, tabId: 1, frameId: 0, createdAt: at });

test('enqueue accepts up to maxPending and rejects the next', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  assert.equal(q.enqueue(item(1)).accepted, true);
  assert.equal(q.enqueue(item(2)).accepted, true);
  assert.equal(q.enqueue(item(3)).accepted, true);
  assert.equal(q.enqueue(item(4)).accepted, false);
  assert.equal(q.enqueue(item(4)).reason, 'full');
  assert.equal(q.pendingCount, 3);
});

test('active and pending duplicates are returned, not re-queued', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  q.enqueue(item(1));
  const first = q.startNext().item;
  assert.equal(first.checkId, 'c1');
  assert.equal(q.enqueue(item(1)).duplicate, true);
  assert.equal(q.enqueue(item(1)).item.checkId, 'c1');
  q.enqueue(item(2));
  assert.equal(q.findByKey('k2').state, 'pending');
});

test('startNext returns FIFO and skips expired items', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 100, now: () => 1000 });
  q.enqueue(item(1, 800));
  q.enqueue(item(2, 950));
  const { item: next, expired } = q.startNext(1000);
  assert.equal(next.checkId, 'c2');
  assert.deepEqual(expired.map(i => i.checkId), ['c1']);
});

test('completeActive and clearPending return removed items', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  q.enqueue(item(1));
  q.enqueue(item(2));
  const active = q.startNext().item;
  assert.equal(q.completeActive().checkId, active.checkId);
  assert.deepEqual(q.clearPending().map(i => i.checkId), ['c2']);
  assert.equal(q.pendingCount, 0);
});
