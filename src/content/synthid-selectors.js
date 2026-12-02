(function (root) {
  'use strict';

  const SELECTORS = Object.freeze({
    FILE_INPUT: 'input[type="file"]',
    UPLOAD_PANEL: ['.upload-panel', '[aria-label="File upload area"]'],
    RESULT_CARD: ['mat-card', '.mat-mdc-card', '[class*="card"]']
  });

  const RESULT_MARKERS = [
    'SynthID was detected',
    'SynthID was not detected',
    'Unsure',
    'Low resolution',
    'Not enough details',
    'Low quality',
    'Empty file',
    'Quota exceeded',
    'Something went wrong'
  ];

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

  function findResultCard() {
    for (const selector of SELECTORS.RESULT_CARD) {
      for (const node of document.querySelectorAll(selector)) {
        const text = node.innerText || '';
        if (RESULT_MARKERS.some((marker) => text.includes(marker))) return node;
      }
    }
    return null;
  }

  const api = { SELECTORS, RESULT_MARKERS, findFileInput, findUploadPanel, findResultCard };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
