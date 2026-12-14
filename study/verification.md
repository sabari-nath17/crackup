# Verification record

Run from 13 December 2026 with desktop Chrome and Playwright WebKit on macOS. The production origin is [crackup-studio.netlify.app](https://crackup-studio.netlify.app/). The tests use temporary browser profiles. No existing user project was uploaded.

## Release candidate: iPad eraser, 15 December 2026

The candidate combines the pen prediction work from the user's Codex session, the iPad pairing fixes (protocol v3, `06f4820`), the trail-mask eraser (`dcd798c`, adapted without Focus Mode) and the eraser changes below. The user found the eraser still laggy on the `06f4820` draft with a real iPad and Mac.

**Method.** [The pad benchmark](../tests/pad-eraser-bench.mjs) imports 400 or 2,000 dense freehand strokes (180-point filled outlines) on a Chrome Mac and erases on the pad for 2 s, two pen samples per 8 ms tick, in a zigzag that keeps reaching new ink. The pad is either Playwright WebKit at full speed or Chromium with CDP CPU throttling at 4×, a stand-in for an iPad's main thread. Throttling does not slow rasterization, and WebKit on an M-series Mac rasterizes faster than an iPad, so neither is an iPad. Frame times are `requestAnimationFrame` intervals on the pad during the drag. At 60 Hz, 16.7 ms means no dropped frame. Latency runs from an eraser sample to the DOM change or preview-canvas stroke that shows it. Lift is pen up to the pad's last change, and to the first change on the Mac. Every build was run as a production bundle through `vite preview`. Other sessions loaded the machine (load average 14–22), so single runs vary. The first table gives two runs per build, alternated in the same window.

Frame p95 in ms on 400 strokes in Quick Draw, two runs each:

| Pad | Erase | `06f4820` (draft) | after `dcd798c` | release candidate |
|---|---|---:|---:|---:|
| WebKit | partial | 27, 126 | 145, 437 | 19, 19 |
| Chromium 4× | partial | 33, 83 | 50, 183 | 16.7, 16.8 |
| Chromium 4× | whole | 16.7, 33 | 16.8, 117 | 16.8, 16.8 |

In those six release-candidate runs, two frames exceeded 50 ms (67 ms and 82 ms), both at pen-down while the canvas preview was first painted. The other four runs had none. Sample-to-preview latency was 4–8 ms at the median and 13–17 ms at p95, against 20–32 ms p95 for `06f4820` on the throttled pad.

The full matrix, one run each. Columns are frame p50 / p95 / max in ms, then frames over 50 ms:

| Pad | Surface | Erase | Strokes | `06f4820` | after `dcd798c` | release candidate |
|---|---|---|---:|---|---|---|
| WebKit | Quick Draw | whole | 400 | 17 / 21 / 36, 0 | 27 / 240 / 264, 11 | 17 / 18 / 21, 0 |
| Chromium 4× | Quick Draw | partial | 400 | 67 / 133 / 133, 15 | 17 / 50 / 117, 5 | 17 / 17 / 50, 0 |
| Chromium 4× | Quick Draw | whole | 400 | 17 / 33 / 67, 1 | 17 / 33 / 50, 0 | 17 / 17 / 17, 0 |
| WebKit | Quick Draw | partial | 2,000 | 174 / 502 / 502, 6 | 1,875 / 1,875 / 1,875, 2 | 17 / 19 / 41, 0 |
| WebKit | Quick Draw | whole | 2,000 | 72 / 147 / 202, 19 | 1,002 / 1,166 / 1,166, 3 | 17 / 26 / 30, 0 |
| Chromium 4× | Quick Draw | partial | 2,000 | 133 / 417 / 417, 9 | 133 / 650 / 650, 5 | 17 / 17 / 83, 1 |
| Chromium 4× | Quick Draw | whole | 2,000 | 133 / 383 / 383, 9 | 417 / 1,267 / 1,267, 3 | 17 / 17 / 50, 0 |
| WebKit | Studio | partial | 400 | 59 / 145 / 191, 20 | 87 / 139 / 149, 19 | 17 / 18 / 23, 0 |
| Chromium 4× | Studio | partial | 400 | 17 / 67 / 117, 7 | 17 / 17 / 50, 0 | 17 / 17 / 50, 1 |
| Chromium 4× | Studio | whole | 400 | 17 / 33 / 83, 2 | 17 / 17 / 50, 0 | 17 / 17 / 17, 0 |
| WebKit | standalone | partial | 400 | 21 / 43 / 47, 0 | 328 / 555 / 555, 6 | 17 / 18 / 48, 0 |
| Chromium 4× | standalone | partial | 400 | 33 / 50 / 83, 1 | 17 / 50 / 100, 3 | 17 / 17 / 50, 0 |
| Chromium 4× | standalone | partial | 2,000 | 83 / 167 / 167, 14 | 100 / 1,667 / 1,667, 2 | 17 / 50 / 217, 4 |
| Chromium 4× | Studio | partial | 2,000 | 283 / 883 / 883, 8 | 267 / 2,200 / 2,200, 5 | 17 / 17 / 117, 1 |

The release-candidate column is the run before outline pre-parsing was added, at a lower load. A rerun of the finished build under load average 22 matched it at 400 strokes, apart from a single 66.7 ms pen-down frame on the throttled partial case and a 242 ms outlier on standalone WebKit. At 2,000 strokes it was noisier, with Chromium 4× Quick Draw partial reaching a p95 of 433 ms in that loaded run. At 2,000 strokes the target is not claimed. The pen-down paint and the lift still cost 100–850 ms on the throttled pad: one React commit of up to 1,700 masked strokes, plus the 2,000-layer editor's save in the standalone case.

**What was wrong.**

- After `dcd798c`, partial erasing in Quick Draw on the pad showed nothing until lift. The pad's scene never rendered the trail mask, and the trail strokes no longer received per-stroke previews.
- Every frame of a drag called `setGhost`, which re-rendered the whole pad surface or editor, toolbars included. In a whole erase, removing a layer shifted the 64-layer render blocks, so every later block re-rendered.
- A trail mask over the ink run, like the earlier per-stroke masks, makes the browser repaint every stroke under it on every frame. This was the WebKit cost, which CPU throttling cannot show.
- The `dcd798c` coverage bitmaps rasterized and read back (`getImageData`) every stroke the eraser came near. A whole sweep removes most strokes at their first hit, so this cost more than it saved: 2.3 s of a 2-second 2,000-stroke whole erase at 4×.
- The pad rendered every cut stroke a second time when the Mac's identical copy arrived.

**What changed.** [The preview](../src/erasePreview.js) writes to the SVG without React. It hides layers erased whole, and for a partial sweep it paints the ink run once into a canvas over the board and erases only each new trail segment from it. [The ink hit test](../src/inkHit.js) replaced canvas calls with arithmetic on flattened, grid-bucketed outlines. Coverage bitmaps are built only for a layer tested more than six times. The pad keeps its own erased objects when the Mac's copy matches. The Mac never previewed pad erases and sends one scene with the acknowledgement at lift, so the Mac echo was not a drag cost.

**Correctness.** [The regression benchmark](../tests/padEraserPerf.spec.js) pairs a 4× throttled Chromium pad with a Chrome Mac and erases 400 strokes, partial and whole. It checks that the Mac's saved sketch equals a standalone erase of the samples it received, that one Undo restores the original exactly, and that one Redo reapplies the erase. It also requires frame p95 ≤ 17 ms, no frame over 50 ms and latency p95 under 34 ms. Set `PAD_PERF_STRICT=0` to keep only the correctness checks on a loaded machine. Screenshot comparisons in [the eraser specs](../tests/eraser.spec.js) check that the canvas preview matches the committed cuts on a first and second scrub, in both engines. A trail drawn at 30% width fails them with 1.0–1.6% of blocks different, against a 0.05% limit. [The hit-test spec](../tests/inkHit.spec.js) compares the arithmetic test with canvas `isPointInPath` and `isPointInStroke` at 162,000 points on 36 strokes from six nib profiles: 0.03–0.05% disagree, each within 0.2 units of a point where the canvas answer itself flips.

**Gate.** At the release-candidate head, `npm test` passed all 74 unit tests and `npm run build` exited 0. The full Chrome Playwright suite passed 101 cases with 1 skipped. The WebKit pad, eraser, touch, stylus, pen and hit-test specs passed all 27 cases. The strict budget, `PAD_PERF_STRICT=1` on the throttled pad alone, passed with p95 and maximum frame times of 16.8 ms and no stall, for both partial and whole erasing. In one earlier full run under load average 22, two `padResilience` and `padStress` timing checks failed. Both passed when rerun alone, and one passed four repeats. Each step of the assembly passed the same gate before the next began. A 3-worker Chrome run after the pen commit timed out on three tests that passed alone, so later runs used 2 workers.

### iPad eraser checklist

Run on the draft with a real iPad (Safari, 60 Hz and ProMotion if available) paired with Chrome on a Mac on the same Wi-Fi.

1. Import [Solar network](examples/solar-network.crackup) or draw about 400 strokes on the Mac, then pair.
2. Quick Draw, whole eraser: scrub quickly for ten seconds across dense ink. Strokes should vanish under the Pencil with no visible delay or hitch. The Mac's copy updates when the Pencil lifts.
3. Turn on **Partial eraser** on the Mac. Scrub again on the iPad: the cut should follow the Pencil tip continuously. At lift the result must look the same as during the drag, with no flash of the erased ink.
4. Scrub a second time over strokes that already have cuts. The earlier cuts must stay cut during the drag.
5. Repeat steps 2 to 4 in **Studio** on the iPad.
6. Undo once on the Mac after each gesture. One Undo must restore exactly the ink of that gesture. Redo reapplies it.
7. While erasing on the iPad, draw a stroke on the Mac. Both survive. Erase on the Mac while the iPad holds a stroke.
8. Pinch with two fingers mid-erase, or press Escape on the Mac. The gesture cancels and every stroke reappears.
9. Try a sketch with a shadowed stroke (Style → Shadow) and erase partially across it. It previews through the slower mask path and must still match at lift.
10. Note any hitch at pen-down on a very large sketch (2,000+ strokes). That one-time paint is the known remaining cost.

## Third review fixes, 14 December 2026

A review of `33b9ba0` confirmed six of the seven earlier findings and reported three remaining items. The review's repros (kept locally in `test-results/ipad-review/33b9ba0/`, not committed) were rerun on port 5191.

| Item | Before | After | Test |
| --- | --- | --- | --- |
| 1. Pad whole erase over ink the Mac had just cut away, on a rotated and scaled layer | Lift deleted the remaining ink | The layer is kept, as a standalone whole erase on the Mac's copy keeps it. Cut-mask changes count as a shape change, and the path is tested again against the current mask. | Paired test in `padResilience`. It fails when cuts are left out of the shape check. |
| 1. Layer moved under the path after the sweep started | Never tested again | Tested again and erased, as a standalone erase of its new position would be. A layer moved away is still kept. | `padResilience` helper test |
| 2. Add at 19,999 layers, then a held visibility edit, then a Mac add | The add was refused and the dependent edit still changed the Mac copy | Both are refused, matching the pad, which drops them with "Later edits were also undone". A later independent edit still applies. | `padResilience` helper test |
| 3. `followView` cleanup race | An older queued view applied after a newer one | The scheduled frame is cancelled on cleanup. Only the newer view applies. | `padResilience` helper test |

Shape comparison uses values rather than object identity. The pad's mirrored layers arrive as fresh objects, so an identity check re-tested nearly every cut layer on each lift. That raised the pad's lift → ack p95 to about 700 ms before this was found. Gate on port 5191:
- `npm test`: 74 of 74 pass.
- Build: succeeds.
- Full Chrome suite with two workers: 93 of 93 pass, including the built `14a3eaa` handshake.
- WebKit gate specs: 20 of 20 pass.

60 s erase in that suite:
- **Pad → Mac:** 30.1 messages/s and 8,759 bytes/s.
- **Mac → pad:** 12,440 bytes/s.
- **Max bufferedAmount:** 132,011.
- **Lift → ack:** p50 158 ms, p95 202 ms.
- **Pad frame gap:** p95 59 ms, max 155 ms.
- **Longest Mac task:** 183 ms.
- **Disconnects:** none.
- **Correctness:** identical to a standalone erase.

A run of the erase alone measured lift → ack p95 191 ms and a longest pad frame gap of 197 ms.

## Second review fixes, 14 December 2026

A follow-up review of `f0cd516` reported seven new findings. The review's repro script (kept locally in `test-results/ipad-review/f0cd516/`, not committed) was rerun against port 5191. Its assertions describe the old failures, so they now fail by design. The new behaviour:

| Finding | Before | After | Test |
| --- | --- | --- | --- |
| 1. Watchdog with throttled 5 s ticks | Hidden Mac still live after 151 s of silence | Hidden Mac with an unreachable pad closes between 25 and 35 s. A visible Mac with a sleeping pad is still live at 60 s and closed by 125 s. A long timer gap no longer counts as a resume. | `padResilience` throttled watchdog |
| 2. Two Studio erases held while the Mac types | Second erase rolled back after the first merged | Both erases and the Mac text survive on both devices. Each erase has its own undo. | `padResilience` two held erases |
| 3. Erase target moved or locked before lift | Deleted at its new place. A locked layer was cut or deleted. | Moved layers are kept. Locked layers are kept and reported. A reshaped layer is retested against the path. Covers whole and partial erase. | `padResilience` revalidation |
| 4. Bulk hello delayed 1.5 s behind a control view | False version mismatch | Early control messages are held until the handshake. The view is applied and the next stroke commits. | `padResilience` delayed hello |
| 5. Built `14a3eaa` pad, current Mac | Paired, then broke on a held edit | Refused at once. The old pad shows "different versions" and the Mac offers **Reload this page**. | `padResilience` with `PRIOR_DIST` |
| 6. Pad edits a layer that the Mac removed | Not reported | Listed as a conflict. A merge above 20,000 layers is refused before commit. | `padEdits.test.mjs` |
| 7. Mac zoom during a pad stroke | Pad stayed at 0.927× | Pad stays put until lift, then follows to 1.11× | `padResilience` zoom during stroke |

The 60 s erase assertion now checks the lift p95 against 250 ms and allows one task up to 1 s. Correctness assertions stay exact. The cloud test's removal step waits out the background sync that a reload starts, then retries a click that landed while the button was disabled. Gate on port 5191, verified to serve this worktree:
- `npm test`: 74 of 74 pass.
- Build: succeeds.
- Full Chrome suite with two workers: 91 of 91 pass, including cloud.
- WebKit pad, eraser, touch, stylus and pen specs: 20 of 20 pass.

The update script moved a `14a3eaa` install to this build with one reload in Chrome and WebKit. A 60 s erase run within that suite measured:
- **Pad → Mac:** 40.8 messages/s and 11,937 bytes/s. Moves still go out at most one per frame. The pad now renders closer to 60 frames per second.
- **Mac → pad:** 11,948 bytes/s.
- **Max bufferedAmount:** 132,011.
- **Lift → ack:** p50 96 ms, p95 291 ms.
- **Longest pad frame gap:** 343 ms, with p95 49 ms.
- **Longest Mac task:** 148 ms, with lift p95 146 ms.
- **Disconnects:** none.
- **Correctness:** same result as a standalone erase, with 162 layers and 3,497 cuts.

## Review fixes for the iPad pairing patch, 14 December 2026

A separate review of `14a3eaa` found nine problems. The review scripts (kept locally in `test-results/ipad-review/`, which is not committed) were rerun on port 5191, after confirming that port served this worktree. [padResilience.spec.js](../tests/padResilience.spec.js) now covers each repro.

| Finding | Before | After |
| --- | --- | --- |
| 1. Silent 9.35 s channel, ICE connected | Mac showed nothing wrong | Both show **Reconnecting…** and the session stays open. It ends after 15 s of silence (2 min if hidden). |
| 1. ICE blip, delivery resumes 2.5 s later | Both peers closed on the first watchdog tick | Session survives. The next stroke commits. |
| 2. Mac eraser held while a pad stroke lands | Mac stroke came back. No undo entry. | Erase and pad stroke both persist. Undo restores the stroke. Redo erases it again. |
| 2. Studio erase while the Mac types or exports | Rolled back with "Mac is editing" | Pad shows **Waiting for the Mac…**. Applies after Enter, or after the PNG download. Text and export are unaffected. |
| 3. Ping queued behind a 256 KiB scene | 132,011 bytes ahead on the same channel | 0 bytes ahead on the `ctl` channel. Bulk data that is still draining counts as alive. |
| 4. Pad zoom, then Mac `=` and `-` | Pad stuck at 1.11× | Pad returns to 0.927×, the same as before |
| 5. Old Mac / new pad | Pad: version text. Mac: generic disconnect. | Pad: "Update both devices: reload this page" with **Reload this page**. Mac (v1 code): generic disconnect. |
| 5. New Mac / old pad | Pad: "Could not read the sketch" | Mac: instruction with **Reload this page**. The old pad shows the instruction as its sketch title. |
| 6. Lift on a dense sketch, 240 layers and 1,200 samples, document changed meanwhile | Full replay 182 ms | Rebase 0.5 ms. The host no longer builds per-frame erase previews. |
| 7. Pencil start 5 px from the edge | Stroke never began | Draws. A touch at 5 px is still ignored. |
| 7. Badge | Never received input on any canvas | Usable, except while a pen or touch stroke is in progress |
| 8. `PORT=5193` | Eight specs used 5173 | All specs inherit the config's base URL |
| 9. `/?pad&paddiag` plus a pasted link | Diagnostics missing | Present. They stop on disconnect. |

The [update script](../tests/swUpdate.mjs) served a `Crackup` build with its service worker, then swapped in this build and reloaded once. Chrome and WebKit both moved from `index-CFCZAX0z.js` to `index-DebQ7dEU.js` on `/` and `/?pad`.

The 60 s continuous erase was rerun with the same workload. The last column gives the range over three runs: two inside the full 2-worker suite and one alone.

| | `0a86d2b` | `14a3eaa` | This revision |
| --- | --- | --- | --- |
| Pad → Mac messages / bytes per second | 40.3 / 6,540 | 28.4 / 11,204 | 22.8–28.8 / 8,973–12,456 |
| Mac → pad bytes per second | 216,955 | 12,173 | 11,866–12,419 |
| Max bufferedAmount, Mac | 274,023 | 132,011 | 132,011 |
| Lift → ack p50 / p95 | 1,342 / 4,538 ms | 120 / 217 ms | 80–99 / 172–269 ms |
| Probe RTT p95, pad | n/a | 43 ms | 49–124 ms |
| Longest pad frame gap / p95 | 3,404 / 150 ms | 113 / 46 ms | 106–226 / 46–92 ms |
| Longest Mac task / longest lift | 661 ms / n/a | 199 ms / n/a | 124–203 / 123–202 ms |
| ICE disconnects | 0 | 0 | 0 |
| Same as a standalone erase | yes | yes | yes, 162 layers, 3,462–3,684 cuts |

The 40-stroke drawing run measured 30.4 messages per second from the pad, first local ink at p50 13 ms and p95 33 ms, and lift → ack at p95 20 ms. The remaining Mac lift time is React committing about 240 masked layers. The rebase itself takes under 1 ms. Desktop numbers vary by up to 2× between runs on one busy machine. Actual iPad Wi-Fi sleep and wake, Pencil starts at the physical edge and Home Screen launch still need a device.

## iPad pad latency, eraser load and full screen, 14 December 2026

Measured with [padStress.spec.js](../tests/padStress.spec.js): a Chrome Mac paired with a Playwright WebKit pad at 1024 × 1366 and 2× density over a real data channel on one Mac. The opt-in diagnostics (`?paddiag`) recorded both ends. "Before" is `0a86d2b` with only the counters added. The 60 s erase drew 240 strokes on the Mac, then ran six 8.3 s partial-erase gestures and one 10 s whole-stroke gesture, two pen samples every 8 ms. Lift → ack is the time from the pad sending `finish` to receiving the Mac's confirmation. RTT uses the new 2 s heartbeat through the same channel.

| 60 s continuous erase | Before | After |
| --- | --- | --- |
| Pad → Mac messages per second | 40.3 | 28.4 (moves batched per frame, plus heartbeats) |
| Pad → Mac bytes per second | 6,540 | 11,204 |
| Mac → pad bytes per second | 216,955 (17 MB of scene echoes) | 12,173 |
| Max bufferedAmount, Mac | 274,023 | 132,011 |
| Lift → ack p50 / p95 | 1,342 / 4,538 ms | 120 / 217 ms |
| Longest pad frame gap / p95 | 3,404 / 150 ms | 113 / 46 ms |
| Longest Mac task | 661 ms | 199 ms |
| Stored cuts / document size after | 16,405 / 2.37 MB | 3,559 / 0.84 MB |
| ICE disconnects | 0 | 0 |
| Mac copy equals a standalone erase of the received samples | yes | yes |

| 40 pen strokes, 0.4 s each | Before | After |
| --- | --- | --- |
| Pad → Mac messages per second | 149.4 | 30.5 |
| Pad → Mac bytes per second | 28,964 | 19,806 |
| First local ink after contact p50 / p95 | 20 / 34 ms | 16 / 33 ms |
| Lift → ack p50 / p95 | 16 / 23 ms | 17 / 21 ms |
| Longest pad frame gap | 57 ms | 46 ms |

Causes: the pad rebuilt every erased layer each frame with one cut per pointer sample, so masks and the document grew without bound. After each gesture the Mac echoed every cut layer in full, including its path. The pad then showed the old strokes until that echo arrived, and the Mac replayed the whole gesture in one task on lift. Each pen sample became its own message. Local pen ink never waited on the network. The desktop runs did not reproduce the disconnect. On a slower iPad, frame stalls of several seconds plus megabyte echoes are the likely trigger, and the old 8 s ICE timer ended sessions that were still receiving data.

[padScreen.spec.js](../tests/padScreen.spec.js) pairs from `/?pad` by pasting the link and checks inert chrome. It also checks that a stand-in for Netlify's badge ignores touches and hides during a stroke, that the canvas keeps a 10 px edge gutter at 1024 × 1366 and 1366 × 1024, and that the Mac editor enters and leaves full screen. Playwright's WebKit has no element full screen, so the pad test checks the fallback hint. Actual iPad Safari, Home Screen launch and Wi-Fi remain unmeasured.

## Paired Studio and image layout, 14 December 2026

- The [queue tests](../tests/padEdits.test.mjs) cover every frame and element, invalid references, stale edits and a 100-edit burst. With a simulated 50 ms receipt delay, appending 100 rectangles took 5,132 ms to drain with the serial queue in `339056e` and 664 ms with eight requests in flight. Both runs ended with 100 rectangles. This isolated comparison excludes rendering, real Wi-Fi, persistence and physical Pencil latency.
- [Paired browsers](../tests/pad.spec.js) used a Chrome host with a WebKit tablet and the reverse arrangement. They exercised live pan before lift, 32-stroke bursts, an editable wallet card, frame rotation, symbol and layer changes, text, paired photo layout, moving a photo by 10 points and undoing it on the Mac. The small update test reuses a 1 MiB image source in a message under 200 bytes. First insertion still transfers the source.
- [Batch import](../tests/imageGrid.spec.js) covered file selection, drop, paste, changing order, cancellation, undo, reload and thumbnail navigation. [Geometry tests](../tests/imageGrid.test.mjs) check placement across every device preset. A [camera regression](../tests/camera.spec.js) ran a 500-pixel pan immediately after the previous 50-pixel pan settled. The old code lost the second pan. Both engines retained 550 pixels after the fix.
- The 20,000-layer stress runs overlapped other browser workloads. Median and p95 frame intervals for 800 synthetic strokes were 50 and 67 ms in Chrome, and 33 and 39 ms in WebKit. Idle baselines were 16.7 and 33 ms respectively. Pan, zoom, drag and pen showed zero final camera drift. These are headless desktop stress results. Measure actual tablets separately.

## iPad drawing pad release `80fdef2`

All 60 unit tests and all 126 Playwright cases passed in the final local run. The two [drawing pad workflows](../tests/pad.spec.js) also passed against the production origin. Each used independent browsers on a single Mac, with real WebRTC and simulated pen events. Chrome hosted a WebKit tablet session and WebKit hosted a Chrome tablet session. Checks included visible ink before lift, erasing, pan, undo and redo from either side, 32 rapid strokes, link reuse rejection, rotation, disconnect, reload, and pairing again with a new key. The Mac and tablet both finished with 33 marks. Both engines also passed the hosted offline editor test. Pairing itself requires an internet connection.

The hosted starter sketch timed out once waiting for the tablet board. Two instrumented reruns with the service worker enabled received the encrypted answer, mirrored the artwork, and disconnected successfully. The original cause was not established. Apple's Core Image QR decoder read the production pairing address from the captured panel. Two WebKit instances on the same Mac timed out connecting directly. Use Chrome on the Mac. Actual iPad Safari, the physical camera, Pencil input and separate-device network latency remain unverified.

## Earlier editor results

| Check | Observed result |
|---|---|
| Production build and unit suite | `npm run build` and `npm test` exited 0. All 58 tests passed, covering geometry, shape detection, stroke rendering, library validation, imports, storage and the backend. |
| Desktop and simulated touch | The full Playwright suite passed 118 cases across Chromium and WebKit. A separate phone layout check covers portrait and short landscape screens. The WebKit fixture prepares the data before opening the editor to avoid a race with the starter document save. |
| Mobile release `dd26691` | All 10 [touch workflows](../tests/touch.spec.js) passed again on the public site. The checks cover new sketches, finger drawing and erasing, undo, pinch without stray ink, pan, browser height changes, reload, old Pencil settings and input preferences across devices. Chromium used simulated touch events and WebKit used synthetic pointer drags. Physical iPad and Pencil testing remains open. |
| Template coverage | Every one of the 97 viewport and 375 element cards was inserted and undone through the picker. A second exercise loaded 97 original and 97 rotated frames plus 375 components. Each engine rendered 3,656 layers across 569 cases, with resizing, JSON round trips and IndexedDB restore. SVG frame dimensions matched the document and no text exceeded its tested width or line budget. |
| Icons | Both engines checked all 14,512 style variants for nonempty SVG bounds. This counts variants, and cannot establish the semantic accuracy of every icon. |
| Input | All 12 profiles drew visible marks. The 960-move synthetic pen test included competing touch and committed one stroke with no camera drift. The burst test checks 10,000 samples. Neither measures physical input latency. |
| Projects and handoff | Create, import, rename, restore, delete, reload, frame navigation, grouping, prototype links, PDF, PNG archive and editable project download were exercised. The 37 SwiftUI examples were syntax parsed without an iOS SDK. |
| Offline | `npm run test:offline` exited 0 in Chrome and WebKit after production build. The hosted site also reopened an edited sketch and loaded symbols offline in each engine. |
| Production storage | Separate browser contexts created a library, connected by key, made divergent edits with one offline, preserved both copies, reloaded and removed the remote data while retaining local copies. Chrome and WebKit passed. The first WebKit navigation immediately after launch received a Netlify 404. A new session passed after the production URL propagated. |
| Layout | Checked toolbar hit targets at 320 × 660, 390 × 844, 844 × 390, 820 × 1180, 1024 × 768, 1280 × 800 and 1536 × 1024. The public host adds a lower-right badge. The app reserves space for it. |

## Tool workflow audit

The test files exercise user-visible results in both engines.

| Area | Regression checks |
|---|---|
| [Drawing and typography](../tests/toolflows.spec.js) | All twelve profiles, color, width, opacity, hold and automatic shape recognition. Text edits, formatting, image import, undo, keyboard panning and prototype transitions. |
| [Erasing](../tests/eraser.spec.js) | Fast sweeps including a pen release without a move, touch, simulated hardware eraser button, resize, rotation, grouped ink, separate object mode, locks, cancellation, legacy rules with zero height and recognized shapes. PNG pixel samples check both ends and the gap before and after reimport. |
| [Selection](../tests/manipulation.spec.js) | Lasso, group resize, layer order, multi-selection, alignment as units, both snapping modes, canvas lock, ruler, arrows and undo. |
| [Touch workflows](../tests/repairs.spec.js) | Tap away from an editable label, edit again, undo and immediately reload. Erase with a finger and pen. Move a lasso selection twice with a pen. Try deleting a locked frame. Draw, link, preview and delete a hotspot. |

The [eraser stress script](../tests/eraser-stress.mjs) drew 24 strokes with each of twelve brushes in a fresh sketch. Twelve transverse cuts crossed all 288 strokes. Both browsers preserved all 3,456 intersections. A single full-stroke sweep removed the remainder. Undo restored the exact layer data, Redo removed it again and reimporting the downloaded file restored every cut. Reproduce with `node tests/eraser-stress.mjs` against the built preview.

A final 20,000-layer run with Low Power Mode off recorded **17 ms at the 95th percentile** for pan, zoom, dragging and 800 short strokes in each engine. In WebKit the longest intervals were 18, 18, 30 and 24 ms respectively. In Chrome they were 17, 17, 33 and 17 ms. One drag interval in each engine exceeded 1.5 times its idle median. Both returned to the same camera position, erased 800 strokes with one sweep, restored them and completed the round trip. These desktop frame intervals include scheduling and exclude physical digitizer and display delay.

## WebKit and Pencil follow-up

On the 19,200-object Solar network document, WebKit showed a repeatable stall on the second frame of gestures. Hiding the grid still left 55 ms and 51 ms peaks for wheel and pinch. Keeping the SVG planes composited between gestures reduced those peaks to 18 ms in the same comparison. In a separate six-pass run with the change, the 95th percentile was 17–18 ms throughout. Two of 1,080 intervals exceeded 25 ms. The worst was 45 ms.

The [zoom script](../tests/zoom.mjs) simulates a touch-capable 1194 × 834 viewport at 2× density. For each of wheel, pinch and wide pinch it samples 180 intervals and checks that zoom changed, both planes settled, and the return drift was under 0.01. The [drawing script](../tests/soak.mjs) drives 12 profiles over 576 active drawing intervals, 9,216 pen moves and 576 concurrent palm moves. It rotates the viewport halfway through, checks for stray marks and camera movement, then reloads and checks all 12 paths in the downloaded project. Additional tests cover hover, a palm arriving first, a growing contact, late pressure, orientation angles, coalesced events, cancelled input, pinch rebasing, capture loss, undo during a stroke and scratchpad isolation.

These tests ran in separate fresh browser profiles. A later series ran with the Mac in Low Power Mode. Each script now measures an empty tab first and counts frame intervals longer than 1.5 times that median. An idle page itself ran at approximately 33 ms in WebKit under this setting. The operating system power settings were left unchanged.

During an earlier run under Low Power Mode, the 20,000-layer test recorded the following 95th percentiles. The unit is milliseconds. All 800 strokes were erased and restored together. Each engine reopened, downloaded and reimported the project with an exact match of all layer data.

| Browser | Idle median | Pan | Zoom | Drag | 800 short strokes |
|---|---:|---:|---:|---:|---:|
| WebKit | 33 | 35 | 34 | 34 | 34 |
| Chrome | 16.7 | 33 | 33 | 50 | 33 |

Chrome’s 20,000-layer drag and rapid stroke commits slowed under load. Of the 800 drawing intervals, 346 took longer than 25 ms. WebKit kept all intervals under 1.5 times its idle median. These runs used separate browser engines on the same Mac. They cannot predict a particular iPad’s refresh rate.

## Large project stress test

[Download Solar network](examples/solar-network.crackup) or run [the script](../tests/stress.mjs) with `npm run test:stress`. Each of 120 connected station views has five bar charts and a link to the next station. The 1.77 MB input has 19,200 editable objects. A new profile imports the file through Projects, pans, zooms, drags a frame, exercises undo and redo and follows the first link. The script sends four events per animation frame during each 60-frame motion pass. It then adds one complete stroke per frame for 800 frames, with 44,000 synthetic pen moves and 800 competing touch contacts.

The table below preserves earlier results **before** the WebKit follow-up. It shows rounded 95th percentile frame intervals in milliseconds at 1366 × 900 in headless desktop browsers. Times include frame scheduling. The pointer stream is synthetic and bypasses browser capture during the timed loop. These measurements cannot establish physical Pencil delay, mobile Safari behavior or sustained 120 Hz performance.

| Build and engine | Pan | Zoom | Drag | Pen |
|---|---:|---:|---:|---:|
| Earlier Chrome build, before camera changes | 50 | 67 | 50 | — |
| Intermediate Chrome build, 60 strokes | 17 | 17 | 33 | 67 |
| Local release build, Chrome | 17 | 17 | 17 | 17 |
| Local release build, WebKit | 18 | 17 | 17 | 17 |
| Hosted release, Chrome | 17 | 17 | 17 | 17 |
| Hosted release, WebKit | 18 | 29 | 18 | 17 |

The first pre-fix run stopped after the camera and drag checks because two prototype hotspots overlapped at the click point. The script now targets the topmost link. The same input initially mounted 117,431 DOM elements and the local release mounted 43,754. Both final local runs had zero accumulated camera drift. Chrome's longest drag interval reached 33 ms and WebKit's longest zoom interval reached 51 ms. Local import through two animation callbacks took 342 ms in Chrome and 484 ms in WebKit with the app already open.

On [the production site](https://crackup-studio.netlify.app/), both engines erased all 800 strokes with a single mouse drag using browser pointer capture and restored them with one undo. The test reloaded the autosave, downloaded the file, verified the original 19,200 layers against the input and reached the last row in Layers with 17 rows mounted. After reimport it compared all 20,000 layers against the download by deep equality. No page errors or camera drift were detected. The browser profiles used local storage. The smaller encrypted cloud test ran separately.

In that prior release, hosted Chrome imported in 381 ms and WebKit in 448 ms. Three of the 800 Chrome pen intervals exceeded 25 ms, with a maximum of 33 ms. No WebKit pen interval exceeded 25 ms. Chrome had one 50 ms drag interval. WebKit zoom was the weakest result in that build with three intervals over 25 ms and a 73 ms maximum. This is one run per engine and includes scheduling noise. Further work should profile grid repaints and rasterization during zoom on a physical iPad.

### Findings from independent reviews

- Fast wheel input lost deltas or switched from pan to zoom. Ten-event wheel bursts now check the entire distance and zoom anchor. The editor can also paint and open Projects while web fonts are stalled.
- In a 4× CPU slowdown Chrome trial, the element picker fell from 16,413 DOM elements to 395. The 95th percentile scrolling interval in the review went from 217 ms to 17 ms. Short landscape screens now show previews below the filters.
- A 100-project browser dropped from 55,798 to 6,115 DOM elements. Regression tests use 300 projects, scroll to both ends in grid and list, then search and open a sketch at phone width. Fewer than 25 previews were mounted at once at the checkpoints.
- Saving one changed project used to serialize the entire library. In a local 100-project, 10,000-layer trial with 14 edits, median Chrome save time dropped from 3.6 ms to 0.3 ms. This is a single-machine observation. Cloud uploads still compress and encrypt the whole library. Image-heavy libraries, a very large single drawing and simultaneous editing in multiple local tabs remain risks.

## Visual comparison

Compared the working editor to the [design concept](design/editor.png) at its native 1536 × 1024 size. The Trail Finder title, three frame labels, center Design / Prototype switch, lavender dotted surface, bottom tools, card hierarchy and purple Start hike action follow the concept. Both retain the handwritten headings and annotation. The above-the-fold text matches the example aside from the computed zoom. The working canvas fits at 86% on this viewport, while the reference shows 75%. History buttons are dimmed with no undo or redo available. The landscape art, icons, stroke treatment and control spacing differ. Phone widths start with one centered frame and numbered navigation.

## Issues fixed during testing

- The eraser now follows the path between samples, recognizes drawn shapes and works with one finger. The second tap on Eraser exposes width, partial cuts and object settings. The zero-height rule test initially hit the open settings panel. Closing that panel before the sweep allowed both browsers to verify the cut.
- Tapping away saves a text edit. Immediate reload after Undo uses a recovery record when the browser closes before IndexedDB finishes. The emergency record is limited by localStorage quota.
- Moving a Pencil selection after Lasso no longer adds ink. Consecutive drags keep moving the selection. Locked frame deletion is blocked before resolving children. Alignment preserves group offsets. Toolbar clicks release keyboard focus for Space to pan.
- Prototype supports drawing a hotspot directly. Picking a start or destination exits Pan. A Back hotspot respects its own transition.
- First-tap text focus, symbol rank for exact searches, and startup selection after trashing an active sketch.
- Illegible initial framing on phones, keyboard navigation on the tool strip and optional suppression of all canvas touch.
- Concurrent cloud saves now check the prior revision. WebKit interception dropped binary Blob request bodies, so the upload uses an explicit ArrayBuffer with its media type.
- The hosting badge script runs with a specific CSP hash and is cached for offline use. Check that hash if the provider updates its widget. The sample art is preloaded as WebP, with the source PNG kept in the design folder.

## Checks still requiring hardware

On an iPad with a compatible Pencil, compare slow and fast strokes, pressure ramps, inclination, hover, writing with a resting palm before and after pen contact, interrupted gestures, split view, background and relaunch, orientation changes and system handwriting in an editable text field. Test both strict touch suppression and pinch navigation. Check the low-power and high-refresh modes and measure input-to-display latency with an external camera.

Browser pen events identify the input type. Physical testing is still needed for Pencil model behavior, hardware gestures, hover, handwriting, and end-to-end latency.
