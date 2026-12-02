if (!globalThis.__synthidStubInjected) {
  globalThis.__synthidStubInjected = true;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === 'WORKER_PING') {
      sendResponse({
        ok: true,
        url: location.href,
        path: location.pathname,
        hasInput: Boolean(document.querySelector('input[type=file]')),
        blocking: null
      });
      return false;
    }

    if (message.type === 'RUN_CHECK') {
      const checkId = message.payload && message.payload.checkId;
      sendResponse({ started: true });
      setTimeout(() => {
        chrome.runtime.sendMessage({
          type: 'CHECK_RESULT',
          checkId,
          result: { status: 'error', errorCode: 'worker_stub' }
        }).catch(() => {});
      }, 500);
      return false;
    }

    return false;
  });
}
