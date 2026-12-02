# SynthID AI Check

A Chrome extension that puts an **AI Check** button on images. One click sends
the image to Google's [SynthID Detector](https://synthid.com) with your own
synthid.com account and shows the answer right on the image: **AI detected**,
**No AI watermark**, and so on.

<p align="center">
  <img src="docs/demo.gif" alt="Hovering over a photo on X, clicking AI Check and getting an “AI detected” badge" width="420">
  <br>
  <a href="docs/demo.mp4">Watch the full-quality demo (MP4)</a>
</p>

> **What this can and cannot tell you.** SynthID is an invisible watermark that
> Google and partners such as OpenAI, NVIDIA and Kakao embed in AI-generated
> media. This extension only looks for that watermark. **"No AI watermark" does
> not mean an image is real** — most AI tools do not add SynthID.

## Features

- **One click, on any site** — hover over an image and click **AI Check**, or
  right-click it and choose **AI Check this image**.
- **Works on X/Twitter** — including photos X draws behind an invisible
  `<img>`. It checks the original upload (`name=orig`), not the feed thumbnail.
- **Uses your existing synthid.com sign-in** — no API keys, no extra account.
- **Stays out of the way** — checks run in a minimized window that closes by
  itself when done. Nothing appears among your tabs.
- **Clear results** — a badge on the image plus a details popover with
  confidence, partner and the site's own message.
- **Private by design** — images are sent only when you click, only to
  synthid.com. Nothing is stored. No analytics.

## Install

The extension is not on the Chrome Web Store. Install it from source; it takes
a minute and needs no build step.

1. **Get the code**
   - Download: **Code → Download ZIP** on this page, then unzip it, **or**
   - Clone: `git clone https://github.com/ismkdc/chrome-synthid-check.git`
2. **Load it in Chrome** (version 111 or newer)
   1. Open `chrome://extensions`.
   2. Turn on **Developer mode** (top right).
   3. Click **Load unpacked** and select the `chrome-synthid-check` folder (the
      one that contains `manifest.json`).
   4. Optional: pin **SynthID AI Check** from the puzzle-piece menu so the icon
      stays in the toolbar.
3. **Sign in to synthid.com once**
   1. Click the extension icon, then **synthid.com account**.
   2. Sign in with Google, Apple or ChatGPT and accept the site's terms
      yourself.
   3. The window hides on its own after you sign in.

To update later, pull or download the new code and click the ↻ reload button on
the extension's card in `chrome://extensions`.

## Usage

- **Hover** over an image (at least 96×96 px) and click **AI Check**.
- Or **right-click** an image → **AI Check this image** (also works from the
  keyboard).
- Click a result badge for the details. **Check again** skips the 10-minute
  cache.
- In the popup you can turn the extension off, turn it off for the current
  site, or switch the button between **On hover** and **Always**.

| Badge | Meaning |
|---|---|
| **AI detected** | A SynthID watermark was found. |
| **No AI watermark** | No SynthID watermark. Not proof the image is real. |
| **Unsure** | Weak or partial signal. |
| **Low resolution / Not enough detail / Low quality** | The file is too small or degraded to decide. Try the original image. |
| **Quota exceeded** | synthid.com's per-account quota is used up; wait for the reset time shown. |
| **Sign-in required** | The synthid.com window comes up; sign in, then click AI Check again. |

## How it works

synthid.com has no public API, so the extension uses the site the same way you
would:

1. The page script finds eligible images and draws the button and badges in an
   isolated shadow DOM.
2. On click, the background service worker downloads the image (original size
   when possible) and queues it — one check at a time, at most three waiting.
3. A synthid.com page in a minimized window waits until the site has restored
   your Firebase sign-in, then hands the file to the site's own upload input.
4. The result is read from the page, sent back and shown on the image. When the
   queue is empty the window closes.

Calling synthid.com's internal API directly is not possible without defeating
Google's anti-bot attestation, which this project deliberately does not do.
Design notes: [`docs/design.md`](docs/design.md).

## Terms of service

synthid.com's additional terms forbid automated or programmatic use of the
site. This extension automates the site's interface with your session, so using
it may violate those terms and your account could be restricted. It is built
for personal, low-volume use: checks only happen when you click, one at a time,
with no automatic retries, no bulk scanning and no quota workarounds. Use it at
your own risk. This project is not affiliated with Google or synthid.com.

## Privacy

- Images are sent only after you click, and only to synthid.com.
- Image bytes and URLs are never stored.
- `chrome.storage.local` holds your settings.
- `chrome.storage.session` (cleared when Chrome closes) holds the worker window
  id, the last result and a short diagnostic log of recent steps, without
  image or page URLs.
- No telemetry, analytics or third-party servers.

Permissions: `<all_urls>` to download the image you clicked and draw the
button on any page; `tabs`, `scripting` and `storage` to run the synthid.com
window; `contextMenus` for the right-click entry.

## Troubleshooting

- **No button on an image** — it may be smaller than 96 px, have no `alt` text,
  be an SVG, or the extension may be off for this site (check the popup).
- **Keeps asking to sign in** — open the popup → **synthid.com account** and
  sign in. If it still happens, send a diagnostic log (below).
- **A check hangs or times out** — reload the page and try again. Chrome slows
  down timers in minimized windows; opening the window from the popup helps.
- **"Could not read result"** — synthid.com probably changed its page. Please
  open an issue.

**Diagnostic log:** in `chrome://extensions`, click **service worker** on the
extension's card, open the **Console** and run:

```js
await debugDump()
```

Copy the output into an issue. It lists the steps of recent checks (sign-in
wait, upload, page path, result, window open/close) and contains no image or
page URLs.

## Development

No dependencies and no build step. Tests use Node's built-in test runner
(Node 20+):

```bash
npm test
```

Manual test checklist: [`tests/manual-checklist.md`](tests/manual-checklist.md).
Local test pages (including an X-style layout):

```bash
python3 -m http.server 8787 --directory tests/fixtures
# http://localhost:8787/image-page.html
# http://localhost:8787/twitter-like.html
```

```
src/
  background.js            service worker: queue, routing, context menu
  background/              runner, image download, worker window, debug log
  content/page.js          image detection, hover button, badges
  content/overlay*.js      shadow-DOM UI
  content/image-candidate.js  eligibility, X support, original-size URLs
  content/synthid*.js      runs on synthid.com: sign-in wait, upload, result
  shared/                  constants, settings, labels, parsers
  popup/                   toolbar popup
```

## License

[MIT](LICENSE). Not affiliated with Google, Google DeepMind, synthid.com,
OpenAI, NVIDIA or Kakao.
