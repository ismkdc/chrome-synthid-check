'use strict';

const {
  MESSAGE,
  LIMITS,
  normalizeSettings,
  labelForStatus
} = globalThis.SynthIDCheck;

const workerStateEl = document.getElementById('worker-state');
const queueStateEl = document.getElementById('queue-state');
const lastResultEl = document.getElementById('last-result');
const statusEl = document.getElementById('status');
const openButton = document.getElementById('open-worker');
const enabledInput = document.getElementById('enabled');
const displayModeSelect = document.getElementById('display-mode');
const minSizeSelect = document.getElementById('min-size');
const siteToggleButton = document.getElementById('site-toggle');
const consentCard = document.getElementById('consent');
const consentButton = document.getElementById('consent-button');

let settings = normalizeSettings(null);
let currentOrigin = null;
let statusTimer = null;
let saving = false;

const WORKER_LABELS = {
  ready: 'Hazır',
  closed: 'Kapalı',
  signin_required: 'Giriş gerekli',
  terms_required: 'Şartlar gerekli'
};

function setStatus(text) {
  statusEl.textContent = text || '';
}

function renderSettings() {
  enabledInput.checked = settings.enabled;
  displayModeSelect.value = settings.displayMode;
  minSizeSelect.value = String(settings.minSize);
  consentCard.hidden = settings.consentSeen;
  renderSiteToggle();
}

function renderSiteToggle() {
  if (!currentOrigin) {
    siteToggleButton.textContent = 'Bu sitede kullanılamaz';
    siteToggleButton.disabled = true;
    return;
  }
  const disabled = settings.disabledOrigins.includes(currentOrigin);
  siteToggleButton.textContent = disabled ? 'Bu sitede aç' : 'Bu sitede kapat';
  siteToggleButton.disabled = false;
}

function renderStatus(status) {
  if (!status || status.error) {
    workerStateEl.textContent = '—';
    queueStateEl.textContent = `0/${LIMITS.MAX_QUEUE}`;
    lastResultEl.textContent = 'Durum alınamadı';
    return;
  }

  if (status.settings) {
    settings = normalizeSettings(status.settings);
    renderSettings();
  }

  workerStateEl.textContent = WORKER_LABELS[status.workerState] || 'Kapalı';
  queueStateEl.textContent = `${status.queueLength || 0}/${LIMITS.MAX_QUEUE}`;

  if (status.lastResult && status.lastResult.status) {
    lastResultEl.textContent = labelForStatus(status.lastResult.status);
  } else {
    lastResultEl.textContent = 'Henüz yok';
  }
}

async function refreshStatus() {
  try {
    const status = await chrome.runtime.sendMessage({ type: MESSAGE.GET_STATUS });
    renderStatus(status);
  } catch (_) {
    renderStatus(null);
  }
}

async function saveSettings(next) {
  settings = normalizeSettings(next);
  saving = true;
  try {
    await chrome.storage.local.set({ settings });
    renderSettings();
    setStatus('Ayarlar kaydedildi.');
  } catch (_) {
    setStatus('Ayarlar kaydedilemedi.');
  } finally {
    saving = false;
  }
}

async function loadOrigin() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return;
    const url = new URL(tab.url);
    if (url.protocol === 'http:' || url.protocol === 'https:') currentOrigin = url.origin;
  } catch (_) {
    currentOrigin = null;
  }
  renderSiteToggle();
}

enabledInput.addEventListener('change', () => {
  saveSettings({ ...settings, enabled: enabledInput.checked });
});

displayModeSelect.addEventListener('change', () => {
  saveSettings({ ...settings, displayMode: displayModeSelect.value });
});

minSizeSelect.addEventListener('change', () => {
  saveSettings({ ...settings, minSize: Number(minSizeSelect.value) });
});

siteToggleButton.addEventListener('click', () => {
  if (!currentOrigin) return;
  const disabled = new Set(settings.disabledOrigins);
  if (disabled.has(currentOrigin)) disabled.delete(currentOrigin);
  else disabled.add(currentOrigin);
  saveSettings({ ...settings, disabledOrigins: [...disabled] });
});

consentButton.addEventListener('click', () => {
  saveSettings({ ...settings, consentSeen: true });
});

openButton.addEventListener('click', async () => {
  openButton.disabled = true;
  setStatus('SynthID sekmesi açılıyor…');
  try {
    const result = await chrome.runtime.sendMessage({ type: MESSAGE.OPEN_WORKER });
    if (result && result.ok) {
      setStatus(result.blocking === 'signin_required'
        ? 'SynthID sekmesinde giriş yapın.'
        : result.blocking === 'terms_required'
          ? 'SynthID sekmesinde şartları kabul edin.'
          : 'SynthID sekmesi hazır.');
      await refreshStatus();
    } else {
      setStatus('SynthID sekmesi açılamadı.');
    }
  } catch (_) {
    setStatus('SynthID sekmesi açılamadı.');
  } finally {
    openButton.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings || saving) return;
  settings = normalizeSettings(changes.settings.newValue);
  renderSettings();
});

(async () => {
  await loadOrigin();
  try {
    const stored = await chrome.storage.local.get('settings');
    settings = normalizeSettings(stored.settings);
  } catch (_) { /* use defaults */ }
  renderSettings();
  await refreshStatus();
  statusTimer = setInterval(refreshStatus, 2000);
})();

window.addEventListener('unload', () => {
  if (statusTimer !== null) clearInterval(statusTimer);
});
