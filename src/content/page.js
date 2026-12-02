(function (root) {
  'use strict';

  const tools = root.SynthIDCheck;
  const {
    MESSAGE,
    LIMITS,
    normalizeSettings,
    isOriginDisabled,
    createOverlay,
    isCandidateImage,
    resolveImageUrl,
    makeImageKey,
    isPointInRect,
    labelForStatus
  } = tools;

  let settings = normalizeSettings(null);
  let overlay = null;
  let initialized = false;
  let listenersAttached = false;
  let pending = new Map();
  let cache = new Map();
  let candidates = [];
  let observed = new Set();
  let visible = new Set();
  let intersectionObserver = null;
  let mutationObserver = null;
  let mutationTimer = null;
  let hoverImg = null;
  let hoverHideTimer = null;
  let appliedDisplayMode = null;

  chrome.storage.local.get('settings').then((stored) => {
    settings = normalizeSettings(stored.settings);
    applySettings();
  }).catch(() => {
    applySettings();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.settings) return;
    settings = normalizeSettings(changes.settings.newValue);
    applySettings();
  });

  chrome.runtime.onMessage.addListener(onMessage);
  attachGlobalListeners();

  function attachGlobalListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    window.addEventListener('scroll', () => { if (overlay) overlay.reposition(); }, true);
    window.addEventListener('resize', () => { if (overlay) overlay.reposition(); });
  }

  function applySettings() {
    const disabled = !settings.enabled || isOriginDisabled(settings, location.origin);
    if (disabled) {
      if (overlay) {
        overlay.destroy();
        overlay = null;
      }
      initialized = false;
      clearPendingTimers();
      return;
    }

    if (!overlay) {
      overlay = createOverlay({
        onCheck: (img) => startCheck(img),
        onRetry: (img) => startCheck(img, { force: true }),
        onOpenWorker: () => {
          chrome.runtime.sendMessage({ type: MESSAGE.OPEN_WORKER }).catch(() => {});
        }
      });
      initialized = true;
      setupObservers();
    }

    if (overlay) {
      overlay.setDisplayMode(settings.displayMode, [...visible].filter((img) => candidates.includes(img)));
      appliedDisplayMode = settings.displayMode;
    }
    scan();
  }

  function setupObservers() {
    if (!intersectionObserver) {
      intersectionObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        if (overlay && settings.displayMode === 'always') {
          overlay.setDisplayMode('always', [...visible].filter((img) => candidates.includes(img)));
        }
      }, { rootMargin: '100px' });
    }
    if (!mutationObserver) {
      mutationObserver = new MutationObserver(() => {
        if (mutationTimer !== null) clearTimeout(mutationTimer);
        mutationTimer = setTimeout(() => { mutationTimer = null; scan(); }, 250);
      });
      mutationObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'srcset', 'data-src', 'data-original', 'data-lazy-src', 'style', 'class', 'hidden']
      });
    }
  }

  function scan() {
    if (!initialized || !overlay) return;

    const nextCandidates = [];
    const nextObserved = new Set();
    for (const img of document.images) {
      if (!isCandidateImage(img, settings.minSize)) continue;
      nextCandidates.push(img);
      nextObserved.add(img);
      if (!observed.has(img)) {
        observed.add(img);
        if (intersectionObserver) intersectionObserver.observe(img);
      }
    }

    for (const img of [...observed]) {
      if (!nextObserved.has(img)) {
        observed.delete(img);
        visible.delete(img);
        if (intersectionObserver) intersectionObserver.unobserve(img);
      }
    }

    candidates = nextCandidates;
    if (settings.displayMode === 'always') {
      overlay.setDisplayMode('always', [...visible].filter((img) => candidates.includes(img)));
      appliedDisplayMode = 'always';
    } else if (appliedDisplayMode !== 'hover') {
      overlay.setDisplayMode('hover', []);
      appliedDisplayMode = 'hover';
    }
  }

  // The <img> under the pointer: the target itself, or one covered by other
  // elements (Twitter/X draws photos on a <div> above an invisible <img>).
  function imageAtPointer(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return null;
    if (overlay.isUiTarget(target)) return null;
    const direct = target.closest('img');
    if (direct) return isCandidateImage(direct, settings.minSize) ? direct : null;
    if (typeof document.elementsFromPoint !== 'function') return null;
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (el.tagName === 'IMG') return isCandidateImage(el, settings.minSize) ? el : null;
    }
    return null;
  }

  function onPointerOver(event) {
    if (!overlay || !initialized) return;
    const img = imageAtPointer(event);
    if (!img) return;
    hoverImg = img;
    overlay.showHover(img);
    if (hoverHideTimer !== null) {
      clearTimeout(hoverHideTimer);
      hoverHideTimer = null;
    }
  }

  function onPointerOut(event) {
    if (!overlay || !hoverImg) return;
    const related = event.relatedTarget;
    if (related && (related === hoverImg || hoverImg.contains(related) || overlay.isUiTarget(related))) return;
    // Still over the image area (e.g. moving between Twitter's layered divs).
    if (hoverImg.isConnected && isPointInRect(event.clientX, event.clientY, hoverImg.getBoundingClientRect())) return;
    if (hoverHideTimer !== null) clearTimeout(hoverHideTimer);
    hoverHideTimer = setTimeout(() => {
      hoverHideTimer = null;
      if (overlay) overlay.hideHover();
      hoverImg = null;
    }, 180);
  }

  async function blobToDataUrl(url) {
    const response = await fetch(url);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Blob read failed'));
      reader.readAsDataURL(blob);
    });
  }

  async function startCheck(img, { force = false, origin = 'hover' } = {}) {
    if (!overlay || !initialized) return;

    const url = resolveImageUrl(img, location.href);
    if (!url) {
      overlay.showToast('Could not find the image URL.', { status: 'error' });
      return;
    }

    const index = [...document.images].indexOf(img);
    const imageKey = makeImageKey({ url, pageUrl: location.href, index });

    if (!force) {
      const cached = getCached(imageKey) || getCached(url);
      if (cached) {
        overlay.setResult(img, cached);
        return;
      }
    }

    let sendUrl = url;
    if (url.startsWith('blob:')) {
      try {
        sendUrl = await blobToDataUrl(url);
      } catch (_) {
        overlay.showToast('Could not read the image.', { status: 'error' });
        return;
      }
    }

    overlay.setPending(img);
    hoverImg = null;
    overlay.hideHover();

    let response;
    try {
      response = await chrome.runtime.sendMessage({
        type: MESSAGE.CHECK_IMAGE,
        request: {
          url: sendUrl,
          imageKey,
          pageUrl: location.href,
          width: img.naturalWidth,
          height: img.naturalHeight,
          origin
        }
      });
    } catch (_) {
      overlay.setResult(img, { status: 'error', errorCode: 'send_failed', rawText: '' });
      overlay.showToast('Could not reach the extension.', { status: 'error' });
      return;
    }

    if (!response || !response.accepted) {
      const error = response && response.error ? response.error : 'unknown';
      overlay.setResult(img, { status: 'error', errorCode: error, rawText: '' });
      overlay.showToast(errorText(error), { status: 'error' });
      return;
    }

    const existing = pending.get(response.checkId);
    if (existing && existing.timer) clearTimeout(existing.timer);
    const timer = setTimeout(() => {
      if (!pending.has(response.checkId)) return;
      pending.delete(response.checkId);
      if (img.isConnected) {
        overlay.setResult(img, { status: 'timeout', errorCode: 'client_timeout', rawText: '' });
      } else if (overlay) {
        overlay.showToast('Timed out.', { status: 'timeout' });
      }
    }, LIMITS.RESULT_TIMEOUT_MS + 10_000);
    pending.set(response.checkId, { img, imageKey, url: sendUrl, timer });
  }

  function errorText(code) {
    if (code === 'queue_full') return 'Queue is full (3 waiting at most).';
    if (code === 'invalid_url' || code === 'unsupported_scheme') return 'Invalid image URL.';
    if (code === 'too_large') return 'Image is larger than 20 MB.';
    if (code === 'not_image' || code === 'http_error' || code === 'network' || code === 'timeout') {
      return 'Could not download the image.';
    }
    return 'Could not start the check.';
  }

  function getCached(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.at > LIMITS.CACHE_TTL_MS) {
      cache.delete(key);
      return null;
    }
    return entry.result;
  }

  function cacheResult(key, result) {
    const keys = new Set();
    if (key) keys.add(key);
    if (result && result.imageKey) keys.add(result.imageKey);
    for (const cacheKey of keys) {
      cache.set(cacheKey, { result, at: Date.now() });
    }
    while (cache.size > LIMITS.CACHE_MAX) {
      const first = cache.keys().next().value;
      cache.delete(first);
    }
  }

  function clearPendingTimers() {
    for (const entry of pending.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    pending = new Map();
  }

  function findImageByKey(imageKey, url) {
    for (const img of document.images) {
      if (!isCandidateImage(img, settings.minSize)) continue;
      const resolved = resolveImageUrl(img, location.href);
      if (!resolved) continue;
      const index = [...document.images].indexOf(img);
      const key = makeImageKey({ url: resolved, pageUrl: location.href, index });
      if ((imageKey && key === imageKey) || (url && resolved === url)) return img;
    }
    return null;
  }

  function onMessage(message) {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === MESSAGE.CHECK_RESULT) {
      const result = message.result || { status: 'error', rawText: '' };
      const entry = pending.get(message.checkId);
      if (entry) {
        if (entry.timer) clearTimeout(entry.timer);
        pending.delete(message.checkId);
        if (entry.img && entry.img.isConnected && overlay) {
          overlay.setResult(entry.img, result);
          if (result.status === 'error') overlay.showToast(errorText(result.errorCode), { status: 'error' });
        } else if (overlay) {
          const found = findImageByKey(result.imageKey, result.url);
          if (found) {
            overlay.setResult(found, result);
            if (result.status === 'error') overlay.showToast(errorText(result.errorCode), { status: 'error' });
          } else {
            overlay.showToast(result.status === 'error' ? errorText(result.errorCode) : labelForStatus(result.status), {
              status: result.status === 'error' ? 'error' : result.status
            });
          }
        }
        cacheResult(entry.imageKey || result.imageKey, result);
        return false;
      }
      if (overlay) {
        const found = findImageByKey(result.imageKey, result.url);
        if (found && found.isConnected) {
          overlay.setResult(found, result);
          if (result.status === 'error') overlay.showToast(errorText(result.errorCode), { status: 'error' });
        } else {
          overlay.showToast(result.status === 'error' ? errorText(result.errorCode) : labelForStatus(result.status), {
            status: result.status === 'error' ? 'error' : result.status
          });
        }
        cacheResult(result.imageKey, result);
      }
      return false;
    }

    if (message.type === MESSAGE.CHECK_ACCEPTED) {
      if (!overlay) return false;
      const existing = pending.get(message.checkId);
      if (existing && existing.timer) clearTimeout(existing.timer);
      const timer = setTimeout(() => {
        if (!pending.has(message.checkId)) return;
        pending.delete(message.checkId);
        if (overlay) overlay.showToast('Timed out.', { status: 'timeout' });
      }, LIMITS.RESULT_TIMEOUT_MS + 10_000);
      pending.set(message.checkId, { img: null, imageKey: message.url, url: message.url, timer });
      overlay.showToast('Checking…', { sticky: true, status: 'pending' });
      return false;
    }

    if (message.type === MESSAGE.CHECK_PROGRESS) {
      if (!overlay) return false;
      const entry = pending.get(message.checkId);
      if (entry && entry.img && entry.img.isConnected) overlay.setPending(entry.img);
      else overlay.showToast('Checking…', { sticky: true, status: 'pending' });
      return false;
    }

    return false;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
