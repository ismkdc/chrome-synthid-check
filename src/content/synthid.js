if (!globalThis.__synthidAiCheckInjected) {
  globalThis.__synthidAiCheckInjected = true;

  const tools = globalThis.SynthIDCheck;
  const {
    MESSAGE,
    LIMITS,
    parseSiteText,
    base64ToBytes,
    findFileInput,
    findUploadPanel,
    waitForSignedIn,
    hasSavedFirebaseSession,
    queryPageAuthState
  } = tools;

  const ACTIVE_KEY = 'synthidAiCheckActive';
  let running = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function pageText() {
    return document.body ? document.body.innerText : '';
  }

  // Diagnostics: the background keeps these in storage.session because this
  // window (and its console) is closed as soon as the queue drains.
  function debug(event, data) {
    send({
      type: MESSAGE.DEBUG_LOG,
      event,
      data: Object.assign({ path: location.pathname, visibility: document.visibilityState }, data)
    });
  }

  function send(message) {
    try {
      return chrome.runtime.sendMessage(message).catch(() => {});
    } catch (_) {
      return Promise.resolve();
    }
  }

  function blockingStatus() {
    const parsed = parseSiteText(document.body ? document.body.innerText : '');
    return parsed.status === 'signin_required' || parsed.status === 'terms_required'
      ? parsed.status
      : null;
  }

  function isDetecting() {
    return location.pathname.includes('-detection') || /detecting\.\.\./i.test(document.body ? document.body.innerText : '');
  }

  async function waitFor(predicate, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        if (predicate()) return true;
      } catch (_) { /* ignore */ }
      await sleep(250);
    }
    return false;
  }

  function clearActive() {
    try { sessionStorage.removeItem(ACTIVE_KEY); } catch (_) { /* ignore */ }
  }

  function storeActive(checkId, startedAt) {
    try {
      sessionStorage.setItem(ACTIVE_KEY, JSON.stringify({ checkId, startedAt }));
    } catch (_) { /* ignore */ }
  }

  function sendResult(checkId, result, startedAt) {
    const unusual = !['detected', 'not_detected', 'unsure', 'low_resolution', 'not_enough_detail', 'low_quality'].includes(result.status);
    debug('result', {
      status: result.status,
      errorCode: result.errorCode || null,
      confidence: result.confidence || null,
      text: unusual ? pageText().replace(/\s+/g, ' ').trim() : null
    });
    send({
      type: MESSAGE.CHECK_RESULT,
      checkId,
      result: Object.assign({}, result, {
        durationMs: Math.max(0, Date.now() - (startedAt || Date.now()))
      })
    });
  }

  function startHeartbeat(checkId) {
    return setInterval(() => {
      send({ type: MESSAGE.CHECK_PROGRESS, checkId });
    }, LIMITS.HEARTBEAT_MS);
  }

  function dispatchDrop(panel, dataTransfer) {
    for (const type of ['dragover', 'dragenter', 'drop']) {
      let event;
      try {
        event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
      } catch (_) {
        event = new Event(type, { bubbles: true, cancelable: true });
        try {
          Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
        } catch (_) { /* ignore */ }
      }
      panel.dispatchEvent(event);
    }
  }

  async function pollResult(checkId, startedAt) {
    const deadline = startedAt + LIMITS.RESULT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const parsed = parseSiteText(document.body ? document.body.innerText : '');
      if (parsed.status) {
        sendResult(checkId, parsed, startedAt);
        clearActive();
        return;
      }
      await sleep(LIMITS.RESULT_POLL_MS);
    }
    sendResult(checkId, { status: 'timeout' }, startedAt);
    clearActive();
  }

  async function runCheck(payload) {
    if (running) return;
    running = true;
    const startedAt = Date.now();
    const heartbeat = startHeartbeat(payload.checkId);

    try {
      if (location.pathname !== '/') {
        sendResult(payload.checkId, { status: 'error', errorCode: 'not_home' }, startedAt);
        return;
      }

      const blocking = blockingStatus();
      if (blocking) {
        sendResult(payload.checkId, { status: blocking }, startedAt);
        return;
      }

      if (!(await waitFor(() => Boolean(findFileInput()), 15_000))) {
        sendResult(payload.checkId, { status: 'error', errorCode: 'file_input_missing' }, startedAt);
        return;
      }

      // Do not upload before the site has restored the Firebase session, or
      // it answers with its sign-in dialog even for a signed-in user.
      debug('run_start', { hasInput: Boolean(findFileInput()) });
      const auth = await waitForSignedIn({
        hasSavedSession: async () => {
          const saved = await hasSavedFirebaseSession();
          debug('saved_session', { saved: saved === null ? 'unknown' : saved });
          return saved;
        },
        queryAuthState: async () => {
          const state = await queryPageAuthState(window, LIMITS.AUTH_READY_TIMEOUT_MS);
          debug('firebase_auth', { state });
          return state;
        },
        sleep
      });
      debug('auth', { result: auth });
      if (auth === 'signed_out') {
        sendResult(payload.checkId, { status: 'signin_required' }, startedAt);
        return;
      }

      const input = findFileInput();
      if (!input) {
        sendResult(payload.checkId, { status: 'error', errorCode: 'file_input_missing' }, startedAt);
        return;
      }

      const bytes = base64ToBytes(payload.base64);
      const file = new File([bytes], payload.filename, { type: payload.mime });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);

      storeActive(payload.checkId, startedAt);

      try {
        debug('upload_set', { mime: payload.mime });
        input.files = dataTransfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (error) {
        sendResult(payload.checkId, { status: 'error', errorCode: 'upload_failed', message: String(error) }, startedAt);
        clearActive();
        return;
      }

      const started = await waitFor(() => {
        const parsed = parseSiteText(document.body ? document.body.innerText : '');
        return Boolean(parsed.status) || isDetecting();
      }, LIMITS.UPLOAD_TRIGGER_TIMEOUT_MS);

      debug('upload_wait', { started: Boolean(started), detecting: isDetecting() });
      if (!started) {
        const panel = findUploadPanel(input);
        if (panel) dispatchDrop(panel, dataTransfer);
        await waitFor(() => {
          const parsed = parseSiteText(document.body ? document.body.innerText : '');
          return Boolean(parsed.status) || isDetecting();
        }, 5_000);
      }

      const parsedNow = parseSiteText(document.body ? document.body.innerText : '');
      if (parsedNow.status) {
        sendResult(payload.checkId, parsedNow, startedAt);
        clearActive();
        return;
      }

      if (!isDetecting()) {
        sendResult(payload.checkId, { status: 'error', errorCode: 'upload_not_started' }, startedAt);
        clearActive();
        return;
      }

      await pollResult(payload.checkId, startedAt);
    } catch (error) {
      sendResult(payload.checkId, { status: 'error', errorCode: 'exception', message: String(error) }, startedAt);
      clearActive();
    } finally {
      clearInterval(heartbeat);
      running = false;
    }
  }

  function resumeIfNeeded() {
    let active = null;
    try {
      active = JSON.parse(sessionStorage.getItem(ACTIVE_KEY) || 'null');
    } catch (_) {
      active = null;
    }
    if (!active || !active.checkId) return;
    if (!location.pathname.includes('-detection')) {
      clearActive();
      return;
    }

    running = true;
    const heartbeat = startHeartbeat(active.checkId);
    pollResult(active.checkId, active.startedAt || Date.now()).catch(() => {}).finally(() => {
      clearInterval(heartbeat);
      running = false;
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === MESSAGE.WORKER_PING) {
      debug('ping', { hasInput: Boolean(findFileInput()), blocking: blockingStatus() });
      sendResponse({
        ok: true,
        url: location.href,
        path: location.pathname,
        hasInput: Boolean(findFileInput()),
        blocking: blockingStatus()
      });
      return false;
    }

    if (message.type === MESSAGE.RUN_CHECK) {
      const payload = message.payload || {};
      if (running) {
        sendResponse({ started: false, error: 'busy' });
        return false;
      }
      if (location.pathname !== '/') {
        sendResponse({ started: false, error: 'not_home' });
        return false;
      }

      const blocking = blockingStatus();
      if (blocking) {
        sendResponse({ started: true });
        sendResult(payload.checkId, { status: blocking }, Date.now());
        return false;
      }

      sendResponse({ started: true });
      runCheck(payload);
      return false;
    }

    return false;
  });

  window.addEventListener('synthid-ai-check:signed-in', () => {
    debug('signed_in_on_page', {});
    send({ type: MESSAGE.WORKER_SIGNED_IN });
  });

  debug('page_loaded', {});
  resumeIfNeeded();
}
