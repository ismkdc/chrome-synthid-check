// Runs in the page's MAIN world on synthid.com so it can reach the site's
// Firebase Auth (the `firebase` compat global). Answers one question for the
// extension's content script: has Firebase finished restoring the session,
// and is a user signed in? Reads nothing else and changes nothing.
(function () {
  'use strict';

  if (window.__synthidAiCheckMain) return;
  window.__synthidAiCheckMain = true;

  const WAIT_FOR_FIREBASE_MS = 10_000;

  function reply(id, state) {
    window.dispatchEvent(new CustomEvent('synthid-ai-check:auth-state', {
      detail: JSON.stringify({ id, state })
    }));
  }

  function getAuth() {
    // The site creates its app lazily (firebase.apps[0]); never initialise
    // one ourselves.
    const fb = window.firebase;
    const app = fb && Array.isArray(fb.apps) ? fb.apps[0] : null;
    if (!app || typeof app.auth !== 'function') return null;
    try {
      return app.auth();
    } catch (_) {
      return null;
    }
  }

  async function waitForAuth() {
    const start = Date.now();
    for (;;) {
      const auth = getAuth();
      if (auth) return auth;
      if (Date.now() - start > WAIT_FOR_FIREBASE_MS) return null;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  // Tell the content script when the user signs in on this page, so the
  // extension can hide the worker window it brought up for signing in.
  (async () => {
    const auth = await waitForAuth();
    if (!auth) return;
    let signedIn = null;
    auth.onAuthStateChanged((user) => {
      const now = Boolean(user);
      if (signedIn === false && now) {
        window.dispatchEvent(new CustomEvent('synthid-ai-check:signed-in'));
      }
      signedIn = now;
    });
  })();

  window.addEventListener('synthid-ai-check:auth-query', async (event) => {
    const id = typeof event.detail === 'string' ? event.detail : null;
    if (!id) return;
    try {
      const auth = await waitForAuth();
      if (!auth) {
        reply(id, 'unavailable');
        return;
      }
      // onAuthStateChanged fires once the saved session has been restored
      // (or found missing), which is exactly the moment the app trusts too.
      const user = await new Promise((resolve, reject) => {
        const unsubscribe = auth.onAuthStateChanged((u) => {
          unsubscribe();
          resolve(u);
        }, reject);
      });
      reply(id, user ? 'signed_in' : 'signed_out');
    } catch (_) {
      reply(id, 'unavailable');
    }
  });
})();
