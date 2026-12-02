# SynthID AI Check Chrome Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chrome'da görsellerin üzerinde bir **AI Check** düğmesi göstermek; tıklanınca görseli mevcut synthid.com oturumuyla kontrol edip sonucu rozet ve ayrıntı balonu olarak göstermek.

**Architecture:** Sayfa content script'i görseli bulur ve shadow-DOM overlay'ini yönetir. Background service worker görseli indirir, tek aktif + en fazla 3 bekleyen kuyrukla synthid.com worker sekmesine iletir. Worker content script'i dosyayı sitenin file input'una verir, sonuç DOM'unu ayrıştırır ve sonucu kaynak sekmeye döndürür.

**Tech Stack:** Chrome Manifest V3, vanilla JavaScript (ES2022), Shadow DOM, Node 20+ yerleşik `node --test`. **Sıfır runtime bağımlılığı**; derleme adımı yok. Bir geliştirme aracı/paket eklenirse en son kararlı sürüm kullanılır.

**Spec:** `docs/superpowers/specs/2026-12-02-synthid-ai-check-design.md`

## Global Constraints

- Chrome 110+; Manifest V3; `Load unpacked` ile çalışır, mağaza yayını yok.
- Runtime bağımlılığı yok. Testler Node `node --test`; Node >= 20.
- Tüm kullanıcı metinleri Türkçe.
- Aynı anda **1 aktif** kontrol, en fazla **3 bekleyen**. Otomatik yeniden deneme yok.
- Giriş/şart/çerez pencereleri otomatik kabul edilmez; giriş/şart engelinde kuyruk temizlenir ve otomatik devam edilmez.
- Görsel boyutu en fazla **20 MB**; sonuç zaman aşımı **90 sn**; heartbeat **5 sn**, heartbeat kesintisi **15 sn**; kuyruk TTL **90 sn**; kontroller arası en az **1 sn**.
- Görsel baytları ve URL'ler kalıcı saklanmaz. Yalnızca ayarlar `storage.local`, worker tab kimliği/kuyruk durumu `storage.session` kullanır.
- Site metni asla `innerHTML` ile basılmaz; `textContent` kullanılır.
- "SynthID izi yok" sonucu asla "AI değil" olarak sunulmaz; her sonuç ayrıntısında `DISCLAIMER` gösterilir.
- Canlı test bütçesi: mevcut hesapla en fazla **4 yükleme**; ikinci hesap açılmaz. Kalan testler birim testleri ve yerel fixture ile.
- Her görev sonunda `npm test` çalışır ve commit atılır.
- Dosya adları/commit mesajları bu planda sabittir; değiştirme.

## Review Focus

Spec'in sessiz kaldığı, kullanıcıyı en çok ısıracak beş girdi/durum:

1. **Giriş/şart/kota engeli:** Kullanıcı oturumu yokken veya şartlar açıkken tıklama; bekleyenlerin sessizce yüklenmemesi, worker sekmesinin öne gelmesi, otomatik kabul olmaması. Test: Task 3 (`signin`/`terms`/`quota` parser) + Task 6 (runner engel akışı) + Task 10 (canlı).
2. **Cross-origin/hotlink/HTML yanıtı:** Görsel URL'si HTML hata sayfası veya farklı içerik döndürüyor; bunun görsel sanılmaması, 20 MB sınırı ve anlaşılır hata. Test: Task 7 (image-fetch) + Task 9 (blob/data yolu).
3. **Worker/sekme yaşam döngüsü:** Worker sekmesi kapanır, service worker ölür, kaynak sekme gider; aktif/bekleyen kontrolün durumu ve otomatik devam olmaması. Test: Task 6 + Task 8 + Task 11.
4. **SPA/lazy-load/iframe/görsel URL değişimi:** Yanlış görsele rozet basılması, eski rozetin kalması. Test: Task 9 (`image-candidate` birim testleri) + Task 11 manuel.
5. **20 MB ve mesaj boyutu:** Büyük görselin base64'e çevrilmeden reddedilmesi; worker'ın çökmemesi. Test: Task 7 + Task 5/6 (fetch hatası).

---

## Dosya Haritası

```
manifest.json
package.json
README.md
docs/superpowers/specs/2026-12-02-synthid-ai-check-design.md
docs/superpowers/plans/2026-12-02-synthid-ai-check.md
scripts/make_icons.py
src/
  background.js
  background/
    queue.js
    runner.js
    image-fetch.js
    worker-tab.js
  shared/
    constants.js
    settings.js
    image-type.js
    base64.js
    srcset.js
    result-parser.js
    strings.tr.js
  content/
    image-candidate.js
    overlay.css.js
    overlay.js
    page.js
    synthid-selectors.js
    synthid.js
  popup/
    popup.html
    popup.css
    popup.js
icons/
  icon16.png
  icon48.png
  icon128.png
tests/
  manifest.test.js
  settings.test.js
  image-type.test.js
  base64.test.js
  srcset.test.js
  result-parser.test.js
  queue.test.js
  runner-core.test.js
  runner-failures.test.js
  image-fetch.test.js
  worker-tab.test.js
  image-candidate.test.js
  helpers/runner-harness.js
  fixtures/result-texts.json
  fixtures/image-page.html
  fixtures/frame.html
  fixtures/images/landscape.jpg
  fixtures/images/icon.png
  manual-checklist.md
```

---

### Task 1: Scaffold, manifest, settings, icons

