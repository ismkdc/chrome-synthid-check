(function (root) {
  'use strict';

  const STATUS_LABELS = Object.freeze({
    detected: 'AI detected',
    not_detected: 'No AI watermark',
    unsure: 'Unsure',
    low_resolution: 'Low resolution',
    not_enough_detail: 'Not enough detail',
    low_quality: 'Low quality',
    empty: 'Empty file',
    quota: 'Quota exceeded',
    error: 'Could not read result',
    signin_required: 'Sign-in required',
    terms_required: 'Accept terms first',
    timeout: 'Timed out',
    unreadable: 'Could not read result',
    cancelled: 'Cancelled'
  });

  const STATUS_COLORS = Object.freeze({
    detected: '#7c3aed',
    not_detected: '#6b7280',
    unsure: '#d97706',
    low_resolution: '#d97706',
    not_enough_detail: '#d97706',
    low_quality: '#d97706',
    empty: '#dc2626',
    quota: '#dc2626',
    error: '#dc2626',
    timeout: '#dc2626',
    unreadable: '#dc2626',
    signin_required: '#2563eb',
    terms_required: '#2563eb',
    cancelled: '#6b7280'
  });

  const DISCLAIMER = "This only finds the invisible watermark that Google and its partners add to AI images. 'No AI watermark' does not prove the image was not made with AI.";

  function labelForStatus(status) {
    return STATUS_LABELS[status] || STATUS_LABELS.unreadable;
  }

  function colorForStatus(status) {
    return STATUS_COLORS[status] || STATUS_COLORS.error;
  }

  const api = { STATUS_LABELS, STATUS_COLORS, DISCLAIMER, labelForStatus, colorForStatus };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
