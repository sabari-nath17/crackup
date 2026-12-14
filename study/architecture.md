# Rendering and input decisions

## Follow a sketch through the system

Open the [interactive diagrams](backend.html) locally or [read the PDF](backend.pdf). Pick a chapter, then select a step to see what it does and jump to its implementation. The source links point to the editor snapshot at `dd26691`. The diagrams cover drawing, document structure, local saves, startup, sync, encryption, API routing, conditional writes, conflicts, file limits and offline behavior.

## Recommended architecture for the web build

Use an imperative 2D canvas for the mark in progress, an SVG scene for committed artwork and React for document commands and panels. This fits modest wireframes whose text must remain editable and whose shapes need pointer targets. The chosen design is tested here. I did not benchmark every renderer or establish an absolute optimum.

```text
Pen, touch or mouse
  └─ Pointer capture and arbitration            src/input.js
      ├─ Pen samples and device metadata       src/liveInk.js
      │   ├─ requestAnimationFrame → Canvas2D  transient preview
      │   └─ Lift → outline or detected shape  src/ink.js
      ├─ Touch tracking → camera or commands
      └─ Object manipulation → transient edit
                       ↓
         Commit once to ordered document       src/main.jsx
            ├─ Undo history and redo branch
            ├─ SVG frame, object, ink layers   src/art.jsx
            ├─ Prototype graph and preview     src/ui.jsx
            ├─ Per-project IndexedDB writes      src/io.js
            ├─ Optional encrypted cloud copy   src/useCloud.js + src/cloud.js
            └─ PNG, ZIP, PDF or editable JSON
```

### The hot path

