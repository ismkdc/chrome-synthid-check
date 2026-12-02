# SynthID AI Check — Chrome Extension Design

- Date: 2026-12-02 (revised the same day: worker window, Twitter/X support,
  sign-in race fix, simplified popup, English UI)
- Status: Implemented and working against the live site
- Scope: Chrome (Manifest V3), personal use, not published
- Chosen approach: **A — synthid.com worker page + automating the site's own
  interface**, running in a minimized window that closes when idle

## 1. Goal and rationale

While browsing, the user wants to check images with Google's SynthID Detector
in one click: download the image, upload it to synthid.com with the existing
session and show the result on the image. SynthID looks for the watermark that
Google and its partners (OpenAI, NVIDIA, Kakao, …) embed in AI-generated
media; it is not a general "is this AI?" classifier.

The user chose this knowing that automating the site violates synthid.com's
additional terms and that the account could be suspended. The extension keeps
that risk low: one image at a time, low volume, always triggered by the user;
no quota workarounds and no bulk queries.

## 2. Scope

### Goals

- Show an **AI Check** button on `<img>` images on hover.
- On click, take the file **closest to the original** and send it to
  synthid.com.
- Use the existing synthid.com session in the user's browser.
- Show the result as a persistent badge plus a details popover on the image.
- English UI with clear, non-misleading result text.
- One check at a time, at most 3 waiting; no image is ever sent without a
  user action.

### Non-goals

- General AI image detection or signals other than SynthID.
- Bulk/scan mode, "check every image on the page", automatic checks while
  scrolling (explicitly rejected again on 2026-12-02: quota, account risk,
  privacy and misleading results).
- Video, audio and text checks (v1 is images only).
- Calling SynthID's private API directly (see §12).
- Chrome Web Store publishing or remote updates.
- Bypassing sign-in, terms or quota checks.
- Presenting a result as a definitive "not AI".

### Anti-goals

- Uploading an image without a click.
- Multiple accounts, IP rotation or concurrent requests to dodge the quota.
- Showing "SynthID not detected" as "the image was not made with AI".
- Breaking page layout, blocking image clicks or slowing the page down.
- Printing site text with `innerHTML` (XSS / untrusted content).

## 3. Constraints and risks

- **ToS risk:** synthid.com's additional terms forbid automated submissions,
  programmatic use of the interface, scraping and using the frontend as an
  API. The extension drives the interface with the user's own session; this
  can still count as a violation. The user accepted the risk. The README and
  the popup show the warning.
- **No official API:** Google Cloud's AI Content Detection API is in preview
  for selected partners only, so we depend on the site's interface rather than
  private endpoints.
- **Session:** the site requires Google/Apple/ChatGPT sign-in (Firebase Auth).
  The extension never signs in; it uses the existing session and asks the user
  to sign in when there is none.
- **Terms:** on first use the site may show the "Welcome to the SynthID
  Detector" terms dialog. The extension never accepts it.
- **Quota:** the site enforces a per-user image quota. The extension shows the
  quota error as is and never retries automatically.
- **Image quality:** detection wants the original/high-quality file.
  Thumbnails, re-compressed images or canvas copies lower the result quality.
  The original URL is preferred; canvas is a last resort and is flagged in the
  result details.
- **Scope limit:** SynthID only finds partner watermarks. "Not detected" does
  not prove an image is not AI; the UI repeats this with every result.
- **Site changes:** the result page DOM and texts may change. Selectors and
  texts live in one place; if a result cannot be read the user sees "Could not
  read result".
- **MV3 lifetime:** the service worker can be stopped when idle. During a check
  the worker content script sends a heartbeat every 5 s; state lives in
  `chrome.storage.session`.
- **Permission breadth:** downloading images needs the `<all_urls>` host
  permission. Fetches happen only after a click; images and URLs are never
  stored.
- **Browser:** desktop Chrome only.

## 4. Approaches

### A. Worker page + site interface automation (chosen)