**Files:**
- Create: `manifest.json`
- Create: `package.json`
- Create: `src/background.js` (stub)
- Create: `src/shared/constants.js`
- Create: `src/shared/settings.js`
- Create: `src/popup/popup.html`, `src/popup/popup.css`, `src/popup/popup.js` (minimal)
- Create: `scripts/make_icons.py`
- Create: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`
- Test: `tests/manifest.test.js`, `tests/settings.test.js`

**Interfaces:**
- Produces: `SynthIDCheck.MESSAGE`, `SynthIDCheck.STATUS`, `SynthIDCheck.DEFAULT_SETTINGS`, `SynthIDCheck.LIMITS`, `SynthIDCheck.WORKER_URL`, `SynthIDCheck.STORAGE_KEYS`
- Produces: `normalizeSettings(raw: object) -> Settings`, `isOriginDisabled(settings: Settings, origin: string) -> boolean`
- Settings: `{enabled:boolean, displayMode:'hover'|'always', minSize:64|96|128|160, consentSeen:boolean, disabledOrigins:string[]}`

- [ ] **Step 1: Write the failing settings test**

`tests/settings.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/settings.test.js`
Expected: FAIL — `Cannot find module '../src/shared/settings.js'`.

- [ ] **Step 3: Implement constants and settings**

`src/shared/constants.js` must export exactly:

```js
MESSAGE = {
  CHECK_IMAGE, CHECK_ACCEPTED, CHECK_RESULT, CHECK_PROGRESS,
  GET_STATUS, STATUS, OPEN_WORKER, SHOW_TOAST, RUN_CHECK,
  WORKER_PING, WORKER_PONG, CHECK_CONTEXT_IMAGE
}
STATUS = {
  DETECTED, NOT_DETECTED, UNSURE, LOW_RESOLUTION, NOT_ENOUGH_DETAIL,
  LOW_QUALITY, EMPTY, QUOTA, ERROR, SIGNIN_REQUIRED, TERMS_REQUIRED,
  TIMEOUT, UNREADABLE, CANCELLED
}
DEFAULT_SETTINGS = {
  enabled: true,
  displayMode: 'hover',
  minSize: 96,
  consentSeen: false,
  disabledOrigins: []
}
LIMITS = {
  MAX_IMAGE_BYTES: 20 * 1024 * 1024,
  MAX_QUEUE: 3,
  QUEUE_TTL_MS: 90_000,
  RESULT_TIMEOUT_MS: 90_000,
  IMAGE_FETCH_TIMEOUT_MS: 20_000,
  WORKER_READY_TIMEOUT_MS: 30_000,
  UPLOAD_TRIGGER_TIMEOUT_MS: 10_000,
  MIN_GAP_MS: 1_000,
  CACHE_TTL_MS: 600_000,
  CACHE_MAX: 50,
  HEARTBEAT_MS: 5_000,
  HEARTBEAT_TIMEOUT_MS: 15_000,
  RESULT_POLL_MS: 500
}
WORKER_URL = 'https://synthid.com/'
STORAGE_KEYS = {
  SETTINGS: 'settings',
  WORKER_TAB_ID: 'synthidWorkerTabId',
  LAST_RESULT: 'synthidLastResult'
}
```

UMD deseni (her shared dosyada aynı):

```js
(function (root) {
  'use strict';
  // ... api ...
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

`settings.js` `normalizeSettings` kuralları: `null`/bozuk girdi → varsayılan; `enabled` sadece boolean ise; `displayMode` `'hover'|'always'`; `minSize` yalnızca `64|96|128|160`; `consentSeen` sadece boolean; `disabledOrigins` yalnızca `new URL()` ile geçerli http/https origin'ler, tekilleştirilmiş.

- [ ] **Step 4: Run the settings test and make it pass**

Run: `node --test tests/settings.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Create manifest, icons, stub background and popup**

`manifest.json` (ilk sürüm; content script'ler sonraki görevlerde eklenecek):

```json
{
  "manifest_version": 3,
  "name": "SynthID AI Check",
  "version": "0.1.0",
  "description": "Görselleri SynthID Detector ile kontrol et.",
  "minimum_chrome_version": "110",
  "permissions": ["storage", "tabs", "scripting", "contextMenus"],
  "host_permissions": ["<all_urls>", "https://synthid.com/*"],
  "background": { "service_worker": "src/background.js" },
  "action": {
    "default_popup": "src/popup/popup.html",
    "default_title": "SynthID AI Check",
    "default_icon": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
  },
  "icons": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
}
```

`src/background.js` stub: `importScripts('shared/constants.js', 'shared/settings.js');` ve `OPEN_WORKER` mesajında `chrome.tabs.create({url: 'https://synthid.com/', active: true})` döndüren geçici handler. Bu stub Task 8'de tamamen değişecek.

Popup minimal: başlık, "SynthID sekmesini aç" düğmesi, `popup.js` içinde `chrome.runtime.sendMessage({type:'OPEN_WORKER'})`.

`package.json`:

```json
{
  "name": "synthid-ai-check",
  "private": true,
  "version": "0.1.0",
  "scripts": { "test": "node --test tests/*.test.js" },
  "engines": { "node": ">=20" }
}
```

İkonları üretmek için `scripts/make_icons.py` (Pillow 13+; yoksa `python3 -m pip install --upgrade Pillow`):

```python
from PIL import Image, ImageDraw
import os

os.makedirs("icons", exist_ok=True)

def make(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = max(2, size // 5)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=(124, 58, 237, 255))
    pad = max(2, size // 5)
    d.line((pad, size - pad, size - pad, pad), fill=(255, 255, 255, 255), width=max(1, size // 10))
    d.ellipse((size//2, size//2 - size//10, size//2 + size//10, size//2 + size//10),
              fill=(255, 255, 255, 255))
    img.save(f"icons/icon{size}.png")

for s in (128, 48, 16):
    make(s)
```

Run: `python3 scripts/make_icons.py`

- [ ] **Step 6: Write the failing manifest test**

`tests/manifest.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function referencedFiles(m) {
  const files = [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons || {})];
  for (const cs of m.content_scripts || []) files.push(...(cs.js || []), ...(cs.css || []));
  return files;
}

test('manifest is MV3 and has required permissions', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('tabs'));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.permissions.includes('contextMenus'));
});

test('every referenced manifest file exists', () => {
  for (const file of referencedFiles(manifest)) {
    assert.ok(fs.existsSync(path.join(root, file)), `missing ${file}`);
  }
});

test('icons are PNGs with expected dimensions', () => {
  for (const [size, file] of Object.entries(manifest.icons)) {
    const buf = fs.readFileSync(path.join(root, file));
    assert.equal(buf.slice(1, 4).toString(), 'PNG');
    assert.equal(buf.readUInt32BE(16), Number(size));
    assert.equal(buf.readUInt32BE(20), Number(size));
  }
});
```

- [ ] **Step 7: Run the manifest test**

Run: `node --test tests/manifest.test.js`
Expected: PASS.

- [ ] **Step 8: Run all tests and commit**

Run: `npm test`
Expected: all tests PASS.

```bash
git add manifest.json package.json scripts/make_icons.py icons src/background.js src/shared/constants.js src/shared/settings.js src/popup tests/manifest.test.js tests/settings.test.js
git commit -m "feat: scaffold extension shell and settings"
```

---

### Task 2: Image type, base64 and srcset helpers

**Files:**
- Create: `src/shared/image-type.js`
- Create: `src/shared/base64.js`
- Create: `src/shared/srcset.js`
- Test: `tests/image-type.test.js`, `tests/base64.test.js`, `tests/srcset.test.js`

**Interfaces:**
- Produces: `detectImageType(bytes: Uint8Array, contentType?: string) -> {mime:string, ext:string}|null`
- Produces: `extForMime(mime: string) -> string|null`, `isSupportedImageMime(mime: string) -> boolean`
- Produces: `bytesToBase64(bytes: Uint8Array) -> string`, `base64ToBytes(b64: string) -> Uint8Array`
- Produces: `parseSrcset(srcset: string) -> Array<{url:string,width:number|null,density:number|null}>`
- Produces: `pickLargestCandidate(srcset: string, baseUrl: string) -> string|null`

- [ ] **Step 1: Write the failing image-type test**

`tests/image-type.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { detectImageType } = require('../src/shared/image-type.js');

const bytes = (...b) => new Uint8Array(b);

test('detects JPEG, PNG, GIF, WebP, BMP and TIFF by magic bytes', () => {
  assert.equal(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0)).mime, 'image/jpeg');
  assert.equal(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).mime, 'image/png');
  assert.equal(detectImageType(new TextEncoder().encode('GIF89a')).mime, 'image/gif');
  assert.equal(detectImageType(new TextEncoder().encode('RIFFxxxxWEBP')).mime, 'image/webp');
  assert.equal(detectImageType(bytes(0x42, 0x4d, 0, 0)).mime, 'image/bmp');
  assert.equal(detectImageType(bytes(0x49, 0x49, 0x2a, 0x00)).mime, 'image/tiff');
});

test('uses a supported content type only when bytes are not HTML', () => {
  assert.equal(detectImageType(new Uint8Array([1, 2, 3]), 'image/png').mime, 'image/png');
  const html = new TextEncoder().encode('<!doctype html><html>not an image</html>');
  assert.equal(detectImageType(html, 'image/png'), null);
});

test('rejects unknown bytes and SVG', () => {
  assert.equal(detectImageType(new Uint8Array([1, 2, 3]), 'text/plain'), null);
  assert.equal(detectImageType(new TextEncoder().encode('<svg xmlns="...">'), 'image/svg+xml'), null);
});
```

- [ ] **Step 2: Write the failing base64 and srcset tests**

`tests/base64.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { bytesToBase64, base64ToBytes } = require('../src/shared/base64.js');

test('round-trips bytes', () => {
  const input = new Uint8Array([0, 1, 2, 253, 254, 255]);
  assert.deepEqual(base64ToBytes(bytesToBase64(input)), input);
});

test('round-trips 1 MB without stack overflow', () => {
  const input = new Uint8Array(1024 * 1024).map((_, i) => i % 256);
  assert.deepEqual(base64ToBytes(bytesToBase64(input)), input);
});
```

`tests/srcset.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSrcset, pickLargestCandidate } = require('../src/shared/srcset.js');

test('parses width and density descriptors', () => {
  assert.deepEqual(parseSrcset('a.jpg 300w, b.jpg 1200w'), [
    { url: 'a.jpg', width: 300, density: null },
    { url: 'b.jpg', width: 1200, density: null }
  ]);
  assert.deepEqual(parseSrcset('a.jpg 1x, b.jpg 2x'), [
    { url: 'a.jpg', width: null, density: 1 },
    { url: 'b.jpg', width: null, density: 2 }
  ]);
});

test('picks the largest width candidate and resolves relative URLs', () => {
  assert.equal(
    pickLargestCandidate('small.jpg 300w, large.jpg 1200w', 'https://example.com/page'),
    'https://example.com/large.jpg'
  );
});

