# Crackup Capture (M10)

A Manifest V3 extension that captures a page with its DOM context and sends it, after review, to your open Crackup tab. See the **M10** section of the root README for install, modes, privacy and permissions, and `study/feature-expansion.md` (Milestone 10 contract) for the wire format and pairing protocol.

| Path | Role |
| --- | --- |
| `manifest.json` | Permissions: `activeTab`, `scripting`, `storage`. Hosts: localhost and 127.0.0.1. One relay content script. |
| `background/service-worker.js` | Runs captures (it outlives the popup), stitches, crops, holds the pending capture, delivers it. |
| `popup/` | Mode picker and options. |
| `review/` | Pre-send review. Page text is rendered with `textContent` only. |
| `lib/meta.js` | DOM metadata and sensitive-field stripping. Pure, unit tested against a mock DOM. |
| `content/page.js` | Injected on demand: scroll, pick, countdown and step overlays. |
| `content/relay.js` | The only static content script. Pairs with the app by nonce and relays a capture. |

Icons are generated placeholders; replace them before publishing.