A `https://synthid.com/` page runs in the background. The extension downloads
the image bytes and hands them to the synthid.com content script, which gives
the file to the site's `<input type="file">` like a normal selection. The site
runs its own upload, session and result flow; the script reads the result
card from the DOM.

- Pro: uses the real session; the site handles sign-in, terms and its
  anti-abuse checks.
- Con: 5–15 s per check, one at a time, a visible (minimized) worker window,
  fragile against DOM changes.

### B. Separate minimized window (adopted on top of A)

The worker page runs in its own minimized window instead of a background tab
in the user's window, and the window closes when the queue drains (§6.3).

### C. Direct internal API (investigated and rejected, 2026-12-02)

Calling the `content-push` upload endpoint and the `batchexecute` RPC
`vZ4jac` directly, without any page.

Findings from the site's public JavaScript (image-detection module
`tGd71e`):

- The upload (`content-push.googleapis.com/upload/`) works without a session.
- The detection RPC is authorised by a Firebase ID token **and** a Google WAA
  (BotGuard) attestation snapshot bound to the uploaded blob, sent in the
  `x-goog-ext-525006476-jspb` header.
- Building that token outside the page would mean defeating Google's anti-bot
  protection — rejected. Capture-and-replay does not work either, because the
  token is bound to each blob.
- The request/response schema is known (see §6.6) and could be used later to
  read results from the RPC response inside a real synthid.com page instead of
  from DOM text.

### D. Semi-automatic helper (rejected)

Copy the image to the clipboard and open synthid.com, leaving paste and result
to the user. Lowest ToS risk, but it does not meet "show the result".

## 5. User experience

### 5.1 Flow

1. The user hovers over a meaningful image of at least 96×96 CSS px.
2. **AI Check** appears in the image's top-right corner.
3. Click. The button turns into "Checking…" with a small progress badge.
4. The extension downloads the image (original URL when possible) and hands it
   to the worker. If there is no worker, a minimized window is created.
5. If the site needs sign-in or terms, the worker window comes to the front and
   the badge says "Sign-in required" / "Accept terms first". The user finishes
   that step on the site and clicks again.
6. When the result arrives a persistent badge appears: "AI detected", "No
   SynthID", "Unsure", "Low resolution", "Quota exceeded", "Could not read
   result", etc.
7. Clicking the badge opens the details: status, confidence (if any), partner
   (if any), the site's raw message, the "SynthID only finds watermarks"
   disclaimer, "Open synthid.com" and "Check again".
8. The same image URL is served from a 10-minute cache; "Check again" forces a
   new check.
9. Keyboard/accessibility path: right-click the image → **Check this image
   with SynthID** (also reachable with the menu key). The result appears as a
   badge when the image is found, otherwise as a toast in the bottom-right.

### 5.2 Button and badge

- Default: **hover** mode — a single shared button shown only while the
  pointer is over an image; no per-image DOM buttons.
- "Always" mode: a small badge on every eligible image.
- Result badges are positioned per image and updated with
  `requestAnimationFrame` on scroll.
- Badges hide when the image leaves the viewport and come back with it.
- Everything renders inside a shadow DOM, isolated from page CSS, on a
  `pointer-events: none` layer; only the button and popover are clickable.
- The image's own click behaviour (lightbox, link) is preserved; button clicks
  call `stopPropagation`.
- Accessibility: real `<button>`, `aria-label`, keyboard focus, Esc closes the
  popover, results announced through `aria-live`.
- Fullscreen: on `fullscreenchange` the overlay moves into the fullscreen
  element.

### 5.3 Which images?

Included:
- `<img>` with `naturalWidth`/`naturalHeight` ≥ 96 px and rendered size ≥
  96×96 CSS px.
- Images resolvable from `src`, `currentSrc`, `srcset` or lazy-load data
  attributes.
- **Twitter/X (React Native Web):** the photo is a `background-image` on a
  sibling `<div>` and the real `<img>` sits underneath at `opacity: 0`. Such an
  image counts as visible when a sibling's background URL matches its `src`.
  Hover is resolved with `document.elementsFromPoint`, so the `<img>` under the
  covering `<div>` is found.