test('falls back to density, then the first candidate', () => {
  assert.equal(pickLargestCandidate('a.jpg 1x, b.jpg 3x', 'https://e.com/'), 'https://e.com/b.jpg');
  assert.equal(pickLargestCandidate('only.jpg', 'https://e.com/x/y'), 'https://e.com/x/only.jpg');
  assert.equal(pickLargestCandidate('', 'https://e.com/'), null);
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `node --test tests/image-type.test.js tests/base64.test.js tests/srcset.test.js`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement the three helpers**

`image-type.js`: magic-byte table for JPEG/PNG/GIF/WebP/AVIF/HEIC/HEIF/BMP/TIFF; reject HTML (`<!doctype html`, `<html`, `<svg`) before content-type fallback; content-type fallback only for the supported MIME map. `extForMime` map: jpeg→jpg, png→png, webp→webp, avif→avif, gif→gif, bmp→bmp, tiff→tiff, heic→heic, heif→heif.

`base64.js`: `bytesToBase64` builds a binary string in 0x8000-byte chunks then `btoa`; `base64ToBytes` uses `atob` and copies char codes into a `Uint8Array`. Throw a normal `Error` on invalid base64.

`srcset.js`: parse by scanning candidates (URL until whitespace, descriptors until comma); resolve with `new URL(url, baseUrl).href`; `pickLargestCandidate` chooses max `width`, then max `density`, then first; returns null for empty/invalid.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/image-type.test.js tests/base64.test.js tests/srcset.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/image-type.js src/shared/base64.js src/shared/srcset.js tests/image-type.test.js tests/base64.test.js tests/srcset.test.js
git commit -m "feat: add image type, base64 and srcset helpers"
```

---

### Task 3: Result parser and Turkish labels

**Files:**
- Create: `src/shared/result-parser.js`
- Modify: `src/shared/strings.tr.js` (create if not present in Task 1)
- Create: `tests/fixtures/result-texts.json`
- Test: `tests/result-parser.test.js`

**Interfaces:**
- Produces: `parseSiteText(text: string) -> {status:string|null, confidence:'very_high'|'high'|'mid'|null, partner:string|null, quotaText:string|null, rawText:string}`
- Produces: `STATUS_LABELS`, `STATUS_COLORS`, `DISCLAIMER`, `labelForStatus(status)`, `colorForStatus(status)`

- [ ] **Step 1: Create the text fixtures**

`tests/fixtures/result-texts.json`:

```json
{
  "detected": "SynthID was detected\nThis media was made or edited with Google AI\nSynthID confidence: Very High\nPlease note that this media may have been edited further since then.",
  "not_detected": "SynthID was not detected\nIt is unlikely that this media was made with AI from a SynthID partner\nNote however, that this may have been generated by a non-partner organization.",
  "unsure": "Unsure\nWe are unsure if the image has been made with AI from a SynthID partner.\nAI might have only been used for a very small edit.",
  "low_resolution": "Low resolution\nUnable to determine if this media was made with AI from a SynthID partner\nThe image resolution is too low.",
  "not_enough_detail": "Not enough details\nUnable to determine if this media was made with AI from a SynthID partner\nThis media doesn't contain enough details to watermark and detect.",
  "low_quality": "Low quality\nPlease select a higher quality file",
  "empty": "Empty file\nThe file appears to be empty.",
  "quota": "Quota exceeded\nYou will start having image quota again in 2 hours.",
  "error": "Something went wrong!\nPlease wait and try again later",
  "signin_required": "Please sign in before detection.",
  "terms_required": "Welcome to the SynthID Detector\nTerms of Service\nAgree and continue"
}
```

- [ ] **Step 2: Write the failing parser test**

`tests/result-parser.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSiteText } = require('../src/shared/result-parser.js');
const { labelForStatus, DISCLAIMER } = require('../src/shared/strings.tr.js');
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

test('Turkish labels and disclaimer exist', () => {
  assert.equal(labelForStatus('detected'), 'SynthID: var');
  assert.equal(labelForStatus('not_detected'), 'SynthID izi yok');
  assert.match(DISCLAIMER, /AI ile üretilmediğini kanıtlamaz/);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node --test tests/result-parser.test.js`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement parser and labels**

`parseSiteText` checks markers in this order: `signin_required`, `terms_required`, `quota`, `empty`, `low_resolution`, `not_enough_detail`, `low_quality`, `not_detected`, `detected`, `unsure`, `error`. `error` ayrıca `/unsupported file type/i` ve `/file is too large/i` metinlerini de kapsar. Use case-insensitive regexes matching the fixture phrases. `confidence` maps `Very High|High|Mid`. `partner` regex: `/This media was made or edited with\s+([^\n]+)/i`, trim trailing `.`. `quotaText` is the first line containing `quota` and `wait`/`again`, else null. `rawText` is trimmed and sliced to 2000 chars.

`strings.tr.js` labels exactly:

```js
detected: 'SynthID: var'
not_detected: 'SynthID izi yok'
unsure: 'Belirsiz'
low_resolution: 'Çözünürlük düşük'
not_enough_detail: 'Yetersiz ayrıntı'
low_quality: 'Kalite düşük'
empty: 'Boş dosya'
quota: 'Kota aşıldı'
error: 'Sonuç okunamadı'
signin_required: 'Giriş gerekli'
terms_required: 'Şartlar gerekli'
timeout: 'Zaman aşımı'
unreadable: 'Sonuç okunamadı'
cancelled: 'İptal edildi'
```

`DISCLAIMER = "SynthID yalnızca ortakların filigranını arar. 'İz yok' sonucu, görselin AI ile üretilmediğini kanıtlamaz."`

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/result-parser.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/result-parser.js src/shared/strings.tr.js tests/result-parser.test.js tests/fixtures/result-texts.json
git commit -m "feat: parse SynthID result text and Turkish labels"
```

---

### Task 4: Check queue

**Files:**
- Create: `src/background/queue.js`
- Test: `tests/queue.test.js`

**Interfaces:**
- Produces: `new CheckQueue({maxPending?, ttlMs?, now?})`
- Produces: `enqueue(item) -> {accepted:true,item,position,duplicate} | {accepted:false,reason:'full'}`
- Produces: `findByKey(key) -> {item,state:'active'|'pending'}|null`
- Produces: `startNext(now?) -> {item:object|null, expired:object[]}`
- Produces: `completeActive() -> object|null`, `clearPending() -> object[]`, `clearAll() -> {active,pending}`, `removeWhere(predicate) -> object[]`
- Getters: `active`, `pendingCount`, `size`

Item shape: `{checkId, key, tabId, frameId, url, pageUrl, origin, createdAt}`.

- [ ] **Step 1: Write the failing queue test**

`tests/queue.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { CheckQueue } = require('../src/background/queue.js');

const item = (n, at = 0) => ({ checkId: `c${n}`, key: `k${n}`, tabId: 1, frameId: 0, createdAt: at });

test('enqueue accepts up to maxPending and rejects the next', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  assert.equal(q.enqueue(item(1)).accepted, true);
  assert.equal(q.enqueue(item(2)).accepted, true);
  assert.equal(q.enqueue(item(3)).accepted, true);
  assert.equal(q.enqueue(item(4)).accepted, false);
  assert.equal(q.enqueue(item(4)).reason, 'full');
  assert.equal(q.pendingCount, 3);
});

test('active and pending duplicates are returned, not re-queued', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  q.enqueue(item(1));
  const first = q.startNext().item;
  assert.equal(first.checkId, 'c1');
  assert.equal(q.enqueue(item(1)).duplicate, true);
  assert.equal(q.enqueue(item(1)).item.checkId, 'c1');
  q.enqueue(item(2));
  assert.equal(q.findByKey('k2').state, 'pending');
});

test('startNext returns FIFO and skips expired items', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 100, now: () => 1000 });
  q.enqueue(item(1, 800)); // expired at 1000
  q.enqueue(item(2, 950)); // valid
  const { item: next, expired } = q.startNext(1000);
  assert.equal(next.checkId, 'c2');
  assert.deepEqual(expired.map(i => i.checkId), ['c1']);
});

test('completeActive and clearPending return removed items', () => {
  const q = new CheckQueue({ maxPending: 3, ttlMs: 1000, now: () => 0 });
  q.enqueue(item(1));
  q.enqueue(item(2));
  const active = q.startNext().item;
  assert.equal(q.completeActive().checkId, active.checkId);
  assert.deepEqual(q.clearPending().map(i => i.checkId), ['c2']);
  assert.equal(q.pendingCount, 0);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/queue.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `CheckQueue`**

FIFO array for pending, one `active`. `enqueue` first checks `findByKey`; if found, return duplicate. Then if `pending.length >= maxPending`, full. `startNext` shifts pending, drops items where `now - createdAt > ttlMs` into `expired`, returns the first valid as active. `removeWhere` filters pending and returns removed. No Chrome APIs; fully testable.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/queue.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/queue.js tests/queue.test.js
git commit -m "feat: add bounded check queue"
```

---

### Task 5: Background runner core

**Files:**
- Create: `src/background/runner.js`
- Create: `tests/helpers/runner-harness.js`
- Test: `tests/runner-core.test.js`

**Interfaces:**
- Produces: `createRunner(deps) -> Runner`
- Deps: `{queue, fetchImage, ensureWorkerTab, resetWorkerTab, sendRunCheck, focusWorkerTab, sendToTab, isTabAlive, updateStatus, toBase64, now, setTimer, clearTimer, uuid, logger, resultTimeoutMs, minGapMs}`
- `accept(request, sender) -> Promise<{accepted,checkId?,position?,duplicate?,error?}>`
- `handleWorkerMessage(message) -> Promise<void>`
- `getStatus() -> {queueLength,activeCheckId,lastResult}`
- `request`: `{url, imageKey, pageUrl, width?, height?, origin:'hover'|'context'}`
- `sender`: `{tab:{id:number}, frameId:number}`

- [ ] **Step 1: Create the test harness**

`tests/helpers/runner-harness.js`:

```js
const { CheckQueue } = require('../../src/background/queue.js');
const { createRunner } = require('../../src/background/runner.js');
const { LIMITS } = require('../../src/shared/constants.js');

function createHarness(overrides = {}) {
  const calls = [];
  const timers = new Map();
  let timerId = 0;
  let clock = 1000;
  let seq = 0;
  const queue = new CheckQueue({ maxPending: 3, ttlMs: LIMITS.QUEUE_TTL_MS, now: () => clock });
  const deps = {
    queue,
    fetchImage: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png', ext: 'png', filename: 'x.png' }),
    ensureWorkerTab: async () => ({ tabId: 77, blocking: null }),
    resetWorkerTab: async (tabId) => calls.push(['reset', tabId]),
    sendRunCheck: async (tabId, payload) => calls.push(['run', tabId, payload]),
    focusWorkerTab: async (tabId) => calls.push(['focus', tabId]),
    sendToTab: async (tabId, frameId, msg) => calls.push(['send', tabId, frameId, msg]),
    isTabAlive: async () => true,
    updateStatus: (s) => calls.push(['status', s.lastResult ? s.lastResult.status : null]),
    toBase64: () => 'AQID',
    now: () => clock,
    setTimer: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    uuid: () => `check-${++seq}`,
    logger: { warn() {}, debug() {} },
    resultTimeoutMs: LIMITS.RESULT_TIMEOUT_MS,
    minGapMs: LIMITS.MIN_GAP_MS,
    ...overrides
  };
  const runner = createRunner(deps);
  return {
    runner, deps, calls, queue, timers,
    tick(ms) {
      clock += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= clock) { timers.delete(id); t.fn(); }
      }
    },
    setClock(v) { clock = v; },
    getClock() { return clock; }
  };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
};

module.exports = { createHarness, flush };
```

- [ ] **Step 2: Write the failing core test**

`tests/runner-core.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, flush } = require('./helpers/runner-harness.js');

const req = (over = {}) => ({ url: 'https://x.test/a.png', imageKey: 'a', pageUrl: 'https://x.test/', origin: 'hover', ...over });
const sender = { tab: { id: 5 }, frameId: 0 };

test('accept queues, fetches, ensures worker and sends RUN_CHECK', async () => {
  const h = createHarness();
  const res = await h.runner.accept(req(), sender);
  assert.equal(res.accepted, true);
  await flush();
  const run = h.calls.find(c => c[0] === 'run');
  assert.equal(run[0], 'run');
  assert.equal(run[1], 77);
  assert.equal(run[2].checkId, res.checkId);
  assert.equal(run[2].base64, 'AQID');
  assert.equal(run[2].mime, 'image/png');
});

test('queue full is rejected', async () => {
  const h = createHarness({ fetchImage: () => new Promise(() => {}) });
  const a = await h.runner.accept(req({ url: 'https://x.test/1.png', imageKey: '1' }), sender);
  await flush(); // first is active and never resolves
  for (let i = 2; i <= 4; i++) {
    const r = await h.runner.accept(req({ url: `https://x.test/${i}.png`, imageKey: `${i}` }), sender);
    if (i === 4) assert.equal(r.accepted, false);
  }
});

