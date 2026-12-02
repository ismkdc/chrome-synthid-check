'use strict';

const statusEl = document.getElementById('status');
const openButton = document.getElementById('open-worker');

openButton.addEventListener('click', async () => {
  statusEl.textContent = 'SynthID sekmesi açılıyor…';
  try {
    const result = await chrome.runtime.sendMessage({ type: 'OPEN_WORKER' });
    statusEl.textContent = result && result.ok
      ? 'SynthID sekmesi açıldı.'
      : 'SynthID sekmesi açılamadı.';
  } catch (error) {
    statusEl.textContent = 'SynthID sekmesi açılamadı.';
  }
});
