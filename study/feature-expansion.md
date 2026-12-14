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

1. **Intent lives in one project-level object, `project.intent`.** It is not a new item type. Project-level fields already pass `validateProject`, travel through undo (`commit` spreads the project), `.crackup` export, import and cloud sync. Annotations do not belong in painter's order and must never be erased, lassoed or rendered into exported artwork.
2. **One canonical TypeScript schema.** `src/intent.ts` (types, constants, `migrateIntent`, validators) uses erasable syntax only, so Node 26 runs it directly and Vite bundles it. The canvas store, IndexedDB persistence, `.crackup` import/export, cloud sync, compiler, ZIP exporter, browser extension bridge and MCP server all import it. No parallel types. `npm run typecheck` gates every milestone.
3. **Shape:** `intent = { schemaVersion, seq: { SCR, ANN, REF, RUL, REV, CMP }, screens: { [frameId]: meta }, groups: [], annotations: [], references: [], links: [], rules: {}, components: [], redactions: [], revisions: [], verifications: [], reviews: [], acks?, agentReports?, extensionCaptures?, voice? }` (v5; see Schema v5 and integration). Every entity has an internal `id` (uid) and an immutable human `code` (`SCR-001`, `ANN-019`). Codes are never reused, even after deletion. Projects without `intent`, including every existing `.crackup` file, load with defaults.
4. **Normalized anchors:** regions, annotations and redaction masks store `[x, y, w, h]` clamped to `0..1` relative to the parent screen. Moving, resizing, cropping or replacing a screen keeps intent aligned with no extra writes. A replacement with a significantly different aspect ratio raises a non-blocking alignment warning.
5. **Graph as queries, not storage.** `edges(project, filter)` derives all 12 relationship types deterministically: `targets`, `references`, `contains`, `inherits`, `overrides`, `protects`, `navigates_to`, `transitions_to`, `variant_of`, `instance_of`, `supersedes`, `verifies`. There is no separate edge store to keep in sync.
6. **Rule precedence:** Project → Screen Group → Screen → Component → Instance → Region → State. An explicit local `overrides` beats inherited rules. Conflicting rules at the same level are flagged by the compiler.
7. **Deterministic core, optional intelligence.** The compiler and analyzers are pure modules with no network or LLM calls. Analyzer output is always an editable suggestion that needs acceptance. The same compiler output feeds file export, the handover ZIP and the MCP server.
8. **Traceability:** stable codes appear identically on the canvas and in `intent.json`, `instructions.md`, `acceptance-criteria.md`, MCP `report_implementation` and Review checklists.
9. **Privacy:** redaction is non-destructive on the canvas and always baked into exported PNGs, ZIP packages and MCP `get_screen` output. Agents read approved intent and write only implementation reports and review artifacts.
10. **Conventions:** no semicolons, single quotes, `E` bag for editor commands, one undo entry per gesture, panels via `Panel` in `panels.jsx`, world overlays inside the camera `<g>` in `main.jsx`. Inline popovers and the contextual inspector instead of setup modals. Defaults: action `Change`, status `open`, strictness `flexible`. Unit tests in `tests/*.test.mjs`, browser tests in `tests/*.spec.js`.

## Milestones

| # | Milestone | Scope | Done when |
| --- | --- | --- | --- |
| 1 | Intent schema and screen metadata | `src/intent.ts` canonical schema with `schemaVersion` and chained migrations. Code allocation, normalized coordinate helpers, the `edges()` query layer with all 12 relation names (`contains`, `navigates_to`, `variant_of` implemented). Validation in `io.js`. **Screen** inspector: code, name, route, platform, viewport, device, theme, breakpoint, variant of, notes. Codes in Prototype frame labels. | Migration, clamping, query determinism and hostile-input tests. Pre-intent files load. Undo, reload and `.crackup` round trip. Typecheck. UI audit at desktop, tablet and phone sizes. |
| 2 | Semantic annotations, protected regions, screen lifecycle | **Annotate** tool: drag a region or tap a pin. The inline action pill bar offers 12 actions (`Change` default) and a one-line instruction, with no modal. Inspector: strict or flexible, priority, status, affected and protected properties, protection scopes (visual, layout, logic/data, accessibility). Numbered overlay with Preserve visually distinct. **Annotations** panel with filters. Promote a lasso of ink into an annotation, keeping the ink. Replace a screen's screenshot in place, plus a non-destructive crop, keeping annotations, with the alignment warning. Deleting a frame orphans its annotations instead of dropping them. `targets` and `protects` edges. | Playwright: create → move/resize → replace → crop → undo/redo → reload → `.crackup` round trip. No regressions in ink, eraser and lasso. Annotations absent from artwork export. |
| 3 | References, property mapping, graph focus | Mark an image or frame as a reference (`REF-###`, source URL, crop). Link it to a screen, region, annotation, component or state, using a drawn connector or the inspector. 12 trait toggles with a live generated sentence. Multiple references per target. Hovering a reference highlights every target. Focus Mode isolates a screen and its linked references, components and rules through `edges()`. `references` edges and collision detection. | Unit tests for sentences, collisions and focus sets. Playwright for linking, toggles, hover and focus. |
| 4 | Persistent design memory and rule inheritance | **Design memory** panel: color, typography, spacing, geometry, layout, elevation, motion, iconography, accessibility and responsive tokens, plus negative preferences and scoped rules (`RUL-###`) at every precedence level. Screen groups. `inherits` and `overrides` edges, and resolution of the effective rules. Hovering a token highlights inheriting and overriding targets. W3C design tokens JSON and CSS variables, both directions. Seeds from `textStyles`. Promote a local decision to a component rule or project rule. | Precedence and conflict unit tests at every level. Token round trip. Panel and highlight Playwright. |
| 5 | Design intent compiler | `src/compiler.ts`: ingest, resolve, validate (blocking: missing target, broken asset, missing dependency; warnings: unlinked reference, open Question, rule conflict, Protected Region overlap, outdated screenshot, undefined trigger, alignment drift), filter by every spec §14.2 mode, and generate `intent.json`, `instructions.md` and `acceptance-criteria.md`, including responsive specs from variants. Runs in a Web Worker for large projects. | Fixtures for every rule and mode. Byte-identical output for identical input. Codes traced across all three outputs. |
| 6 | Handover export and redaction | **Redact** tool (blur or solid, normalized masks). **Handover** panel: live validation, mode, file preview with include/exclude, redaction check, copy Markdown, download ZIP in the spec §15.2 layout with clean and annotated PNGs, references, tokens, component specs and the skill. PDF brief. | Playwright unzips the package and checks files, codes and redaction pixels in every image. |
| 7 | Implementation review | Revisions per screen (`supersedes`), side by side, slider, opacity and region zoom, and a timeline. Per-annotation approved, needs adjustment or reopened (`verifies`), with partial approval. Protected-region and acceptance checklists. Export of unresolved items only. Promote approved traits to design memory. | Full-loop Playwright. Compiler revision mode tests. |
| 8 | Agent skill and MCP server | `agent-skill/SKILL.md`. `mcp/` local stdio server over `compiler.ts` with every spec §16.1 tool. Scoped per-project tokens. Writes are limited to `report_implementation` and `submit_review_artifact` staging, which the app imports into Review. `get_screen` serves redacted images. | Node tests drive the server over stdio, prove write isolation and redaction, and import a report into Review. |
| 9 | Interactive components, states and motion | Curated live component references in eight categories, rendered in sandboxed iframes (no same-origin, no storage, no parent DOM). Targeted property editor with original versus modified prop deltas. Full state matrix with per-state instructions and references. Motion storyboard: transition, duration, easing, interruption, keyboard, reduced motion, `navigates_to`, with live micro-previews. `instance_of` propagation unless `overrides`. `transitions_to` edges. Component and motion modes enabled in compiler. | Sandbox escape tests in the real frame and a fake-window runtime harness. Delta, propagation, rule-level and survival unit tests. Playwright for the editor, states, motion preview and compile. |
| 10 | Browser extension and localhost bridge | `extension/` Manifest V3 package that reuses `intent.ts` and does not duplicate the editor. Capture modes: viewport, full page, element pick, region, delayed, responsive multi-viewport and sequential flow, including localhost. DOM metadata: selector, tag, ARIA and test IDs, normalized box, computed styles, parent layout, viewport, route. Form values are stripped. `activeTab` on demand and a pre-send review. Explicit-action bridge into Crackup, with "Send as new revision for review" for known routes. | Unit and mock-DOM tests. Playwright loads the unpacked extension in Chromium and captures a fixture page into the app. |
| 11 | Cross-device intent sync, connectors, voice and handwriting | Pad protocol carries `project.intent` mutations, selection and revision status, with independent undo per device and Drawing Companion, Mirrored and Independent modes. Circling a screen or drawing an arrow from a reference offers a one-tap pill that creates an annotation, `references` or `navigates_to`, keeping the ink. Voice notes: Web Speech API dictation, an audio attachment and an editable transcript fallback. Handwriting keeps the original ink with an editable transcription field. | Multi-context Playwright sync tests and mock transport tests. Promotion unit tests. Speech API mocked. |
| 12 | Deterministic design intelligence and client review | Analyzers that produce editable suggestions only: screenshot palette and spacing token extraction, WCAG AA contrast, duplicate screens and references, rule conflicts, and automated CSS, overflow and protected-region checks in Review. **Guest review mode**: read-only chrome, side by side and slider diff, inline comments and approvals, with an approval history. | Analyzer fixtures. A Playwright check that suggestions never commit without acceptance. Review-mode Playwright. |

## Out of scope

Only items that need hosted services stay out: paid LLM inference, a hosted multi-user authentication and collaboration backend, and billing. The cloud library, pad pairing and local MCP keep working without them.

## Quality gate for every milestone

A worker may not report a milestone done until all of these hold:

1. Unit tests cover schema migration, graph queries, rule precedence and conflict edge cases, coordinate clamping and compiler determinism, as relevant to the milestone.
2. Playwright covers the real flow: create → move, resize or replace the screen → undo/redo → reload from IndexedDB → `.crackup` round trip → export and verify.
3. `npm test`, `npm run typecheck`, `npm run build` and the full Chrome Playwright suite pass. Pre-existing failures are reported separately. Ink, eraser, lasso, frames, prototype links, focus mode, pairing and sync show no regressions.
4. A UI audit with screenshots at desktop, tablet and phone sizes covers clipping, overflow, keyboard access and focus order, Esc behaviour and consistency with the existing design language.
5. README and this file are updated. One clean commit (or a short series) lands on `feature-expansion`. Nothing is pushed or deployed.

## Milestone 2 contract

This is the single description of what Milestone 2 stores and guarantees. Later milestones build on it.