test('duplicate image in the same frame returns the existing checkId', async () => {
  const h = createHarness();
  const a = await h.runner.accept(req(), sender);
  await flush();
  const b = await h.runner.accept(req(), sender);
  assert.equal(b.accepted, true);
  assert.equal(b.duplicate, true);
  assert.equal(b.checkId, a.checkId);
});

test('a result is routed to the source tab and the next check starts after the gap', async () => {
  const h = createHarness();
  const first = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: first.checkId, result: { status: 'detected' } });
  const sent = h.calls.find(c => c[0] === 'send');
  assert.deepEqual(sent.slice(0, 3), ['send', 5, 0]);
  assert.equal(sent[3].result.status, 'detected');
  assert.equal(h.queue.active, null);
  assert.equal(h.runner.getStatus().lastResult.status, 'detected');
});

test('progress updates status but does not finish', async () => {
  const h = createHarness();
  const first = await h.runner.accept(req(), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_PROGRESS', checkId: first.checkId });
  assert.ok(h.queue.active);
  assert.equal(h.calls.some(c => c[0] === 'send'), false);
});

test('a dead source tab is not uploaded', async () => {
  const h = createHarness({ isTabAlive: async () => false });
  await h.runner.accept(req(), sender);
  await flush();
  assert.equal(h.calls.some(c => c[0] === 'run'), false);
  assert.equal(h.queue.active, null);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node --test tests/runner-core.test.js`
Expected: FAIL — `createRunner` not found.

- [ ] **Step 4: Implement `createRunner` core**

Behavior:
- `accept` validates `request.url` (http/https/data); builds `key = `${sender.tab.id}:${sender.frameId}:${request.imageKey || request.url}``; `queue.enqueue({checkId,key,imageKey:request.imageKey,tabId:sender.tab.id,frameId:sender.frameId,url:request.url,pageUrl:request.pageUrl,origin:request.origin,createdAt:now()})`.
- On full: `{accepted:false,error:'queue_full'}`.
- On duplicate: `{accepted:true,checkId:existing.checkId,duplicate:true}`.
- On success: call `pump()` without awaiting; return `{accepted:true,checkId,position}`.
- `pump()`: if `running` or `gapTimer`, return. `queue.startNext(now())`; notify expired items with `{status:'timeout', reason:'queue_expired'}`; if no item, `updateStatus`.
- Set `running=true`, `current=item`; check `isTabAlive`; if false `finish(item,{status:'cancelled',reason:'source_closed'})`.
- Fetch image (`await deps.fetchImage(item)`); on throw `finish(item,{status:'error',errorCode:err.code || 'fetch_failed'})`.
- `ensureWorkerTab()`; if `blocking` → `finish(item,{status:blocking}, {focus:true})` (behavior completed in Task 6).
- `resetWorkerTab(tabId)`; `sendRunCheck(tabId,{checkId,base64:deps.toBase64(bytes),mime,filename})`; on throw error.
- `finish(item,result)`: clear timers (Task 6 adds watchdog/result), `sendToTab` try/catch with `{...result,url:item.url,imageKey:item.imageKey}`, `queue.completeActive()`, `lastResult={...result,at:now()}`, `updateStatus`, `running=false`, `current=null`, schedule `pump` after `minGapMs`.
- `handleWorkerMessage`: `CHECK_PROGRESS` resets watchdog (Task 6) and updates status; `CHECK_RESULT` matching current checkId → `finish`.
- `getStatus`: `{queueLength: queue.pendingCount, activeCheckId: current?.checkId||null, lastResult}`.

- [ ] **Step 5: Run core tests to verify they pass**

Run: `node --test tests/runner-core.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/background/runner.js tests/helpers/runner-harness.js tests/runner-core.test.js
git commit -m "feat: add background runner core"
```

---

### Task 6: Runner failure modes, blocking and cancellation

**Files:**
- Modify: `src/background/runner.js`
- Test: `tests/runner-failures.test.js`

**Interfaces:**
- Adds: `cancelForSource(tabId, frameId?) -> Promise<void>`, `cancelAll(reason) -> Promise<void>`
- Uses result codes: `timeout`, `heartbeat_timeout`, `queue_expired`, `source_closed`, `blocked`, `fetch_failed`, `worker_failed`, `send_failed`.

- [ ] **Step 1: Write the failing failure-mode tests**

`tests/runner-failures.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, flush } = require('./helpers/runner-harness.js');
const { LIMITS } = require('../src/shared/constants.js');

const req = (over = {}) => ({ url: 'https://x.test/a.png', imageKey: 'a', pageUrl: 'https://x.test/', origin: 'hover', ...over });
const sender = { tab: { id: 5 }, frameId: 0 };

test('result timeout produces an error and clears the queue', async () => {
  const h = createHarness();
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(LIMITS.RESULT_TIMEOUT_MS + 1);
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'timeout');
  assert.equal(h.queue.active, null);
});

test('missing heartbeat produces a heartbeat timeout', async () => {
  const h = createHarness();
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(LIMITS.HEARTBEAT_TIMEOUT_MS + 1);
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'timeout');
  assert.equal(sent[3].result.errorCode, 'heartbeat_timeout');
});

test('progress resets the heartbeat watchdog', async () => {
  const h = createHarness();
  const r = await h.runner.accept(req(), sender);
  await flush();
  h.tick(10_000);
  await h.runner.handleWorkerMessage({ type: 'CHECK_PROGRESS', checkId: r.checkId });
  h.tick(10_000);
  assert.equal(h.calls.some(c => c[0] === 'send'), false);
});

test('sign-in blocking focuses the worker, clears pending and does not auto-resume', async () => {
  const h = createHarness({ ensureWorkerTab: async () => ({ tabId: 77, blocking: 'signin_required' }) });
  const r1 = await h.runner.accept(req({ imageKey: '1', url: 'https://x.test/1.png' }), sender);
  await h.runner.accept(req({ imageKey: '2', url: 'https://x.test/2.png' }), sender);
  await flush();
  assert.ok(h.calls.some(c => c[0] === 'focus' && c[1] === 77));
  assert.equal(h.queue.pendingCount, 0);
  assert.equal(h.queue.active, null);
  const sent = h.calls.filter(c => c[0] === 'send');
  assert.equal(sent.find(c => c[3].checkId === r1.checkId)[3].result.status, 'signin_required');
  assert.equal(h.calls.some(c => c[0] === 'run'), false);
});

test('fetch failure produces an error and advances the queue', async () => {
  const h = createHarness({ fetchImage: async () => { const e = new Error('no'); e.code = 'not_image'; throw e; } });
  const r = await h.runner.accept(req(), sender);
  await flush();
  const sent = h.calls.find(c => c[0] === 'send' && c[3].checkId === r.checkId);
  assert.equal(sent[3].result.status, 'error');
  assert.equal(sent[3].result.errorCode, 'not_image');
});

test('source close cancels pending and finishes active without sending', async () => {
  const h = createHarness({ fetchImage: () => new Promise(() => {}) });
  const r = await h.runner.accept(req(), sender);
  await flush();
  await h.runner.cancelForSource(5, 0);
  assert.equal(h.queue.active, null);
  assert.equal(h.queue.pendingCount, 0);
});

