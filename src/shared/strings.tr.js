(function (root) {
  'use strict';

  const STATUS_LABELS = Object.freeze({
    detected: 'SynthID: var',
    not_detected: 'SynthID izi yok',
    unsure: 'Belirsiz',
    low_resolution: 'Çözünürlük düşük',
    not_enough_detail: 'Yetersiz ayrıntı',
    low_quality: 'Kalite düşük',
    empty: 'Boş dosya',
    quota: 'Kota aşıldı',
    error: 'Sonuç okunamadı',
    signin_required: 'Giriş gerekli',
    terms_required: 'Şartlar gerekli',
    timeout: 'Zaman aşımı',
    unreadable: 'Sonuç okunamadı',
    cancelled: 'İptal edildi'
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

  const DISCLAIMER = "SynthID yalnızca ortakların filigranını arar. 'İz yok' sonucu, görselin AI ile üretilmediğini kanıtlamaz.";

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