Excluded:
- `alt=""` and decorative images.
- SVG, 1×1 tracking pixels, data-URI SVGs.
- Hidden images (`display:none`, `visibility:hidden`, opacity 0 without a
  background twin).
- synthid.com itself and the extension's own UI.
- CSS backgrounds in general, `<canvas>`, `<video poster>` (future).

### 5.4 Result states and labels

| Site marker / state | Badge text | Colour | Meaning |
|---|---|---|---|
| `SynthID was detected` | AI detected | purple | Partner watermark found |
| `SynthID was not detected` | No AI watermark | neutral grey | No watermark; does not mean "not AI" |
| `Unsure` | Unsure | amber | Weak/uncertain signal |
| `Low resolution` | Low resolution | amber | Needs a higher-resolution file |
| `Not enough details` | Not enough detail | amber | Not enough detail for the watermark |
| `Low quality` | Low quality | amber | Needs a better-quality file |
| `Empty file` | Empty file | red | File could not be read |
| `Quota exceeded` | Quota exceeded | red | Site quota; reset time shown if given |
| `Something went wrong` | Could not read result | red | Site error |
| Sign-in dialog / no saved session | Sign-in required | blue | Worker window comes to the front |
| Terms dialog | Accept terms first | blue | Worker window comes to the front |
| Timeout | Timed out | red | No result within 90 s |

Every "No AI watermark" and "Unsure" result shows: "SynthID only finds watermarks
from Google and its partners. 'No AI watermark' does not prove the image was not
made with AI."

### 5.5 Popup

Kept deliberately small, styled like Chrome's own menus (system font, neutral
colours, light/dark):

- Header: "SynthID AI Check" and the main on/off switch.
- "On <site>" switch (per-origin disable list).
- "Button": segmented control, On hover (default) / Always.
- One status line only when relevant: "Checking… N waiting" or "Last check:
  …".
- A sign-in/terms notice with "Open synthid.com" only when a check was
  blocked.
- First-run terms notice, dismissed with "Got it".
- Footer: the "No AI watermark ≠ not AI" reminder and a "synthid.com account" link
  that opens the worker window for signing in.
- Removed in the redesign: queue counter, worker state, minimum image size
  setting (kept internally at 96 px).

## 6. Architecture

### 6.1 Components

- `background.js` (service worker): queue, concurrency, timeouts; image
  download and MIME detection; worker window lifecycle; message routing; image
  context menu.
- `content/page.js`: finds eligible images, hover button, badges, popover;
  resolves the image URL (with canvas fallback); per-frame result cache.
- `content/image-candidate.js`: eligibility, background-twin detection,
  URL resolution and the Twitter `name=orig` upgrade.
- `content/synthid.js`: on synthid.com, waits for the session, hands the bytes
  to the file input (drop fallback), watches sign-in/terms/quota/result DOM,
  sends heartbeats and the parsed result.
- `content/synthid-auth.js`: waits until the site has restored the Firebase
  session (§6.5).
- `shared/`: constants, MIME detection, srcset picking, result parser, English
  labels (`strings.js`).
- `popup/`: settings, status line, opening synthid.com.

### 6.2 Data flow

```
[Image page]
  hover → AI Check
    │ CHECK_IMAGE {url, pageUrl, width, height}
    ▼
[background.js]
  download image (credentials: omit, referrer: pageUrl)
  MIME + file name, 20 MB limit
  queue (1 active, max 3 waiting)
    │ RUN_CHECK {base64, mime, filename}
    ▼
[minimized synthid.com window / content/synthid.js]
  wait for the Firebase session
  input.files = File; change event (drop fallback)
  watch /image-detection + result card
  heartbeat (5 s)
    │ CHECK_PROGRESS / CHECK_RESULT {status, confidence, ...}
    ▼
[background.js]
    │ CHECK_RESULT {checkId, result}
    ▼
[Image page]
  badge + popover
```

