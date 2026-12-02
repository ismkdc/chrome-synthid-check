const test = require('node:test');
const assert = require('node:assert/strict');
const { waitForSignedIn, isFirebaseUserKey } = require('../src/content/synthid-auth.js');

function deps(overrides) {
  let t = 0;
  const sleeps = [];
  return {
    sleeps,
    now: () => t,
    sleep: async (ms) => { sleeps.push(ms); t += ms; },
    settleMs: 300,
    fallbackWaitMs: 3000,
    ...overrides
  };
}

test('no saved Firebase session means signed out right away', async () => {
  let asked = false;
  const d = deps({
    hasSavedSession: async () => false,
    queryAuthState: async () => { asked = true; return 'signed_in'; }
  });
  assert.equal(await waitForSignedIn(d), 'signed_out');
  assert.equal(asked, false);
});

test('waits for the page\'s Firebase auth to report the restored user, then lets the app settle', async () => {
  const d = deps({
    hasSavedSession: async () => true,
    queryAuthState: async () => 'signed_in'
  });
  assert.equal(await waitForSignedIn(d), 'signed_in');
  assert.deepEqual(d.sleeps, [300]);
});

test('a saved but expired session is reported as signed out by Firebase', async () => {
  const d = deps({
    hasSavedSession: async () => true,
    queryAuthState: async () => 'signed_out'
  });
  assert.equal(await waitForSignedIn(d), 'signed_out');
});

test('when Firebase cannot be queried, a saved session falls back to a fixed wait', async () => {
  const d = deps({
    hasSavedSession: async () => true,
    queryAuthState: async () => 'unavailable'
  });
  assert.equal(await waitForSignedIn(d), 'signed_in');
  assert.deepEqual(d.sleeps, [3000]);
});

test('unknown storage and no Firebase answer stays unknown; errors count as unavailable', async () => {
  const d = deps({
    hasSavedSession: async () => { throw new Error('blocked'); },
    queryAuthState: async () => { throw new Error('boom'); }
  });
  assert.equal(await waitForSignedIn(d), 'unknown');

  const e = deps({
    hasSavedSession: async () => null,
    queryAuthState: async () => 'signed_in'
  });
  assert.equal(await waitForSignedIn(e), 'signed_in');
});

test('recognises Firebase auth user keys', () => {
  assert.equal(isFirebaseUserKey('firebase:authUser:AIzaSyX:[DEFAULT]'), true);
  assert.equal(isFirebaseUserKey('firebase:redirectUser:AIzaSyX:[DEFAULT]'), false);
  assert.equal(isFirebaseUserKey(null), false);
});
