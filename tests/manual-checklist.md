# SynthID AI Check — Manual Test Checklist

Live synthid.com tests use the user's existing account. **Do not create a
separate account.** The total live upload budget is **4**: 1 discovery + 3
result tests. Sign-in, terms and quota tests do not upload. Everything else is
covered by local fixtures, mocks or unit tests.

## A. Install and popup

- [ ] **A1.** `chrome://extensions` → Developer mode → Load unpacked → project
      folder. No error badge.
- [ ] **A2.** The popup shows the on/off switch, "On <site>", the Button
      (On hover / Always) control and the footer. On first run the terms notice
      is shown.
- [ ] **A3.** The main switch off removes the AI Check buttons from pages and
      dims the popup rows; on brings them back.
- [ ] **A4.** "Always" shows AI Check badges on large images; "On hover" clears
      them.
- [ ] **A5.** The "On <site>" switch removes the overlay on that site and brings
      it back.
- [ ] **A6.** The first-run notice closes with **Got it** and does not come back
      after reopening the popup.
- [ ] **A7.** While a check runs the popup shows "Checking…" (with the waiting
      count); afterwards "Last check: …".
- [ ] **A8.** Popup looks right in light and dark mode; no notice is visible
      unless it applies.

## W. Worker window

- [ ] **W1.** **synthid.com account** brings synthid.com to the front in its own
      window and closes the popup. This window does not close automatically.
- [ ] **W2.** Close that window. Click AI Check: synthid.com opens in a
      **separate minimized window**, is not added to your current window's
      tabs and does not steal focus. The window closes when the result
      arrives.
- [ ] **W3.** AI Check on 3 images quickly: the checks run one after another in
      the same minimized window; it closes only after the last one.
- [ ] **W4.** Drag the worker tab into one of your own windows and run a check:
      afterwards only that tab closes, not your window.
- [ ] **W6.** Sign out, click AI Check → the window comes up with the sign-in
      dialog. Sign in there: the window hides by itself. Click AI Check again
      and the check runs without asking to sign in.
- [ ] **W5.** While signed in, 3 checks in a row never show "Sign-in required"
      (regression: the fresh worker page restores the Firebase session before
      uploading).

## B. Image selection and overlay

- [ ] **B1.** Run `python3 -m http.server 8787 --directory tests/fixtures` and
      open `http://localhost:8787/image-page.html`.
- [ ] **B2.** Hovering over the large image shows **AI Check** in the top-right
      corner.
- [ ] **B3.** No button on the image rendered at 60×45 or on the 32×32 icon.
- [ ] **B4.** The largest `srcset` candidate is used; checks also start for
      `data:`/`blob:` images.
- [ ] **B5.** AI Check appears and works on the large image inside the iframe.
- [ ] **B6.** The lazy-loaded image is picked up once it loads after 1 s.
- [ ] **B7.** New images are picked up on infinite scroll / SPA navigation; an
      old badge never moves to the wrong image.
- [ ] **B8.** Right-click → **AI Check this image**: a badge if the
      image is found, otherwise a toast in the bottom-right. The menu also
      works from the keyboard.

## X. Twitter/X

- [ ] **X1.** `http://localhost:8787/twitter-like.html`: in cases 1 and 2 the
      button appears on hover, stays while the pointer is inside the photo and
      disappears when it leaves; in case 3 it never appears.
- [ ] **X2.** In the x.com feed, hover over a photo: AI Check appears. It does
      not appear on avatars. After clicking, the URL downloaded in the service
      worker console contains `name=orig`.
- [ ] **X3.** In "Always" mode badges appear on new photos while scrolling and
      scrolling stays smooth. No image is ever checked on its own.

## C. Live synthid.com results (budget: 4 uploads)

- [ ] **C1 (discovery).** Sign in and accept the terms by hand in the
      synthid.com window; upload one test image. Check that the result page
      text matches the markers in `result-texts.json`. Update selectors if
      needed.
- [ ] **C2.** A Gemini/Imagen image with a SynthID watermark: badge **"SynthID
      found"**; confidence and partner in the details.
- [ ] **C3.** A normal photo: badge **"No AI watermark"**; the details show the
      "does not prove the image was not made with AI" disclaimer.
- [ ] **C4.** A low-resolution image or thumbnail: **"Low resolution"** or
      **"Not enough detail"**.

## D. Blocks and errors

- [ ] **D1.** Sign out; AI Check → **"Sign-in required"** right away, the worker
      window leaves the minimized state, comes to the front and stays open, and
      no upload starts. A new click is needed.
- [ ] **D2.** In the worker window run `localStorage.removeItem('firstTime')` and
      reload; AI Check → **"Accept terms first"**; the extension never accepts.
- [ ] **D3.** If a quota message shows up: **"Quota exceeded"** plus the reset
      time if given; no automatic retry.
- [ ] **D4.** Image over 20 MB → "Image is larger than 20 MB."
- [ ] **D5.** An image URL that returns HTML → "Could not download the image."
- [ ] **D6.** If the canvas fallback is needed, the details show a re-encoding
      warning.

## E. Queue, lifecycle and performance

- [ ] **E1.** Only one check runs at a time; on fast clicks the queue accepts at
      most 3 waiting; the 4th gets "Queue is full".
- [ ] **E2.** Close the worker window during a check; the check times out and
      the next check opens a new minimized window.
- [ ] **E3.** Stop the service worker in `chrome://serviceworker-internals`;
      waiting checks are cancelled, the worker id is kept and the user is told
      to try again.
- [ ] **E4.** Close the source tab during a check; no new upload starts and the
      result is dropped.
- [ ] **E5.** Badges stay aligned with images on scroll/resize; page layout and
      image clicks are not affected.
- [ ] **E6.** Checking the same image again within 10 min uses the cache;
      **Check again** sends a new request.

## F. Privacy and security

- [ ] **F1.** `chrome.storage.local.get(null)` contains only `settings`.
- [ ] **F2.** `chrome.storage.session` contains only worker ids, the result
      summary and `debugLog`; no image or image/page URL anywhere.
- [ ] **F5.** After a check, `await debugDump()` in the service worker console
      shows the steps (`run_start`, `saved_session`, `auth`, `upload_set`,
      `result`, `bg_worker_release`).
- [ ] **F3.** `grep -R "innerHTML" src/` shows no use that prints site text (a
      static skeleton is fine).
- [ ] **F4.** No uncaught errors in the page console or the service worker
      console.

## G. Acceptance criteria

- [ ] One click gives a result using the existing session.
- [ ] The result is shown correctly on the image and in the details.
- [ ] "No AI watermark" is never presented as "not AI".
- [ ] Sign-in and terms are never accepted or completed automatically.
- [ ] Never more than one request at a time; at most 3 waiting.
- [ ] Page layout and image clicks are preserved.
- [ ] On non-SynthID sites, network requests happen only after a click: the
      image download and the synthid.com upload.