- The page content script does not keep a message port open; background
  replies `{accepted, checkId}` immediately and sends the result later with
  `tabs.sendMessage`.
- A second click on the same image joins the running check.

### 6.3 Worker window lifecycle

- `workerTabId`, `workerWindowId` and `workerShown` live in
  `chrome.storage.session`.
- Created with `chrome.windows.create({url: 'https://synthid.com/', type:
  'normal', state: 'minimized', focused: false})`; the tab gets
  `autoDiscardable: false`. No tab is added to the user's windows and focus is
  not stolen.
- If the content script is not ready it is injected with
  `chrome.scripting.executeScript` (paths match the manifest; a unit test
  keeps them in sync).
- Before each check the page goes back to `/` and waits for the input.
- When the queue drains (runner `releaseWorker`) the worker closes.
  Back-to-back checks reuse it. Failed, timed-out and cancelled checks close
  it too.
- Only a window the extension created is closed, and only when the worker tab
  is its only tab; if the user moved the tab elsewhere, only the tab closes.
- On a sign-in/terms block, or via the popup's "synthid.com account" link, the
  window is set to `state: 'normal'`, focused and marked `workerShown`; it is
  then never closed automatically.
- If the user closes it, the next check creates a new one.
- Risk: Chrome throttles timers in hidden (minimized) pages to ~1 s and stops
  `requestAnimationFrame`. Polling (500 ms) and heartbeat (5 s) tolerate this;
  whether the site itself stalls is part of the live test.

### 6.4 Image resolution and transfer

Order:
1. Largest `srcset` width candidate, or `currentSrc`.
2. Lazy-load attributes (`data-src`, `data-original`, `data-lazy-src`).
3. In-page `fetch` (same origin / CORS allowed).
4. Canvas copy (last resort, with a re-encoding warning).

Known CDNs are upgraded to the original size: `pbs.twimg.com/media/*` gets
`name=orig` (or the legacy `:orig` suffix). Avatars are left alone.

- The queue never holds image bytes; a waiting item has only URL, MIME hint,
  size, source tab/frame and timestamp. Download starts when the item leaves
  the queue (20 s timeout).
- Background fetch: `credentials: 'omit'`, `referrer: pageUrl`,
  `referrerPolicy: 'strict-origin-when-cross-origin'`.
- `blob:` URLs are read by the page content script and sent as base64;
  `data:` URLs are decoded directly.
- Non-image `Content-Type` or mismatching magic bytes is an error; an HTML
  error page is never taken for an image.
- Supported MIME: jpeg, png, webp, avif, gif, bmp, tiff, heic, heif. File name
  `synthid-check-<timestamp>.<ext>`.
- Limit 20 MB. Images are never downscaled (it could damage the watermark).

### 6.5 Automating the synthid.com page

1. If `location.pathname !== '/'` go home and wait for the input.
2. If a sign-in or terms dialog is visible, stop and report
   `signin_required` / `terms_required`; nothing is clicked or accepted. The
   active check ends as blocked, the queue is cleared and the user clicks
   again later.
3. Wait for `input[type=file]` (up to 15 s).
4. **Wait for the session (fix for "keeps asking to sign in"):** the site's
   auth store starts as signed out and Firebase restores the saved session a
   moment later. Uploading in that gap opens the "Please sign in before
   detection" dialog even for a signed-in user, and a fresh worker page hit
   this on almost every check.
   - Look for a saved Firebase user (`firebase:authUser:*`) in localStorage
     or in the `firebaseLocalStorageDb` IndexedDB. The database is only
     opened if `indexedDB.databases()` lists it, so it is never created.
   - No saved user → `signin_required` immediately.
   - Saved user → wait (up to 15 s) until the app has rendered and the
     header's "Sign in" button is gone; otherwise report `signin_required`
     (expired session).
5. Build a `File` with `DataTransfer`, assign `input.files`, dispatch `change`
   and `input`.
