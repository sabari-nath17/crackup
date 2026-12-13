# Verification record

Run on 13 December 2026 with desktop Chrome and Playwright WebKit on macOS. The production origin is [crackup-studio.netlify.app](https://crackup-studio.netlify.app/). The tests use temporary browser profiles. No existing user project was uploaded.

## Results

| Check | Observed result |
|---|---|
| Production build and unit suite | `npm run build` and `npm test` exited 0. All 37 tests passed, covering geometry, shape detection, stroke rendering, library validation, imports, storage and the backend. |
| Desktop and simulated touch | `npm run test:browser` exited 0. All 44 cases passed, 22 in each engine. The WebKit fixture initially seeded the database while the editor was saving its starter document. It now prepares the data before opening the editor. |
| Template coverage | Every one of the 93 viewport and 327 element cards was inserted and undone through the picker. A second exercise loaded 93 original and 93 rotated frames plus 327 components. Each engine rendered 2,982 layers across 513 cases, with resizing, JSON round trips and IndexedDB restore. |
| Icons | Both engines checked all 14,512 style variants for nonempty SVG bounds. This counts variants, and cannot establish the semantic accuracy of every icon. |
| Input | All 12 profiles drew visible marks. The 960-move synthetic pen test included competing touch and committed one stroke with no camera drift. The burst test checks 10,000 samples. Neither measures physical input latency. |
| Projects and handoff | Create, import, rename, restore, delete, reload, frame navigation, grouping, prototype links, PDF, PNG archive and editable project download were exercised. The 37 SwiftUI examples were syntax parsed without an iOS SDK. |
| Offline | `npm run test:offline` exited 0 in Chrome and WebKit after production build. The hosted site also reopened an edited sketch and loaded symbols offline in each engine. |
| Production storage | Separate browser contexts created a library, connected by key, made divergent edits with one offline, preserved both copies, reloaded and removed the remote data while retaining local copies. Chrome and WebKit passed. The first WebKit navigation immediately after launch received a Netlify 404. A new session passed after the production URL propagated. |
| Layout | Checked toolbar hit targets at 320 × 660, 390 × 844, 844 × 390, 820 × 1180, 1024 × 768, 1280 × 800 and 1536 × 1024. The public host adds a lower-right badge. The app reserves space for it. |

## Large project stress test

[Download Solar network](examples/solar-network.crackup) or run [the script](../tests/stress.mjs) with `npm run test:stress`. Each of 120 connected station views has five bar charts and a link to the next station. The 1.77 MB input has 19,200 editable objects. A new profile imports the file through Projects, pans, zooms, drags a frame, exercises undo and redo and follows the first link. The script sends four events per animation frame during each 60-frame motion pass. It then adds one complete stroke per frame for 800 frames, with 44,000 synthetic pen moves and 800 competing touch contacts.

The table shows rounded 95th percentile frame intervals in milliseconds at 1366 × 900 in headless desktop browsers. Times include frame scheduling. The pointer stream is synthetic and bypasses browser capture during the timed loop. These measurements cannot establish physical Pencil delay, mobile Safari behavior or sustained 120 Hz performance.

| Build and engine | Pan | Zoom | Drag | Pen |
|---|---:|---:|---:|---:|
| Earlier Chrome build, before camera changes | 50 | 67 | 50 | — |
| Intermediate Chrome build, 60 strokes | 17 | 17 | 33 | 67 |
| Local release build, Chrome | 17 | 17 | 17 | 17 |
| Local release build, WebKit | 18 | 17 | 17 | 17 |
| Hosted release, Chrome | 17 | 17 | 17 | 17 |
| Hosted release, WebKit | 18 | 29 | 18 | 17 |

The earlier run stopped after the camera and drag checks because two prototype hotspots overlapped at the click point. The script now targets the topmost link. The same input initially mounted 117,431 DOM elements and the local release mounted 43,754. Both final local runs had zero accumulated camera drift. Chrome's longest drag interval reached 33 ms and WebKit's longest zoom interval reached 51 ms. Local import through two animation callbacks took 342 ms in Chrome and 484 ms in WebKit with the app already open.

On [the production site](https://crackup-studio.netlify.app/), both engines erased all 800 strokes with a single mouse drag using browser pointer capture and restored them with one undo. The test reloaded the autosave, downloaded the file, verified the original 19,200 layers against the input and reached the last row in Layers with 17 rows mounted. After reimport it compared all 20,000 layers against the download by deep equality. No page errors or camera drift were detected. The browser profiles used local storage. The smaller encrypted cloud test ran separately.

Hosted Chrome imported in 381 ms and WebKit in 448 ms. Three of the 800 Chrome pen intervals exceeded 25 ms, with a maximum of 33 ms. No WebKit pen interval exceeded 25 ms. Chrome had one 50 ms drag interval. WebKit zoom remains the weakest result with three intervals over 25 ms and a 73 ms maximum. This is one run per engine and includes scheduling noise. Further work should profile grid repaints and rasterization during zoom on a physical iPad.

### Findings from independent reviews

- Fast wheel input lost deltas or switched from pan to zoom. Ten-event wheel bursts now check the entire distance and zoom anchor. The editor can also paint and open Projects while web fonts are stalled.
- In a 4× CPU slowdown Chrome trial, the element picker fell from 16,413 DOM elements to 395. The 95th percentile scrolling interval in the review went from 217 ms to 17 ms. Short landscape screens now show previews below the filters.
- A 100-project browser dropped from 55,798 to 6,115 DOM elements. Regression tests use 300 projects, scroll to both ends in grid and list, then search and open a sketch at phone width. Fewer than 25 previews were mounted at once at the checkpoints.
- Saving one changed project used to serialize the entire library. In a local 100-project, 10,000-layer trial with 14 edits, median Chrome save time dropped from 3.6 ms to 0.3 ms. This is a single-machine observation. Cloud uploads still compress and encrypt the whole library. Image-heavy libraries, a very large single drawing and simultaneous editing in multiple local tabs remain risks.

## Visual comparison

Compared the working editor to the [design concept](design/editor.png) at its native 1536 × 1024 size. The Trail Finder title, three frame labels, center Design / Prototype switch, lavender dotted surface, bottom tools, card hierarchy and purple Start hike action follow the concept. Both retain the handwritten headings and annotation. The above-the-fold text matches the example aside from the computed zoom. The working canvas fits at 86% on this viewport, while the reference shows 75%. History buttons are dimmed with no undo or redo available. The landscape art, icons, stroke treatment and control spacing differ. Phone widths start with one centered frame and numbered navigation.

## Issues fixed during testing

- First-tap text focus, symbol rank for exact searches, and startup selection after trashing an active sketch.
- Illegible initial framing on phones, keyboard navigation on the tool strip and optional suppression of all canvas touch.
- Concurrent cloud saves now check the prior revision. WebKit interception dropped binary Blob request bodies, so the upload uses an explicit ArrayBuffer with its media type.
- The hosting badge script runs with a specific CSP hash and is cached for offline use. Check that hash if the provider updates its widget. The sample art is preloaded as WebP, with the source PNG kept in the design folder.

## Checks still requiring hardware

On an iPad with a compatible Pencil, compare slow and fast strokes, pressure ramps, inclination, hover, writing with a resting palm before and after pen contact, interrupted gestures, split view, background and relaunch, orientation changes and system handwriting in an editable text field. Test both strict touch suppression and pinch navigation. Check the low-power and high-refresh modes and measure input-to-display latency with an external camera.

Browser pen events do not establish Apple Pencil model identity. Native double-tap, squeeze, haptics, hardware hover and Scribble availability have not been validated. There is no native iCloud, SharePlay, Image Playground, SF Symbols distribution or proprietary Mockup project import. Web templates are independent editable compositions. No claim of exact native artwork, complete behavioral parity or zero latency is supported.