**Schema.** `schemaVersion` is 2. Migration 1 → 2 turns v1 annotation records aimed by `target` or `targets` into `screen` annotations. An M1 build treats v2 data as newer and read-only.

**Annotation shape.**

```
{ id, code, screen, region, action, text, strict, priority, status,
  affects, protects, protectedProperties, ink, orphaned?, created, updated }
```

- `region` is `[x, y, w, h]` in 0..1 of the frame's unrotated box. A pin has `w = h = 0`. Values are clamped and rounded to six decimals.
- `action` is one of the 12 actions. The defaults are Change, `open`, `normal` and `strict: false`.
- `affects` lists the changed properties for any action other than Preserve.
- `protects` is the scope list for Preserve. An empty list means every scope.
- `protectedProperties` lists the properties for Preserve that must not change. An empty list means every property.
- `ink` lists promoted strokes that stay in the artwork.
- `orphaned` is set exactly while the frame is missing. `ensureScreens` derives it on every commit and history step, and hidden frames do not orphan.
- Unknown fields are dropped at the boundary.

**Identity.**
- Annotation IDs are unique.
- A code's identity is its canonical number (`canonicalCode`). A unique legacy spelling such as `ANN-0007` imports and is re-spelled `ANN-007`. Two spellings of one number collide, and import refuses them.
- Storage boundaries repair duplicate IDs and collisions, keeping valid codes.
- Codes are never reused.

**Graph.** `targets` runs annotation → screen with `{ action, region, strict }`. `protects` covers Preserve only, with `{ scopes, properties, region }`. Empty lists in the record are resolved here: `scopes` lists every scope and `properties` is `[]`, which means all properties.

**Budget.**
- `intentCost(intent)` counts every annotation as orphaned and every screen as deleted, so deleting and restoring frames never changes it.
- Import and cloud check the cost on the canonical result, after defaults and reconciliation.
- Every editor commit refuses growth past `limits.total`.
- Lifecycle edits (screenshot replacement, dismissal) also check `intentProblem` on the final canonical intent before committing. They refuse with a message if the project would not re-import.
- `replaceShot` and `dismissAlignment` are pure and do not check the budget themselves.

**Screenshot lifecycle.**
- A screen's `aspect` is the baseline ratio (width / height) its annotations were placed on. It is stored at full precision. Stored ratios must lie in 1e-4..1e4. Replacements must lie between 1:1000 and 1000:1, otherwise they are refused.
- `alignment: { previous, next, dismissed? }` is present while a replacement drifts more than 5% from the baseline. Drift is cumulative. Returning to the baseline clears it. A screen without annotations adopts the new ratio.
- Dismissal sets `dismissed: true` and keeps the baseline. A new drift shows the warning again. M5 should still report a dismissed drift as alignment drift.
- A replacement reports to the screen it was invoked from, as long as that screen still holds the image after decoding. Otherwise it reports to the innermost frame holding the image (`inScreen`, rotation included).
- Duplicating a screen copies `aspect` and `alignment`, including `dismissed`, because the copy shows the same pixels.
- An unreadable or undecodable file is refused, and the screenshot and history are untouched.

**Undo memory.**
- Undo and redo together hold at most 32 MiB of replaced screenshots (`src/history.js`).
- Past the cap, the oldest undo steps are dropped first, then the furthest redo steps.
- The newest undo step and the next redo step are always kept, even if either alone exceeds the cap, so the latest operation can always be undone and redone.
- Identical bytes share one string.

**Crops.**
- `item.crop = [x, y, w, h]` is a non-destructive crop of an image's own box, drawn with a clip.
- The visible part (`visibleBox`) drives selection bounds, resize handles, lasso and box centres, and the eraser outline, in both stroke and objects mode.
- On a rotated image, the crop turns about the image's own centre.
- The Crop fields and normalized frame anchors use the full box.

**Geometry.**
- Frame rotation goes through one transform for hit-testing, region projection, drag deltas, promotion and rendering: `toLocal`, `toWorld`, `localDelta`, `localBounds`, `worldBounds` and `inScreen`.
- `pickScreen` scores frames by the drag polygon clipped to the frame's own rectangle (`localOverlap`), with a 1e-6 relative edge tolerance. `regionIn` returns the bounds of that clipped part.

**Overlay.**
- The overlay draws below frame labels.
- Each annotation is memoized, and annotations off screen are not rendered.
- One CSS rule makes the whole overlay inert whenever annotations are not the active target. Annotations are active only in Design with Select or Annotate.
- Annotations never appear in Preview or exports.

**Data checks.** Legacy (pre-migration) and newer-schema annotation records get the generic bounded data checks. The plain-text exception for `text` applies only to the supported schema.

**Not yet.**
- Duplicating a frame copies its annotations, but pasting artwork does not.
- The pad never receives intent, and the pad Studio hides the Annotate tool (M11).
- Canvas annotations are not Tab stops.

**Tests.** Playwright writes to `test-results/playwright/`. Every spec uses the central `PORT` base URL unless `STRESS_URL` is set.

## Milestone 3 contract

**Schema.** `schemaVersion` is 3. Migration 2 → 3 turns loose v2 reference records aimed by `target` or `targets` into references, which stay orphaned until they are tied to a layer. Each of their targets becomes a link that adopts nothing. Migration also adds `links: []`. M2 builds treat v3 data as newer and read-only.

**Reference.**

```
{ id, code: 'REF-###', item, kind, source?, title, crop?, orphaned?, created, updated }
```

- `kind` is one of screenshot, image, website, component, typography, palette, rule or code.
- `source` is optional and validated by `sourceProblem`:
  - Only http or https.
  - No credentials, no whitespace or control characters.
  - At most 2,000 characters.
  - Never `url(` or `javascript:`, so it also passes the project-wide data check.
  - It is shown as plain text or as a link with `rel="noopener noreferrer"`.
- `title` is plain text.
- `crop` is the reference's own `[x, y, w, h]` of its layer in 0..1, separate from any artwork crop. Linked targets use it, and the `references` edge reports it.
- `orphaned` is derived in `ensureScreens`: it is set exactly while the layer is missing.
- A layer has at most one live reference.

**Link.**

```
{ id, ref, target: { kind, id }, adopt: Trait[], note?, scope }
```

- `target.kind` is screen or annotation. Component and state are reserved for M9.
- `adopt` holds traits in canonical order. An empty list links the reference as context only.
- `scope` is `target` (default) or `variants`, which also applies the link to the screen's variants.
- `note` is plain text.
- There is at most one link per reference and target pair. Storage repair merges duplicates and drops links to missing references, missing annotations or screens never recorded.
- Links are sorted by reference, then target kind and ID.
- Removing an annotation removes links into it. Removing a reference removes its links.
- Duplicating a screen copies links into it and into its cloned annotations.

**Traits.**
- Structure and form: layout, spacing, density, hierarchy.
- Visual styling: typography, colors, radius, borders, shadows, iconography.
- Behaviour: motion, interaction.

**Screens and references.** A frame with a live reference is a reference, not a screen. It keeps its SCR code (codes are never reused) and its Screen section says so. It is excluded from annotation and link targets and from Focus roots. **Stop using as reference** removes the reference and its links and makes the frame a screen again, in one undo step.

**Shared guard.**
- `applyIntent(project, next | fn)` canonicalizes against the project's items, then checks the budget and re-import validity. It returns `{ ok: true, intent }` or `{ ok: false, reason: 'budget' | 'invalid' | 'error', message }`.
- The editor's commit path uses it for every intent edit. M8's MCP server and M10's extension must call it too.
- The pure helpers throw an `IntentCapacity` error on any growth past the budget:
  - `replaceShot`, `dismissAlignment`, `cloneAnnotations`
  - `addAnnotation`, `setAnnotation`, `setScreen`
  - `markReference`, `setReference`, `addLink`, `setLink`
- `intentCost` counts live references like annotations, so orphaning and restoring a reference never changes the cost.

**Queries (`src/references.ts`).**
- `describeLink(project, link)` writes the sentence for a link, using codes, names and canonical trait order. M5 reuses it.
- `linkConflicts(project)` returns `{ target, trait, refs, links, kind: 'same' | 'contained', specific? }`. A `contained` conflict pairs a screen-level link with an annotation-level link on that screen, and the annotation link is the more specific one.
- `focusSet(project, screenId)` returns the screen, its contents, its annotations and every reference linked to it or to its annotations, with those references' contents. It is derived through `edges()`.
- `linkIndex(intent)` maps references to targets and back, for hover highlighting.
- `edges()` implements `references`: reference → screen or annotation, with data `{ link, item, adopt, scope, crop? }`. It skips orphaned references and deleted targets.

**Canvas.**
- The reference overlay draws marks, a link handle, connectors and halos on targeted screens. It is inert outside Design with Select or Annotate, through the same CSS rule as annotations.
- Hovering changes classes on overlay nodes directly, so artwork never re-renders.
- Each mark is memoized, and marks are skipped when they and every connector end are off screen.
- Nothing from the overlay reaches export or Preview.
- Focus Mode hides everything outside the focus set until it is exited.

**Review fixes (round 1).**
- **One persistence rule.** `applyIntent` refuses opaque intent, both newer and non-upgradable older intent. It then applies exactly the import rule: `validIntent`, the shared generic data check `checkIntentData` (`src/safeData.js`, also used by `io.js`), and canonicalization, which must keep every annotation, reference and link. It returns the canonical result, so what commits is what re-imports. `addLink` refuses dead or reserved targets.
- **History closes drafts.** Undo and Redo close any open annotation or link draft.
- **Migration 2 → 3 is deterministic and lossless.**
  - IDs are reserved first.
  - ID-less and repeated references get `ref-N`, and migrated links get `link-N`, all collision-free. Every link keeps its original target.
  - A v2 field named `links` was an extension and moves to `v2links`.
- **Opaque older intent.** Older intent that would lose records or exceed the budget on upgrade is kept as it is, readable and read-only, through `isOpaqueIntent` and `upgradesCleanly`.
- **Variant scope.**
  - `scope: 'variants'` applies to screen targets only, and propagates through `variantOf`, transitively.
  - `effectiveLinks(project, intent)` is the single source for `edges('references')`, conflicts, hover, inspectors and Focus. Inherited edges carry `data.via`, the screen the link names, and a direct link wins over an inherited one.
  - `describeLink` names the variants it reaches.
- **Ownership.**
  - `ownership(items)` gives each layer to the smallest frame holding its centre as drawn, rotation included. Nested frames belong to their parent.
  - `contains` edges and `focusSet` use it, and `focusSet` is transitive.