test('late result with unknown checkId is ignored', async () => {
  const h = createHarness();
  await h.runner.accept(req(), sender);
  await flush();
  await h.runner.handleWorkerMessage({ type: 'CHECK_RESULT', checkId: 'nope', result: { status: 'detected' } });
  assert.ok(h.queue.active);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/runner-failures.test.js`
Expected: FAIL — timeouts/cancellation missing.

- [ ] **Step 3: Implement failure behavior**

- On start, `sendRunCheck`'ten **önce**: `resultTimer = setTimer(() => finish(item,{status:'timeout'}), resultTimeoutMs)` ve `heartbeatTimer = setTimer(() => finish(item,{status:'timeout',errorCode:'heartbeat_timeout'}), heartbeatTimeoutMs)` kur. `finish` idempotent olmalı: `current?.checkId !== item.checkId` ise hemen dön; aksi halde timer'ları temizle.
- `CHECK_PROGRESS` resets `heartbeatTimer`; `CHECK_RESULT` clears both.
- `ensureWorkerTab` blocking veya sonuç `signin_required`/`terms_required` ise: `finish(item,{status:blocking})`, `focusWorkerTab(tabId)`, `queue.clearPending()` ve her bekleyene `{status:'cancelled',reason:'blocked'}` gönder; **yeni kontrol başlatma**. Aynı kural `CHECK_RESULT` ile gelen engel için de geçerlidir.
- `fetchImage`/`sendRunCheck`/`ensureWorkerTab` throws → `finish` with `status:'error'`, `errorCode`.
- `cancelForSource(tabId, frameId)`: if active matches, finish with `{status:'cancelled',reason:'source_closed'}` but `sendToTab` attempt is harmless; remove pending via `queue.removeWhere`; send them `{status:'cancelled',reason:'source_closed'}`.
- `cancelAll(reason)`: clear timers, `queue.clearAll()`, send cancellations, `running=false`.
- Ensure `finish` is idempotent for a checkId (guard `this.current?.checkId === item.checkId`).

- [ ] **Step 4: Run all runner tests to verify they pass**

Run: `node --test tests/runner-core.test.js tests/runner-failures.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/runner.js tests/runner-failures.test.js
git commit -m "feat: handle runner failures, blocking and cancellation"
```

---

### Task 7: Image fetching

**Files:**
- Create: `src/background/image-fetch.js`
- Test: `tests/image-fetch.test.js`

**Interfaces:**
- Produces: `fetchImageBytes({url, pageUrl, fetchImpl?, timeoutMs?, maxBytes?, now?}) -> Promise<{bytes:Uint8Array,mime:string,ext:string,filename:string,source:'url'|'data'}>`
- Throws: `ImageFetchError` with `code` in `invalid_url|unsupported_scheme|http_error|not_image|too_large|timeout|network`.
- `filename` = `synthid-check-${now()}.${ext}`.

- [ ] **Step 1: Write the failing fetch test**

`tests/image-fetch.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchImageBytes } = require('../src/background/image-fetch.js');

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const ok = (bytes, type = 'image/png') => async () => new Response(bytes, { status: 200, headers: { 'content-type': type } });

test('fetches an HTTP image and derives mime/extension/filename', async () => {
  const r = await fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(png), now: () => 123 });
  assert.equal(r.mime, 'image/png');
  assert.equal(r.ext, 'png');
  assert.equal(r.filename, 'synthid-check-123.png');
  assert.deepEqual(r.bytes, png);
});

test('decodes a base64 data URL', async () => {
  const b64 = Buffer.from(jpeg).toString('base64');
  const r = await fetchImageBytes({ url: `data:image/jpeg;base64,${b64}`, pageUrl: 'https://x.test/', now: () => 1 });
  assert.equal(r.mime, 'image/jpeg');
  assert.equal(r.source, 'data');
  assert.deepEqual(r.bytes, jpeg);
});

test('rejects HTML served as an image', async () => {
  const html = new TextEncoder().encode('<!doctype html><html>nope</html>');
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(html, 'image/png') }),
    (e) => e.code === 'not_image'
  );
});

test('rejects images over maxBytes before and during the body read', async () => {
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(png), maxBytes: 4 }),
    (e) => e.code === 'too_large'
  );
  const big = new Uint8Array(100).fill(1);
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: ok(big), maxBytes: 10 }),
    (e) => e.code === 'too_large'
  );
});

test('maps 404 to http_error and abort to timeout', async () => {
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: async () => new Response('no', { status: 404 }) }),
    (e) => e.code === 'http_error'
  );
  const hang = (url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });
  await assert.rejects(
    fetchImageBytes({ url: 'https://x.test/a.png', pageUrl: 'https://x.test/', fetchImpl: hang, timeoutMs: 5 }),
    (e) => e.code === 'timeout'
  );
});