6. If `/image-detection` is not reached within 10 s, try a `drop` event on the
   upload panel; if that fails too, report "upload not started".
7. Watch the result card for up to 90 s every 500 ms; heartbeat every 5 s.
8. Take the first known marker; extract status, confidence and raw text; send
   once and stop.
9. On timeout send `timeout`.

- Text markers live in `shared/result-parser.js`, DOM selectors in
  `content/synthid-selectors.js`, sign-in detection in
  `content/synthid-auth.js`.
- The Google cookie notice is never accepted or dismissed automatically.
- Site text is never inserted with `innerHTML`; `textContent` only.

### 6.6 Result parsing

- `parseSiteText(text)` checks, in order: sign-in, terms, quota, empty file,
  low resolution, not enough detail, low quality, detected, not detected,
  unsure, error.
- Confidence: `/SynthID confidence:\s*(Very High|High|Mid)/i`.
- Partner: text after "This media was made or edited with …".
- Raw message: up to 2000 characters, shown in the details.
- Watching starts only after the file is submitted, to avoid matching the
  home page FAQ.
- Known RPC schema (for a future response-based parser): response field 1 →
  field 5 → result with verdict (3 detected, 2 not detected, 1 abstention),
  reason (1 empty, 2 low resolution, 3 not enough detail, 5 low quality,
  6 possible tampering), confidence enum (6/5/4 = Very High/High/Mid) and
  partner fields 11/12; quota under field 7.

### 6.7 Queue, timeouts and errors

- One active check; at most 3 waiting ("Queue is full" otherwise).
- At least 1 s between checks.
- Download 20 s; worker ready 30 s; session wait 15 s; upload trigger 10 s;
  result 90 s.
- Items waiting longer than 90 s are dropped.
- If the source tab/frame closes or navigates before the check starts, the
  item is cancelled; a check already handed to the site finishes and its
  result is dropped.
- A sign-in/terms block ends the active check and clears the queue; no
  automatic resume.
- No automatic retries (quota/ToS risk). "Check again" is explicit.
- If the 5 s heartbeat stops for 15 s, the active check fails and the queue
  continues.
- If the service worker restarts, active and waiting checks are cancelled;
  only worker ids and status are restored from `storage.session`.
- 10-minute in-memory cache per URL (max 50 entries).
- Results go only to the source tab/frame.

### 6.8 Overlay and performance

- One shadow host (`position: fixed; inset: 0; z-index: 2147483647;
  pointer-events: none`) holds every button, badge and popover.
- Delegated document-level `pointerover`/`pointerout`; no per-image listeners.
  `pointerout` keeps the button while the pointer is still inside the image
  rectangle (layered divs on X).
- Visibility via `IntersectionObserver`; badge positions updated with rAF.
- Debounced `MutationObserver` for new and lazy-loaded images.
- Styles via `adoptedStyleSheets` (works under strict CSP), `<style>`
  fallback.

## 7. File layout

```
synthid-ai-check/
  manifest.json
  README.md
  docs/design.md  demo.gif  demo.mp4
  src/
    background.js
    background/
      image-fetch.js  queue.js  runner.js  worker-tab.js
    shared/
      constants.js  settings.js  image-type.js  base64.js
      srcset.js  result-parser.js  strings.js
    content/
      page.js  overlay.js  overlay.css.js  image-candidate.js
      synthid.js  synthid-selectors.js  synthid-auth.js
    popup/
      popup.html  popup.css  popup.js
  icons/  icon16.png  icon48.png  icon128.png
  tests/
    *.test.js  helpers/  manual-checklist.md
    fixtures/  image-page.html  frame.html  twitter-like.html
               result-texts.json  images/
```

- No build step; load the folder with "Load unpacked".
- Shared files use a UMD-like pattern so content scripts and Node tests can
  both use them (`globalThis.SynthIDCheck` and `module.exports`).
- No external libraries. Tests run with Node's built-in `node --test`.

## 8. Permissions and privacy