- **Reference role.** `screenRole` is the live reference-frame predicate. Annotations on a reference frame, and links into it, stay stored but are dormant. They have no edges, are not drawn, and cannot be Focus roots, so Undo and **Stop using as reference** restore them.
- **Focus edits only what you see.**
  - In Focus Mode the selection is limited to visible members.
  - Delete, nudge, align, style, duplicate, copy and Ctrl+A act only on visible layers.
  - The prior selection returns on exit.
  - Backspace never navigates the page.
- **Popover keys.** Enter on Cancel cancels. Escape anywhere cancels a draft link. Focus returns to the control that opened the popover.
- **Typed keys.** Hover and connector lookups use typed keys (`screen:a`, `annotation:a`). Each connector carries its own link ID.
- **Sources.**
  - A source must be an absolute http(s) URL with an authority (`http:example.test` is refused) and a host.
  - Any Unicode space, C0 or C1 control or invisible format character is refused.
  - The normalized `href` is stored, and the display shows `URL.host` exactly.
- **Conflicts.**
  - `linkConflicts` reads effective links only, so deleted and dormant targets never conflict.
  - It indexes by target, trait and reference, and returns one entry per target and trait. `specific` is now a list of the more specific link IDs.
  - It is linear in effective links: 500 references and 2,000 links with every trait resolve in milliseconds.

**Review fixes (round 2).**
- **v2 targets keep their kind.** A v2 target that names an annotation migrates as an `annotation` link. `upgradesCleanly(raw, items)` checks every migrated link against the canonical result, by reference, kind and ID. A target that is both an annotation and a screen or frame, or one that would be dropped, keeps the file read-only and unchanged.
- **Focus covers every input path.** While Focus is on, every input path is limited to visible layers: the eraser (stroke, partial and object modes), drag and resize membership, group expansion (`related`), and box and lasso selection, as well as keyboard edits. The full project array is kept on commit.
- **Tolerant import of sources.**
  - Import accepts any bounded string as a reference source.
  - Canonicalization repairs an unambiguous older spelling (`http:example.test`, surrounding spaces) to its normalized href.
  - Otherwise it drops the source and sets `sourceRemoved: true`, which shows as **Source removed** in Style and in the References list. Entering a valid source clears it.
  - The editor's input rule (`sourceProblem`) stays strict.

**Review fixes (round 3).** Focus Mode has one predicate, `focusable`: a layer is editable only if it is in the focus set and the user has not hidden it, which is exactly what the editor renders. It drives selection filtering, `related()` group expansion and mutation membership: delete, nudge, align and distribute, style patch, duplicate, cut and copy, drag, box and lasso, and the eraser. Outside Focus nothing changes, and hidden flags are never written.

**Deferred, with the milestone that owns each.**
- M9: editing for component and state link targets. The kinds are reserved and validated, and `addLink` refuses them until then.
- M10: a Duplicate as reference workflow, if capture workflows need it. Copying a reference layer copies only the artwork.
- M11: the pad never receives intent.
- M12:
  - Direct canvas Tab stops for references and annotations. Keyboard users get there through Layers, Style, Link to… and the References panel.
  - Optional dimming in Focus Mode instead of hiding.
  - A phone layout for the link popover so it does not cover the Style panel.

## Milestone 4 contract

**Compatibility scope** (coordinator decision, M4 review round 2). Milestones 1 to 4 were never released. The obligations are:
1. The shipped production build (0a86d2b, before intent) keeps loading its files, and syncs with this build.
2. This build's own files from v4 on, and newer versions passed through as opaque data.
3. Best-effort upgrade of the unreleased M1 to M3 shapes. A malformed old shape is repaired, or kept opaque and read-only. Exotic M3 reserved-field shapes are not preserved byte for byte beyond that.

**Schema.** `schemaVersion` is 4. Migration 3 → 4 gives each group without an ID a deterministic `group-N` ID. Before v4, `rules` and `groups` were reserved loose records, so validation of a v3 file asks only for the shape the M3 reader accepted. `opaqueReason` then decides: if cleaning would change a reserved field (a non-list `screens`, unknown metadata), the original stays opaque and read-only (`older`). Identities and relationships are the survival invariant's job (below).

**Survival invariant** (M4 review round 3; it applies to every later milestone). One function, `preserves(raw, canonical, items)` in `intent.ts`, runs on every incoming intent at every boundary: file load and import, cloud GET, and every edit (including pad edits) through `applyIntent`. Nothing skips it because the input looks canonical. Only intent that this build's canonicalization produced itself is trusted. It checks three things:
1. Every record (annotation, reference, link, rule, group and screen) is still present under its original kind and ID.
2. Valid unique IDs are kept verbatim. `assignIds` reserves every ID in the input before it assigns any new one (`annotation-N`, `rule-N` and so on), so a generated ID never takes an existing identity. Reads never invent random IDs.
3. Every relationship that pointed at something still points at the same thing: link reference and target, annotation screen, reference item, rule scope, group members, screen `variantOf`. A relationship to an ID that two records share, or to a record whose ID had to be repaired, cannot be kept faithfully.

If any check fails, the intent stays exactly as stored, opaque and read-only, with a reason: `capacity` (a record could not be given a code) or `lossy`. A lossy result is never written. Repairs that keep every record and relationship still apply: reissued codes, a repeated ID that nothing points at, links and variants to targets that never existed. Breaking a variant cycle, dropping a dangling link and merging duplicate links all move or lose a record, so those sketches stay opaque. New record kinds in M5 to M12 add their records and relationships to `preserves`. `tests/survival.test.mjs` fuzzes it against an independent oracle.

**One import policy** (round 4). `validIntent` refuses only malformed or hostile structure: wrong types, bad keys, the entry budget, real code collisions (the M2 rule). Identity and relationship questions are never refused early. These include variant cycles, a variant of a missing screen, repeated annotation, reference, link and group IDs, and duplicate same-reference-and-target links. The survival invariant decides them, the same way at file import, cloud GET and the edit guard: repair them deterministically, or open opaque.

**Compaction and artwork commits** (round 4). At the screen-record cap, `ensureScreens` evicts deleted screen records that nothing retained depends on. Holds are counted over every relationship: annotations, link targets, rule scopes, group members, and `variantOf` from any screen, live or deleted. Evicting a tombstone releases the one it was a variant of, so a chain is freed from its loose end. When nothing is free, the new screen is refused. Any artwork commit whose reconciliation or compaction changes intent runs `reimportProblem` (validation, data check and the survival invariant) before the result reaches history or storage.

**Incremental guard** (round 4). A small edit to intent that canonicalization verified against the same items is checked record by record (`localEdit` in `applyIntent`). The conditions: at most eight records changed in place, the same IDs, codes and relationship fields, and each changed record already canonical and passing the boundary's validation and data checks alone. Under them, the full path would return the proposal unchanged. Everything else takes the full path, which canonicalizes and runs the survival check once. External boundaries always take the full path. On the dense fixture (20,000 layers, 1,000 annotations, 500 references, 2,000 links, 5,000 rules), an annotation-text commit went from 82.8 ms median and 134.2 ms p95 to 1.2 / 1.4 ms in Chrome (`test-results/m4-recheck/round4`).

**Atomic commits.** The editor's `commit` reduces against the latest committed project (a ref updated synchronously inside `commit`), not the last render. Asynchronous work passes a function, `commit((state) => changes)` or `change(fn)`, which runs on that state. Two completions in one turn therefore both apply, in order, each with its own undo entry. Token import, screenshot replace and batch image placement do this. M6 and M7 imports must too.

**Free text and sinks.** The generic data check refuses `url(` and `javascript:` in strings. Known free-text intent fields are exempt from it, and only these: rule value, note and prior values (v3 on), annotation text (v2 on), reference title and note (v3 on, with the source, which canonicalization repairs or removes), link note (v3 on), and screen route and notes (every version). In a newer schema the same fields are exempt only as strings. Nothing rewrites data on read. Safety is enforced at every sink instead:
- Colour and paint values go through the paint guard (`colorPattern`) before swatches or CSS.
- The CSS exporter writes a value only when it is valid for its token type, and counts what it leaves out in a header comment. Comment text cannot close the comment.
- The inspector and every panel render intent only as React text or form values.
- **Sink contract for later milestones.** Any exporter that writes intent into another format must escape free-form intent at its own output: M5 Markdown (prompt and brief text) and M6 ZIP (file names and manifest text).

**Known limit.** The released pre-intent build applies the generic check to the whole file, so it refuses a file or snapshot whose intent contains `url(` or `javascript:` text. This has been true since M1. The service worker updates that build on the next deploy.

**Rule.**

```
{ id, code: 'RUL-###', scope: { level, target }, category, key, value, note?, source?: { ref },
  status: 'proposed' | 'approved', version, history?, overrides?, tokenType?, alias?, valueRemoved?, created, updated }
```

- `rules` is keyed by rule ID and ordered by code.
- Levels, least to most specific: `project, group, screen, component, instance, region, state`.
  - `target` is `''` for project, a group ID, a frame ID (screen), or an annotation ID (region).
  - Component, instance and state rules resolve from M9 (see the M9 contract).
- Categories: colors, typography, spacing, geometry, layout, elevation, motion, iconography, accessibility, responsive, component and negative.
  - Negative rules have no key, accumulate and never conflict.
- `key` is a lowercase dotted path (`ruleKey`).
- Editing an approved rule's value bumps `version` and appends the prior value to `history`, which keeps the last 20.
- Tolerant import:
  - Unknown enums fall back to defaults.
  - An unsafe value (`url(`, `javascript:`) is removed and sets `valueRemoved`.
  - Damaged codes such as `RUL-typo` are reissued deterministically, in v3 and v4 files alike, in rule order, after the highest valid code. Duplicate IDs are repaired deterministically.
  - If a rule, annotation or reference cannot be given a code because the sequence is exhausted, the file opens opaque and read-only (`capacity`), with every record kept, whatever shape the intent has. The guard also refuses any writable result that would lose one.
  - Only structurally hostile input is refused, as are two rules with the same valid code (the M2 rule).
- `setRule` refuses a category or value change that leaves a value the category can't use.

**Group.** `{ id, name, screens: frameId[] }`, in `groups` order. A screen may be in several groups.

**Guard.**
- Every rule and group helper refuses growth past the budget: `addRule`, `setRule`, `promoteRule`, `addGroup`, `setGroup`. `removeRule` and `removeGroup` only shrink.
- The editor commits every change through `applyIntent`.
- Rule text is exempt from the generic data check and is cleaned instead, so one bad value never rejects a file (see **Free text and sinks**).