1. Capture the pointer on the stable SVG root. Subtract its client bounds, then invert the camera translation and divide by zoom. Keep the camera fixed during a pen stroke. The active pen owns the canvas. The guard suppresses touches for 250 ms after pen hover or lift. A contact measuring at least 48 CSS pixels on one axis or 36 on both is a candidate for palm rejection. The filter checks for recent stylus activity, elongation (a long axis of at least 48 and over 1.45 times the short one) or growth beyond 1.8 times the initial diameter. A stable round contact alone no longer disables touch. Two consecutive rejections away from pen activity within four seconds prompt the user to check the setting. It cancels a pending single contact and rolls back a provisional one-finger pan when that touch grows or the pen arrives. The size cutoffs are heuristics. A small contact that finishes before detection can still trigger an action. Use **Ignore all touch on canvas** for strict exclusion. Cancellation and lost capture discard unfinished ink.
2. Use coalesced samples if supplied, otherwise use the dispatched event. Pen pressure changes the major radius relative to half pressure. Tilt changes footprint and angle. If projected tilt is missing, [pen.js](../src/pen.js) derives it from altitude and azimuth, following [Pointer Events angle conversion](https://www.w3.org/TR/pointerevents3/#converting-between-tiltx-tilty-and-altitudeangle-azimuthangle). Rotating asymmetric nibs can use twist. Missing channels degrade to a normal stroke. A generic pen event cannot identify an Apple Pencil model. [PointerEvent properties](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent)
3. Request a desynchronized canvas context with ordinary 2D fallback. Cap backing resolution at 4,096 on the longest side. At most one scheduled paint is pending. Collapse a backlog to 64 samples per preview batch and include the previous tip. Composite translucent strokes at the canvas level so joins do not darken. Keep the trace for the final outline, which filters duplicates and very close samples.
4. The 430 ms hold timer ignores small jitter and can show a recognized outline. At release a closed nonzero winding path, rectangle, ellipse, line or arrow becomes a single edit. The path uses a local coordinate system so later scaling does not retrace a stroke. The eraser can remove a stroke or add local cutouts. There is no per-sample network request, React document update or IndexedDB write in the normal pen movement path.
5. The zoomed SVG and overlay share the same camera. Frame masks spatially assign content by center. The ordered object list drives painter's order. Free strokes render last, while converted or grouped strokes join the object layer. A group ID ties children together. Duplicating a frame remaps IDs and internal links. Preview maintains a history of frame destinations and groups hit regions by object or group.

### Keeping interaction work small

- [Camera](../src/camera.js) accumulates every wheel delta into a live camera. Ordinary scrolling pans. Pinch and Ctrl/⌘ + wheel zoom about the pointer. A single animation callback moves both the surface and its repeating grid. The editor commits the SVG matrix after 110 ms of wheel inactivity or when another interaction begins. The two SVG surfaces retain a 3D identity transform while idle, avoiding the cost of preparing a new layer on the first pinch in WebKit. This follows [web.dev’s input handling guidance](https://web.dev/articles/debounce-your-input-handlers).
- [Artwork](../src/art.jsx) groups longer runs into blocks of 64 objects. Identity checks skip unchanged blocks using [React memo](https://react.dev/reference/react/memo). At 2,000 layers, layout and free ink use separate SVGs so committing a stroke can leave the underlying layout intact. Dragging a selection transforms whole runs where possible, then writes one history entry on release. The eraser caches candidate paths and batches changes per animation frame.
- The library and Layers panel render a window of rows. Projects retains the card names and buttons for keyboard navigation but mounts previews near the viewport. The editor opens while fonts download and updates text metrics when they arrive.
- IndexedDB keeps one record per project and a metadata record for order and cloud settings. After an 85 ms quiet period, it saves changed projects and removes deleted records in one transaction. The first save of an older single-record library migrates it. Hiding the document starts an early save. If a write is pending when the page closes, a synchronous recovery record keeps unsaved rows and their order in localStorage. Startup combines it with the last successful save when it is newer. This extra protection depends on available storage, especially for large embedded images. The emergency localStorage fallback and optional encrypted cloud upload still serialize a full snapshot.

- [Eraser](../src/eraser.js) sweeps between consecutive samples and checks nearby paths in local coordinates, including rotation and nonuniform scaling. Whole erasure removes intersected layers. Partial erasure persists normalized start and end points with separate horizontal and vertical radii. SVG masks batch equal radii into one path. Older three-number circular cuts remain readable. The editor stores a single undo entry per gesture. The optional object mode uses bounding boxes for text, images and symbols.

### Trade-offs and scale

| Alternative | Benefit | Cost and decision |
|---|---|---|
| One SVG node per pointer sample | Immediate retained objects | Expensive reconciliation and excessive node count. Keep only finished strokes as paths. |
| Single bitmap for all artwork | Cheap incremental drawing | Restyling and selecting text require a parallel object system. Keep editable semantics in the scene. |
| Hybrid Canvas2D and SVG | Native text, pointer targeting and bounded preview work | Retained nodes still scale with document complexity. Chosen for this release. |
| Tiled renderer with OffscreenCanvas or GPU | Can cull many off-screen objects and cache static tiles | Extra hit testing, fonts, texture memory and export complexity. Consider it after profiling large boards on actual iPads. |

The hot path is bounded per preview batch. Final path generation still scales with sample count. Selection scans objects, the eraser examines nearby paths, and a large active project still has to be cloned for storage. The 100-entry undo history shares unchanged items. Saved projects default to browser storage. Cloud sync is opt-in. Personal elements remain local. Storage limits, sudden process termination and concurrent tabs can lose recent work. For large imported images, a separate blob store keyed by content digest would reduce repeated serialization. For thousands of objects, test viewport culling and a spatial index first. Do not move the pointer event loop onto a network service.

### Apple Pencil parity

| Action | Implemented browser route | What still requires a device |
|---|---|---|
| Pen contact | Pointer type pen draws in Select by default. Disable in Canvas & input to manipulate items with the tip. | Which Pencil and browser combinations identify as pen |
| Pressure, tilt, roll | Values passed to the geometric nib when reported | Physical ranges, actual roll and tilt delivery |
| Hover | On-canvas footprint where a hovering pen event arrives | Hover availability and latency |
| Palm rejection | Active pen priority, post-lift grace, finger drawing on by default, strict touch exclusion | Palm-first sequences, long rests and edge contact |
| Scribble | Text tool opens a system-editable text area | Whether OS handwriting entry is enabled and offered |
| Double tap or squeeze | Tap a tool twice for properties, choose eraser or lasso in the dock, or open the title menu for canvas commands | No native barrel double-tap, squeeze or Pencil haptic callback is claimed. See [Apple Pencil interactions](https://developer.apple.com/documentation/uikit/uipencilinteraction) and [Scribble](https://developer.apple.com/design/human-interface-guidelines/apple-pencil-and-scribble). |

### Performance evidence and acceptance gates

The [20,000-layer exercise](verification.md#large-project-stress-test) measures frame intervals for a layout with 120 screens and 800 added strokes. The repeatable stylus fixture dispatches 960 synthetic move events in 120 frame intervals over 85 rendered items with interleaved touch. It checks a single committed outline and an unchanged camera. An isolated desktop run measured p95 synchronous event dispatch at about 0.3 ms in Chrome and 1 ms in Playwright WebKit. Clock granularity, load and batching affect those numbers. They exclude the digitizer, OS delivery, frame wait, compositing and display. The 10,000-point burst test verifies a bounded preview and a complete final trace. No real Apple Pencil, touch hardware, mobile Safari or native app was instrumented.

For a hardware release compare a 60 Hz and a 120 Hz iPad on a secure origin. Target under one display interval of application work per frame (16.7 or 8.3 ms), with no main-thread tasks above 50 ms during a five-minute sketch. Record pointer-to-next-paint percentiles separately from high-speed video measuring pen-to-pixel delay. Repeat on a blank file, the sample, 1,000 strokes and a 10,000-object board. Measure the final commit and export independently. Verify no accidental ink, zoom, selection or undo for palm-first, pen-first, pen-lift and resumed touch. Check landscape rotation, keyboard appearance, backgrounding, interrupted taps, PDF memory pressure, offline restart and restoration on a second device from an exported copy. These are release criteria, not measured outcomes.

## Storage across browsers

The [cloud adapter](../src/cloud.js) compresses the library with gzip, then encrypts it using [Web Crypto AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt) with a new random 96-bit IV per write. The 32-byte random key stays on connected devices. A domain-separated SHA-256 digest serves as a bearer credential in the Authorization header. The [server function](../netlify/functions/library.mjs) hashes this credential again for the object name. No key belongs in the URL. A compromised device can read local data including its key. The server receives the capability and can replace or destroy ciphertext.

The [sync hook](../src/useCloud.js) holds writes for 1.8 seconds in the editor and 450 ms in Projects. It checks edits against a content digest that ignores recent-open order. It stores the base revision and digest in the same local snapshot as the documents. Opening Projects, returning to the tab in Projects, reconnecting and explicit refresh trigger checks. A late read cannot replace an active edit. Project storage uses [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) with strong reads and conditional writes. Creation requires a new key. An update or removal must match the last revision. On divergence, the user can merge and keep both copies. Remote removal replaces the payload with a one-byte marker so a stale write cannot recreate the library. This is not a historical backup or guaranteed provider-wide erasure.

The public site permits anonymous key creation. A [function rate limit](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/) and request-size cap limit bursts. The host's usage limits still apply across all visitors. This design suits personal use. Add account-level quotas, access revocation and snapshot retention before wider distribution. Very large libraries would benefit from incremental document storage. Import validation, serialization and hashing still scale with total library size.

## iPad drawing pad

The Mac owns storage and history. Connecting a tablet grants editing and export access to the open sketch, including hidden layers and embedded images. Quick Draw and Studio use the same connection. It does not grant access to Projects, the desktop, cloud credentials, or other apps.

1. [Pairing](../src/padLink.js) generates 24 random bytes on the Mac. The QR encodes a link with the secret in the fragment. A hashed capability locates an encrypted offer in a separate [signaling function](../netlify/functions/pad.mjs). The encryption key is derived separately. Offer and answer use distinct authenticated labels. The tablet explicitly accepts, then writes the answer with an ETag condition. The first answer wins. The Mac polls only during setup. The server rejects an expired invitation after three minutes. Normal connection and cancellation attempt deletion. If cleanup fails, an inaccessible encrypted record can remain until another request to that mailbox.
2. A direct [WebRTC data channel](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels) carries ordered packets. There is no TURN relay or external STUN provider. The devices must be able to reach each other. Pairing does not use the cloud library endpoint. Existing optional cloud sync on the host continues normally.
3. [The host](../src/padHost.jsx) sends the open sketch once, then changed array positions and a new length. Long JSON messages are split before transmission. The queue uses the channel's buffered amount for backpressure. Pans share a world-space center and a zoom normalized to the shorter screen dimension. Landscape uses more of the iPad when the Mac is wide.
4. In Quick Draw, [the pad](../src/DrawingPad.jsx) renders the layers in memory, uses the same input and ink engines, and sends new world-space samples including available pen pressure, tilt and twist. Both devices preview locally. Only the Mac commits a completed stroke to history. An acknowledgement retires the matching temporary pad mark. The Mac recomputes erasure against its current drawing. A cancelled stroke leaves history unchanged. An interrupted connection can lose unacknowledged work. Closing a sketch ends its session.
5. Studio mounts the same [editor](../src/main.jsx) on the tablet. [The edit queue](../src/padEdits.js) updates the local scene immediately and sends up to eight ordered changes before waiting for a receipt. The Mac checks revision, parent sequence, busy state and layer validity. A rejection restores the last confirmed sketch and cancels dependent changes. History and persistence remain on the Mac. Switching modes and Studio undo wait for confirmation.
6. Accepted Studio changes return a receipt without a copy of the layers. Reordering uses previous array positions. Moving or styling an existing photo at the same position in the layer list reuses its image data. A changed source still travels in full. The iPad sends intermediate views once per animation frame during navigation and skips outdated previews when the channel is backed up. The final view is reliable.
7. Protocol version 2 starts with a `hello` on both ends. A mismatch, such as a tab running a cached release, ends pairing with a reload message. Chunks starting with `!` carry camera views and the 2 s heartbeat on a priority lane that can pass a large transfer. Ordered traffic waits while 128 KiB is buffered. An ICE `disconnected` state ends the session only after 8 s with no message at all. The pad batches stroke samples into one message per frame. The Mac erases incrementally as samples arrive and returns the acknowledgement inside the resulting scene. Strokes that only gained cuts travel as new cuts by reference. The pad keeps its own erase result until then. Within a gesture, the eraser extends a cut while the sweep stays within 6% of the radius of a straight line. The Mac does not echo a view the pad just sent.
8. [Browser tests](../tests/pad.spec.js) use separate browser processes and real data channels with simulated digitizer samples. [Protocol tests](../tests/pad.test.mjs) cover competing answers, expiry, data limits, Unicode and queue ordering. The Vite server uses the production handler with an in-memory store for localhost tests. On Netlify, the mailbox uses strongly consistent Blobs.
