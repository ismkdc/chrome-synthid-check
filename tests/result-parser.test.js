const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSiteText } = require('../src/shared/result-parser.js');
const { labelForStatus, DISCLAIMER } = require('../src/shared/strings.js');
const cases = require('./fixtures/result-texts.json');

for (const [expected, text] of Object.entries(cases)) {
  test(`parses ${expected}`, () => {
    assert.equal(parseSiteText(text).status, expected);
  });
}

test('priority: sign-in and quota beat a result marker', () => {
  assert.equal(parseSiteText('Quota exceeded\nSynthID was detected').status, 'quota');
  assert.equal(parseSiteText('Please sign in before detection.\nSynthID was detected').status, 'signin_required');
});

test('detecting is not terminal', () => {
  assert.equal(parseSiteText('Detecting...').status, null);
});

test('upload rejection is an error', () => {
  assert.equal(parseSiteText('Unsupported file type').status, 'error');
  assert.equal(parseSiteText('File is too large').status, 'error');
});

test('extracts confidence, partner and truncates raw text', () => {
  const r = parseSiteText(cases.detected);
  assert.equal(r.confidence, 'very_high');
  assert.equal(r.partner, 'Google AI');
  assert.ok(r.rawText.length <= 2000);
});

test('English labels and disclaimer exist', () => {
  assert.equal(labelForStatus('detected'), 'AI detected');
  assert.equal(labelForStatus('not_detected'), 'No AI watermark');
  assert.match(DISCLAIMER, /does not prove the image was not made with AI/);
});
