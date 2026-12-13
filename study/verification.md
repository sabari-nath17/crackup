# Verification record

Run on 13 December 2026 with desktop Chrome and Playwright WebKit on macOS. The production origin is [crackup-studio.netlify.app](https://crackup-studio.netlify.app/). The tests use temporary browser profiles. No existing user project was uploaded.

## Results

| Check | Observed result |
|---|---|
| Production build and unit suite | `npm run build` and `npm test` exited 0. All 37 tests passed, covering geometry, shape detection, stroke rendering, library validation, imports, storage and the backend. |
| Desktop and simulated touch | `npm run test:browser` exited 0. All 32 cases passed, 16 in each engine. |
| Template coverage | Every one of the 93 viewport and 327 element cards was inserted and undone through the picker. A second exercise loaded 93 original and 93 rotated frames plus 327 components. Each engine rendered 2,982 layers across 513 cases, with resizing, JSON round trips and IndexedDB restore. |
| Icons | Both engines checked all 14,512 style variants for nonempty SVG bounds. This counts variants, and cannot establish the semantic accuracy of every icon. |
| Input | All 12 profiles drew visible marks. The 960-move synthetic pen test included competing touch and committed one stroke with no camera drift. The burst test checks 10,000 samples. Neither measures physical input latency. |
| Projects and handoff | Create, import, rename, restore, delete, reload, frame navigation, grouping, prototype links, PDF, PNG archive and editable project download were exercised. The 37 SwiftUI examples were syntax parsed without an iOS SDK. |
| Offline | `npm run test:offline` exited 0 in Chrome and WebKit after production build. The hosted site also reopened an edited sketch and loaded symbols offline in each engine. |
| Production storage | Separate browser contexts created a library, connected by key, made divergent edits with one offline, preserved both copies, reloaded and removed the remote data while retaining local copies. Chrome and WebKit passed. The first WebKit navigation immediately after launch received a Netlify 404. A new session passed after the production URL propagated. |
| Layout | Checked toolbar hit targets at 320 × 660, 390 × 844, 844 × 390, 820 × 1180, 1024 × 768, 1280 × 800 and 1536 × 1024. The public host adds a lower-right badge. The app reserves space for it. |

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
