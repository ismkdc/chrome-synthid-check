(function (root) {
  'use strict';

  // synthid.com signs in with Firebase Auth. A freshly loaded page starts as
  // signed out and only restores the saved session a moment later. Uploading
  // in that gap makes the site open its "Please sign in before detection"
  // dialog, so the worker waits for Firebase to finish restoring first.
  // (The page has no visible signed-out marker to watch: its "Sign in" button
  // lives inside the closed ⋮ menu.)

  const FIREBASE_DB = 'firebaseLocalStorageDb';
  const FIREBASE_STORE = 'firebaseLocalStorage';

  function isFirebaseUserKey(key) {
    return typeof key === 'string' && key.startsWith('firebase:authUser:');
  }

  // Resolves to 'signed_in', 'signed_out' or 'unknown'.
  // queryAuthState asks the page's own Firebase Auth (see synthid-main.js) and
  // resolves once Firebase has finished restoring the saved session:
  // 'signed_in', 'signed_out' or 'unavailable'.
  async function waitForSignedIn({ hasSavedSession, queryAuthState, sleep, settleMs = 300, fallbackWaitMs = 3000 }) {
    let saved = null;
    try {
      saved = await hasSavedSession();
    } catch (_) {
      saved = null;
    }
    if (saved === false) return 'signed_out';

    let state = 'unavailable';
    try {
      state = await queryAuthState();
    } catch (_) {
      state = 'unavailable';
    }

    if (state === 'signed_in') {
      // The app's own auth listener runs before ours; give its state a moment
      // to reach the upload handler.
      await sleep(settleMs);
      return 'signed_in';
    }
    if (state === 'signed_out') return 'signed_out';

    if (saved === true) {
      await sleep(fallbackWaitMs);
      return 'signed_in';
    }
    return 'unknown';
  }

  function hasSavedSessionInLocalStorage() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        if (isFirebaseUserKey(localStorage.key(i))) return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  // Reads Firebase's saved session without creating its database: opening a
  // database that does not exist yet would create an empty one.
  async function hasSavedFirebaseSession() {
    if (hasSavedSessionInLocalStorage()) return true;
    if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return null;

    const databases = await indexedDB.databases();
    if (!databases.some((db) => db && db.name === FIREBASE_DB)) return false;

    return new Promise((resolve) => {
      const request = indexedDB.open(FIREBASE_DB);
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          if (!db.objectStoreNames.contains(FIREBASE_STORE)) {
            db.close();
            resolve(false);
            return;
          }
          const keys = db.transaction(FIREBASE_STORE, 'readonly').objectStore(FIREBASE_STORE).getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve(keys.result.some(isFirebaseUserKey));
          };
          keys.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch (_) {
          db.close();
          resolve(null);
        }
      };
    });
  }

  // Asks synthid-main.js (MAIN world, where the page's `firebase` global
  // lives) for the auth state. Content scripts cannot see page globals.
  function queryPageAuthState(win, timeoutMs) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      let timer = null;
      const onReply = (event) => {
        let detail = null;
        try { detail = JSON.parse(event.detail); } catch (_) { return; }
        if (!detail || detail.id !== id) return;
        win.removeEventListener('synthid-ai-check:auth-state', onReply);
        clearTimeout(timer);
        resolve(['signed_in', 'signed_out'].includes(detail.state) ? detail.state : 'unavailable');
      };
      win.addEventListener('synthid-ai-check:auth-state', onReply);
      timer = setTimeout(() => {
        win.removeEventListener('synthid-ai-check:auth-state', onReply);
        resolve('unavailable');
      }, timeoutMs);
      win.dispatchEvent(new CustomEvent('synthid-ai-check:auth-query', { detail: id }));
    });
  }

  const api = { waitForSignedIn, isFirebaseUserKey, hasSavedFirebaseSession, queryPageAuthState };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
