(function (root) {
  'use strict';

  const MESSAGE = Object.freeze({
    CHECK_IMAGE: 'CHECK_IMAGE',
    CHECK_ACCEPTED: 'CHECK_ACCEPTED',
    CHECK_RESULT: 'CHECK_RESULT',
    CHECK_PROGRESS: 'CHECK_PROGRESS',
    GET_STATUS: 'GET_STATUS',
    STATUS: 'STATUS',
    OPEN_WORKER: 'OPEN_WORKER',
    RUN_CHECK: 'RUN_CHECK',
    WORKER_PING: 'WORKER_PING',
    DEBUG_LOG: 'DEBUG_LOG',
    WORKER_SIGNED_IN: 'WORKER_SIGNED_IN'
  });

  const STATUS = Object.freeze({
    DETECTED: 'detected',
    NOT_DETECTED: 'not_detected',
    UNSURE: 'unsure',
    LOW_RESOLUTION: 'low_resolution',
    NOT_ENOUGH_DETAIL: 'not_enough_detail',
    LOW_QUALITY: 'low_quality',
    EMPTY: 'empty',
    QUOTA: 'quota',
    ERROR: 'error',
    SIGNIN_REQUIRED: 'signin_required',
    TERMS_REQUIRED: 'terms_required',
    TIMEOUT: 'timeout',
    UNREADABLE: 'unreadable',
    CANCELLED: 'cancelled'
  });

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    displayMode: 'hover',
    minSize: 96,
    consentSeen: false,
    disabledOrigins: Object.freeze([])
  });

  const LIMITS = Object.freeze({
    MAX_IMAGE_BYTES: 20 * 1024 * 1024,
    MAX_QUEUE: 3,
    QUEUE_TTL_MS: 90_000,
    RESULT_TIMEOUT_MS: 90_000,
    IMAGE_FETCH_TIMEOUT_MS: 20_000,
    WORKER_READY_TIMEOUT_MS: 30_000,
    AUTH_READY_TIMEOUT_MS: 15_000,
    UPLOAD_TRIGGER_TIMEOUT_MS: 10_000,
    MIN_GAP_MS: 1_000,
    CACHE_TTL_MS: 600_000,
    CACHE_MAX: 50,
    HEARTBEAT_MS: 5_000,
    HEARTBEAT_TIMEOUT_MS: 15_000,
    RESULT_POLL_MS: 500
  });

  const WORKER_URL = 'https://synthid.com/';

  const STORAGE_KEYS = Object.freeze({
    SETTINGS: 'settings',
    WORKER_TAB_ID: 'synthidWorkerTabId',
    WORKER_WINDOW_ID: 'synthidWorkerWindowId',
    WORKER_SHOWN: 'synthidWorkerShown'
  });

  const api = {
    MESSAGE,
    STATUS,
    DEFAULT_SETTINGS,
    LIMITS,
    WORKER_URL,
    STORAGE_KEYS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
