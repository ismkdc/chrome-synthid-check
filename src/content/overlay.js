(function (root) {
  'use strict';

  const tools = root.SynthIDCheck;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function createOverlay(callbacks = {}) {
    const { onCheck, onRetry, onOpenWorker } = callbacks;
    const badges = new Map();
    let hoverImg = null;
    let hoverHideTimer = null;
    let popoverImg = null;
    let toastTimer = null;
    let rafPending = false;
    let displayMode = 'hover';

    const host = document.createElement('div');
    host.setAttribute('data-synthid-ui', '1');
    host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const css = tools.OVERLAY_CSS || '';
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      shadow.adoptedStyleSheets = [sheet];
    } catch (_) {
      const style = el('style');
      style.textContent = css;
      shadow.append(style);
    }

    const hover = el('button', 'pill hover');
    hover.type = 'button';
    hover.hidden = true;
    hover.setAttribute('aria-label', 'Check if this image is AI');
    const spark = el('span', 'spark', '✦');
    const hoverLabel = el('span', '', 'AI Check');
    hover.append(spark, hoverLabel);
    shadow.append(hover);

    const badgeLayer = el('div', 'badge-layer');
    badgeLayer.style.cssText = 'position: fixed; inset: 0; pointer-events: none;';
    shadow.append(badgeLayer);

    const popover = el('div', 'popover');
    popover.hidden = true;
    const popHead = el('div', 'pop-head');
    const popDot = el('span', 'dot');
    const popLabel = el('span', 'pop-label');
    const closeButton = el('button', 'icon-btn', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Close');
    popHead.append(popDot, popLabel, closeButton);
    const popConfidence = el('p', 'pop-confidence');
    const popPartner = el('p', 'pop-partner');
    const popDisclaimer = el('p', 'pop-disclaimer', tools.DISCLAIMER);
    const popRaw = el('pre', 'pop-raw');
    const popActions = el('div', 'pop-actions');
    const openButton = el('button', 'link', 'Open synthid.com');
    openButton.type = 'button';
    const retryButton = el('button', 'primary', 'Check again');
    retryButton.type = 'button';
    popActions.append(openButton, retryButton);
    popover.append(popHead, popConfidence, popPartner, popDisclaimer, popRaw, popActions);
    shadow.append(popover);

    const toast = el('div', 'toast');
    toast.hidden = true;
    shadow.append(toast);

    const live = el('div', 'live');
    live.setAttribute('aria-live', 'polite');
    shadow.append(live);

    function mount() {
      const parent = document.fullscreenElement || document.documentElement;
      if (parent && host.parentNode !== parent) parent.appendChild(host);
    }
    mount();

    function cancelHoverHide() {
      if (hoverHideTimer !== null) {
        clearTimeout(hoverHideTimer);
        hoverHideTimer = null;
      }
    }

    function hideHover() {
      cancelHoverHide();
      hover.hidden = true;
      hoverImg = null;
    }

    function scheduleHideHover() {
      cancelHoverHide();
      hoverHideTimer = setTimeout(hideHover, 180);
    }

    function clamp(value, min, max) {
      return Math.min(Math.max(value, min), Math.max(min, max));
    }

    function positionFloating(node, rect, offsetY = 8) {
      if (!rect || rect.width < 1 || rect.height < 1) {
        node.hidden = true;
        return;
      }
      if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
        node.hidden = true;
        return;
      }
      const width = node.offsetWidth || 120;
      const height = node.offsetHeight || 24;
      const left = clamp(rect.right - width - 8, 8, window.innerWidth - width - 8);
      const top = clamp(rect.top + offsetY, 8, window.innerHeight - height - 8);
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
      node.hidden = false;
    }

    function positionHover() {
      if (!hoverImg || !hoverImg.isConnected) {
        hideHover();
        return;
      }
      positionFloating(hover, hoverImg.getBoundingClientRect());
    }

    function showHover(img) {
      if (displayMode === 'always' || badges.has(img)) return;
      hoverImg = img;
      hoverLabel.textContent = 'AI Check';
      hover.setAttribute('aria-label', `Check if this image is AI${img.alt ? `: ${img.alt}` : ''}`);
      hover.hidden = false;
      positionHover();
      cancelHoverHide();
    }

    function badgeContent(entry) {
      entry.el.textContent = '';
      if (entry.pending) {
        entry.el.append(el('span', 'spinner'));
      } else {
        entry.el.append(el('span', 'spark', '✦'));
      }
      entry.el.append(el('span', 'badge-label', entry.label));
      entry.el.style.setProperty('--badge-color', entry.color);
      entry.el.classList.toggle('alert', Boolean(entry.result && entry.result.status === 'detected'));
      entry.el.setAttribute('aria-label', entry.label);
    }

    function createBadge(img) {
      const node = el('button', 'badge');
      node.type = 'button';
      node.style.setProperty('--badge-color', '#64748b');
      const entry = { el: node, img, kind: 'always', label: 'AI Check', color: '#64748b', pending: false, result: null };
      node.addEventListener('click', (event) => {
        event.stopPropagation();
        const current = badges.get(img);
        if (!current) return;
        if (current.kind === 'always') {
          if (typeof onCheck === 'function') onCheck(img);
          return;
        }
        if (current.result) togglePopover(img);
      });
      badges.set(img, entry);
      badgeLayer.append(node);
      return entry;
    }

    function upsertBadge(img, data) {
      let entry = badges.get(img);
      if (!entry) entry = createBadge(img);
      Object.assign(entry, data);
      badgeContent(entry);
      const rect = img.getBoundingClientRect();
      positionFloating(entry.el, rect);
      return entry;
    }

    function setPending(img, label = 'Checking…') {
      upsertBadge(img, { kind: 'pending', label, color: '#7c3aed', pending: true, result: null });
      live.textContent = `AI Check: ${label}`;
    }

    function setResult(img, result) {
      const label = tools.labelForStatus(result.status);
      upsertBadge(img, {
        kind: 'result',
        label,
        color: tools.colorForStatus(result.status),
        pending: false,
        result
      });
      live.textContent = `AI Check result: ${label}`;
    }

    function removeBadge(img) {
      const entry = badges.get(img);
      if (!entry) return;
      entry.el.remove();
      badges.delete(img);
      if (popoverImg === img) closePopover();
    }

    function positionBadges() {
      for (const [img, entry] of [...badges]) {
        if (!img.isConnected) {
          removeBadge(img);
          continue;
        }
        positionFloating(entry.el, img.getBoundingClientRect());
      }
    }

    function setDisplayMode(mode, images = []) {
      displayMode = mode === 'always' ? 'always' : 'hover';
      if (displayMode === 'always') {
        const wanted = new Set(images);
        for (const img of wanted) {
          const entry = badges.get(img);
          if (!entry || entry.kind === 'always') {
            upsertBadge(img, { kind: 'always', label: 'AI Check', color: '#64748b', pending: false, result: null });
          }
        }
        for (const [img, entry] of [...badges]) {
          if (entry.kind === 'always' && !wanted.has(img)) removeBadge(img);
        }
      } else {
        for (const [img, entry] of [...badges]) {
          if (entry.kind === 'always') removeBadge(img);
        }
        hideHover();
      }
      reposition();
    }

    function confidenceLabel(value) {
      if (value === 'very_high') return 'Very high';
      if (value === 'high') return 'High';
      if (value === 'mid') return 'Mid';
      return '';
    }

    function positionPopover() {
      if (popover.hidden || !popoverImg) return;
      if (!popoverImg.isConnected) {
        closePopover();
        return;
      }
      const rect = popoverImg.getBoundingClientRect();
      const width = popover.offsetWidth || 320;
      const height = popover.offsetHeight || 200;
      let left = rect.right - width;
      let top = rect.bottom + 8;
      if (top + height > window.innerHeight - 8) top = rect.top - height - 8;
      left = clamp(left, 8, window.innerWidth - width - 8);
      top = clamp(top, 8, window.innerHeight - height - 8);
      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;
    }

    function openPopover(img) {
      const entry = badges.get(img);
      if (!entry || !entry.result) return;
      popoverImg = img;
      popLabel.textContent = entry.label;
      popDot.style.setProperty('--badge-color', entry.color);
      const confidence = confidenceLabel(entry.result.confidence);
      popConfidence.hidden = !confidence;
      popConfidence.textContent = confidence ? `Confidence: ${confidence}` : '';
      popPartner.hidden = !entry.result.partner;
      popPartner.textContent = entry.result.partner ? `Partner: ${entry.result.partner}` : '';
      popRaw.textContent = entry.result.rawText || '';
      popRaw.hidden = !popRaw.textContent;
      popover.hidden = false;
      entry.el.setAttribute('aria-expanded', 'true');
      positionPopover();
    }

    function closePopover() {
      if (popoverImg && badges.has(popoverImg)) {
        badges.get(popoverImg).el.setAttribute('aria-expanded', 'false');
      }
      popover.hidden = true;
      popoverImg = null;
    }

    function togglePopover(img) {
      if (popoverImg === img && !popover.hidden) closePopover();
      else openPopover(img);
    }

    function showToast(text, { status = 'info', sticky = false, duration = 6000 } = {}) {
      toast.textContent = text;
      const color = status === 'pending'
        ? '#7c3aed'
        : (tools.STATUS_COLORS && tools.STATUS_COLORS[status] ? tools.colorForStatus(status) : '#7c3aed');
      toast.style.setProperty('--badge-color', color);
      toast.hidden = false;
      live.textContent = text;
      if (toastTimer !== null) clearTimeout(toastTimer);
      toastTimer = null;
      if (!sticky) {
        toastTimer = setTimeout(() => { toast.hidden = true; toastTimer = null; }, duration);
      }
    }

    function reposition() {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        positionHover();
        positionBadges();
        positionPopover();
      });
    }

    function onFullscreenChange() {
      mount();
      reposition();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (!popover.hidden) closePopover();
        else hideHover();
      }
    }

    function onOutsidePointerDown(event) {
      if (popover.hidden) return;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (path.includes(popover)) return;
      if (popoverImg && badges.has(popoverImg) && path.includes(badges.get(popoverImg).el)) return;
      closePopover();
    }

    hover.addEventListener('pointerenter', cancelHoverHide);
    hover.addEventListener('pointerleave', scheduleHideHover);
    hover.addEventListener('click', (event) => {
      event.stopPropagation();
      if (hoverImg && typeof onCheck === 'function') onCheck(hoverImg);
    });
    closeButton.addEventListener('click', closePopover);
    openButton.addEventListener('click', () => {
      if (typeof onOpenWorker === 'function') onOpenWorker();
    });
    retryButton.addEventListener('click', () => {
      const img = popoverImg;
      closePopover();
      if (img && typeof onRetry === 'function') onRetry(img);
    });

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);

    function destroy() {
      cancelHoverHide();
      if (toastTimer !== null) clearTimeout(toastTimer);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      badges.clear();
      host.remove();
    }

    function isUiTarget(node) {
      return Boolean(node) && (node === host || host.contains(node));
    }

    return {
      showHover,
      hideHover,
      setPending,
      setResult,
      showToast,
      reposition,
      setDisplayMode,
      isUiTarget,
      destroy
    };
  }

  const api = { createOverlay };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
