# Visual direction expansion plan

Source: the product feature specification "Visual Direction Workspace for AI-Assisted Development" (Downloads, 2026-12-14). This plan maps that spec onto the existing Crackup build. It decides what to build in order. Each milestone is one commit or a small series of commits on the `feature-expansion` branch.

## What already exists

| Spec module | Crackup today | Gap |
| --- | --- | --- |
| Workspace & projects | Projects screen with folders, trash, search, duplicate, live thumbnails, import/export `.crackup`, IndexedDB autosave, offline service worker | Favorites, search beyond names |
| Infinite canvas | Pan/zoom camera, fit, focus mode (`F`), frames, groups, layers search, alignment guides | Minimap, bookmarks, presentation mode |
| Drawing & markup | 12 pens, pressure/tilt, smoothing, shape recognition, lasso, whole/partial eraser, palm rejection, pen-only, gesture undo | Handwriting-to-text, voice notes |
| Screens | Frames with 97 device presets, batch screenshot import into frames, prototype links (`link`, `transition`), start frame | Screen metadata (route, platform, theme), stable human IDs, replace screenshot, crop, revisions, redaction |
| Semantic annotations | None (ink only) | Whole module |
| References & property mapping | None | Whole module |
| Design intent graph | Flat ordered `items[]` with geometric frame membership, `group`, `link` | Typed relationships, normalized anchors |
| Component library | 375 editable wireframe elements, kits with source URLs, personal sets | Live React components, states, motion specs |
| Design memory | Project `textStyles`, palettes | Tokens, rules, negative preferences |
| Compiler, handover, MCP, agent skill | PNG/ZIP/PDF/`.crackup` export, SwiftUI snippets | Whole modules |
| Review & verification | None | Whole module |
| Cross-device | iPad pairing over WebRTC (Mac owns history), encrypted cloud snapshot sync | Project-level intent fields are not sent to the pad yet |

## Architecture decisions

1. **Intent lives in one project-level object, `project.intent`.** It is not a new item type. Project-level fields already pass `validateProject`, travel through undo (`commit` spreads the project), `.crackup` export, import and cloud sync. Annotations do not belong in painter's order and must not be erased, lassoed or exported as artwork.
2. **Shape:** `intent = { version: 1, seq: { SCR, ANN, REF, RUL, REV }, screens: { [frameId]: meta }, annotations: [], references: [], rules: {}, revisions: [] }`. Every entity has an internal `id` (uid) and an immutable human `code` (`SCR-001`, `ANN-019`). Codes are never reused, even after deletion.
3. **Normalized anchors:** annotation regions store `[x, y, w, h]` in `0..1` relative to the target frame. Moving or resizing a frame keeps intent aligned with no extra writes.
4. **Graph as queries, not storage:** `src/intent.js` derives the relationships in the spec (`targets`, `references`, `protects`, `navigates_to` from existing `link`, `contains` from `inFrame`, `supersedes`, `verifies`) with pure functions. There is no separate edge store to keep in sync.
5. **Deterministic core:** the compiler is a pure module with no network or LLM calls. The same output feeds file export and the MCP server.
6. **Conventions:** plain JS/JSX, no semicolons, single quotes, `E` bag for editor commands, one undo entry per gesture, panels via `Panel` in `panels.jsx`, overlays inside the camera `<g>` in `main.jsx`. Unit tests in `tests/*.test.mjs`, browser tests in `tests/*.spec.js`.

## Milestones

