const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSettings, isOriginDisabled } = require('../src/shared/settings.js');
const { DEFAULT_SETTINGS } = require('../src/shared/constants.js');

test('normalizeSettings returns defaults for null', () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
});

test('normalizeSettings rejects invalid displayMode and minSize', () => {
  const s = normalizeSettings({ displayMode: 'sometimes', minSize: 999 });
  assert.equal(s.displayMode, 'hover');
  assert.equal(s.minSize, 96);
});

test('normalizeSettings keeps valid values and dedupes origins', () => {
  const s = normalizeSettings({
    enabled: false,
    displayMode: 'always',
    minSize: 128,
    consentSeen: true,
    disabledOrigins: ['https://a.com', 'https://a.com', 'not a url']
  });
  assert.equal(s.enabled, false);
  assert.equal(s.displayMode, 'always');
  assert.equal(s.minSize, 128);
  assert.deepEqual(s.disabledOrigins, ['https://a.com']);
});

test('isOriginDisabled compares exact origins', () => {
  const s = normalizeSettings({ disabledOrigins: ['https://a.com'] });
  assert.equal(isOriginDisabled(s, 'https://a.com'), true);
  assert.equal(isOriginDisabled(s, 'https://b.com'), false);
});
