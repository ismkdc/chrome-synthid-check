(function (root) {
  'use strict';

  const RULES = [
    { status: 'signin_required', test: (text) => /please sign in before detection/i.test(text) },
    { status: 'terms_required', test: (text) => /welcome to the synthid detector/i.test(text) },
    { status: 'quota', test: (text) => /quota exceeded/i.test(text) || /quota for .*exceeded/i.test(text) },
    { status: 'empty', test: (text) => /empty file/i.test(text) },
    { status: 'low_resolution', test: (text) => /low resolution/i.test(text) || /resolution is too low/i.test(text) },
    { status: 'not_enough_detail', test: (text) => /not enough details/i.test(text) || /(?:doesn't|does not) contain enough details/i.test(text) },
    { status: 'low_quality', test: (text) => /low quality/i.test(text) || /select a higher quality file/i.test(text) },
    { status: 'not_detected', test: (text) => /synthid was not detected/i.test(text) },
    { status: 'detected', test: (text) => /synthid was detected/i.test(text) },
    { status: 'unsure', test: (text) => /unsure/i.test(text) },
    {
      status: 'error',
      test: (text) => /something went wrong/i.test(text) ||
        /please wait and try again later/i.test(text) ||
        /unsupported file type/i.test(text) ||
        /file is too large/i.test(text)
    }
  ];

  function parseConfidence(text) {
    const match = /SynthID confidence:\s*(Very High|High|Mid)/i.exec(text);
    if (!match) return null;
    return match[1].toLowerCase().replace(/\s+/g, '_');
  }

  function parsePartner(text) {
    const match = /This media was made or edited with\s+([^\n]+)/i.exec(text);
    if (!match) return null;
    return match[1].trim().replace(/\.+$/, '');
  }

  function parseQuotaText(text) {
    for (const line of text.split(/\r?\n/)) {
      if (/quota/i.test(line) && /(?:wait|again)/i.test(line)) return line.trim();
    }
    return null;
  }

  function parseSiteText(input) {
    const text = typeof input === 'string' ? input : '';
    const rawText = text.trim().slice(0, 2000);
    let status = null;
    for (const rule of RULES) {
      if (rule.test(text)) {
        status = rule.status;
        break;
      }
    }
    return {
      status,
      confidence: status ? parseConfidence(text) : null,
      partner: status ? parsePartner(text) : null,
      quotaText: status === 'quota' ? parseQuotaText(text) : null,
      rawText
    };
  }

  const api = { parseSiteText };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