| # | Milestone | Scope | Done when |
| --- | --- | --- | --- |
| 1 | Intent model and screen metadata | `src/intent.js`: schema, code allocation, normalized coordinate helpers, relationship queries, `normalizeIntent`. Validation of `project.intent` in `io.js`. A **Screen** section in the Style inspector for a selected frame: code, name, route, platform, viewport, device, theme, notes. Codes appear in frame labels in Prototype mode. | Unit tests for codes, coordinates, queries and validation (including hostile input). Existing tests pass. Intent survives undo, reload and `.crackup` round trip. |
| 2 | Semantic annotations and protected regions | **Annotate** tool: drag a region or tap a pin over a frame. A floating action bar offers the 12 actions (`Change` default) and a one-line instruction. Inspector: strictness, priority, status, protection scopes for `Preserve`. Overlay renders numbered regions (Preserve visually distinct) that follow the frame. **Annotations** panel lists, filters and jumps to items. Promote a lasso selection of ink into an annotation. Deleting a frame orphans its annotations rather than silently dropping them. | Playwright spec: create, edit, move frame, undo, reload, delete frame → orphan warning. Unit tests for hit testing and promotion. |
| 3 | References and selective property mapping | Mark an image (or frame) as a reference (`REF-###`, source URL). Link a reference to a screen or annotation and toggle adopted traits (layout, spacing, density, hierarchy, typography, colors, radius, borders, shadows, iconography, motion, interaction). A live instruction sentence previews the mapping. Hovering a reference highlights targets. | Unit tests for sentence generation and collision detection. Playwright spec for linking and toggling. |
| 4 | Persistent design memory | **Design memory** panel: color, typography, spacing, radius, elevation, motion, accessibility tokens, plus negative preferences and free rules (`RUL-###`). Import/export W3C design tokens JSON and CSS variables. Seed from existing `textStyles`. | Token round-trip unit tests. Panel spec. |
| 5 | Design intent compiler | `src/compiler.js`: ingest, resolve targets, validate (blocking errors vs warnings per spec §14.4), filter by mode (quick, screen, project, revision request, rules), and generate `intent.json`, `instructions.md`, `acceptance-criteria.md`. Same input gives byte-identical output. | Unit tests with fixtures for every validation rule and mode. Snapshot tests for output. |
| 6 | Handover export and redaction | **Handover** panel: validation status, mode, file list with include/exclude, copy Markdown, download ZIP (spec §15.2 layout) with clean and annotated screen PNGs, references, tokens. **Redact** tool stores masks in intent and applies them to every exported image. | Playwright spec unzips the package and checks files, IDs and redaction pixels. |
| 7 | Implementation review | Add a revision to a screen (drop or pick an image) without losing annotations. Compare side by side, with a slider and with opacity. Set each annotation to approved, needs adjustment or reopened. A protected-region checklist and an acceptance checklist appear. Export a revision request with only unresolved items. Offer to promote approved decisions to design memory. | Playwright spec of the full loop. Compiler revision mode tests. |
| 8 | Agent skill and MCP server | `agent-skill/SKILL.md` teaching agents to consume the package. `mcp/` local stdio MCP server that reads an exported package or `.crackup` and exposes the read tools in spec §16.1, plus `report_implementation` and `submit_review_artifact` that write a report file the app imports in Review. Reads go through `compiler.js`. | Node tests drive the server over stdio. The report imports into Review. |

## Deferred

These need infrastructure or hardware validation beyond this branch. Revisit after milestone 8.

- Browser extension with DOM capture (spec §12)
- Live sandboxed React component cards, state matrix and motion storyboard (§9–10)
- Voice notes and handwriting recognition (§5.3)
- Optional AI assistance (§19)
- Accounts, scoped share links, guest review, live cursors (§20, §22)
- Operation-based multi-writer sync (§13.3). Pad support for `project.intent` (it is kept on the Mac today because `commit` spreads the project).
- Minimap, canvas bookmarks, presentation mode, favorites

## Working method

Each milestone runs as one Orca worker in this worktree, in order. Before finishing, a worker must: run `npm test`, `npm run build` and the relevant Playwright specs (Chrome at minimum), update the README and this file's status table, and commit with a descriptive sentence subject.

## Status

| # | Status | Commit |
| --- | --- | --- |
| 1 | Planned | |
| 2 | Planned | |
| 3 | Planned | |
| 4 | Planned | |
| 5 | Planned | |
| 6 | Planned | |
| 7 | Planned | |
| 8 | Planned | |
