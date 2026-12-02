(function (root) {
  'use strict';

  const constants = typeof require === 'function'
    ? require('./constants.js')
    : root.SynthIDCheck;

  const MIN_SIZES = [64, 96, 128, 160];
  const DISPLAY_MODES = ['hover', 'always'];

  function normalizeSettings(raw) {
    const defaults = constants.DEFAULT_SETTINGS;
    const source = raw && typeof raw === 'object' ? raw : {};

    const enabled = typeof source.enabled === 'boolean' ? source.enabled : defaults.enabled;
    const displayMode = DISPLAY_MODES.includes(source.displayMode) ? source.displayMode : defaults.displayMode;
    const minSize = MIN_SIZES.includes(source.minSize) ? source.minSize : defaults.minSize;
    const consentSeen = typeof source.consentSeen === 'boolean' ? source.consentSeen : defaults.consentSeen;

    const seen = new Set();
    const disabledOrigins = [];
    if (Array.isArray(source.disabledOrigins)) {
      for (const value of source.disabledOrigins) {
        if (typeof value !== 'string') continue;
        try {
          const url = new URL(value);
          if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
          if (!seen.has(url.origin)) {
            seen.add(url.origin);
            disabledOrigins.push(url.origin);
          }
        } catch (_) {
          // Ignore malformed origins.
        }
      }
    }

    return { enabled, displayMode, minSize, consentSeen, disabledOrigins };
  }

  function isOriginDisabled(settings, origin) {
    if (!settings || !Array.isArray(settings.disabledOrigins)) return false;
    return settings.disabledOrigins.includes(origin);
  }

  const api = { normalizeSettings, isOriginDisabled };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
