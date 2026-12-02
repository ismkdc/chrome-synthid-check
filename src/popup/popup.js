'use strict';

const { MESSAGE, normalizeSettings, labelForStatus } = globalThis.SynthIDCheck;

const enabledInput = document.getElementById('enabled');
const siteInput = document.getElementById('site-enabled');
const siteLabel = document.getElementById('site-label');
const modeInputs = [...document.querySelectorAll('input[name="display-mode"]')];
const consentCard = document.getElementById('consent');
const consentButton = document.getElementById('consent-button');
const signinCard = document.getElementById('signin');
const signinText = document.getElementById('signin-text');
const signinButton = document.getElementById('signin-button');
const statusEl = document.getElementById('status');
const openButton = document.getElementById('open-worker');

let settings = normalizeSettings(null);
let currentOrigin = null;
let currentHost = '';
let statusTimer = null;
let saving = false;
let flash = '';
let flashTimer = null;

function showFlash(text) {
  flash = text;
  statusEl.textContent = text;
  if (flashTimer !== null) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flash = '';
    flashTimer = null;
    refreshStatus();
  }, 2500);
}

function renderSettings() {
  enabledInput.checked = settings.enabled;
  document.body.classList.toggle('off', !settings.enabled);
  for (const input of modeInputs) input.checked = input.value === settings.displayMode;
  consentCard.hidden = settings.consentSeen;

  if (currentOrigin) {
    siteLabel.textContent = `On ${currentHost}`;
    siteInput.disabled = false;
    siteInput.checked = !settings.disabledOrigins.includes(currentOrigin);
  } else {
    siteLabel.textContent = 'On this page';
    siteInput.disabled = true;
    siteInput.checked = false;
  }
}

function describeActivity(status) {
  if (status.activeCheckId) {
    const waiting = status.queueLength || 0;
    return waiting > 0 ? `Checking… ${waiting} waiting` : 'Checking…';
  }
  const last = status.lastResult;
  if (last && last.status && last.status !== 'signin_required' && last.status !== 'terms_required') {
    return `Last check: ${labelForStatus(last.status)}`;
  }
  return '';
}

function renderStatus(status) {
  if (!status || status.error) {
    signinCard.hidden = true;
    if (!flash) statusEl.textContent = '';
    return;
  }

  if (status.settings && !saving) {
    settings = normalizeSettings(status.settings);
    renderSettings();
  }

  const blocked = status.workerState === 'signin_required' || status.workerState === 'terms_required';
  signinCard.hidden = !blocked;
  if (blocked) {
    signinText.textContent = status.workerState === 'terms_required'
      ? 'Accept the synthid.com terms to run checks.'
      : 'Sign in to synthid.com to run checks.';
  }

  if (!flash) statusEl.textContent = describeActivity(status);
}

async function refreshStatus() {
  try {
    renderStatus(await chrome.runtime.sendMessage({ type: MESSAGE.GET_STATUS }));
  } catch (_) {
    renderStatus(null);
  }
}

async function saveSettings(next) {
  settings = normalizeSettings(next);
  renderSettings();
  saving = true;
  try {
    await chrome.storage.local.set({ settings });
  } catch (_) {
    showFlash('Could not save settings.');
  } finally {
    saving = false;
  }
}

async function loadOrigin() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return;
    const url = new URL(tab.url);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      currentOrigin = url.origin;
      currentHost = url.hostname.replace(/^www\./, '');
    }
  } catch (_) {
    currentOrigin = null;
  }
}

async function openSynthId() {
  openButton.disabled = true;
  signinButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: MESSAGE.OPEN_WORKER });
    if (!result || !result.ok) showFlash('Could not open synthid.com.');
    else window.close();
  } catch (_) {
    showFlash('Could not open synthid.com.');
  } finally {
    openButton.disabled = false;
    signinButton.disabled = false;
  }
}

enabledInput.addEventListener('change', () => {
  saveSettings({ ...settings, enabled: enabledInput.checked });
});

siteInput.addEventListener('change', () => {
  if (!currentOrigin) return;
  const disabled = new Set(settings.disabledOrigins);
  if (siteInput.checked) disabled.delete(currentOrigin);
  else disabled.add(currentOrigin);
  saveSettings({ ...settings, disabledOrigins: [...disabled] });
});

for (const input of modeInputs) {
  input.addEventListener('change', () => {
    if (input.checked) saveSettings({ ...settings, displayMode: input.value });
  });
}

consentButton.addEventListener('click', () => {
  saveSettings({ ...settings, consentSeen: true });
});

openButton.addEventListener('click', openSynthId);
signinButton.addEventListener('click', openSynthId);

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

window.addEventListener('pagehide', () => {
  if (statusTimer !== null) clearInterval(statusTimer);
});
