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

## For hackathon judges

Crackup is a visual direction workspace for AI-assisted development. You sketch or drop in screens, mark exactly what to change and what to protect, link references with the traits to borrow, and record design rules once. A deterministic compiler turns all of that into a handover an AI coding agent can follow (`intent.json`, instructions and acceptance criteria with stable codes such as `ANN-001`), and the built result comes back for review against the same annotations.

**60 seconds.** Open [crackup-studio.netlify.app](https://crackup-studio.netlify.app/) in a fresh browser. The **Visual direction demo** (a fictional billing app with fake sample data) opens with the **Feature tour**. Press **Show me** on *Annotate a screen*, then keep pressing **Next**: protected regions, references and traits, design memory, Focus Mode, Compile (already Ready, with two acknowledged warnings), Handover ZIP (the customer table is redacted in every image), Redaction, Implementation review, a live component in its sandbox, Suggestions and guest review. The **Tour** button in the header (compass) reopens the list at any time; Esc closes it. Projects → **Example sketch** recreates the demo or Trail Finder.

**Runs outside the site:** the agent skill in [`agent-skill/`](https://github.com/sabari-nath17/crackup/tree/main/agent-skill), the local MCP server in [`mcp/`](https://github.com/sabari-nath17/crackup/tree/main/mcp) and the Chrome extension in [`extension/`](https://github.com/sabari-nath17/crackup/tree/main/extension) (also downloadable from the tour as `crackup-extension.zip`).

**Known limits.**
- There is no hosted multi-user backend: projects live in the browser (IndexedDB), with an optional encrypted cloud snapshot and local guest review. Present for review is a local walkthrough, not a shared link.
- The MCP server and the extension run on your machine (Node 26 for MCP, Chrome Developer mode for the extension).
- MCP `get_screen` refuses any screen a redaction may cover, because Node has no rasterizer to bake masks.
- Handover images contain a screen's raster layers only: ink, shapes and text drawn on the canvas are left out.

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

## Visual review features

These run in the visual review build (`feature-expansion`). Design intent saves with the sketch as schema v5; the [plan](study/feature-expansion.md) holds each milestone's contract.

### Describe a screen


1. Select a frame and open **Style**. The **Screen** section shows the frame's permanent code, such as `SCR-002`. Codes are assigned when a frame is created, pasted or duplicated and are never reused, even after you delete the frame.
2. Enter a screen name and route, then pick the platform, theme and breakpoint. Leave the name empty to use the frame name. The viewport and device come from the frame.
3. To mark a responsive version, choose the main screen in **Variant of**. A screen cannot be a variant of itself or of its own variants.
4. Add notes about intent, states or open questions. Each field you change is one undo step. Press Escape to discard the edit in a field. If a route can't be saved, the reason appears under the field.
5. Switch to **Prototype** to see each screen's code next to its frame label.

Screen details are saved with the sketch and included in the `.crackup` file. Undo never frees a code: a frame made after an undo gets a new one. Sketches made before screen codes existed open normally, and their frames get codes in reading order (top to bottom, then left to right) on the first edit, whatever the layer order. Screen details saved by a newer version of Crackup are kept as they are and shown read-only.

### Mark up a screen


1. Choose **Annotate** in the toolbar or press **N**. Drag over a frame to mark a region, or tap to drop a pin. A region over two frames goes to the one it covers most. Outside a frame nothing is created.
2. Pick one of the 12 actions in the bar beside the region (Change is preselected), type a one-line instruction and press Enter. Clicking away keeps it with the defaults. Escape discards a new annotation. Use Shift+Tab and the arrow keys to choose an action from the keyboard.
3. Select an annotation by its number or outline to open its inspector: action, multi-line text, strict or flexible, priority, status and affected properties. For **Preserve**, choose what is protected instead: scopes (visual, layout, logic and data, accessibility) and properties. **All** protects every scope and **All properties** every property. These are the defaults. Drag it to move it or drag a corner to resize it. Delete removes it. Each change is one undo step.
4. Preserve regions are green and hatched with a lock. Questions are orange and dashed. Annotations follow their frame when it moves, resizes or rotates. Frame labels stay on top of the badges. Outside Design with Select or Annotate, annotations never take a click, so Prototype hotspots under them still work. They show in Design and Prototype, never in Preview or exported images. Turn them off with **Sketch menu → Show annotations**.
5. **Sketch menu → Annotations** lists every annotation by screen, with search and filters for action, status, strictness and orphans. Click one, or press Enter on it, to jump to it and focus its inspector. Escape discards a new annotation from anywhere in the editor.
6. To turn a sketch into an annotation, lasso the ink over a frame and choose **Make annotation**. The ink stays in the artwork.
7. To update a screenshot, select the image or its frame and choose **Replace screenshot**. Layer IDs, annotations, links and any crop are kept. The screen remembers the shape its annotations were placed on. If a replacement drifts more than 5% from that shape, even over several small steps, the Screen section shows a warning. Dismissing it only hides it. A replacement back to the original shape clears it. A file that can't be decoded is refused and nothing changes. Crop an image from the **Crop** fields in Style. Remove crop restores the whole image. Selection, the eraser and lasso use only the visible part of a cropped image.

Duplicating a frame copies its annotations onto the copy with new codes, along with its screenshot shape and any alignment warning. Copying artwork alone does not. Deleting a frame keeps its annotations as orphans. Undo brings them back, or reattach each one to another screen from the Annotations panel. Annotation codes such as `ANN-007` are never reused. Annotations are saved with the sketch and in `.crackup` files. A paired iPad does not show or edit annotations yet, but its edits keep them intact. Undo and redo together keep at most 32 MB of replaced screenshots. Past that, the oldest steps are dropped and a message says so. Your latest change can always be undone and redone. A screenshot must be between 1:1000 and 1000:1. A replacement or dismissal that would make the sketch too large to save is refused.

### Use references


1. Select an image or a frame and choose **Mark as reference** in the floating actions or in **Style**. It gets a permanent code, such as `REF-001`, and a teal badge. Choose its kind, add a title, and add a source address: a full http or https address such as `https://example.com/page`. A frame used as a reference is not a screen. It keeps its screen code reserved, and **Stop using as reference** makes it a screen again.
2. To link it, drag the round handle beside the badge onto a screen or an annotation. You can also open **Link to…** in Style and pick a target from the searchable list, which shows codes.
3. A small popover opens next to the target. Toggle any of the 12 properties to adopt, in three groups: Structure and form, Visual styling and Behaviour. The sentence updates as you go, for example "Adopt layout, spacing and motion from REF-001. Preserve all other properties of SCR-001 Home." Press Enter or click elsewhere to keep it. Escape, from anywhere, cancels a new link, and so does Cancel. For a screen, choose **It and its variants** to apply the link to every screen marked as its variant, including variants of variants. Their inspectors show the link as inherited.
4. A target can have several references. When two references adopt the same property on one target, or on a screen and an annotation inside it, a warning chip shows in Style and in the References list. The annotation link is the more specific one.
5. Hover a reference, its connector or its row in **Sketch menu → References** to highlight everything it links to. Hover a screen's label or an annotation to highlight its references.
6. Use **Reference crop** in Style to make only part of a layer the reference. The artwork itself stays uncropped.
7. Press **F** with a screen selected, or with one in view, to focus on it. Focus shows the screen, its contents and every reference linked to it or to its annotations. Everything else is hidden until you press F or Escape again. While focused, editing and shortcuts only affect what you can see, and your earlier selection comes back when you leave.

If a sketch from an earlier version stored a source address that is no longer accepted, it still opens. The address is corrected when that's unambiguous, or removed and marked **Source removed**. Deleting a referenced layer keeps the reference as an orphan in the References list. Undo restores the layer. From the list you can also delete the orphan. Links follow their screens when they move, resize, rotate or get a new screenshot. Duplicating a screen copies its links. References, links and connectors never appear in exported images or Preview, and they save with the sketch and in `.crackup` files.

### Keep design decisions


1. Open **Sketch menu → Design memory**. The **Design direction** card shows the project's colours, type sizes, spacing, radius, elevation and motion, plus what to avoid.
2. Add a rule in the row below the card: choose a category, name it (for example `brand.primary`) and give it a value. **Applies to** sets the level: the project, a screen group, the selected screen or the selected annotation. Press Enter to add it. Escape clears a field.
3. Rules cascade from the most general to the most specific: project, group, screen, then annotation region. A screen's variants inherit from their base screen first. The most specific rule wins. Two rules on one level that disagree show a conflict chip, and **Overrides same-level rules** settles it. A screen in two groups whose rules disagree is a conflict too. Until you settle it, the group listed first wins.
4. Select a screen or an annotation to see its **Design rules**, with the level each one comes from. **Save as local decision** adds a rule just for it, and the arrow beside a local rule promotes it to the project.
5. Hover or focus a token to highlight every screen and annotation that uses it. Screens where a more specific rule overrides it are marked with a dashed orange outline.
6. Click a token or rule, or press Enter on it, to edit it. Focus moves to the rule, and **All rules** takes you back to the token you came from. Changing an approved rule's value keeps the earlier values as numbered versions. Proposed rules are listed but have no effect until approved, and neither do rules whose value was removed.
7. **New group from selected screens** creates a screen group. Rename groups in the panel. A screen's groups appear as toggles in its Screen section.
8. **Import tokens** reads a W3C Design Tokens JSON file or CSS custom properties. It understands colour, dimension and duration objects, aliases such as `{color.primary}`, and composite tokens. An alias takes its target's value when you import it, and keeps that value if you later edit the target. Tokens that can't be used are skipped and counted, and the rest are kept. A file over 5,000 tokens imports the first 5,000 and tells you how many it left out. **JSON** and **CSS** export one value per rule, the same one the project uses. If two project rules still disagree, the export says so in the file and in a message. If the sketch has text styles, the panel offers them as typography rules without adding anything until you choose to.

Rules and groups save with the sketch, in `.crackup` files and in cloud sync. Design intent is saved as schema v5, which covers everything on this page: notes, references, rules, masks, revisions and review results, guest comments, agent reports, components, extension captures and voice notes. Files from older versions, including sketches made before design intent existed, open and upgrade with nothing removed. If a sketch's design intent can't be fully kept (for example, it has used every rule code), it opens read-only with nothing removed. A copy of Crackup from before design intent can't open a sketch whose notes or rules mention `url(` or `javascript:`; it updates itself on the next release.

### Suggestions (preview)


Open **Sketch menu → Suggestions**. Crackup reads your screenshots and rules, without any AI, and proposes:

- **Colours** that dominate your screens, as proposed colour rules.
- **Corner radii and spacing** that recur in your drawing.
- **Contrast** below WCAG AA (4.5:1) between text and background rules, and between text layers and what they sit on.
- **Duplicates** among screens and references.
- **Drift**: screens whose colours stray from your approved palette.
- **Rule conflicts**, which open Design memory.

Nothing is added until you press **Accept**. You can edit a suggestion's key and value first, and Accept is one undo step. **Dismiss** hides a suggestion on this device, and **Show dismissed** brings them back. The analysis runs in a background worker on shrunken copies of your screenshots.

### Present for review (preview)


**Sketch menu → Present for review** shows your screens one at a time with their annotations, with no editing tools, so a client can step through them. A reviewer enters a name, then comments on an annotation, **Approves** it or asks for **Request changes**. As the owner you also get **Approval history**, a list of who decided what and when. Reviews save with the sketch, outside undo, and travel in `.crackup` files.

Opening Crackup with `?review` on the address (for example `http://localhost:5173/?review`) opens the current sketch the same way for a guest, with no editor at all. A guest can only add comments and decisions. This works on one device. Sharing a link with a client elsewhere needs a hosted backend, which Crackup does not have yet.

### Hand off to an AI agent (preview)


1. Open **Sketch menu → Compile**, or press Cmd/Ctrl+Shift+E. Cmd/Ctrl+E still opens Export.
2. Choose a mode:
   - **Quick feedback**: the selected annotation.
   - **Screen specification**: one screen with all its annotations.
   - **Responsive specification**: a screen and its variants.
   - **Project specification**: every screen.
   - **Revision request**: open and reopened annotations.
   - **Persistent rules**: design memory only.

   Component and motion specifications arrive later.
3. The panel lists blocking errors and warnings, each with its code. Examples are an annotation whose screen was deleted, a reference whose image is gone, an open question, an edit that overlaps a Preserve region, conflicting rules or references, or an outdated screenshot. Click one to jump to it. Fix it and the list updates. Tick **Acknowledge** on a warning you accept. Acknowledgements are saved with the sketch, so they survive reloads and travel with the file. Each tick is a step you can undo. With no errors and every warning acknowledged, the panel shows **Ready to hand over**.
4. Preview the three files and copy them:
   - `intent.json`, for agents.
   - `instructions.md`, grouped by screen and annotation.
   - `acceptance-criteria.md`, with a checklist where every item names the code it came from.

   Strict annotations become required criteria. Preserve regions become "Do not modify" items. Design rules and things to avoid become checks.

The same sketch always compiles to the same bytes. Codes such as `SCR-001`, `ANN-004` and `REF-002` read the same on the canvas and in all three files. Compiling never changes the sketch. Large sketches compile in the background. While a newer compile is running, the previous output is marked out of date and can't be copied. 

#### Hide private areas and hand over a package

1. Choose the **Redact** tool (the crossed-eye button, or press **X**) and drag over a screen. The style bar picks **Solid** (the default) or **Mosaic** for new masks. A mosaic averages blocks of pixels and can be partly reversible for large text, so use it only where that is acceptable. A tap adds nothing. Masks show on the canvas as a labelled overlay (`RED-001`). Hide the overlay with **Hide overlay**, or in **Sketch menu → Redactions**. That panel also lists every mask, changes its style, jumps to it and deletes it.
2. Select a mask by its outline or badge to move it, or drag a corner handle to resize it. Every change is one undo step.
3. A mask belongs to its screen, so it follows the screen when you move, resize, rotate or duplicate it. Each mask remembers where the screenshot sat when it was drawn. If the screenshot is then moved, resized, rotated, cropped or replaced inside its screen (or the screen is resized), every export of that screen waits: **Sketch menu → Redactions** shows what changed, and you move the masks or press **Masks still cover it**. Editing a mask also confirms it.
4. In **Compile**, the **Handover package** section shows the files that will be included, with a checkbox for each, and a redaction check. The check lists every screen with masks and previews the baked image. **Download ZIP** builds `README.md`, `instructions.md`, `intent.json`, `design-tokens.json`, `acceptance-criteria.md`, `screens/SCR-001-original.png`, `screens/SCR-001-annotated.png`, `references/REF-001.png` and an empty `components/`. **Copy Markdown** copies the instructions and criteria. **PDF brief** writes the instructions and each annotated screen.
5. Every image that leaves the app has its masks baked in, at the screenshot's own resolution: the ZIP, the PDF brief, and the Export panel's PNG, ZIP and PDF. Solid is opaque black. Mosaic is a coarse block average. The ZIP and PDF brief work only when the panel says **Ready to hand over**. File names come from codes only, never from names or notes. The only way to get an unredacted file is the **Internal copy** checkbox. It is off for every export, applies to the `-original.png` files only, and is marked in the README. The `.crackup` project file always holds the full, unmasked screenshots, so keep it private. Ink and shapes drawn on a screen are not part of the handover images, only the screenshot and the annotation outlines. Revision screenshots in Implementation Review are shown without masks and are never exported, except inside the `.crackup` file.

#### Connect an AI agent directly via MCP

The `mcp/` server lets a coding agent read the approved intent and report back, without the ZIP. It runs locally over stdio on Node 26, reads a `.crackup` file (or a handover ZIP that contains one), and serves everything through the same compiler as the Compile panel.

```sh
cd mcp && npm install                    # once: the MCP SDK
node mcp/cli.mjs token my-sketch.crackup # writes my-sketch.token next to it (owner-only; --rotate replaces it)
node mcp/cli.mjs my-sketch.crackup       # the stdio server
```

Add it to the agent's MCP config with `command: node`, `args: [mcp/cli.mjs, my-sketch.crackup]` and `CRACKUP_TOKEN` in `env` (or have the agent pass `token` in each call). Every call without the right token is refused.

Tools: `list_projects`, `get_project_context`, `list_screens`, `get_screen`, `get_annotations`, `get_references`, `get_component_spec` (the compiled component specifications), `get_design_rules`, `get_protected_regions`, `get_pending_changes`, `report_implementation` and `submit_review_artifact`. `get_screen` never returns pixels a redaction mask may cover. Until Handover bakes masks, it refuses those screens.

The server never writes the project. The agent's reports and review screenshots go only to `my-sketch.reports.json`. To bring them in, open **Sketch menu → Import agent report**, choose that file, check the preview and press **Apply**. Annotations the agent finished move to review, and its notes show in the panel. Review screenshots the agent submitted become revisions (`REV-###`) of their screen in **Implementation Review**; the same screenshot is never added twice. It is one undo step. An approval is never overturned, and your own annotation text is never edited.

**Agent skill:** `agent-skill/SKILL.md` teaches a coding agent to read a handover (codes, regions, actions, strictness), adopt only the listed traits, respect Preserve regions and design rules, stop on ambiguity, check the acceptance criteria and report by annotation code. Its `references/` hold the exact schema and tool list.

### Review implementation (preview)


Check what an agent built against what you drew.

1. Open **Sketch menu → Implementation Review** and pick a screen.
2. **Add revision** (or drop a screenshot on the panel) to attach a screenshot of the built screen. Each one gets a code like `REV-001` and joins that screen's timeline. PNG, JPEG, WebP, GIF, BMP and AVIF up to about 9 MB are accepted. Anything else, including an SVG renamed to `.png`, is refused. Your annotations stay where you drew them.
3. Compare the design and the revision **side by side**, with a **split** slider or as an **overlay**, and scrub the timeline between revisions. Annotations and protected regions are drawn on the revision. Select one to zoom into its region.
4. Mark each annotation **Approve**, **Needs adjustment** or **Reopen**, with an optional note. The panel shows partial approval, such as "1 of 2 approved". Each result is saved as a review record that names the revision, and sets the annotation's status.
5. Tick the **Protected regions** list (one item per Preserve annotation, with a highlight on the revision) and the **Acceptance checklist** (the compiler's acceptance criteria, each marked with its code). Ticks save with the revision.
6. **Export unresolved only** compiles a revision request for open, reopened and needs-adjustment annotations, so only work that is still open goes back to the agent. Preserve regions travel with it.
7. On an approved annotation, **Promote to design memory** creates an approved rule.

Revisions and results save with the sketch and travel in `.crackup` files. Every step is one undo step. Revision screenshots are stored in the sketch file, so a file with many large revisions grows accordingly.

### Use interactive components


Open **Components** in the sketch menu. The Library has curated live components in eight categories (navigation, inputs, display, feedback, overlays, motion, commerce and layout), at least two each. Each one runs in a sandboxed frame with no network, no storage and no access to your sketch. Pick one and tap **Add to sketch**. If a screen is selected it is placed there, as a dashed purple card labelled with its code (`CMP-001`). Tap a card to open it.

- **Properties.** Only the meaningful levers for that component. A changed property is marked, shows what it was, and has a reset. The export carries only these changes. Choose **Edit for** to give one placement its own value. It keeps that value when you change the component, and follows the component for everything else.
- **States.** The full matrix of 30 states. Pick a state to see it live, write what it should do, change props in that state, and link references to it.
- **Motion.** Add transitions between states: trigger, duration, easing, what happens if it is interrupted, a keyboard trigger, reduced motion and which screen it goes to. The preview replays when you change anything, and a plain-English description is written for you.
- **Compile.** Choose the **Component specification** or **Motion specification** mode. You get a `components/CMP-001.spec.json` file for each component, with the changed properties, states, motion and rules, and the usual three files.

Components, their states and their motion save with the sketch, in `.crackup` files and in cloud sync, and each edit is one undo step.

### M10: Browser Extension and Localhost Bridge


`extension/` is a Manifest V3 Chrome package that captures a live page, including localhost, with its DOM context and hands it to an open Crackup tab after you review it. It does not duplicate the editor: the app receives the capture in `src/bridge.js` and commits it like any other edit.

**Install.** Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `extension/`. Open Crackup in a tab, open the page to capture, click the toolbar icon, pick a mode and press **Start Capture**. A review tab shows the image and metadata. **Send to Crackup** is the only step that sends anything.

**Modes.** Viewport, full page (scroll and stitch, up to 12,000 CSS px), element pick (hover and click), region (drag), delayed (1 to 10 s countdown), responsive (desktop, tablet and mobile) and sequential flow (capture up to 10 steps into a linked group). Responsive capture reopens the page in one popup window per preset, so it needs access to that site (asked for on demand) and reloads the page; state held only in memory is lost. A preset taller than your screen is captured at the tallest height that fits, and the real size is recorded. DevTools emulation needs the `debugger` permission, which this package does not request.

**Metadata.** Selector (`data-testid`, then unique id, then unique class, then a path), tag, role, ARIA label and state, test ids, box normalized to the captured image, computed colors, typography, spacing, radius and display, parent layout, viewport, device pixel ratio, theme and route. Form values are never read. Password, email, phone, number, search, card, token and other sensitive fields, text areas, selects and editable regions keep only their geometry and styles. URLs lose query, hash and credentials. Browsing history is never read. The screenshot is not redacted: what was on screen is in the image.

**Permissions.** `activeTab`, `scripting` and `storage` (settings only). Required host access is limited to `localhost` and `127.0.0.1`. Other sites use `activeTab` from the toolbar click, or optional host access requested on demand. The only content script runs on `localhost`, `127.0.0.1` and `crackup-studio.netlify.app`, and relays messages.

**Bridge.** The app announces a random per-session nonce to its own window. The relay content script keeps it and echoes it with each capture. The app ignores a message unless it came from its own window and origin with that nonce, then validates every field (whitelisted keys, bounded numbers, strings cleaned of `url(` and `javascript:`, raster images only), asks what to do if the route already has a screen, and commits through `commit(fn)` and `applyIntent`. A capture is one undo step. Any page on localhost that announces itself the same way would be offered as a target, so the review page names the tab it sends to.

**Data.** A capture creates a frame, its image and a screen (route, viewport, theme, platform `web`), and stores the context in `intent.extensionCaptures[frameId]`. Responsive and sequential captures also create a group; sequential captures link each frame to the next. For a known route you can **Send as new revision for review**: a pending entry goes into `intent.revisions` with a hidden image layer (see the M10 contract in `study/feature-expansion.md` for M7).

**Tests.**

```bash
npm test                                   # includes tests/extension.test.mjs
PORT=5205 npx playwright test tests/extension.spec.js --project=Chrome
```

The Playwright spec loads the unpacked extension in Chromium (`--headless=new`, Playwright's own Chromium, not branded Chrome) and captures a local fixture page. Chrome grants `activeTab` only on a real toolbar click, so the spec runs a copy of the package whose manifest also holds `<all_urls>`. The code is identical and a separate test checks the shipped manifest. Audit screenshots go to `test-results/m10-audit/`.

### Pad intent sync, freehand promotion and voice notes (M11)


**Pad sync.** A Mac and an iPad that both advertise the `intent` capability share `project.intent`. The pad sees the Mac's notes, references, links and rules, and can annotate in Studio. An older peer without the capability is simply never sent intent, and a pad without it offers no Annotate tool. The Mac owns history and storage: a pad edit is one ordinary Mac commit with its own undo entry, and the Mac's Undo removes it. The pad has its own **Undo note** and **Redo note** buttons that undo only that pad's note edits, as new edits.

**Modes.** The strip above the pad's tools switches between *Companion* (the minimal Quick Draw surface), *Mirrored* (Studio, one shared camera) and *Independent* (Studio, the pad keeps its own camera and does not move the Mac's).

**Promotion.** After you circle part of a screen, a pill offers *Make annotation*; after an arrow from a reference to a screen it offers *Link reference* (the reference link popover), and between two screens *Link screens* (a navigation link). The ink is always kept, and the pill only suggests: dismiss it or ignore it.

**Voice and handwriting.** In the annotation inspector, *Dictate text* uses the browser's speech recognition where it exists and *Record audio* attaches a bounded audio note (60 s, 500 KB, 20 per sketch). Where either is missing the Text field is the editable transcript. An annotation made from ink keeps the ink and the Text field is its transcription; nothing is recognised automatically.

See [the M11 contract](study/feature-expansion.md#milestone-11-contract).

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
