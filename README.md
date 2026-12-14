<div align="center">
  <img src="public/icon-192.png" width="76" height="76" alt="">
  <h1>Crackup Studio</h1>
  <p><strong>Replace the screen. Keep the decisions.</strong></p>
  <p>Sketch live across iPad and Mac, build a clickable prototype, and keep feedback attached through revisions.</p>
  <p>
    <a href="https://crackup-studio.netlify.app/"><strong>Open the live studio</strong></a>
    · <a href="#try-visual-review">Try visual review</a>
    · <a href="#quick-start">Run locally</a>
    · <a href="https://github.com/sabari-nath17/crackup/issues/new">Report an issue</a>
  </p>
  <p>
    <a href="https://crackup-studio.netlify.app/"><img src="https://img.shields.io/badge/studio-live-6D28D9" alt="Studio live"></a>
    <a href="https://github.com/sabari-nath17/crackup/tree/feature-expansion"><img src="https://img.shields.io/badge/visual_review-development_preview-047857" alt="Visual review development preview"></a>
  </p>
</div>

![Crackup replaces a screen image while its Change and Preserve annotation pins stay in place](study/demo/replace-screen.gif)

_Visual review in the development build. The same screen keeps its instructions after a screenshot replacement._

## What you can do

- **Draw across iPad and Mac.** Pair with a one-time QR code and see the ink on the Mac before the pen lifts. Erasing on the iPad previews locally at the display rate, even on dense sketches.
- **Build a prototype in the browser.** Arrange editable device frames, connect screens with hotspots, and test the flow in Preview.
- **Carry feedback into the next revision.** Mark what to change and what to preserve. The [visual review branch](https://github.com/sabari-nath17/crackup/tree/feature-expansion) keeps those instructions attached when you replace a screenshot.
- **Keep an editable copy.** Work offline after the app has loaded and export a `.crackup` project, PNGs, or a PDF.

## Tech stack

![React](https://img.shields.io/badge/React-UI-149ECA?logo=react)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?logo=vite)
![WebRTC](https://img.shields.io/badge/WebRTC-pairing-22543D)
![IndexedDB](https://img.shields.io/badge/IndexedDB-local_storage-34495E)
![Netlify](https://img.shields.io/badge/Netlify-hosting-0A696B?logo=netlify)

Canvas renders live ink, SVG keeps finished artwork editable, and IndexedDB autosaves the sketch. A direct WebRTC connection shares a paired sketch. Netlify Functions back optional encrypted library sync and pairing setup. [Read the architecture notes](study/architecture.md).

<details>
<summary>How a stroke moves through the editor</summary>

```mermaid
flowchart LR
    A["Mouse, touch, or pen"] --> B["Canvas live ink"]
    B --> C["Editable SVG layers"]
    C --> D["Undo history and IndexedDB"]
    B -.-> E["Paired browser over WebRTC"]
    C --> F["Preview and export"]
```

</details>

## Quick start

The commands below were tested with Node.js 26 and npm.

```bash
git clone https://github.com/sabari-nath17/crackup.git
cd crackup
npm ci
npm run dev
```

Open the local URL printed by Vite. On the starter sketch, choose **Preview** and open the first trail card. Close Preview, switch to **Prototype**, and choose **Draw hotspot** to create your own link.

> [!TIP]
> Use **Pair iPad** in the live studio on the Mac, then scan the invitation and open it in Safari on the iPad. Keep both devices on the same Wi-Fi network.

## Try visual review

```bash
git clone --branch feature-expansion --single-branch https://github.com/sabari-nath17/crackup.git crackup-review
cd crackup-review
npm ci
npm run dev
```

Import a screenshot into a frame. Select **Annotate**, mark a region **Change** or **Preserve**, and enter an instruction. Then select the image and choose **Replace screenshot**. The instructions and prototype links stay with the screen, and Crackup flags changes in image proportions for review.

## Configuration

The local editor and its pairing test handler run without a `.env` file. The optional cloud library uses Netlify Functions and Blobs. To work on cloud sync, link the checkout to a Netlify development site and use `netlify dev`. [Read the setup and sync guide](study/workflows.md#develop-and-verify).

## Contributing

Open an issue with the browser, device, and steps to reproduce the behavior. For a pull request, run the build and the relevant tests, and include a screenshot for editor changes.

```bash
npm run build
npm test
npx playwright install webkit
npm run test:browser
```

To measure erasing on a paired pad, run the dev server on a free port and pass it to the benchmark. `PAD=webkit` uses Playwright WebKit at full speed; `PAD=chromium THROTTLE=4` slows a Chromium pad like an iPad's main thread. `tests/padEraserPerf.spec.js` holds the frame budget for 400 strokes.

```bash
PORT=5210 SURFACE=quick ERASE=partial N=400 PAD=chromium THROTTLE=4 node tests/pad-eraser-bench.mjs
```

[Studio workflows](study/workflows.md) · [Verification and hardware coverage](study/verification.md) · [Documentation index](study/README.md)

## License and credits

Project license is unspecified. See [component credits](study/kits.md) for library and design-system references.
