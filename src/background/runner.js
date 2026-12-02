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
    const heartbeatTimeoutMs = deps.heartbeatTimeoutMs || 15_000;
    const minGapMs = deps.minGapMs || 1_000;

    let running = false;
    let current = null;
    let gapTimer = null;
    let resultTimer = null;
    let heartbeatTimer = null;
    let activeWorkerTabId = null;
    let lastResult = null;
    let runToken = 0;
    let releasableWorkerTabId = null;

    function releaseWorker() {
      const tabId = releasableWorkerTabId;
      releasableWorkerTabId = null;
      if (tabId === null || typeof deps.releaseWorker !== 'function') return;
      try {
        const pending = deps.releaseWorker(tabId);
        if (pending && typeof pending.catch === 'function') {
          pending.catch((error) => logger.warn('release worker failed', error));
        }
      } catch (error) {
        logger.warn('release worker failed', error);
      }
    }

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

    function finish(item, result, options = {}) {
      if (!current || current.checkId !== item.checkId) return;
      runToken += 1;
      clearActiveTimers();
      const workerTabId = activeWorkerTabId !== null ? activeWorkerTabId : options.workerTabId;
      sendResult(item, result);
      queue.completeActive();
      current = null;
      running = false;
      activeWorkerTabId = null;
      lastResult = Object.assign({}, result, { at: now() });
      emitStatus();

      if (options.blocked) {
        // The worker is shown to the user and stays open; any other worker
        // is closed once the queue drains.
        releasableWorkerTabId = null;
        if (workerTabId !== undefined && workerTabId !== null) {
          try {
            const pending = focusWorkerTab(workerTabId);
            if (pending && typeof pending.catch === 'function') {
              pending.catch((error) => logger.warn('focus worker failed', error));
            }
          } catch (error) {
            logger.warn('focus worker failed', error);
          }
        }
        const pending = queue.clearPending();
        for (const entry of pending) {
          sendResult(entry, { status: 'cancelled', reason: 'blocked', errorCode: 'blocked' });
        }
        emitStatus();
        return;
      }

      schedulePump(minGapMs);
    }

    async function pump() {
      if (running || gapTimer !== null) return;

      const { item, expired } = queue.startNext(now());
      for (const entry of expired) {
        sendResult(entry, { status: 'timeout', reason: 'queue_expired', errorCode: 'queue_expired' });
      }
      if (!item) {
        releaseWorker();
        emitStatus();
        return;
      }

      running = true;
      current = item;
      const token = ++runToken;
      const stale = () => token !== runToken || !current || current.checkId !== item.checkId;

      try {
        if (!(await isTabAlive(item.tabId))) {
          finish(item, { status: 'cancelled', reason: 'source_closed', errorCode: 'source_closed' });
          return;
        }
        if (stale()) return;

        let image;
        try {
          image = await fetchImage(item);
        } catch (error) {
          finish(item, { status: 'error', errorCode: error && error.code ? error.code : 'fetch_failed' });
          return;
        }
        if (stale()) return;

        let worker;
        try {
          worker = await ensureWorkerTab();
        } catch (error) {
          finish(item, { status: 'error', errorCode: 'worker_failed' });
          return;
        }
        releasableWorkerTabId = worker.tabId;
        if (stale()) return;

        if (worker.blocking) {
          activeWorkerTabId = worker.tabId;
          finish(item, { status: worker.blocking }, { blocked: true, workerTabId: worker.tabId });
          return;
        }

        activeWorkerTabId = worker.tabId;
        try {
          await resetWorkerTab(worker.tabId);
        } catch (error) {
          finish(item, { status: 'error', errorCode: 'worker_failed' });
          return;
        }
        if (stale()) return;

        resultTimer = setTimer(() => finish(item, { status: 'timeout' }), resultTimeoutMs);
        heartbeatTimer = setTimer(
          () => finish(item, { status: 'timeout', errorCode: 'heartbeat_timeout' }),
          heartbeatTimeoutMs
        );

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

        if (stale()) return;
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
        if (heartbeatTimer !== null) clearTimer(heartbeatTimer);
        const item = current;
        heartbeatTimer = setTimer(
          () => finish(item, { status: 'timeout', errorCode: 'heartbeat_timeout' }),
          heartbeatTimeoutMs
        );
        emitStatus();
        return;
      }
      if (message.type === 'CHECK_RESULT') {
        const result = message.result || { status: 'error' };
        const blocked = result.status === 'signin_required' || result.status === 'terms_required';
        finish(current, result, { blocked });
      }
    }

    async function cancelForSource(tabId, frameId) {
      if (current && current.tabId === tabId && (frameId === undefined || current.frameId === frameId)) {
        finish(current, { status: 'cancelled', reason: 'source_closed', errorCode: 'source_closed' });
      }
      const removed = queue.removeWhere(
        (entry) => entry.tabId === tabId && (frameId === undefined || entry.frameId === frameId)
      );
      for (const entry of removed) {
        sendResult(entry, { status: 'cancelled', reason: 'source_closed', errorCode: 'source_closed' });
      }
      emitStatus();
    }

    async function cancelAll(reason) {
      runToken += 1;
      clearActiveTimers();
      if (gapTimer !== null) {
        clearTimer(gapTimer);
        gapTimer = null;
      }
      const active = current;
      const cleared = queue.clearAll();
      if (active) {
        sendResult(active, { status: 'cancelled', reason: reason || 'cancelled', errorCode: 'cancelled' });
      }
      for (const entry of cleared.pending) {
        sendResult(entry, { status: 'cancelled', reason: reason || 'cancelled', errorCode: 'cancelled' });
      }
      current = null;
      running = false;
      activeWorkerTabId = null;
      releaseWorker();
      emitStatus();
    }

    function getStatus() {
      return {
        queueLength: queue.pendingCount,
        activeCheckId: current ? current.checkId : null,
        lastResult
      };
    }

    return {
      accept,
      handleWorkerMessage,
      cancelForSource,
      cancelAll,
      getStatus
    };
  }

  const api = { createRunner };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
