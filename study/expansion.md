# Crackup expansion plan

## Available today

Pair the Mac with an iPad to edit one open sketch. Quick Draw offers pens, erasing and navigation. Studio adds the full canvas tools, shared layer order, frame and element library, prototype editing, preview and export. The Mac owns the undo stack and saves. A tablet can arrange several screenshots in matching frames and send them as a single edit. The sketch menu opens a thumbnail navigator.

Built-in components are available on both devices. Personal element collections remain local to each browser. Pairing gives the tablet access to the entire open sketch, including hidden content. A disconnected tablet can lose unconfirmed edits. Use one active editor at a time.

## Next releases

These are proposed milestones. Each release depends on the checks in the last column.

| Order | User benefit | Engineering approach | Release check |
| --- | --- | --- | --- |
| 1 | See whether a pause came from input, rendering or the connection | Add an opt-in diagnostics panel with sample rate, frame times, queued bytes, pending edits and round-trip time. Keep measurements in memory and exclude content and pairing secrets. | Compare 60 Hz and 120 Hz iPads over Wi-Fi. Record p50 and p95 local paint time and Mac preview delay separately. Compare against standalone drawing on the same iPad. |
| 2 | Recover after a sleeping tab or dropped Wi-Fi | Keep an in-memory journal of unconfirmed changes. Require a fresh invitation. Match the sketch and last accepted sequence before replay. Offer a recovery file if the Mac copy diverged. | Disconnect before and after each acknowledgement. Verify no duplicate strokes across 100 reconnects and no replay into a different sketch. |
| 3 | Edit large photo boards while images are arriving | Transfer a small preview first. Cache original bytes by content hash for the session, send media in bounded chunks and reserve capacity for pen and camera traffic. Mark missing originals before export. | Import 50 mixed screenshots while drawing. Verify original bytes on export, bounded memory, no missing edits and no stale previews after undo. |
| 4 | Reuse layouts across projects and devices | Add named image layouts, recent templates and pinned components. Let the owner explicitly share selected personal sets for this session. Give each set a stable ID and version. | Recreate a batch with the same order, margins and aspect ratios on both devices. Verify private sets never cross the connection by default. |
| 5 | Turn a series of screenshots into a usable flow | Add thumbnail reordering after import, replace-in-place, optional crop and next/back links between frames. Preserve the IDs used by hotspots and annotations. | Replace and reorder 20 frames. Test links, full undo, saved project reload and exported page order. |
| 6 | Support design reviews and concurrent work | Start with a read-only role and independent camera. Add per-layer revision checks and conflict recovery before enabling multiple writers. | Verify viewers cannot change data. Concurrent edits to separate layers must survive. Same-layer conflicts must be visible and recoverable. |

## How to evaluate improvements

Use [the automated workloads](../README.md) for regression coverage, then test the same sketch on physical devices. Repeat with a blank canvas, a 20,000-layer document and a photo-heavy document. Test portrait and landscape rotation, Pencil plus palm, a busy Mac, a sleeping iPad and a weak connection. Track lost edits, duplicated edits, bytes per operation and local versus remote delay separately. A fast acknowledgement alone does not measure how quickly ink appears under the Pencil.
