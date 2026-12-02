(function (root) {
  'use strict';

  const SELECTORS = Object.freeze({
    FILE_INPUT: 'input[type="file"]',
    UPLOAD_PANEL: ['.upload-panel', '[aria-label="File upload area"]']
  });

  function findFileInput() {
    return document.querySelector(SELECTORS.FILE_INPUT);
  }

  function findUploadPanel(input) {
    if (input && typeof input.closest === 'function') {
      const panel = input.closest('.upload-panel, [aria-label="File upload area"]');
      if (panel) return panel;
    }
    for (const selector of SELECTORS.UPLOAD_PANEL) {
      const panel = document.querySelector(selector);
      if (panel) return panel;
    }
    return null;
  }

  const api = { SELECTORS, findFileInput, findUploadPanel };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
