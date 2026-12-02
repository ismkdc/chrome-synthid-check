const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { queryPageAuthState } = require('../src/content/synthid-auth.js');

const source = fs.readFileSync(path.join(__dirname, '../src/content/synthid-main.js'), 'utf8');

// A page with the site's Firebase compat global. The app appears lazily and
// restores the saved user after `restoreMs`, like the real site.
function makePage({ user, restoreMs = 50, appAfterMs = 20 }) {
  const win = new EventTarget();
  const listeners = [];
  let restored = false;
  let currentUser = null;
  const auth = {
    onAuthStateChanged(cb) {
      listeners.push(cb);
      if (restored) setTimeout(() => cb(currentUser), 0);
      return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); };
    }
  };
  const firebase = { apps: [] };
  setTimeout(() => { firebase.apps.push({ auth: () => auth }); }, appAfterMs);
  setTimeout(() => {
    restored = true;
    currentUser = user;
    for (const cb of [...listeners]) cb(currentUser);
  }, restoreMs);
  win.firebase = firebase;
  const context = vm.createContext({ window: win, CustomEvent, setTimeout, clearTimeout, Date, Promise, JSON });
  vm.runInContext(source, context);
  return {
    win,
    signIn(u) { currentUser = u; for (const cb of [...listeners]) cb(currentUser); }
  };
}

test('answers signed_in only after Firebase has restored the saved user', async () => {
  const page = makePage({ user: { uid: 'u1' }, restoreMs: 80 });
  const started = Date.now();
  assert.equal(await queryPageAuthState(page.win, 2000), 'signed_in');
  assert.ok(Date.now() - started >= 70);
});

test('answers signed_out when no user is restored', async () => {
  const page = makePage({ user: null });
  assert.equal(await queryPageAuthState(page.win, 2000), 'signed_out');
});

test('answers unavailable (via timeout) when the page has no Firebase', async () => {
  const win = new EventTarget();
  const context = vm.createContext({ window: win, CustomEvent, setTimeout, clearTimeout, Date, Promise, JSON });
  vm.runInContext(source, context);
  assert.equal(await queryPageAuthState(win, 150), 'unavailable');
});

test('announces a sign-in that happens on the page', async () => {
  const page = makePage({ user: null, restoreMs: 30 });
  let announced = 0;
  page.win.addEventListener('synthid-ai-check:signed-in', () => { announced++; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(announced, 0);
  page.signIn({ uid: 'u1' });
  assert.equal(announced, 1);
});