**Resolution** (`effectiveRules(project, { kind: 'screen' | 'annotation', id })`).
- Precedence runs project → groups → base screens of a variant (farthest first) → screen → region.
- The most specific tier that has a category and key wins, and `overrides` lists what it shadows.
- Within one tier, different values conflict. A single `overrides: true` rule wins and settles the conflict. Otherwise the earliest scope wins (groups in `groups` order, then the lowest code), and `conflict` lists the others.
- Only live rules resolve: approved, with a value that fits the category, and not `valueRemoved`. A proposed, removed or unusable rule never shadows an inherited rule and never records an override.
- A single explicit `overrides: true` at one level lists the same-level rules it beats in `overrides`, so they get `overrides` edges and the overridden highlight.
- Rules on deleted screens, removed groups, orphaned annotations or reference frames are dormant: they never resolve or conflict.
- `ruleIndex` builds one index per call and `ruleChain` gives the tiers. Both are linear, and 5,000 rules resolve for 50 screens, with conflicts and edges, well within a second.

**Conflicts** (`ruleConflicts(project)`). Each entry is `{ kind: 'scope' | 'groups', category, key, at, rules, values }`:
- `scope`: one scope with different values for one key.
- `groups`: one screen in several groups that disagree.

**Graph.**
- `inherits` runs from a screen or annotation to each rule it inherits from a less specific scope.
- `overrides` runs from the winning rule to each rule it shadows, with data `{ category, key }`.
- `focusSet` now includes `rules`, the rules in effect for the screen and its annotations.

**Tokens** (`src/memory.ts`).
- `importTokens` reads DTCG 2025.10: nested groups, `$root`, `$value`, and `$type` that inherits down groups.
  - Colours: hex strings and colour objects (`colorSpace`, `components`, `alpha`, `hex`). Objects are kept as JSON, so they export unchanged. Swatches and CSS show them by `hex`, or as `rgb()` for sRGB.
  - Dimensions and durations: `{ value, unit }` objects and unit strings. A bare number is skipped.
  - Numbers, font weights and cubic-bezier arrays keep their type. Composite tokens (shadow, border, typography, gradient and so on) keep their raw value as JSON, never dropped.
  - Aliases such as `{color.primary}` and `{spacing.base.$root}` resolve through up to 10 hops. Aliases are resolved at import: the rule stores the value, which the screen, CSS and JSON all use, so they always agree, including after the target is edited. `alias` records where it came from, rewritten to the imported identity (`{colors.primary}`). Cycles and missing targets are skipped with a reason.
- `importCss` reads custom properties and turns `cubic-bezier()` into an array.
- The category comes from the first path segment (a category name, or `color`, `colour`, `colours` or `space`, which is then dropped from the key), else `$type`, else the value. `group.$root` is the rule key `group`.
- Colours must pass the editor's paint guard.
- Imports are tolerant: bad tokens go into `skipped` with a reason and never fail the import. Past 5,000 tokens or 12 levels of nesting, the rest go into `omitted`, and the panel reports the count.
- The panel parses after a yield and applies the import in one pass (`applyTokens`) and one guarded commit, as its own undo step. It commits through `change`, which reduces against the latest committed state (see **Atomic commits**), so imports finishing in the same turn both apply. If the sketch it was for has closed (`E.latest()` is null), it stops with a message. 5,050 tokens import in under a second, with no main-thread task over a second.
- `projectRules(intent, { proposed })` gives the effective project decision per key, the same winner as resolution, plus the same-level conflicts it had to settle by rule order.
- `exportTokens(rules, conflicts)` and `exportCss(rules, conflicts)` write one value per key. JSON writes DTCG objects for dimensions and durations, writes the stored value with the alias under `$extensions['app.crackup'].alias`, and lists conflicts under `$extensions['app.crackup'].conflicts`. CSS lists them in a header comment, writes cubic-bezier arrays as `cubic-bezier()` and leaves other structured values to JSON. The panel also warns about them. Every exported type re-imports to the same rules.
- `seedTypography(textStyles)` proposes rules and writes nothing.

**For M5.**
- `effectiveRules`, `ruleConflicts`, `ruleChain` and the `inherits` and `overrides` edges are the compiler's inputs.
- Group conflicts carry the screen.
- Negative rules are the "avoid" list.
- `valueRemoved` and `status: 'proposed'` should surface as warnings rather than requirements.

## Milestone 5 contract