- `permissions`: `storage`, `tabs`, `scripting`, `contextMenus`
- `host_permissions`: `<all_urls>`, `https://synthid.com/*`
- Content scripts: the page scripts on `<all_urls>` (all frames,
  `document_idle`, excluding synthid.com) and the worker scripts on
  `https://synthid.com/*`.

Privacy:
- Images are sent only after a click and only to synthid.com; no telemetry.
- Image bytes are never stored.
- `storage.local`: settings only (including the per-site disable list and the
  first-run notice).
- `storage.session`: worker tab/window ids, the shown flag, last result
  summary.
- The cache is in memory only.

## 9. Test plan

### Unit tests (Node)

MIME detection, srcset picking, result parser, labels, settings, queue,
runner (including worker release), worker window adapter, image candidates
(Twitter background twin, `name=orig`), session wait, manifest/injection
consistency.

### Manual tests

See `tests/manual-checklist.md` (popup, worker window, overlay, Twitter/X,
live results, blocks, lifecycle, privacy).

### Live test budget

synthid.com enforces a per-user quota. **No separate account** is created. At
most **4 live uploads** with the existing account, done by the user:

1. A SynthID-watermarked image (Gemini/Imagen) — `detected`.
2. A normal photo — `not_detected`.
3. A low-resolution image/thumbnail — `low_resolution` or `not_enough_detail`.
4. One edge case if needed.

### Acceptance criteria

- One click gives a result with the existing session.
- The result is correct on the image and in the details.
- "No AI watermark" is never presented as "not AI".
- Sign-in and terms are never completed automatically.
- Never more than one request at a time; at most 3 waiting.
- Page layout and image clicks are preserved.
- On other sites, network requests happen only after a click.

## 10. Known limitations and future work

- `<img>` only, plus X's background-backed photos; CSS backgrounds in general,
  canvas and video posters are out of scope.
- SynthID only finds partner watermarks.
- Thumbnails/re-compressed images can give false negatives.
- The minimized worker window briefly shows in the taskbar/Dock; a fully
  invisible worker is not possible (see §4 C).
- If the site's interface changes, the selectors must be updated.
- No bulk checking, by design.
- Future: read results from the RPC response instead of DOM text; more CDN
  original-size rules; CSS background images.

## 11. Decision log

| Decision | Choice | Rationale |
|---|---|---|
| Site | synthid.com | User request; the only SynthID portal |
| Approach | A (worker page + UI) | Session-independent, site handles auth and anti-abuse |
| Worker placement (rev.) | Minimized separate window, closed when the queue drains | User did not want a tab left open |
| Direct API (C) | Rejected | `vZ4jac` needs a Firebase ID token plus a per-blob Google WAA attestation token; generating it would mean bypassing anti-bot protection, replay fails because the token is bound to each blob |
| Trigger | User click only | Limits ToS risk and quota use |
| Auto-scan while scrolling | Rejected | Quota exhausted in minutes, account risk, privacy, misleading "no badge" |
| Concurrency | 1 active, max 3 waiting | Site quota and automation risk |
| Button | Hover by default, min 96 px | Avoids clutter |
| UI language | English (rev.) | User request |
| Popup | Minimal, Chrome-style | User found the first version cluttered |
| Sign-in race | Wait for the restored Firebase session before upload | Fresh worker pages reported "sign-in required" while signed in |
| "No AI watermark" meaning | Explicit "not proof of not AI" | Avoid misleading users |
| Image source | Original URL first (`name=orig` on X) | Watermark detection needs quality |
| Privacy | No stored images or URLs | Keep no unnecessary data |
| ToS warning | README + popup | Informed use |
| Worker crash | Cancel waiting checks, no automatic resume | Bytes are not persisted; no late uploads |
| Sign-in/terms block | Clear the queue, require a new click | Never continue without user consent |
| Keyboard path | Image context menu + "Always" mode | Hover alone is not accessible |
| Cookie notice | Never dismissed automatically | No choices on the user's behalf |
| Live tests | At most 4 uploads, no extra account | Quota and multi-account ban |