test('rejects blob: and invalid schemes', async () => {
  await assert.rejects(fetchImageBytes({ url: 'blob:https://x.test/abc', pageUrl: 'https://x.test/' }), (e) => e.code === 'unsupported_scheme');
  await assert.rejects(fetchImageBytes({ url: 'file:///tmp/a.png', pageUrl: 'https://x.test/' }), (e) => e.code === 'invalid_url');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/image-fetch.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `fetchImageBytes`**

- Parse URL with `new URL(url, pageUrl)`; allow `http:`, `https:`, `data:`; reject `blob:`/`file:`/others.
- Data URL: split `data:` metadata at first comma; base64 or percent-decoded; size check; `detectImageType(bytes, contentType)`.
- HTTP: check `content-length`; fetch with `credentials:'omit'`, `referrer: pageUrl`, `referrerPolicy:'strict-origin-when-cross-origin'`, `signal`; timeout via `setTimeout` + `AbortController`; on `AbortError` throw `timeout`.
- Read body with `response.body.getReader()` and accumulate chunks; abort when total > maxBytes.
- `detectImageType(bytes, contentType)`; null → `not_image`.
- Build filename with `now()` and `ext`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/image-fetch.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/background/image-fetch.js tests/image-fetch.test.js
git commit -m "feat: fetch and validate image bytes"
```

---

### Task 8: Chrome adapters, background bootstrap and worker stub

**Files:**
- Create: `src/background/worker-tab.js`
- Modify: `src/background.js` (replace stub)
- Create: `src/content/synthid.js` (temporary PING/RUN_CHECK stub)
- Modify: `manifest.json` (add synthid content script)
- Test: `tests/worker-tab.test.js`

**Interfaces:**
- Produces: `createWorkerAdapter({chromeApi, storage, setTimer, clearTimer, logger}) -> {ensureWorkerTab, resetToHome, sendRunCheck, focus, isAlive}`
- `ensureWorkerTab() -> Promise<{tabId:number, blocking:string|null}>`
- `resetToHome(tabId) -> Promise<void>`
- `sendRunCheck(tabId, payload) -> Promise<void>`
- `focus(tabId) -> Promise<void>`
- `isAlive(tabId) -> Promise<boolean>`
- SynthID stub: `WORKER_PING` → `{ok:true,url,path,hasInput,blocking}`; `RUN_CHECK` → after 500ms send `CHECK_RESULT` `{status:'error',errorCode:'worker_stub'}`.

- [ ] **Step 1: Write the failing worker adapter test**

`tests/worker-tab.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkerAdapter } = require('../src/background/worker-tab.js');
const { WORKER_URL } = require('../src/shared/constants.js');

function makeHarness({ storedId = null, tabUrl = WORKER_URL, pingFails = 0 } = {}) {
  const calls = [];
  const store = new Map();
  if (storedId) store.set('synthidWorkerTabId', storedId);
  let timerId = 0;
  const timers = new Map();
  let clock = 0;
  let tab = storedId ? { id: storedId, url: tabUrl, status: 'complete', windowId: 1 } : null;
  let pings = 0;
  const chromeApi = {
    tabs: {
      async get(id) {
        if (!tab || tab.id !== id) throw new Error('no tab');
        return { ...tab };
      },
      async create(opts) {
        calls.push(['create', opts]);
        tab = { id: 9, url: opts.url, status: 'complete', windowId: 1 };
        return { ...tab };
      },
      async update(id, opts) {
        calls.push(['update', id, opts]);
        if (opts.url) tab = { ...tab, url: opts.url, status: 'complete' };
        return { ...tab };
      },
      async sendMessage(id, msg) {
        calls.push(['send', id, msg.type]);
        if (msg.type === 'WORKER_PING') {
          pings++;
          if (pings <= pingFails) throw new Error('no receiver');
          return { ok: true, blocking: null };
        }
        return { started: true };
      }
    },
    scripting: {
      async executeScript(opts) { calls.push(['inject', opts.target.tabId]); return []; }
    },
    windows: { async update(id, opts) { calls.push(['window', id, opts.focused]); } }
  };
  const storage = {
    async get(key) { return store.has(key) ? { [key]: store.get(key) } : {}; },
    async set(obj) { for (const [k, v] of Object.entries(obj)) store.set(k, v); }
  };
  const adapter = createWorkerAdapter({
    chromeApi, storage,
    setTimer: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    logger: { warn() {}, debug() {} }
  });
  return {
    adapter, calls, store, chromeApi,
    tick(ms) {
      clock += ms;
      for (let i = 0; i < 100; i++) {
        for (const [id, t] of [...timers]) {
          if (t.at <= clock) { timers.delete(id); t.fn(); }
        }
        if (tab && tab.status === 'loading') tab.status = 'complete';
      }
    },
    setTab(t) { tab = t; }
  };
}

test('creates, stores and pings a new worker tab', async () => {
  const h = makeHarness();
  const res = await h.adapter.ensureWorkerTab();
  assert.equal(res.tabId, 9);
  assert.equal(h.store.get('synthidWorkerTabId'), 9);
  assert.ok(h.calls.some(c => c[0] === 'create'));
  assert.ok(h.calls.some(c => c[0] === 'send' && c[2] === 'WORKER_PING'));
});

test('reuses an existing worker tab', async () => {
  const h = makeHarness({ storedId: 9 });
  assert.equal((await h.adapter.ensureWorkerTab()).tabId, 9);
  assert.equal(h.calls.some(c => c[0] === 'create'), false);
});

test('injects the content script when ping fails', async () => {
  const h = makeHarness({ storedId: 9, pingFails: 1 });
  await h.adapter.ensureWorkerTab();
  assert.ok(h.calls.some(c => c[0] === 'inject'));
});

test('focus and reset use the expected chrome calls', async () => {
  const h = makeHarness({ storedId: 9 });
  await h.adapter.resetToHome(9);
  assert.ok(h.calls.some(c => c[0] === 'update' && c[2].url === WORKER_URL));
  await h.adapter.focus(9);
  assert.ok(h.calls.some(c => c[0] === 'window' && c[2] === true));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/worker-tab.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the worker adapter**

- `ensureWorkerTab`: read `STORAGE_KEYS.WORKER_TAB_ID`; if tab exists and URL starts with `https://synthid.com`, ensure ping; return. Otherwise create `{url:WORKER_URL, active:false}`, `tabs.update(id,{autoDiscardable:false})`, store id, poll `tabs.get` until `status==='complete'` (max 30s), ping; on failure inject `['shared/constants.js','shared/base64.js','shared/result-parser.js','content/synthid.js']` then ping again. Return `{tabId, blocking}`.
- `ping` uses `tabs.sendMessage(tabId, {type:'WORKER_PING'}, {frameId:0})`; response `{ok,blocking}`.
- `resetToHome`: `tabs.update(tabId,{url:WORKER_URL})`, wait complete, ping.
- `sendRunCheck`: `tabs.sendMessage(tabId,{type:'RUN_CHECK',payload},{frameId:0})`; if throws, inject and retry once. **Navigation guard:** retry/inject yapmadan önce `tabs.get(tabId).url` `-detection` içeriyorsa yükleme zaten başlamıştır; yeniden gönderme, başarılı say ve heartbeat/sonucu bekle.
- `focus`: `tabs.update(tabId,{active:true})`; `tabs.get` windowId; `windows.update(windowId,{focused:true})`.
- `isAlive`: `tabs.get` catch false.
- Use injected `setTimer`/`clearTimer` for polling so tests can tick.

- [ ] **Step 4: Replace `src/background.js` and add the synthid stub**

`background.js`:
- `importScripts` constants, settings, image-type, base64, image-fetch, queue, runner, worker-tab.
- Build queue with `LIMITS.MAX_QUEUE`, `LIMITS.QUEUE_TTL_MS`.
- Build worker adapter with `chrome`, a `storage.session` wrapper, `setTimeout`/`clearTimeout`.
- Build runner with adapters:
  - `fetchImage: item => fetchImageBytes({url:item.url, pageUrl:item.pageUrl})`
  - `ensureWorkerTab`, `resetWorkerTab`, `sendRunCheck`, `focusWorkerTab`, `isTabAlive`, `sendToTab`, `updateStatus`.
  - `toBase64: bytesToBase64`.
- `sendToTab` uses `chrome.tabs.sendMessage(tabId,msg,{frameId})`, catches.
- `updateStatus` writes `storage.session` `{lastResult:{status,confidence,errorCode,at}, queueLength, activeCheckId, at}`; URL, imageKey ve rawText **yazılmaz**.
- `chrome.runtime.onMessage`:
  - `CHECK_IMAGE` → `runner.accept(message.request, sender)`.
  - `GET_STATUS` → `{settings, queueLength, activeCheckId, lastResult, workerTabId: stored, workerState}`; `workerState` = stored tab `isAlive` ise `'ready'`, son sonuç `signin_required`/`terms_required` ise o durum, değilse `'closed'`.
  - `OPEN_WORKER` → `ensureWorkerTab()` then `focus`, respond `{ok:true}`.
  - `CHECK_PROGRESS`/`CHECK_RESULT` → yalnızca `sender.url` `https://synthid.com/` ile başlıyorsa `runner.handleWorkerMessage(message)`; aksi halde yok say. Her durumda `sendResponse({ok:true})`.
- Context menu on install/startup: remove all then create `{id:'synthid-check-image', title:'Bu görseli SynthID ile kontrol et', contexts:['image']}`. On click: `runner.accept({url:info.srcUrl,imageKey:info.srcUrl,pageUrl:info.pageUrl,origin:'context'}, {tab:{id:tab.id},frameId:info.frameId||0})`; kabul edilirse kaynak frame'e `{type:'CHECK_ACCEPTED',checkId,url:info.srcUrl,origin:'context'}` gönder.
- `tabs.onRemoved` → `runner.cancelForSource(tabId)`; `tabs.onUpdated` status `'loading'` and `changeInfo.url` → `runner.cancelForSource(tabId)`.
- On service worker startup: do **not** restore queue; write empty status.
- Defaults: if `storage.local.settings` missing, set `DEFAULT_SETTINGS`.
- Temporary synthid stub `src/content/synthid.js`:
  ```js
  if (!globalThis.__synthidStubInjected) {
    globalThis.__synthidStubInjected = true;
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg.type === 'WORKER_PING') {
        sendResponse({ ok: true, url: location.href, path: location.pathname, hasInput: !!document.querySelector('input[type=file]'), blocking: null });
        return;
      }
      if (msg.type === 'RUN_CHECK') {
        chrome.runtime.sendMessage({ type: 'CHECK_RESULT', checkId: msg.payload.checkId, result: { status: 'error', errorCode: 'worker_stub' } });
        sendResponse({ started: true });
      }
    });
  }
  ```
- Manifest add:
  ```json
  {
    "matches": ["https://synthid.com/*"],
    "js": ["src/shared/constants.js", "src/shared/result-parser.js", "src/content/synthid.js"],
    "run_at": "document_idle"
  }
  ```

- [ ] **Step 5: Run worker-tab tests and all tests**

Run: `node --test tests/worker-tab.test.js && npm test`
Expected: PASS.

- [ ] **Step 6: Manual smoke test**

1. `chrome://extensions` → Load unpacked → `synthid-ai-check`.
2. Popup → "SynthID sekmesini aç"; worker tab opens at synthid.com.
3. Service worker console: `chrome.storage.session.get(null)` shows `synthidWorkerTabId`.
4. Right-click an image on any page → "Bu görseli SynthID ile kontrol et"; service worker console should log the stub result (`worker_stub`) and the worker tab should be reused. No page overlay yet.

- [ ] **Step 7: Commit**

```bash
git add src/background.js src/background/worker-tab.js src/content/synthid.js manifest.json tests/worker-tab.test.js
git commit -m "feat: wire background worker tab and stub flow"
```

---

### Task 9: Page content script, overlay and image selection

**Files:**
- Create: `src/content/image-candidate.js`
- Create: `src/content/overlay.css.js`
- Create: `src/content/overlay.js`
- Create: `src/content/page.js`
- Create: `tests/fixtures/image-page.html`, `tests/fixtures/frame.html`, `tests/fixtures/images/landscape.jpg`, `tests/fixtures/images/icon.png`
- Modify: `manifest.json` (add all-urls content script)
- Test: `tests/image-candidate.test.js`

**Interfaces:**
- Produces: `isCandidateImageData({naturalWidth,naturalHeight,renderedWidth,renderedHeight,alt,isSvg,hidden},minSize) -> boolean`
- Produces: `isCandidateImage(img,minSize) -> boolean`
- Produces: `resolveImageUrl(img,baseUrl) -> string|null`
- Produces: `makeImageKey({url,pageUrl,index}) -> string`
- Produces: `SynthIDCheck.createOverlay(callbacks) -> overlay API` (`showHover`, `hideHover`, `setPending`, `setResult`, `showToast`, `reposition`, `setDisplayMode`, `destroy`)

- [ ] **Step 1: Write the failing image-candidate test**

`tests/image-candidate.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { isCandidateImageData, resolveImageUrl, makeImageKey } = require('../src/content/image-candidate.js');

const base = { naturalWidth: 800, naturalHeight: 600, renderedWidth: 500, renderedHeight: 375, alt: 'photo', isSvg: false, hidden: false };

test('accepts a large visible raster image', () => {
  assert.equal(isCandidateImageData(base, 96), true);
});

test('rejects small natural size, small rendered size, empty alt, SVG and hidden images', () => {
  assert.equal(isCandidateImageData({ ...base, naturalWidth: 60, naturalHeight: 60 }, 96), false);
  assert.equal(isCandidateImageData({ ...base, renderedWidth: 60, renderedHeight: 45 }, 96), false);
  assert.equal(isCandidateImageData({ ...base, alt: '' }, 96), false);
  assert.equal(isCandidateImageData({ ...base, isSvg: true }, 96), false);
  assert.equal(isCandidateImageData({ ...base, hidden: true }, 96), false);
});

test('resolves currentSrc, largest srcset, lazy attributes and data URLs', () => {
  assert.equal(resolveImageUrl({ currentSrc: 'https://e.com/current.jpg', src: 'https://e.com/src.jpg' }, 'https://e.com/'), 'https://e.com/current.jpg');
  assert.equal(resolveImageUrl({ srcset: 'a.jpg 300w, b.jpg 1200w', src: 'a.jpg' }, 'https://e.com/page'), 'https://e.com/b.jpg');
  assert.equal(resolveImageUrl({ dataset: { src: '/lazy.jpg' }, src: '' }, 'https://e.com/page'), 'https://e.com/lazy.jpg');
  assert.equal(resolveImageUrl({ src: 'data:image/png;base64,AAAA' }, 'https://e.com/'), 'data:image/png;base64,AAAA');
});

test('makes stable keys for URL and inline images', () => {
  assert.equal(makeImageKey({ url: 'https://e.com/a.jpg', pageUrl: 'https://e.com/', index: 0 }), 'https://e.com/a.jpg');
  assert.equal(makeImageKey({ url: 'blob:https://e.com/abc', pageUrl: 'https://e.com/', index: 3 }), 'https://e.com/#inline-3');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/image-candidate.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `image-candidate.js`**

`isCandidateImageData` checks: `naturalWidth >= minSize`, `naturalHeight >= minSize`, `renderedWidth >= minSize`, `renderedHeight >= minSize`, non-empty `alt`, `!isSvg`, `!hidden`.
`isCandidateImage(img,minSize)` extracts `naturalWidth/Height`, `getBoundingClientRect()`, `alt`, `isSvg` (src/currentSrc endsWith `.svg` or data:image/svg), hidden (`getComputedStyle` display/visibility/opacity or `getClientRects().length===0`).
`resolveImageUrl`: if `srcset` has a candidate → largest; else `currentSrc`; else `src`; else `dataset.src/data-src/data-original/data-lazy-src`; resolve relative with `new URL`; return null for empty/invalid. Data/blob pass through.
`makeImageKey`: URL unless `blob:`/`data:` → `${pageUrl}#inline-${index}`.

- [ ] **Step 4: Implement overlay**

`overlay.css.js` exports a CSS string (dark pill, purple accent, badge colors, popover, toast, spinner). `overlay.js`:
- Creates a host with `position: fixed; inset: 0; pointer-events: none; z-index: 2147483647`, shadow root, `adoptedStyleSheets`.
- Hover button: `button` with "AI Check"; `aria-label="Bu görseli SynthID ile kontrol et"`; click calls `onCheck(img)`; `pointerenter` cancels hide.
- `setPending(img,label)`: badge with spinner and label.
- `setResult(img,result)`: badge with `labelForStatus`, `colorForStatus`; click opens popover.
- Popover: status label, confidence text, partner, `DISCLAIMER`, `rawText` in `<pre>` via `textContent`, buttons "synthid.com'da aç" (`onOpenWorker`) and "Yeniden kontrol et" (`onRetry(img)`); Esc closes.
- `showToast(text,{status,sticky,duration})`: bottom-right; auto-dismiss 6s unless sticky.
- `reposition()`: rAF-throttled; updates hover and badges from `getBoundingClientRect`; clamps to viewport; hides if image disconnected/hidden.
- `setDisplayMode(mode, images)`: always mode creates a small badge per candidate; hover mode removes them.
- Fullscreen: move host into `document.fullscreenElement` on `fullscreenchange`.

- [ ] **Step 5: Implement `page.js`**

- Load settings `chrome.storage.local.get('settings')`; normalize; if disabled/origin disabled, do nothing.
- `createOverlay({onCheck:(img)=>startCheck(img), onRetry:(img)=>startCheck(img,{force:true}), onOpenWorker:()=>chrome.runtime.sendMessage({type:'OPEN_WORKER'})})`.
- `const pending = new Map(); const cache = new Map(); const states = new WeakMap();`
- `startCheck(img, {force=false, origin='hover'}={})`:
  - `const url = resolveImageUrl(img, location.href);`
  - If no url → toast "Görsel adresi bulunamadı".
  - If `blob:` → `fetch(url)` ile blob'u al, `FileReader.readAsDataURL` ile data URL'e çevir ve bu data URL'i `url` olarak gönder; başarısızsa toast.
  - `imageKey = makeImageKey({url: originalUrl,pageUrl:location.href,index:[...document.images].indexOf(img)})`.
  - `chrome.runtime.sendMessage({type:'CHECK_IMAGE', request:{url: sendUrl,imageKey,pageUrl:location.href,width:img.naturalWidth,height:img.naturalHeight,origin}})`.
  - On `{accepted,checkId,error}`: if error toast; else `pending.set(checkId,{img,url})`, overlay.setPending. Ardından her pending için **100 sn**'lik yerel bir timer kur ve kayda ekle; sonuç gelmezse `{status:'timeout',errorCode:'client_timeout'}` ile rozeti güncelle ve pending'ten sil. Bu, service worker ölümü veya kayıp sonuç durumunu kapatır.
- On `CHECK_RESULT`: find pending; `clearTimeout(entry.timer)`, `overlay.setResult(img,result)`, cache URL, delete pending. If no pending, find an image whose `makeImageKey`/`resolveImageUrl` matches `result.imageKey`/`result.url`; if found setResult; else toast result label.
- On `CHECK_ACCEPTED`: for context menu, `pending.set(checkId,{img:null,url})`; `overlay.showToast('Kontrol ediliyor…',{sticky:true})`.
- On `CHECK_PROGRESS`: update pending label "Kontrol ediliyor…" (optional).
- `pointerover/pointerout` delegation: find `img`, `isCandidateImage`, show/hide overlay hover with 150ms hide delay.
- `MutationObserver` debounce 250ms for always mode; `IntersectionObserver` for visible images; `scroll`/`resize` → overlay.reposition.
- Cache: TTL 10min, max 50; on hit apply result without request unless `force`.
- `storage.onChanged`: update settings; if disabled, overlay.destroy(); if re-enabled and initialized, reinit.
- Context menu message `CHECK_CONTEXT_IMAGE` isn't needed because background handles context menu directly; page gets `CHECK_ACCEPTED` and `CHECK_RESULT`.

- [ ] **Step 6: Update manifest and create manual fixture**

Manifest add (before synthid content script):

```json
{
  "matches": ["<all_urls>"],
  "exclude_matches": ["https://synthid.com/*"],
  "js": [
    "src/shared/constants.js",
    "src/shared/settings.js",
    "src/shared/strings.tr.js",
    "src/shared/srcset.js",
    "src/content/image-candidate.js",
    "src/content/overlay.css.js",
    "src/content/overlay.js",
    "src/content/page.js"
  ],
  "run_at": "document_idle",
  "all_frames": true
}
```

Create `tests/fixtures/image-page.html` with a large image, a rendered-small image, a 32px icon, a srcset image, a lazy image and an iframe to `frame.html`. Create `frame.html` with a large image. Generate `landscape.jpg` (800×600) and `icon.png` (32×32) with Pillow.

- [ ] **Step 7: Run tests and manual overlay test**

Run: `node --test tests/image-candidate.test.js && npm test`
Expected: PASS.

Manual:
1. `python3 -m http.server 8787 --directory tests/fixtures`
2. Open `http://localhost:8787/image-page.html`.
3. Hover the large image → "AI Check" pill appears at top-right; small/icon images have none.
4. Click → pending badge; background (Task 8 stub) returns `worker_stub` error → red "Sonuç okunamadı" badge.
5. Click badge → popover shows disclaimer and raw text; Esc closes.
6. Reload and set popup setting `displayMode:'always'` in `chrome.storage.local`; small "AI" badges appear on large images only.
7. Right-click the large image → "Bu görseli SynthID ile kontrol et"; toast "Kontrol ediliyor…" then error toast.

- [ ] **Step 8: Commit**

```bash
git add manifest.json src/content/image-candidate.js src/content/overlay.css.js src/content/overlay.js src/content/page.js tests/image-candidate.test.js tests/fixtures
git commit -m "feat: add page overlay and image selection"
```

---

### Task 10: Real SynthID worker automation

**Files:**
- Modify: `src/content/synthid.js` (replace stub)
- Create: `src/content/synthid-selectors.js`
- Modify: `manifest.json` (add selectors file before synthid.js)
- Test: manual live + existing parser tests

**Interfaces:**
- `WORKER_PING` response: `{ok:true,url,path,hasInput,blocking}`
- `RUN_CHECK` response: `{started:true}` or `{started:false,error}`
- Sends: `CHECK_PROGRESS {checkId}` every 5 sn; `CHECK_RESULT {checkId,result:{status,confidence,partner,quotaText,rawText,durationMs}}`.

- [ ] **Step 1: Manual DOM recon (1 live upload)**

1. Open synthid.com in the worker tab and sign in.
2. Upload one test image manually.
3. Confirm the result page text contains one of the markers from `tests/fixtures/result-texts.json`.
4. Inspect the file input, upload panel and result card; update `synthid-selectors.js` if needed. Do not auto-accept terms or cookies.

- [ ] **Step 2: Implement `synthid-selectors.js`**

```js
FILE_INPUT = 'input[type="file"]'
UPLOAD_PANEL = ['.upload-panel', '[aria-label="File upload area"]']
RESULT_CARD = ['mat-card', '.mat-mdc-card', '[class*="card"]']
```

Helpers: `findFileInput()`, `findUploadPanel(input)`, `findResultCard()` (text contains a marker).

- [ ] **Step 3: Implement the worker script**

- Guard `globalThis.__synthidAiCheckInjected`.
- `ACTIVE_KEY = 'synthidAiCheckActive'`.
- `ping`: `{ok:true,url,path,hasInput:!!findFileInput(),blocking: blockingStatus()}` where `blockingStatus` parses `document.body.innerText` and returns only `signin_required|terms_required`.
- `RUN_CHECK`:
  - if `location.pathname !== '/'` → `{started:false,error:'not_home'}`.
  - if busy → `{started:false,error:'busy'}`.
  - if `blockingStatus()` → send result with that status, return `{started:true}`.
  - wait for file input (15 sn).
  - decode base64 with `base64ToBytes`; `new File([bytes],filename,{type:mime})`; `DataTransfer`; assign `input.files`; dispatch `change` then `input`.
  - wait for path `/image-detection` or "Detecting..." up to 10 sn; bu sırada `parseSiteText` `signin_required`, `terms_required` veya `error` döndürürse (ör. "Unsupported file type") hemen sonucu bildir; if not, dispatch `dragover`, `dragenter`, `drop` on the upload panel with a `DragEvent` + DataTransfer; wait again.
  - if still not started → result `{status:'error',errorCode:'upload_not_started'}`.
  - `sessionStorage.setItem(ACTIVE_KEY, JSON.stringify({checkId,startedAt:Date.now()}))`.
  - poll every 500 ms: `parseSiteText(document.body.innerText)`; every 5 sn `chrome.runtime.sendMessage({type:'CHECK_PROGRESS',checkId})`; on terminal status send `CHECK_RESULT` with raw text/confidence/partner/quotaText/durationMs; clear sessionStorage.
  - 90 sn timeout → `{status:'timeout'}`.
- On load: if `sessionStorage` active and path includes `-detection`, set `running=true` and resume polling with stored checkId; if path `/`, clear. `RUN_CHECK` while `running` returns `{started:false,error:'busy'}`; stale/foreign active entries are cleared before a new run.
- `sendResult` uses `chrome.runtime.sendMessage`; catch if extension reloaded.
- Do not click sign-in/terms/cookie banners.
- `extractRawText`: use `document.body.innerText`; for the result page it contains the card; trim to 2000 chars.

- [ ] **Step 4: Update manifest and run tests**

Add `"src/shared/base64.js"` and `"src/content/synthid-selectors.js"` before `"src/content/synthid.js"` in the synthid content script; `worker-tab.js` injection listesine de `src/content/synthid-selectors.js` ekle. Run `npm test`; expected PASS (parser/fixtures unchanged).

- [ ] **Step 5: Live end-to-end test (remaining 3 live uploads)**

Use the local fixture page or any page:
1. **Detected:** a Gemini/Imagen-generated image → badge "SynthID: var", confidence in popover.
2. **Not detected:** a normal photo → "SynthID izi yok" + disclaimer.
3. **Low resolution:** a thumbnail/small image ≥96 px rendered → "Çözünürlük düşük" or "Yetersiz ayrıntı".
4. **Sign-in:** sign out of synthid.com, click AI Check → worker tab focuses; badge "Giriş gerekli"; no upload. Sign back in.
5. **Terms:** in the worker tab run `localStorage.removeItem('firstTime')`, reload, click → "Şartlar gerekli"; accept manually; retry.
6. **Quota:** if the site reports quota, verify "Kota aşıldı" and reset text; do not retry.
7. **Worker restart:** close the worker tab, click → recreated. Stop the service worker in `chrome://serviceworker-internals`, click → active check cancels with "Kontrol kesildi" and the worker tab id is preserved.
8. **SPA/iframe:** test the fixture page iframe and a lazy-loaded image; badge lands on the correct image.

- [ ] **Step 6: Commit**

```bash
git add manifest.json src/content/synthid.js src/content/synthid-selectors.js
git commit -m "feat: automate SynthID upload and result parsing"
```

---

### Task 11: Popup, README, manual checklist and final verification

**Files:**
- Modify: `src/popup/popup.html`, `src/popup/popup.css`, `src/popup/popup.js`
- Create: `README.md`
- Create: `tests/manual-checklist.md`
- Test: manual + `npm test`

**Interfaces:**
- Popup reads `GET_STATUS`; writes `settings` to `chrome.storage.local`; sends `OPEN_WORKER`.
- Settings UI: enabled toggle, display mode (`hover`/`always`), min size (64/96/128/160), "Bu sitede kapat/aç", "SynthID sekmesini aç", first-run warning ("Anladım").

- [ ] **Step 1: Build the popup UI**

- HTML sections: header, status card ("SynthID sekmesi", "Kuyruk", "Son kontrol"), settings form, site toggle, warning footer, "Anladım" first-run block. `popup.html` `../shared/constants.js`, `../shared/settings.js` ve `../shared/strings.tr.js` dosyalarını `popup.js`'ten önce yükler.
- `popup.js`: `GET_STATUS` on load and every 2 sn; render queue `n/3`, worker state (`hazır` / `kapalı` / `giriş bekliyor`), last result with `labelForStatus`; settings change handlers write `{settings:{...}}`; site toggle uses `chrome.tabs.query({active:true,currentWindow:true})` origin and updates `disabledOrigins`; open worker button; consent button.
- `popup.css`: compact 320px card, purple accent, accessible contrast; no external assets.

- [ ] **Step 2: Write README**

Include:
- What it does and the SynthID-vs-general-AI limitation.
- ToS warning: site terms prohibit automation; account suspension risk; personal use; no quota evasion.
- Install: `chrome://extensions` → Developer mode → Load unpacked → `synthid-ai-check`.
- First use: sign in at synthid.com in the worker tab; accept terms manually; then click AI Check.
- Behavior: hover button, min 96px, queue max 3, 20MB, 90s timeout; no auto sign-in/terms; "not detected" disclaimer.
- Privacy: images only sent to synthid.com on click; no telemetry; settings only stored.
- Testing: `npm test`; manual checklist path.
- Troubleshooting: no button (size/alt/site disabled), worker sign-in, quota, site UI changes (`synthid-selectors.js` / `result-parser.js`), service worker restart.
- No runtime packages; Node >=20; if adding dev tools use latest stable.

- [ ] **Step 3: Write the manual checklist**

Copy the 17 manual tests from the spec (section 9) into `tests/manual-checklist.md` with checkboxes and expected results, including the 4-live-upload budget. Add the popup settings tests, context menu, keyboard path, and screenshot-free DOM fixture tests.

- [ ] **Step 4: Final verification**

Run:

```bash
npm test
```

Expected: all tests PASS.

Manual:
1. Load unpacked from a clean profile (or disable/re-enable).
2. `http://localhost:8787/image-page.html`: hover, always mode, small images, iframe, context menu.
3. Task 10'da yapılan 4 canlı yüklemenin sonuçlarını doğrula; **yeni canlı yükleme yapma** (bütçe 4). Giriş/şart durumlarını yükleme yapmadan test et.
4. Check service worker console for uncaught errors; worker tab reused; no duplicate checks.
5. `chrome.storage.local.get(null)` contains only `settings`; `chrome.storage.session` contains worker id/status; no image data or URLs.
6. Confirm no `innerHTML` with site text: `grep -R "innerHTML" src/` (only static extension markup allowed).

- [ ] **Step 5: Commit**

```bash
git add src/popup README.md tests/manual-checklist.md
git commit -m "feat: add popup, docs and manual checklist"
```

---

## Self-Review

- **Spec coverage:** Task 1 (manifest/permissions/settings), 2 (image type/srcset/base64), 3 (result statuses/labels), 4–6 (queue/runner/limits/blocking/cancellation), 7 (fetch/20 MB), 8 (worker tab/background/context menu), 9 (overlay/image selection/iframe/a11y), 10 (SynthID upload/result), 11 (popup/privacy/docs/final). All spec sections map to a task.
- **Type consistency:** `checkId`, `imageKey`, `tabId`, `frameId`, `blocking`, `errorCode`, `status` names are used consistently across queue, runner, worker adapter, background and content scripts.
- **Review Focus tests:** Task 3/6/10 cover sign-in/terms/quota; Task 7/9 cover cross-origin/HTML; Task 6/8/11 cover worker/source lifecycle; Task 9/11 cover SPA/lazy/iframe; Task 7/5/6 cover 20 MB.
- **Proportion:** Plan specifies interfaces, tests and behaviors; it does not transcribe full implementations. UI code is described by component responsibilities and manual checks rather than line-by-line bodies.