**Module.** `src/compiler.ts` is pure, deterministic, erasable TypeScript, with no DOM, network or LLM. It runs a six-stage pipeline:
1. **Ingest** the readable intent through `canonicalIntent`. The compiler never trusts intent for its shape alone. Opaque intent compiles from its readable view and raises `W-READ-ONLY-INTENT`.
2. **Resolve** targets (screen code, route, normalized and pixel region in the screen's own coordinates, so rotation is already handled), actions, references through `effectiveLinks` and `describeLink`, effective rules through `ruleIndex` and `effectiveRules`, and responsive variants through `variantOf`.
3. **Validate** (below).
4. **Scope-filter** (below).
5. **Generate** the three files.
6. Return a **handover-ready result**.

`compile(project, { mode, selection?, annotations?, screens?, now?, acknowledged?, maxFileBytes? })` returns `{ mode, ready, errors, warnings, intent, files }`:
- `files` holds `intent.json`, `instructions.md` and `acceptance-criteria.md`.
- `ready` is true when there are no errors and every warning is acknowledged.
- It never throws, and it never mutates the project (tested on a deep-frozen project).

**Worker.** `src/compileClient.js` `compileAsync` compiles in `src/compileWorker.js` when layers, annotations, links and rules together reach 3,000. Below that, and where Worker does not exist (Node, tests), it compiles synchronously. A worker that cannot start falls back to the main thread. Both paths run the same module, so they give the same bytes.

**Modes** (spec §14.2):
- `quick`: the selected annotations, plus the Preserve regions on their screens.
- `screen`: one screen and all its annotations.
- `responsive`: the variant group, from the root through `variantOf`.
- `project`: every screen, plus orphaned annotations, so they are reported.
- `revision`: annotations whose status is `open`, `reopened` or `needs_adjustment` (M7). Preserve regions always travel.
- `rules`: approved design memory only.
- `component` and `motion` are reserved for M9: they return `E-MODE-UNAVAILABLE`.

Scope is the minimal subgraph: the screens, their annotations, the effective links that reach them, their effective rules and their protections. For a screen it matches `focusSet` (tested). An inherited rule lists the screens it reaches in `appliesTo`. A region rule lists its annotation, resolved as `effectiveRules` resolves that tier.

**Issues.** Each has a stable `code`, its `refs` (human codes, sorted), a `message` that names objects by code only, and a `key` (`code:refs`) for acknowledgement. `target` (an internal ID for jumping) exists only in the result, never in the files.
- Blocking errors:
  - `E-MISSING-TARGET`: an annotation's screen is gone.
  - `E-BROKEN-REFERENCE`: a linked reference is missing or orphaned, a website reference lost its source, or an image reference has no readable bytes.
  - `E-MISSING-DEPENDENCY`: a link to a component or state the sketch lacks (project mode, wired for M9).
  - `E-MODE-UNAVAILABLE`, `E-NO-SCOPE` and `E-OUTPUT-TOO-LARGE` (any file over 8 MB).
- Warnings:
  - `W-UNLINKED-REFERENCE`: a live reference on a screen in scope, with no links.
  - `W-OPEN-QUESTION`: an unapproved Question.
  - `W-RULE-CONFLICT`: from `ruleConflicts`.
  - `W-LINK-CONFLICT`: from `linkConflicts`.
  - `W-PROTECTED-OVERLAP`: a non-Preserve annotation overlapping a Preserve region on the same screen, in normalized space. Pins count when inside; touching edges do not.
  - `W-OUTDATED-SCREENSHOT`: the M2 alignment warning, while not dismissed.
  - `W-UNDEFINED-TRIGGER`: a Connect annotation with no `navigates_to` from a layer in its region.
  - `W-RULE-PROPOSED` and `W-RULE-VALUE-REMOVED`.
  - `W-READ-ONLY-INTENT` and `W-REVISION-PREVIEW`.

**`intent.json` schema** (`crackup.intent/1`), keys in this order. Arrays are ordered by code, and `generated` appears only when `now` is passed:

```
{ schema, mode, task, generated?, project: { name },
  targets: [{ screenId, name, route, platform, viewport, device, theme, breakpoint, variantOf, notes,
              size: { width, height }, outdatedScreenshot }],
  changes: [{ code, screenId, action, instruction, strictness, priority, status,
              region: { normalized: [x, y, w, h], pixels: { x, y, width, height } },
              affects, references: [REF codes], interaction: { navigatesTo: [SCR codes] } | null,
              protectedBy: [ANN codes] }],
  references: [{ code, kind, title, source, cropped,
                 links: [{ target, adopt, preserveOthers, scope, via, sentence }] }],
  designRules: { rules: [{ code, category, key, value, level, target, appliesTo }],
                 avoid: [{ code, value, level, target }] },
  responsive: [{ base, screens: [{ screenId, breakpoint, viewport, platform }] }],
  preserve: [{ code, screenId, scopes, protectedProperties, region, instruction }],
  acceptanceCriteria: [{ id: 'AC-001', source, kind, text }],
  issues: [{ code, severity, refs, message, acknowledged }] }
```

The criterion kinds, in file order, are `required`, `preserve`, `reference`, `rule`, `avoid`, `responsive`, `suggested`, `question` and `context`. Each carries the code it came from in `source`.

**Markdown.**
- `instructions.md` is grouped by screen code, then by annotation code. Each annotation gets its action, strictness, region, references (with their generated sentences) and protections.
- `acceptance-criteria.md` lists the scope, then the criteria by kind as checkboxes, then any blocking issues.
- Free-form intent is escaped at output (`md`, `mdLine`), per the sink contract: no raw HTML, no link, image, emphasis, table or heading syntax, one line, and no list or heading at a line start.

**Determinism and traceability.** The same input gives byte-identical files. A pinned SHA-256 of the fixture is tested, as is identical output when annotations, references, links, rules and screens are reversed. Every SCR, ANN, REF and RUL code in `intent.json` appears in both Markdown files, in every mode. 5,000 rules and 2,000 annotations on 50 screens compile in about 0.3 s in Node.

**UI.** **Sketch menu → Compile**, or Cmd/Ctrl+Shift+E (plain Cmd/Ctrl+E stays Export), opens a panel, not a modal. It has the mode, a screen picker for screen and responsive modes, live errors and warnings (each jumps to its object), acknowledgement toggles, and a preview of the three files with Copy. It recompiles on every change, so undo and redo update it. The panel stays open through undo, and remembers its mode and screen for the session.

**Review round 1 changes.**
- **Scope by construction.** The compiler first computes one scope: the screens, the annotations, the links reaching them (directly or through variant scope), the rule tiers resolution walks for them (`ruleChain`, so a variant's base screen is included), and the navigation destinations of Connect annotations. Every section is derived from that scope.
  - Responsive groups list only screens in scope.
  - Reference sentences are written for the one target each link reaches in scope.
  - Persistent Rules mode is project-wide approved memory only.
  - Component, instance and state rule targets never appear, since they are internal until M9.
  - An explicit screen list that matches nothing is `E-NO-SCOPE`, never every screen.
  - `tests/compiler.test.mjs` checks every mode with an independent leak oracle.
- **Dependencies.** Every link reaching the scope is checked before liveness, including links inherited through variant scope. A missing or orphaned reference is `E-BROKEN-REFERENCE` in every mode that includes it. For opaque intent, the stored links and references are the evidence. Rule conflicts, and proposed or removed rules, count when they sit on any tier the scope resolves through.
- **Triggers.** A Connect annotation is satisfied only by a linked layer whose outline overlaps its region, or holds its pin. The outline is tested as a polygon in the screen's rotated local space (`polygonIn`, `hits`), and a frame that links somewhere covers every region on it. For protection overlap, a pin must be strictly inside the region.
- **Issue keys.** A discriminator tells apart issues with the same code and refs: a link conflict's trait and kind, or a rule conflict's kind and key. Each distinct conflict is its own issue and its own acknowledgement. The acceptance criteria list every warning and error with its codes, and a Connect criterion names its destinations, so every code an issue mentions is traced.
- **Limits and time.** `maxFileBytes` counts UTF-8 bytes. Past it, every file is a consistent reduced specification carrying `E-OUTPUT-TOO-LARGE`, also in `intent.issues`. An invalid `now` produces `W-INVALID-TIMESTAMP` and no timestamp, never a throw.
- **Bidi.** Bidirectional formatting controls (U+202A–202E and U+2066–2069) are shown as `(U+…)` in Markdown. `W-BIDI-CONTROL` names the codes whose text contains them. JSON keeps the text as data.
- **Acknowledgements.** They are stored in `intent.acks`, a sorted, unique list of issue keys (`code:refs[:discriminator]`, up to 2,000). The field is optional and absent when empty, so older v4 readers keep it as an extension field. `setAcks` writes it through the guard, so each toggle is one undo step. It round-trips through file and cloud, and compile reads it.
- **Current results only.** The panel tags each compile with a request number. Until the answer for the current sketch and options arrives, the previous output is labelled out of date, and Copy, the issue jumps and the acknowledgement toggles are disabled.
- **Worker.** `compileAsync` is always promise-based. A Worker that fails to construct or post, for example with a SecurityError, falls back to the main thread, as an asynchronous worker error does.
- **Order independence.**
  - Frames without codes take them in reading order (top to bottom, then left to right, then by ID) in `ensureScreens`, not in layer order.
  - `ownership` breaks ties between frames of equal size by ID.

**For M6 (Handover).**
- Package `result.files` exactly as compiled.
- Gate the download on `result.ready`.
- Acknowledgements are in `intent.acks`, so handover can rely on `result.ready`.
- Bake redaction into images, and escape free-form intent in the ZIP's file names and manifest, per the sink contract.
- The panel leaves room below the preview for packaging controls.

**For M8 (MCP).** Serve `compile()` output unchanged. Issue `target` IDs are internal, so expose codes only.

## Milestone 6 contract

**Schema.** `intent.redactions` is a typed list, no version bump: `{ id, code, screen, region, style, created, updated }`. `screen` is a frame ID, `region` a normalized `[x, y, w, h]` clamped to the frame (the same space as annotation regions), `style` is `solid` (the default for new and unknown values) or `blur` (shown as Mosaic, opt-in because a block average can be partly reversible), `basis` is the screenshot fingerprint below, `code` is `RED-###` and is never reused (`nextRedactionNumber`). `cleanRedaction`, `validIntent` (`redactionOk` from v4), `preserves` (count, IDs kept, `screen` kept) and `reservedUpgrade` (pre-v4 loose records stay opaque unless cleaning loses nothing) cover it. **Integrator:** the five test files that used a loose list as budget filler now use `tests/filler.helpers.mjs`, which builds valid M7 revisions of an exact entry count.

**Where masks are baked.** One pixel function, `redactRGBA` in `src/redact.ts`. Solid is opaque black. Blur replaces each block of the mask with its average colour, using only pixels inside the mask, with blocks of at least 12 px, a fifth of the mask's short side and 1/80 of the long side, and ends opaque. Regions round outward. Paths:
- `renderScreen` (`src/screenRender.ts`) composes a frame's raster layers in the frame's own axes (box, crop, rotation), runs `redactRGBA` on the pixels, then draws annotation outlines and badges (codes only) over the result. The handover ZIP, the PDF brief and the panel preview use it. M8 `get_screen` should call it.
- The Export panel's PNG, ZIP and PDF all rasterize the export SVG. `MaskExport` in `src/redactions.jsx` is rendered inside that SVG after the scene, always, whatever the overlay toggle says: solid masks are black rectangles, blur masks are a second copy of the scene, heavily blurred and clipped to the mask.
- Not covered by design: the `.crackup` file and cloud sync carry the screenshots unmasked. A duplicated screen copies its masks (`cloneAnnotations`).

**Package.** `planPackage` (pure) lists files, `buildPackage(project, result, options, raster?)` builds the ZIP, `buildBrief` the PDF. Both throw unless `result.ready` and the intent is writable. Paths come from `SCR-###` and `REF-###` codes that match `safeCode`, never from names. `unredacted: true` is the only way to lift masks, from `-original.png` only, and is marked in the README. The ZIP is deterministic (fixed timestamps). `components/` is an empty folder for M9. The injectable `Rasterizer` lets Node tests run without a canvas.

**Stale masks** (integrator, privacy). A mask is anchored to the frame, so moving, resizing, rotating, cropping, hiding or replacing a raster layer inside the frame, adding one, or resizing the frame could slide sensitive pixels out from under it. `redactionBasis(items, frame)` (`src/redact.ts`) fingerprints exactly that: the frame's size, and for each raster layer in it its box and rotation in the frame's own axes, flips, crop and a sampled digest of its source. Moving the frame with its contents keeps it. `addMask` and `editMask` record the current basis (an edit is a review), `confirmRedactions` records it for a screen (**Masks still cover it** in Redactions, one undo step), and `staleRedactions` lists masks whose basis differs or is missing. While any mask in scope is stale:
- the compiler raises the blocking `E-REDACTION-REVIEW` (refs: the screen and mask codes), so the handover ZIP and PDF brief are not ready;
- the Export panel refuses PNG, ZIP and PDF with a message and opens Redactions;
- MCP `get_screen` refuses whenever any mask may cover the screen (it cannot bake masks in Node), checking the stored as well as the canonical records.
`tests/handover.test.mjs` (Stale redactions) and `tests/handover.spec.js` cover every change kind, the gate on each path and the baked pixels after confirming.

**Limits.** Ink, shapes and text drawn on a frame are not in the handover images, only its raster layers, and they are not part of the basis. Revision screenshots (M7) are shown unmasked in Review and are never exported except inside the `.crackup` file.

**Tool.** `x` or the Redact button. Dragging from a frame draws, `data-mask` outlines and `data-mask-handle` corners move and resize. State: `E.mask`, `selectMask`, `addMask`, `editMask`, `deleteMask`, `jumpMask`, `showMasks` (`settings.masks`), `maskStyle` (`settings.maskStyle`).
## Milestone 7 contract

**Schema.** No version bump. Revisions use the reserved `intent.revisions` list; reviews add one new top-level list, `intent.verifications`. Annotation `status` gains `needs_adjustment`. Both lists are cleaned by `normalizeIntent`, checked by `validIntent`, counted by `isCanonical` and kept whole by `preserves`.

**Revision.** `{ id, code: 'REV-###', screen, image, created, note?, checked? }`. `image` is a raster data URL (`isRaster`: MIME plus magic bytes, so an SVG with a PNG label is refused) of at most `revisionImageLimit` characters (about 9 MB of file). `validIntent` refuses a file whose revision has a bad image, so every boundary (load, import, cloud, `applyIntent`) enforces it. `checked` holds the ticked checklist keys for that revision (`protect:ANN-003`, `accept:ANN-001:required:<digest>`). A revision never moves an annotation. Notes are plain text. The image sits in one field, so M6 redaction can find it. It never reaches the compiler output.

**Verification.** `{ id, annotation, revision, result: 'approved' | 'needs_adjustment' | 'reopened', note?, created }`. Appended by `verify`, which also writes `annotation.status` in the same step, so the two cannot disagree. A verification whose annotation or revision is gone is kept and draws no edge. Removing a revision removes its verifications; annotation status stays as last set.

**Survival invariant.** `preserves` checks that revisions and verifications keep their count, IDs, `screen`, `annotation` and `revision` links. Missing codes are reissued above the highest REV in use; duplicate or missing IDs are reassigned, never dropped. An intent saved before M7 has no `verifications` and gains an empty list.

**Graph.** `supersedes`: revision to screen, data `{ note, created }` (no image bytes). `verifies`: revision to annotation, data `{ result, note, created }`.

**Helpers** (`src/review.ts`). All map intent to intent and run through `e.change(fn)`, so they apply to the latest committed state and the shared guard: `addRevision`, `setRevision`, `setChecked`, `removeRevision`, `verify`, `verificationsOf`, `getRevisionTimeline`, `getLatestRevision`, `getUnresolvedAnnotations`, `getProtectedRegions`, `approvalProgress`, `promoteAnnotation`, `promotedRule`, `acceptKey`, `protectKey`, `screenshotOf`. The image is read asynchronously and committed with `e.change`, so a later edit is never overwritten.

**Panel** (`src/reviewPanel.jsx`, `src/compare.jsx`). Screen picker, Add revision (picker or drop), a timeline with scrubber, side-by-side, split and opacity views over one frame-shaped stage, annotation and protected-region overlays, region zoom, per-annotation Approve / Needs adjustment / Reopen with a note, partial-approval progress (`1 of 2 approved (partial)`), the protected-region checklist (one item per Preserve, highlight on the revision), the acceptance checklist (the criteria of `compile(project, { mode: 'project' })`, keyed by source code), Export unresolved only (a live `mode: 'revision'` compile with a preview and Copy), and Promote to design memory.

**Promote.** `promoteAnnotation` adds an approved rule `review.ann001` through `addRule` (category `component`, region scope), then moves it with `promoteRule` to project level. It is idempotent.

**Compiler.** One additive change to the revision filter in `compiler.ts`: `needs_adjustment` joins `open` and `reopened`. `W-REVISION-PREVIEW` is gone, since revisions now exist. Preserve regions still travel.

**Cuts.** No annotation migration between revisions, no pixel diff, no per-region image redaction (M6), and no cloud merging beyond what the guard gives.
## Milestone 8 contract

**Agent skill** (`agent-skill/SKILL.md`, frontmatter `name: crackup-handover`). It teaches an agent to read issues first, interpret codes, normalized regions, actions, strictness, priority and status, adopt only the listed traits, respect Preserve scopes and properties, apply rules and negatives (precedence `project` < `group` < `screen` < `component` < `instance` < `region` < `state`), implement motion with a reduced-motion fallback, stop and flag ambiguity, self-check `acceptanceCriteria` and report by annotation code. Its `references/` are `intent-schema.md` (the real M5 output, with every enum) and `mcp-tools.md`. Both were rewritten against `compiler.ts` after review: the first draft invented `strict requirement` strictness and an action table of its own.

**MCP server** (`mcp/server.mjs`, `token.mjs`, `cli.mjs`; SDK `@modelcontextprotocol/sdk`, installed in `mcp/`, which is gitignored for `node_modules`, so the integrator runs `cd mcp && npm install`).
- Imports `src/compiler.ts`, `src/intent.ts` and `src/agentReports.ts` directly. No schema is duplicated. Every read is `compile()` output (`project`, `revision` or `rules` mode), returned unchanged with `ready`, `errors` and `warnings` (issue `target` ids stripped, per the M5 note for M8).
- Input: a `.crackup` file (plain JSON, as the app writes it) or a ZIP that holds a `*.crackup`. A ZIP without one is refused. The file is re-read on each call.
- Tools: the twelve of spec §16.1. `get_annotations` returns `annotations` (compiled `changes`) and `preserve`, because the compiler files Preserve annotations under `preserve`. `get_component_spec` returns `{ available: false }` with a Milestone 9 message.
- **Auth.** `<project>.token` (32 random bytes, base64url, mode 0600, `token` command, `--rotate` to replace) is required on every `tools/call`, as `token` or the server's `CRACKUP_TOKEN`. An explicit wrong token beats a correct environment. Comparison is by constant-time hash. The server does not start without a token. `tools/list` is open (names and schemas only).
- **Write isolation.** The only write is `<project>.reports.json` (write to `.tmp`, then rename, serialized). It carries `{ format: 'crackup.reports/1', project, reports: { [ANN code]: { status, note, at } }, artifacts: [{ screen, mime, data, note, at }] }`. Reports must name existing annotation codes; statuses are `completed`, `blocked`, `skipped`; notes are stripped of control and bidi characters and capped at 4,000; artifacts must be PNG, JPEG or WebP by magic bytes, at most 6 MB and 20 per file. The test hashes the project file, its mtime and the directory listing before and after every tool.
- **Redaction.** M6 had not landed. The server cannot bake masks, so `get_screen` refuses (`Redaction is required`) when any `intent.redactions` record names the frame, its code, or no screen at all, and returns no pixels in any field. Reference images are withheld when redactions exist or the reference is cropped. The integrator should replace the refusal with M6's baking once the redaction record shape is known; `covered()` reads `screen`, `frame` or `target` on each record.

**App side.** `src/agentReports.ts` (pure, shared with the server) parses and applies; `src/agentReportPanel.jsx` is **Sketch menu → Import agent report**. The file is validated, previewed, and applied only on **Apply**, through `e.change` (so `applyIntent`, the survival guard and one undo step). `completed` moves an `open` or `reopened` annotation to `in_review`; an approval is never overturned and annotation text is never edited. Every report is recorded in `intent.agentReports` (`{ [ANN code]: { status, note, at } }`), which the panel lists. No schema bump.

**Integration with M7** (integrator). `agentReports` is a typed, optional field (`AgentReport` in `intent.ts`), absent when empty like `acks`: keys are annotation codes in code order, `validIntent` refuses a malformed entry (status outside `completed`, `blocked`, `skipped`, a non-string note over 4,000 characters or time over 40), and `preserves` requires every entry to survive. Agent notes are not exempt from the generic data check, as M7's revision and verification notes are not. Review artifacts become M7 revisions in the same guarded step as the reports (`addArtifactRevisions` in `review.ts`, through `addRevision` and its raster check). An artifact is skipped when its screen code is gone or its image is already a revision of that screen. `tests/integration.test.mjs` and `tests/mcp-integration.spec.js` cover both.

**Tests.** `tests/mcp.test.mjs` (14 tests) drives the real server over stdio with the initialize handshake, a hard kill after each test and request timeouts, so `npm test` ends. It covers every tool, auth failures (nine argument shapes per tool, environment tokens), refusing to start, hostile reports and artifacts, ZIP input, write isolation, redaction, the token command and report application with the survival guard. `tests/mcp-integration.spec.js` stages a report through the real server, then imports it in the app: refused hostile files, preview, apply, undo, redo, reload and `.crackup` round trip.

**Deferred.** M6: baked redaction in `get_screen` (still refused: Node has no rasteriser; see the M6 stale-mask notes). `get_component_spec` serves the compiler's component mode by code since M9 (integrator). A handover ZIP without an embedded `.crackup` cannot be served; if M6's layout omits the project, the server needs a read-only mode over `intent.json`.
## Milestone 12 contract

**Schema.** One new top-level intent field, `intent.reviews`, with no `schemaVersion` bump. Each entry is one line of an annotation's review thread: `{ id, annotation, guest, status?, comment?, created, updated }`. `annotation` is an annotation ID, `guest` is a display name (at most 200 characters), `status` is `approved` or `request_changes` and may be absent for a plain comment, and `comment` is at most 4000 characters. The list is append-only history. A missing or unknown `status` is never defaulted: it stays a plain comment, so damaged data cannot become an approval. Validation (`reviewOk`), canonicalization (`cleanReview`, `assignIds` reserving existing IDs first) and `preserves` all cover it: a dropped, reordered or re-pointed review makes a sketch opaque. A removed annotation leaves its reviews in place as history, shown as removed. Legacy intent without the field gets `[]`.

**Review logic** is `src/reviews.ts`, pure. `addReview(project, entry)` refuses anything but a comment or decision on a live annotation, runs `applyIntent`, then checks with `onlyReviewsGrew` that nothing but the review list changed. It compares against the intent as the guard would store it unchanged, so reconciling a never-edited sketch is not mistaken for a guest edit. `decisionOf` takes each guest's latest decision, and any request for changes wins over approvals. `reviewHistory` gives the owner's audit trail.

**Review mode** is `src/guest.jsx` (`ReviewMode`). The owner enters it with Sketch menu, Present for review. `?review` in the URL opens the active project as a guest, locally, and the editor is not rendered at all. Both give a screen-by-screen read-only walkthrough with annotations visible, a required guest name, inline comment threads, and Approve or Request changes on each annotation. Only the owner's view has Approval history and Exit review. Reviews are saved outside the undo history, and undo and redo restore everything except `reviews`. While the owner view is open, the editor's shortcuts are off. Real remote sharing needs a hosted backend and is out of scope. M7 sync would carry `reviews` like any intent field.

**Analyzers** are `src/analyze/`, all pure and deterministic, and run through `analyze({ items, intent, images })` in `src/analyze/index.js`:
- `palette.js`: median-cut dominant colours from pixels (no random seed). `color.js` has the shared colour maths.
- `contrast.js`: WCAG AA on rule colour pairs (text-like keys against surface-like keys at the same scope) and on text layers against the filled shape beneath, else the frame fill, else white. Large text needs 3:1. Layers over an image are skipped.
- `duplicates.js`: 64-bit dHash plus a mean-colour check, over screens and references separately.
- `drift.js`: screens whose dominant non-grey colours sit farther than 48 RGB from every approved colour, when they cover at least 15% of the screen. Proposed rules do not count as a palette.
- `spacing.js`: spacing and radius candidates from recurring gaps and corner radii in the drawing. There is no M10 DOM metadata in this tree, so when nothing recurs the panel says so rather than guessing.
- Rule conflicts reuse `ruleConflicts`.
- `client.js` rasterizes each screenshot to at most 96px with `createImageBitmap` and sends the pixels to `worker.js`. If no worker can start, it runs `analyze()` on the main thread. The panel shows which one ran.

**Suggestions panel** (`src/suggestions.jsx`, Sketch menu, Suggestions). Every output is a suggestion with a stable key. A suggestion carries either a `draft` that Accept commits through `E.change`, so `applyIntent` and the survival invariant run and it lands as one undo step, or an `action` that only navigates. Drafts are editable first: colours, radii and spacing become **proposed** rules (never approved), a contrast problem becomes a proposed accessibility rule, and duplicate screens become a group. Nothing commits without Accept, and analysis never edits intent. Dismiss is remembered per project in `localStorage`, not in the project, so it does not travel in `.crackup` files. Accepted suggestions stop appearing, because the analyzers skip what a rule or group already covers.

**Cut or deferred.** DOM-metadata spacing and radius (needs M10). The M3 deferred items (canvas Tab stops for annotations and references, Focus dimming, the phone link popover layout) did not fit. The compiler does not read `reviews`: an approval is not yet part of the handover files, so M6 and M8 should decide whether to include it. Review mode draws a frame without applying its rotation.

**Integration** (integrator). `reviews` joins `isCanonical`'s list checks. Guest decisions (M12 `intent.reviews`) and implementation verdicts (M7 `intent.verifications`) stay separate: a guest approval never writes `annotation.status`, and a verdict never touches the guest thread (`tests/integration.test.mjs`). The review stage bakes masks with `MaskExport`, as exports do, since a guest is outside the team. Review mode is local only, so it is not an export: a stale mask (M6) does not block it, but it is drawn where it is. The M7 panel and the guest view share the `.review-text` class, which styles the same annotation text in both.

## Milestone 10 contract

**Package.** `extension/` is Manifest V3. Permissions: `activeTab`, `scripting`, `storage`. Required hosts: `http://localhost/*`, `http://127.0.0.1/*`. Optional hosts: `https://*/*`, `http://*/*`, requested on demand (responsive capture). One static content script, `content/relay.js`, on localhost, 127.0.0.1 and the hosted app. Page helpers (`content/page.js`, `lib/meta.js`) are injected on demand with `chrome.scripting`. No `tabs`, `history`, `cookies`, `debugger` or `<all_urls>`.

**Flow.** Popup chooses a mode and messages the background worker, which owns the capture (the popup closes when the page takes focus), stores one pending capture and opens `review/review.html`. Review shows the image and cleaned metadata, rendered with `textContent` only. Send delivers to a Crackup tab that registered itself through the relay.

**Wire format (v1).** `{ v: 1, mode, group, linked, captures: [{ image, imageSize, label?, metadata }] }`. `metadata` is `{ url, route, title, viewport:{width,height}, dpr, theme, timestamp, elements[] }`. An element is `{ sel, tag, role, box:[x,y,w,h] (0..1 of the captured image), px, styles{color,background,font,size,weight,line,padding,margin,radius,display,position}, parent{tag,display,direction,columns}, text?, label?, testid?, type?, attrs?:[[name,value]], sensitive? }`. At most 40 elements and 10 captures.

**Pairing.** The app posts `{app:'crackup', type:'bridge-ready', nonce}` (32 hex, `crypto.getRandomValues`) to its own origin. The relay accepts it only from `event.source === window` and `event.origin === location.origin`, and echoes the nonce with `{type:'capture', source:'crackup-extension', id, nonce, payload}`. The app accepts only the same source and origin and the exact nonce, runs one capture at a time, and answers with `{type:'bridge-result', id, ok, message}`. The nonce authenticates the extension to the app and stops other frames, windows and origins. It is visible to scripts on the Crackup page itself, which are trusted.

**Validation.** `validatePayload` (`src/bridge.js`) checks version and mode, 1 to 10 captures, raster image by magic bytes (`isRaster`) and size, decodes it for the real dimensions, then whitelists every metadata field, bounds every number, drops anything that is not a known key, and replaces `url(` and `javascript:` in every string, because the intent data guard refuses them. The app strips again: a form control or `sensitive` element keeps geometry and styles only.

**Commit.** `planCapture(state, payload, choice)` runs inside `commit(fn)` on the latest state. It adds frames and images beside existing work, calls `ensureScreens` for SCR codes, sets each screen's `route`, `viewport`, `theme`, `platform`, `name` and `notes`, and writes `intent.extensionCaptures[frameId]`. `commit` runs `applyIntent`, so the survival invariant, budget and re-import rule apply. One capture is one undo step. Without `intent` (read-only, opaque or guest) the capture is refused.

**Schema addition.** `intent.extensionCaptures: { [frameId]: { source:'extension', mode, captured, step?, label?, url, route, title, viewport, dpr, theme, elements[], image:{w,h} } }`. It is an unknown v1 field, so it rides the existing extra-field path and its `limits.extra` budget (20,000 entries). The bridge keeps it under 14,000 entries by storing a capture without `elements` when needed (the user is told), and prunes records whose screen was deleted. No `schemaVersion` bump. **Integrator:** promote it to a typed field (validate shape in `validIntent`, add it to `preserves`) when bumping the version. Until then `preserves` treats it as opaque extra data.

**Groups and flows.** Responsive and sequential captures create one `intent.groups` entry. A sequential flow also sets `frame.link` from each step to the next.

**Revisions (M7).** For a single capture whose route matches a live screen the app asks: **Send as new revision for review**, **Add as a new screen** or **Cancel**. A revision is created by M7's `addRevision` (integrator): `{ id, code:'REV-nnn', screen: frameId, image, created, note }`, where `image` is the captured raster data URL (refused past M7's revision image limit) and `note` names the mode, page and route. No layer is added, so nothing reaches the artwork, Layers or exports. A revision without a verdict is what Implementation Review lists as awaiting review, so no `pending` status is needed. The DOM metadata of a revision capture is not kept; only new screens get an `extensionCaptures` record.

**Known limits.** Full page uses scroll-and-stitch, so fixed or sticky headers repeat and lazy content may be missing; it is capped at 12,000 CSS px. Responsive reopens the page in popup windows (see README). Element and region pick only what is visible. The screenshot pixels are not redacted. A localhost page that announces itself like Crackup would be listed as a target; the review page shows the target's origin and title.

**Shared files touched.** `src/main.jsx` (about 10 lines, `// M10`: import and one effect that reads commit and notify through a ref). `src/bridge.js`, `extension/` and the two test files are owned by M10. `src/intent.ts` is not touched.

**Tests.** `tests/extension.test.mjs` (32): the real `extension/lib/meta.js` in a vm against a mock DOM (selectors, sensitive fields, text, URL cleaning, normalization), and the real `src/bridge.js` (hostile payloads, survival invariant, `.crackup` round trip, revisions, groups, budget, pruning, message receiver with forged messages). `tests/extension.spec.js` (8, Chromium only) loads the unpacked extension and covers the manifest, the popup, a reviewed viewport capture through undo, redo, reload and a file round trip, the revision choice, forged messages, full page, element, region, delayed, sequential and responsive.
## Milestone 9 contract

**Components** are stored in `intent.components` (CMP codes), canonicalized by `cleanComponent`, and covered by `preserves`. No `schemaVersion` bump: this uses the reserved `components` list.

```
{ id, code: 'CMP-###', source, category, name, props, overrides, states, motion, instances, instanceOverrides, created, updated }
```

- `source` is a registry ID (rendered live) or an external URL (a reference only, never rendered). `category` is one of eight.
- `props` are the originals. `overrides` hold only the props the user changed, so exports carry the diff. Setting a prop back to its original removes the override. Props are plain data: bounded keys, strings of 500 characters or fewer, finite numbers, booleans and lists of up to 24 of those. Anything else is dropped on canonicalization.
- `states` is keyed by the 30 spec §10.1 states: `{ instruction?, props? }`. Reference links to a state are intent links of kind `state`, not a field.
- `motion` is a **list** of transitions (the spec shows one; several are needed for several state pairs): `{ trigger, from, to, animation, durationMs 0..10000, easing, interruption, keyboard?, reducedMotion (default true), navigatesTo? (a screen ID) }`.
- `instances` are `{ id, screen, region }` placements. `instanceOverrides` are `{ [instanceId]: props }`.
- **Propagation.** `resolveProps(c, { instance?, state? })` is: original, then the component's `overrides`, then the state's `props`, then the instance's own. An instance follows every prop it has not set itself, and keeps those it has. Removing an instance drops its overrides.
- **Links.** Link targets `component` (the component ID) and `state` (`<componentId>.<state>`, see `stateId` and `parseStateId`) are live. `addLink` refuses a component or state that does not exist. A stored link to a missing one is kept as data and the compiler reports `E-MISSING-DEPENDENCY`. `removeComponent` removes the links to it and to its states.
- **Rules.** `effectiveRules` and `ruleChain` accept `{ kind: 'component' | 'instance', id, state? }`. Chain: project, (an instance's screen chain: groups, base screens, screen), component, instance, state. Scope targets are the component ID, the instance ID and `<componentId>.<state>`. They resolve while the target is live.
- **Edges.** `instance_of` (instance to component, kind `instance`, data: screen and region), `overrides` (instance to component, data: the props it sets itself), `transitions_to` (state to state, one per pair) and `navigates_to` (component to screen). `instance` is a new endpoint kind.
- **Survival.** Every component is kept under its ID and code. Every instance on a screen keeps that screen. A state or motion that held something still does. A record that cannot get a code is `capacity`.

**The sandbox** (`public/sandbox/runtime.html`, `src/components/SandboxHost.jsx`, `protocol.ts`).
- `<iframe sandbox="allow-scripts">`: an opaque origin with no cookies, storage, IndexedDB, parent DOM or top navigation. The page's own CSP has no network (`default-src 'none'`, `connect-src 'none'`, `img-src data:`, no frames, forms, base or workers). `netlify.toml` serves the same policy as a header for `/sandbox/*`, replacing the site-wide `X-Frame-Options: DENY` for that path only.
- postMessage is the only channel. Host to frame: `HELLO` (carries a per-frame token), `RENDER`, `MOTION`, `PROVE`. Frame to host: `READY`, `RENDERED`, `MOTION_DONE`, `PROOF`, `ERROR`. Every message is `{ v: 1, token, type, ... }`.
- The frame accepts a message only from `window.parent`, only from the origin that sent `HELLO` (never `null`), with the token, a known type and valid fields, and replies only to that origin. The host accepts only from its own iframe window, with origin `null`, the token and valid fields (`acceptMessage`).
- Props are untrusted: every string is HTML-escaped once on entry, numbers and lists are clamped, and an image must be a base64 `data:image` URL.
- A breach (any probe reached, or a non-opaque origin) hides the frame and shows a notice.

**The compiler.** `compile(p, { mode: 'component' | 'motion', components?: ids })`. Component and motion modes are live; project mode adds the same files when the sketch has components. `files` gains `components/<CMP-code>.spec.json` (`schema: 'crackup.component/1'`): the original props, `changes` (the diff only), states with instruction, props, references and rules, motion with a plain-English `description`, instances with their own overrides, and the component's effective rules. `intent.json` gains an optional `components` array, `instructions.md` a section per component, and the criteria file `Components` and `Motion` kinds. Free text is escaped in Markdown and is data in JSON. With nothing to compile the result is `E-NO-SCOPE`. The pinned compile hash changed once, only because the `E-MISSING-DEPENDENCY` message no longer says components arrive in Milestone 9.

**Integration** (integrator). The handover ZIP (M6) packages each `components/CMP-###.spec.json` exactly as compiled, as an includable file of its own (only paths matching that pattern), and keeps the empty `components/` folder only for a sketch without components. MCP `get_component_spec` (M8) serves the compiler's component mode by code. The compiler fixture hash was re-pinned on this branch for exactly one intended change: the `E-MISSING-DEPENDENCY` message no longer says components arrive in Milestone 9 (checked by diffing the fixture output before and after). The `/sandbox/*` headers in `netlify.toml` need a `curl -I` check on the next draft deploy: Netlify applies every matching rule, and if it joins same-named headers rather than overriding them, the sandbox page carries the site-wide CSP too (`frame-ancestors 'none'`, hash-only `script-src`) and fails closed. The rest of the site keeps `X-Frame-Options: DENY` and its CSP either way.

## Milestone 11 contract

**Files owned:** `src/padIntent.js`, `src/promote.js`, `src/voice.js`, `src/voiceNote.jsx`, `src/promotePill.jsx`, `src/padModeBar.jsx`, `tests/padIntent.test.mjs`, `tests/padIntent.spec.js`, `tests/promote.test.mjs`, `tests/promote.spec.js`, `tests/m11-audit.spec.js`.

**Schema.** One new top-level intent field, `voice: { [annotationId]: { mime, data, ms } }`. `data` is a base64 audio data URL of at most 500 KB, `ms` at most 60 s, at most 20 notes and 4 MB per sketch (`voiceLimits`, `setVoice`, `validVoice`). It rides the existing extension-field path, so canonicalization and `preserves` already keep it; `pruneVoice` removes a note with its annotation. There is no `schemaVersion` change. `voiceSrc` is the only way a note reaches an `<audio>` element and refuses anything that is not a base64 audio data URL.

**Protocol.** `capabilities.intent` is advertised in the v3 hello and counts only when both ends send `true`. Without it the host never sends intent, the pad never creates any, and the Annotate tool is not offered. With it:
- Host to pad: `scene.intent` is `{ full }` the first time and after the pad sends `intentSync`, otherwise `{ ops }`, the difference from what the pad was last sent. The pad runs `receiveIntent`, which is `checkOps` then `applyIntent` against the pad's items, and asks for a fresh copy (at most three times) if it is refused.
- Pad to host: an `edit` delta may carry `delta.intent`, the record operations of that edit. `applyDelta` rejects malformed operations. The host merges them with `mergeOps(current, ops, base)`, a three-way merge by record id against the intent the pad edited; a record both sides changed keeps the Mac's version and is listed as a conflict, and a new record whose code collides with a different one the Mac issued is recoded. The result goes through `e.commit`, which runs `applyIntent` and the survival invariant; a refusal rejects the edit with the usual `rejected` message and the pad reverts.
- Operations are `{ set, del, order, seq, whole }`. Counters only grow.

**History.** The Mac owns history and storage. Every accepted pad intent edit is one Mac undo entry. The pad's `studioQueue.intentUndo` keeps up to 50 of its own edits with their inverses; Undo note and Redo note send them as new edits, so they merge like any other edit. A rejected edit clears it.

**Modes.** Companion is the existing Quick Draw surface; Mirrored is Studio with the shared camera; Independent is Studio where the pad neither sends its view nor follows the Mac's. `PadModes` and `modeFlags` define them.

**Promotion.** `promotionFor(points, { frames, references, items })` is pure: a circle on a screen returns `annotation`; an arrow from a reference layer onto a screen returns `reference`; an arrow between two different screens returns `screens`; anything else, including a ring around a whole screen, orphaned references, hidden layers and malformed points, returns null. The editor offers the result in a pill. The ink is committed first and never altered. `annotation` opens the M2 draft with the ink attached; `reference` opens the M3 link popover through `targetAt`; `screens` sets the source frame's `link`.

**Voice and handwriting.** Dictation uses `SpeechRecognition` where present. Audio uses `MediaRecorder`, with the size and length caps above enforced twice (recorder and `setVoice`). The annotation Text field is always the editable transcript; for an annotation with ink it is labelled as the handwriting's transcription. No recognition dependency exists.

**Compiler.** `compiler.ts` is untouched; `voice` is not exported to the compiled output.

**Behaviour changes in shared code.** `tests/annotations.test.mjs` no longer expects a pad delta carrying intent to be ignored: a whole intent is refused and only operations are accepted. `eraser.js` is the union of the iPad rebase/run-merging eraser and the feature-expansion trail-mask eraser (repair merge 77e0da3).

**Cut.** Sharing the selection between devices is not implemented. Revision status travels with the rest of intent as ordinary operations on `revisions`, but there is no pad UI for it.

**Integration** (integrator). `voice` is typed from v5 (`VoiceNote`, `validVoice` and `voiceLimits` now live in `intent.ts`, and `voice.js` re-exports them). A voice note reaches only the `<audio>` element, through `voiceSrc`; the compiler, handover, MCP and extension never read it. Pad sync is generic over keyed records, so it carries every M6 to M12 field. `tests/padFields.test.mjs` syncs one record of each between two devices through a concurrent Mac edit, converges the pad, and refuses a forged record of each kind. Concurrent masks with the same `RED` code both survive: the recode no longer writes a `seq` counter for kinds that have none.

## Schema v5 and integration

All twelve milestones are merged on `feature-expansion` by one integrator, one branch at a time, in the order M7, M8, M6, M12, M10, M9 and M11, each through the full gate. After the last one, a single bump moves the intent schema to **v5**.

**What v5 covers.** Every field M6 to M12 added while v4 was current: `redactions` (M6), `revisions` and `verifications` (M7), `agentReports` (M8), `components` (M9), `extensionCaptures` (M10), `voice` (M11) and `reviews` (M12). Each has a type in `src/intent.ts`, a boundary check in `validIntent`, a cleaner in `normalizeIntent`, list coverage in `isCanonical` where it is a list, and its records and relationships in `preserves`. `agentReports`, `extensionCaptures` and `voice` are optional and absent when empty, like `acks`, and keyed records are written in key order.

**Migration 4 → 5.** The builds that wrote these fields already used the typed shapes, so the migration moves the data as it is and canonicalization fills empty lists. v4 carried `extensionCaptures` and `voice` as extension data: a v4 file whose capture or voice field does not have the typed shape opens opaque and read-only (`older`), exactly as stored, and the same data in v5 is refused. Before v4, reserved `revisions` and `redactions` upgrade only when they already have the M7 or M6 shape; otherwise the file stays opaque. Newer (v6) intent is kept as it is, read-only. `safeData.currentSchema` is 5.

**Tests.** `tests/schema5.test.mjs` takes a record of every field (`tests/fields.helpers.mjs`, built with each milestone's own helpers) as a v4 file through import and the cloud, and checks that every record is kept, that the result is v5 and canonical, and that the cloud copy re-imports identically. It does the same for a file from the released pre-intent build, a v3 file (including an M3 reserved revision, which stays opaque) and a v6 file. `tests/padFields.test.mjs` syncs a record of each field between two devices (see M11). `tests/integration.test.mjs` covers the M7 and M8 seams.

**Integration fixes**, each a commit of its own:
- M7: a revision dropped on the Review panel also reached the stage's drop handler, which placed it as artwork and closed the panel.
- M7 × M8: `agentReports` is typed; Import agent report turns review artifacts into M7 revisions in the same guarded step.
- M6 privacy: a mask now records a fingerprint of its screen's raster layers. If the screenshot moves, is resized, cropped or replaced afterwards, every export path waits (`E-REDACTION-REVIEW`, the Export panel, MCP) until the masks are confirmed or edited. New masks are solid by default; the mosaic is opt-in.
- M6 × M8: MCP `covered()` also checks stored mask records, so a mask whose screen canonicalization emptied still withholds pixels.
- M7: pre-v4 files with reserved revisions open opaque instead of being refused. The test budget filler uses valid revisions (`tests/filler.helpers.mjs`).
- M6 × M12: guest review mode bakes masks. `reviews` joins `isCanonical`. In WebKit, Backspace no longer leaves review mode.
- M7 × M10: Send as new revision creates an M7 revision with `addRevision`, with no hidden layer.
- M8 × M9: MCP `get_component_spec` serves the compiler's component mode. M6 × M9: the handover ZIP carries `components/CMP-###.spec.json` as compiled. M9 on WebKit: the Components panel's selects are full height.
- M6 × M11: two devices that draw a mask at once both keep it; the pad's recode no longer writes a counter M6 does not have.

**Still open.**
- Verify the `/sandbox/*` headers on a draft deploy (see the M9 contract). The rest of the site keeps its headers either way.
- MCP `get_screen` refuses whenever a mask may cover the screen: Node has no rasteriser to bake masks.
- Free text in revision, verification and agent-report notes, guest comments and capture text is not exempt from the generic `url(` and `javascript:` check. Text containing those is refused with a message, not stored.
- Handover images omit ink and shapes, and those are outside the mask fingerprint. Revision images are shown without masks in Review and travel only inside `.crackup` files.

## Working method

Each milestone runs as one Orca worker in this worktree, in order. The coordinator reviews each report against the quality gate before starting the next milestone.

## Status

| # | Status | Commit |
| --- | --- | --- |
| 1 | Done (review fixes) | 44cfea9, 5a77b6b |
| 2 | Done (second review fixes) | 134f372, 22bc763, 58fcd7a |
| 3 | Done | db65d27, 8564e1a, 3fa5280, a51a106 |
| 4 | Done | a814cc5, 995d579, 1df570b, c87a115, e58996c |
| 5 | Done | 594dd63, b125d0f (7ff33a0) |
| 6 | Done, integrated | 2589df3, 164edc0; merge 76efa40, fixes f82eef3, 200744d, 20dc257 |
| 7 | Done, integrated | 2b556d3, 0d27291, 7571589, 8514251; merge 1fec1d8, fix 35202bd |
| 8 | Done, integrated | merge 1886f39, fix db54a99 |
| 9 | Done, integrated | 3e98d3f, b55778c; merge d8a4227, fixes 3e8f8f0, f6f0513, 1722927 |
| 10 | Done, integrated | f7575b2, 7e94800, 51da969; merge 0bac371, fix 63145f3 |
| 11 | Done, integrated. Repair merge of the iPad line and feature-expansion (eraser), `intent` capability and record-operation sync, modes, promotion pill, voice notes, transcription. | 77e0da3, 37e3725, b2081a2, 5746c33; merge 642c1a2 |
| 12 | Done, integrated. Canvas Tab stops, optional Focus dimming and the phone link-popover layout still deferred from M3. | 61805d6, b76ca60, 2dd369f; merge 566cc36, fixes 7b07b49, 4020a3f |
| v5 | Schema bump and integration (see Schema v5 and integration) | db4dba2, 0df9161 |

## Showcase for a cold demo

- **First run.** A fresh profile gets the Visual direction demo (`src/demo.js`, artwork drawn in code in `src/demoArt.js` and rasterized on the visitor's canvas) beside Trail Finder, and the feature tour (`src/tour.jsx`, lazy) opens once. The demo is built only with the canonical helpers through `applyIntent`, is canonical, compiles Ready with two acknowledged warnings (`W-LINK-CONFLICT`, `W-OPEN-QUESTION`) and opening it writes nothing (`tests/showcase.test.mjs`). An existing library is never changed; the tour adds a demo only when a Show me needs one. `localStorage['first-run'] = 'classic'` keeps the old first run, and the Playwright config sets it for every spec except `tests/showcase.spec.js`.
- **Headers.** Netlify may combine overlapping `[[headers]]` rules rather than replace them. The site-wide policy therefore also admits the sandbox runtime (its inline script hash, `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`); cross-origin framing stays blocked. `vite preview` serves netlify.toml's headers with overlapping rules comma-joined, the worst case, and the showcase spec passes against it.
- **Fixes found that way.** Suggestions fetched screenshot `data:` URLs, which the production `connect-src` refuses; data URLs are now decoded in place (`src/dataBlob.js`). The sandbox runtime's self-check no longer sends network requests (each logged a console error on every preview); it checks its own policy, and `tests/components.spec.js` still proves real requests fail.
- **Extension download.** The build emits `/crackup-extension.zip` from `extension/` with fixed timestamps.
