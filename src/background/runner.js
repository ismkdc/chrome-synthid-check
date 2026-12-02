(function (root) {
  'use strict';

  function createRunner(deps) {
    const {
      queue,
      fetchImage,
      ensureWorkerTab,
      resetWorkerTab,
      sendRunCheck,
      focusWorkerTab,
      sendToTab,
      isTabAlive,
      toBase64,
      now,
      setTimer,
      clearTimer,
      uuid,
      logger = { warn() {}, debug() {} }
    } = deps;

    const resultTimeoutMs = deps.resultTimeoutMs || 90_000;
    const minGapMs = deps.minGapMs || 1_000;

    let running = false;
    let current = null;
    let gapTimer = null;
    let resultTimer = null;
    let heartbeatTimer = null;
    let activeWorkerTabId = null;
    let lastResult = null;

    function emitStatus() {
      try {
        if (typeof deps.updateStatus === 'function') {
          deps.updateStatus({
            queueLength: queue.pendingCount,
            activeCheckId: current ? current.checkId : null,
            lastResult
          });
        }
      } catch (error) {
        logger.warn('status update failed', error);
      }
    }

    function sendResult(item, result) {
      const message = {
        type: 'CHECK_RESULT',
        checkId: item.checkId,
        result: Object.assign({}, result, { url: item.url, imageKey: item.imageKey })
      };
      try {
        const pending = sendToTab(item.tabId, item.frameId, message);
        if (pending && typeof pending.catch === 'function') {
          pending.catch((error) => logger.warn('send result failed', error));
        }
      } catch (error) {
        logger.warn('send result failed', error);
      }
    }

    function clearActiveTimers() {
      if (resultTimer !== null) {
        clearTimer(resultTimer);
        resultTimer = null;
      }
      if (heartbeatTimer !== null) {
        clearTimer(heartbeatTimer);
        heartbeatTimer = null;
      }
    }

    function schedulePump(ms) {
      if (gapTimer !== null) clearTimer(gapTimer);
      gapTimer = setTimer(() => {
        gapTimer = null;
        pump();
      }, ms);
    }

    function finish(item, result) {
      if (!current || current.checkId !== item.checkId) return;
      clearActiveTimers();
      sendResult(item, result);
      queue.completeActive();
      current = null;
      running = false;
      activeWorkerTabId = null;
      lastResult = Object.assign({}, result, { at: now() });
      emitStatus();
      schedulePump(minGapMs);
    }

    async function pump() {
      if (running || gapTimer !== null) return;

      const { item, expired } = queue.startNext(now());
      for (const entry of expired) {
        sendResult(entry, { status: 'timeout', reason: 'queue_expired', errorCode: 'queue_expired' });
      }
      if (!item) {
        emitStatus();
        return;
      }

      running = true;
      current = item;

      try {
        if (!(await isTabAlive(item.tabId))) {
          finish(item, { status: 'cancelled', reason: 'source_closed', errorCode: 'source_closed' });
          return;
        }

        let image;
        try {
          image = await fetchImage(item);
        } catch (error) {
          finish(item, { status: 'error', errorCode: error && error.code ? error.code : 'fetch_failed' });
          return;
        }

        let worker;
        try {
          worker = await ensureWorkerTab();
        } catch (error) {
          finish(item, { status: 'error', errorCode: 'worker_failed' });
          return;
        }

        if (worker.blocking) {
          activeWorkerTabId = worker.tabId;
          finish(item, { status: worker.blocking });
          return;
        }

        activeWorkerTabId = worker.tabId;
        try {
          await resetWorkerTab(worker.tabId);
        } catch (error) {
          finish(item, { status: 'error', errorCode: 'worker_failed' });
          return;
        }

        try {
          await sendRunCheck(worker.tabId, {
            checkId: item.checkId,
            base64: toBase64(image.bytes),
            mime: image.mime,
            filename: image.filename
          });
        } catch (error) {
          finish(item, { status: 'error', errorCode: 'send_failed' });
          return;
        }

        emitStatus();
      } catch (error) {
        logger.warn('pump failed', error);
        if (current) finish(current, { status: 'error', errorCode: 'unexpected' });
      }
    }

    async function accept(request, sender) {
      if (!request || typeof request !== 'object') {
        return { accepted: false, error: 'invalid_request' };
      }
      if (!sender || !sender.tab || !Number.isInteger(sender.tab.id)) {
        return { accepted: false, error: 'invalid_sender' };
      }

      let parsed;
      try {
        parsed = new URL(request.url, request.pageUrl);
      } catch (_) {
        return { accepted: false, error: 'invalid_url' };
      }
      if (!['http:', 'https:', 'data:'].includes(parsed.protocol)) {
        return { accepted: false, error: 'unsupported_scheme' };
      }

      const frameId = sender.frameId || 0;
      const checkId = uuid();
      const result = queue.enqueue({
        checkId,
        key: `${sender.tab.id}:${frameId}:${request.imageKey || request.url}`,
        imageKey: request.imageKey,
        tabId: sender.tab.id,
        frameId,
        url: request.url,
        pageUrl: request.pageUrl,
        origin: request.origin,
        createdAt: now()
      });

      if (!result.accepted) {
        return { accepted: false, error: 'queue_full' };
      }
      if (result.duplicate) {
        return { accepted: true, checkId: result.item.checkId, duplicate: true, position: 0 };
      }

      const started = pump();
      if (started && typeof started.catch === 'function') {
        started.catch((error) => logger.warn('pump rejected', error));
      }
      return { accepted: true, checkId, position: result.position };
    }

    async function handleWorkerMessage(message) {
      if (!message || !current || message.checkId !== current.checkId) return;
      if (message.type === 'CHECK_PROGRESS') {
        emitStatus();
        return;
      }
      if (message.type === 'CHECK_RESULT') {
        finish(current, message.result || { status: 'error' });
      }
    }

    function getStatus() {
      return {
        queueLength: queue.pendingCount,
        activeCheckId: current ? current.checkId : null,
        lastResult
      };
    }

    function getActiveWorkerTabId() {
      return activeWorkerTabId;
    }

    return {
      accept,
      handleWorkerMessage,
      getStatus,
      getActiveWorkerTabId,
      _pump: pump
    };
  }

  const api = { createRunner };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
