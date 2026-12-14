# Crackup

[Open the live editor](https://crackup-studio.netlify.app/) · [Product study](study/README.md) · [Rendering and input](study/architecture.md) · [Template inventory](study/evidence/inventory.json) · [Expansion plan](study/expansion.md)

Follow an edit from the canvas to storage in the [interactive backend diagrams](study/backend.html) or [read the 12-page PDF](study/backend.pdf). Download the HTML file and open it locally to explore the diagrams.

Crackup is a browser-based wireframing and prototyping studio. It opens an editable three-screen hiking app called Trail Finder. All screenshots, projects and library controls are independent web designs. The supplied iOS archive is neither bundled nor needed at runtime.

## Use an iPad as the drawing pad for a Mac

1. Join the same Wi-Fi network on both devices. Open the sketch in Chrome on the Mac.
2. Click **Pair iPad** next to Layers, then **Create pairing code**. From Projects, click **Pair iPad** and choose a sketch. You can also [open the pairing panel directly](https://crackup-studio.netlify.app/pair).
3. Scan the QR code with the iPad camera, open the link in Safari and tap **Connect to Mac**. Alternatively, copy the link and open it on the iPad. The invitation works once and expires in three minutes. Keep it private. It shares the whole open sketch, including hidden layers, and permits editing.
4. Use the iPad toolbar to choose the pen, ink, color, width, eraser or pan tool. Tap **Finger on** to reserve drawing for the Pencil. Fingers can still pan or pinch. Undo and redo affect the Mac's sketch history. The Mac saves the sketch.
5. Tap **Library** for frames, elements and symbols, or **Layers** to arrange the Mac sketch. **Studio** opens the full editor for text, images, shapes, prototyping and export. Tap **Quick Draw** to return to the drawing toolbar without reconnecting.
6. Tap **Full screen** in the pad toolbar to hide Safari's bars. For a Home Screen app, open the pad, tap Share, then **Add to Home Screen**. It installs as Crackup Pad and opens full screen. In that app, click **Copy pairing link** on the Mac and paste it into the pad. The Mac's sketch menu also offers **Full screen**.
7. Let edits finish before closing either tab. Tap **Disconnect** on the iPad, click **Disconnect iPad** in the Mac's pairing panel, or close the sketch. Make a fresh code to reconnect.

If either device stops answering for 5 seconds, both show **Reconnecting…**. The session continues as soon as messages arrive again. It ends after 15 seconds of silence, 30 seconds if that device's own tab is in the background, or 2 minutes after the iPad reported that it is going to sleep. Waking the page or a network change restarts that period. A long pause between timers is not a wake-up. Without any message for 135 seconds the session ends regardless. A Wi-Fi drop that the browser reports as failed ends it at once.

If both devices change the sketch at the same time, nothing is lost. An eraser sweep is checked again when the pen lifts. Layers that moved out of its path or were locked meanwhile are kept. A layer moved under the path is erased where the path now crosses it. Ink that the other device already cut away no longer counts. Studio edits made while the Mac is typing, exporting or dragging show **Waiting for the Mac…**. Each then applies as its own undo step. If the Mac also changed or removed one of those layers, that layer keeps the Mac's version and the iPad says so. An edit that would push the sketch past 20,000 layers is refused with a message.

If one device runs an older copy of Crackup, pairing stops with **Update both devices: reload this page** and a **Reload this page** button. The current protocol is version 3, so builds from before this release are refused even if they called themselves version 2. A 14a3eaa iPad shows its own "different versions" advice. A v1 iPad shows the instruction as its sketch title. A v1 Mac only says that the iPad disconnected. Reload Crackup once on each device while online, then make a new code. The service worker loads the new release on that first reload (`OLD_DIST=… npm run test:update` checks this). The pad route never registers the worker, so it always loads from the network.

The public site is on Netlify's Free plan, which shows a "Powered by Netlify" badge in the bottom right corner. The clean fix is the project's badge setting: **Project configuration → General → Powered by Netlify badge**. It unlocks on a Personal or Pro plan, where the badge is off by default ([Netlify docs](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/)). Until then, the badge stays visible and usable. Only while a pen or touch stroke is in progress on the canvas or pad does it ignore input, so a resting palm cannot open it mid-stroke. **Full screen** leaves it out entirely. Touches that start within 12 px of the pad's left or right edge are ignored, while the Pencil draws edge to edge.

For link diagnostics, add `?paddiag` to the address on both devices, or set `localStorage['crackup.paddiag'] = '1'`. The counters stay in memory as `crackupPadStats` and never include content or the pairing link. They stop when the session ends.

Keep both tabs open and awake. Pairing needs internet and the direct WebRTC connection needs local network access. Guest networks with device isolation can block it. If pairing fails, allow local network access, use Chrome on the Mac, and make a new link. Two WebKit sessions on a single test computer timed out. No camera, microphone or screen sharing permission is required by the app. See [connection details](study/architecture.md#ipad-drawing-pad).

## Try it

1. Press **Preview** and tap the first trail card. Use the back arrow or heart to navigate. Tap empty space to reveal hotspots. Return to **Design** to edit the artwork.
2. Open **Projects** with the top-left arrow. Choose **New sketch** for a blank canvas or **New example sketch** for a fresh demo.
3. Use **+** to insert frames, editable elements and symbols. Double-click to drill into a group or use **Style → Ungroup**. In **Prototype**, connect objects or draw a hotspot, choose a destination and test it in Preview.
4. Select the pen, then tap it again to choose the ink profile, width and recognition behavior. On a phone, scroll the tool strip sideways and use the numbered frame navigator. Scroll to pan, or pinch or hold Ctrl/⌘ while scrolling to zoom. The project title opens **Canvas & input**.
5. For a resting palm, turn on **Ignore all touch on canvas** before drawing. This also disables touch pan and pinch, so use the zoom controls. With it off, pen input suppresses competing touches during a stroke and for 250 ms after lift. Try **Draw with Pencil in Select** to switch automatically between pen input and mouse selection.
6. Use **Export** to download editable `.crackup` files, raster PNGs or a multipage raster PDF. Multiple PNGs are zipped. Back up important sketches independently. Keep each editable backup within the import limits of 20,000 layers and 100 MiB. Split larger projects before relying on a file backup.

## Arrange a batch of screenshots

Select several files with **Insert image**, drop them onto the canvas or paste multiple image files. **Arrange images** shows the thumbnails in placement order. Pick a shared frame, columns, spacing and inset. Select a thumbnail and use the arrows to change its position. **Place** creates a separate frame and editable image layer for each file. Images retain their proportions. The grid moves clear of existing work if needed. A single undo removes the whole batch.

Open the sketch title and choose **Image thumbnails** to jump to a photo. Unlock the canvas to let the view move. Individual photos still insert immediately. The same workflow is available on a paired iPad in **Studio**.

## Describe a screen

1. Select a frame and open **Style**. The **Screen** section shows the frame's permanent code, such as `SCR-002`. Codes are assigned when a frame is created, pasted or duplicated and are never reused, even after you delete the frame.
2. Enter a screen name and route, then pick the platform, theme and breakpoint. Leave the name empty to use the frame name. The viewport and device come from the frame.
3. To mark a responsive version, choose the main screen in **Variant of**. A screen cannot be a variant of itself or of its own variants.
4. Add notes about intent, states or open questions. Each field you change is one undo step. Press Escape to discard the edit in a field. If a route can't be saved, the reason appears under the field.
5. Switch to **Prototype** to see each screen's code next to its frame label.

Screen details are saved with the sketch and included in the `.crackup` file. Undo never frees a code: a frame made after an undo gets a new one. Sketches made before screen codes existed open normally, and their frames get codes in reading order (top to bottom, then left to right) on the first edit, whatever the layer order. Screen details saved by a newer version of Crackup are kept as they are and shown read-only.

## Mark up a screen

1. Choose **Annotate** in the toolbar or press **N**. Drag over a frame to mark a region, or tap to drop a pin. A region over two frames goes to the one it covers most. Outside a frame nothing is created.
2. Pick one of the 12 actions in the bar beside the region (Change is preselected), type a one-line instruction and press Enter. Clicking away keeps it with the defaults. Escape discards a new annotation. Use Shift+Tab and the arrow keys to choose an action from the keyboard.
3. Select an annotation by its number or outline to open its inspector: action, multi-line text, strict or flexible, priority, status and affected properties. For **Preserve**, choose what is protected instead: scopes (visual, layout, logic and data, accessibility) and properties. **All** protects every scope and **All properties** every property. These are the defaults. Drag it to move it or drag a corner to resize it. Delete removes it. Each change is one undo step.
4. Preserve regions are green and hatched with a lock. Questions are orange and dashed. Annotations follow their frame when it moves, resizes or rotates. Frame labels stay on top of the badges. Outside Design with Select or Annotate, annotations never take a click, so Prototype hotspots under them still work. They show in Design and Prototype, never in Preview or exported images. Turn them off with **Sketch menu → Show annotations**.
5. **Sketch menu → Annotations** lists every annotation by screen, with search and filters for action, status, strictness and orphans. Click one, or press Enter on it, to jump to it and focus its inspector. Escape discards a new annotation from anywhere in the editor.
6. To turn a sketch into an annotation, lasso the ink over a frame and choose **Make annotation**. The ink stays in the artwork.
7. To update a screenshot, select the image or its frame and choose **Replace screenshot**. Layer IDs, annotations, links and any crop are kept. The screen remembers the shape its annotations were placed on. If a replacement drifts more than 5% from that shape, even over several small steps, the Screen section shows a warning. Dismissing it only hides it. A replacement back to the original shape clears it. A file that can't be decoded is refused and nothing changes. Crop an image from the **Crop** fields in Style. Remove crop restores the whole image. Selection, the eraser and lasso use only the visible part of a cropped image.

Duplicating a frame copies its annotations onto the copy with new codes, along with its screenshot shape and any alignment warning. Copying artwork alone does not. Deleting a frame keeps its annotations as orphans. Undo brings them back, or reattach each one to another screen from the Annotations panel. Annotation codes such as `ANN-007` are never reused. Annotations are saved with the sketch and in `.crackup` files. A paired iPad does not show or edit annotations yet, but its edits keep them intact. Undo and redo together keep at most 32 MB of replaced screenshots. Past that, the oldest steps are dropped and a message says so. Your latest change can always be undone and redone. A screenshot must be between 1:1000 and 1000:1. A replacement or dismissal that would make the sketch too large to save is refused.

## Use references

1. Select an image or a frame and choose **Mark as reference** in the floating actions or in **Style**. It gets a permanent code, such as `REF-001`, and a teal badge. Choose its kind, add a title, and add a source address: a full http or https address such as `https://example.com/page`. A frame used as a reference is not a screen. It keeps its screen code reserved, and **Stop using as reference** makes it a screen again.
2. To link it, drag the round handle beside the badge onto a screen or an annotation. You can also open **Link to…** in Style and pick a target from the searchable list, which shows codes.
3. A small popover opens next to the target. Toggle any of the 12 properties to adopt, in three groups: Structure and form, Visual styling and Behaviour. The sentence updates as you go, for example "Adopt layout, spacing and motion from REF-001. Preserve all other properties of SCR-001 Home." Press Enter or click elsewhere to keep it. Escape, from anywhere, cancels a new link, and so does Cancel. For a screen, choose **It and its variants** to apply the link to every screen marked as its variant, including variants of variants. Their inspectors show the link as inherited.
4. A target can have several references. When two references adopt the same property on one target, or on a screen and an annotation inside it, a warning chip shows in Style and in the References list. The annotation link is the more specific one.
5. Hover a reference, its connector or its row in **Sketch menu → References** to highlight everything it links to. Hover a screen's label or an annotation to highlight its references.
6. Use **Reference crop** in Style to make only part of a layer the reference. The artwork itself stays uncropped.
7. Press **F** with a screen selected, or with one in view, to focus on it. Focus shows the screen, its contents and every reference linked to it or to its annotations. Everything else is hidden until you press F or Escape again. While focused, editing and shortcuts only affect what you can see, and your earlier selection comes back when you leave.

If a sketch from an earlier version stored a source address that is no longer accepted, it still opens. The address is corrected when that's unambiguous, or removed and marked **Source removed**. Deleting a referenced layer keeps the reference as an orphan in the References list. Undo restores the layer. From the list you can also delete the orphan. Links follow their screens when they move, resize, rotate or get a new screenshot. Duplicating a screen copies its links. References, links and connectors never appear in exported images or Preview, and they save with the sketch and in `.crackup` files.

## Keep design decisions

1. Open **Sketch menu → Design memory**. The **Design direction** card shows the project's colours, type sizes, spacing, radius, elevation and motion, plus what to avoid.
2. Add a rule in the row below the card: choose a category, name it (for example `brand.primary`) and give it a value. **Applies to** sets the level: the project, a screen group, the selected screen or the selected annotation. Press Enter to add it. Escape clears a field.
3. Rules cascade from the most general to the most specific: project, group, screen, then annotation region. A screen's variants inherit from their base screen first. The most specific rule wins. Two rules on one level that disagree show a conflict chip, and **Overrides same-level rules** settles it. A screen in two groups whose rules disagree is a conflict too. Until you settle it, the group listed first wins.
4. Select a screen or an annotation to see its **Design rules**, with the level each one comes from. **Save as local decision** adds a rule just for it, and the arrow beside a local rule promotes it to the project.
5. Hover or focus a token to highlight every screen and annotation that uses it. Screens where a more specific rule overrides it are marked with a dashed orange outline.
6. Click a token or rule, or press Enter on it, to edit it. Focus moves to the rule, and **All rules** takes you back to the token you came from. Changing an approved rule's value keeps the earlier values as numbered versions. Proposed rules are listed but have no effect until approved, and neither do rules whose value was removed.
7. **New group from selected screens** creates a screen group. Rename groups in the panel. A screen's groups appear as toggles in its Screen section.
8. **Import tokens** reads a W3C Design Tokens JSON file or CSS custom properties. It understands colour, dimension and duration objects, aliases such as `{color.primary}`, and composite tokens. An alias takes its target's value when you import it, and keeps that value if you later edit the target. Tokens that can't be used are skipped and counted, and the rest are kept. A file over 5,000 tokens imports the first 5,000 and tells you how many it left out. **JSON** and **CSS** export one value per rule, the same one the project uses. If two project rules still disagree, the export says so in the file and in a message. If the sketch has text styles, the panel offers them as typography rules without adding anything until you choose to.

Rules and groups save with the sketch, in `.crackup` files and in cloud sync. Design intent is saved as schema v5, which covers everything on this page: notes, references, rules, masks, revisions and review results, guest comments, agent reports, components, extension captures and voice notes. Files from older versions, including sketches made before design intent existed, open and upgrade with nothing removed. If a sketch's design intent can't be fully kept (for example, it has used every rule code), it opens read-only with nothing removed. A copy of Crackup from before design intent can't open a sketch whose notes or rules mention `url(` or `javascript:`; it updates itself on the next release.

## Suggestions (preview)

Open **Sketch menu → Suggestions**. Crackup reads your screenshots and rules, without any AI, and proposes:

- **Colours** that dominate your screens, as proposed colour rules.
- **Corner radii and spacing** that recur in your drawing.
- **Contrast** below WCAG AA (4.5:1) between text and background rules, and between text layers and what they sit on.
- **Duplicates** among screens and references.
- **Drift**: screens whose colours stray from your approved palette.
- **Rule conflicts**, which open Design memory.

Nothing is added until you press **Accept**. You can edit a suggestion's key and value first, and Accept is one undo step. **Dismiss** hides a suggestion on this device, and **Show dismissed** brings them back. The analysis runs in a background worker on shrunken copies of your screenshots.

## Present for review (preview)

**Sketch menu → Present for review** shows your screens one at a time with their annotations, with no editing tools, so a client can step through them. A reviewer enters a name, then comments on an annotation, **Approves** it or asks for **Request changes**. As the owner you also get **Approval history**, a list of who decided what and when. Reviews save with the sketch, outside undo, and travel in `.crackup` files.

Opening Crackup with `?review` on the address (for example `http://localhost:5173/?review`) opens the current sketch the same way for a guest, with no editor at all. A guest can only add comments and decisions. This works on one device. Sharing a link with a client elsewhere needs a hosted backend, which Crackup does not have yet.

## Hand off to an AI agent (preview)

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

### Hide private areas and hand over a package

1. Choose the **Redact** tool (the crossed-eye button, or press **X**) and drag over a screen. The style bar picks **Solid** (the default) or **Mosaic** for new masks. A mosaic averages blocks of pixels and can be partly reversible for large text, so use it only where that is acceptable. A tap adds nothing. Masks show on the canvas as a labelled overlay (`RED-001`). Hide the overlay with **Hide overlay**, or in **Sketch menu → Redactions**. That panel also lists every mask, changes its style, jumps to it and deletes it.
2. Select a mask by its outline or badge to move it, or drag a corner handle to resize it. Every change is one undo step.
3. A mask belongs to its screen, so it follows the screen when you move, resize, rotate or duplicate it. Each mask remembers where the screenshot sat when it was drawn. If the screenshot is then moved, resized, rotated, cropped or replaced inside its screen (or the screen is resized), every export of that screen waits: **Sketch menu → Redactions** shows what changed, and you move the masks or press **Masks still cover it**. Editing a mask also confirms it.
4. In **Compile**, the **Handover package** section shows the files that will be included, with a checkbox for each, and a redaction check. The check lists every screen with masks and previews the baked image. **Download ZIP** builds `README.md`, `instructions.md`, `intent.json`, `design-tokens.json`, `acceptance-criteria.md`, `screens/SCR-001-original.png`, `screens/SCR-001-annotated.png`, `references/REF-001.png` and an empty `components/`. **Copy Markdown** copies the instructions and criteria. **PDF brief** writes the instructions and each annotated screen.
5. Every image that leaves the app has its masks baked in, at the screenshot's own resolution: the ZIP, the PDF brief, and the Export panel's PNG, ZIP and PDF. Solid is opaque black. Mosaic is a coarse block average. The ZIP and PDF brief work only when the panel says **Ready to hand over**. File names come from codes only, never from names or notes. The only way to get an unredacted file is the **Internal copy** checkbox. It is off for every export, applies to the `-original.png` files only, and is marked in the README. The `.crackup` project file always holds the full, unmasked screenshots, so keep it private. Ink and shapes drawn on a screen are not part of the handover images, only the screenshot and the annotation outlines. Revision screenshots in Implementation Review are shown without masks and are never exported, except inside the `.crackup` file.

### Connect an AI agent directly via MCP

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
## Review implementation (preview)

Check what an agent built against what you drew.

1. Open **Sketch menu → Implementation Review** and pick a screen.
2. **Add revision** (or drop a screenshot on the panel) to attach a screenshot of the built screen. Each one gets a code like `REV-001` and joins that screen's timeline. PNG, JPEG, WebP, GIF, BMP and AVIF up to about 9 MB are accepted. Anything else, including an SVG renamed to `.png`, is refused. Your annotations stay where you drew them.
3. Compare the design and the revision **side by side**, with a **split** slider or as an **overlay**, and scrub the timeline between revisions. Annotations and protected regions are drawn on the revision. Select one to zoom into its region.
4. Mark each annotation **Approve**, **Needs adjustment** or **Reopen**, with an optional note. The panel shows partial approval, such as "1 of 2 approved". Each result is saved as a review record that names the revision, and sets the annotation's status.
5. Tick the **Protected regions** list (one item per Preserve annotation, with a highlight on the revision) and the **Acceptance checklist** (the compiler's acceptance criteria, each marked with its code). Ticks save with the revision.
6. **Export unresolved only** compiles a revision request for open, reopened and needs-adjustment annotations, so only work that is still open goes back to the agent. Preserve regions travel with it.
7. On an approved annotation, **Promote to design memory** creates an approved rule.

Revisions and results save with the sketch and travel in `.crackup` files. Every step is one undo step. Revision screenshots are stored in the sketch file, so a file with many large revisions grows accordingly.

## Use interactive components

Open **Components** in the sketch menu. The Library has curated live components in eight categories (navigation, inputs, display, feedback, overlays, motion, commerce and layout), at least two each. Each one runs in a sandboxed frame with no network, no storage and no access to your sketch. Pick one and tap **Add to sketch**. If a screen is selected it is placed there, as a dashed purple card labelled with its code (`CMP-001`). Tap a card to open it.

- **Properties.** Only the meaningful levers for that component. A changed property is marked, shows what it was, and has a reset. The export carries only these changes. Choose **Edit for** to give one placement its own value. It keeps that value when you change the component, and follows the component for everything else.
- **States.** The full matrix of 30 states. Pick a state to see it live, write what it should do, change props in that state, and link references to it.
- **Motion.** Add transitions between states: trigger, duration, easing, what happens if it is interrupted, a keyboard trigger, reduced motion and which screen it goes to. The preview replays when you change anything, and a plain-English description is written for you.
- **Compile.** Choose the **Component specification** or **Motion specification** mode. You get a `components/CMP-001.spec.json` file for each component, with the changed properties, states, motion and rules, and the usual three files.

Components, their states and their motion save with the sketch, in `.crackup` files and in cloud sync, and each edit is one undo step.

## Find a layer

In the editor, tap the stacked sheets beside the sketch title. Search by name, text, icon or object type. Tap an eye to hide or show one layer, or tap a row for the full name and Style controls. Reopening Layers scrolls to the selected object. The adjacent **Pair iPad** button opens pairing in Design and Prototype.

Drag the six dots at the left of a row, tap its up or down arrow, or focus the row and press **Option/Alt + ↑ or ↓**. The top row draws in front. Search narrows the destinations to matching rows. Locked items must be unlocked to move. Device backgrounds stay behind the artwork and can be reordered among themselves. Undo and Redo keep Layers open.

The [layer test report](study/layers.md) documents the development fixtures and the edge cases.

## Draw on a phone or tablet

Choose Pen, Pencil or Marker, then drag one finger. Two fingers move the canvas or pinch to zoom. With Select, drag empty space with one finger to pan, or drag an object to move it. Choose Pan to navigate from anywhere, including over artwork. If an older device preference blocks touch, tap **Enable touch** or **Enable finger drawing** on the canvas. Tap the active pen again to change this setting. Touch preferences follow the device when you open a synced project.

## Erase and edit

Select **Eraser** and drag a Pencil, mouse or finger across a mark. The default removes the entire stroke or drawn shape, including recognized shapes. Tap the size label or tap the tool again to change the width. Turn on **Partial eraser** to cut through only part of a stroke. Two fingers move the canvas unless strict touch exclusion is enabled.

**Include objects** also affects unlocked template parts, converted ink, text, icons and images under the eraser. A sweep can affect several overlapping layers. Text, icons and images use rectangular bounds. Frames, locked layers and prototype hotspots are protected. One Undo restores the whole gesture.

After **Lasso**, drag the selection with a Pencil to move it. With automatic Pencil drawing enabled, drawing outside the selection starts a new stroke. In **Prototype**, choose **Draw hotspot** and drag inside a frame, then select a destination. Hotspots stay invisible in the artwork.

## Find and insert components

Press **/** or **⌘/Ctrl + K** to open Elements with the search field focused. Try `wallet whop`, `meta slider`, `vercel prompt` or `shadcn pricing`. Press Enter to place the first match. On a touch screen, use **+ → Elements**, choose one of the four kit filters and tap a card. Select **Style → Ungroup** to edit the parts. Style includes a reference link on kit designs.

The [48 kit designs](study/kits.md) bring the total to 375 editable elements. They are wireframes. Prototype links supply interactivity. The [97 frame presets](study/dimensions.md) show logical points or pixels. Search Frames by model generation or dimensions such as `951x669`. Rotate before inserting.

## Check a Pencil

Open the sketch title, then **Canvas & input → Test Pencil input**. Try a light stroke, a hard stroke and the side of the nib. The scratchpad shows the last reading and never adds marks to the sketch. Sensor support varies by device and browser. A zero roll reading can mean the browser omitted it. Keep **Palm rejection** enabled to filter elongated or expanding contacts, pen proximity and recent lift. If a “Touch filtered” message appears while using your finger, open the sketch menu, choose **Canvas & input**, then turn off **Palm rejection** to check whether the browser is misreporting contact size. Use **Ignore all touch on canvas** for a stricter mode.

## Use two devices

The app saves locally by default. The public URL opens a separate workspace for each browser. To sync drawings, folders and trash, open **Projects → Cloud sync → Create cloud library**. Store the 43-character key privately. On the second device open the same site, paste the key into **Cloud sync**, and select **Connect and merge**. Local projects join the library. The untouched initial sample is skipped on a fresh browser.

The key grants read, edit and removal access. There is no email account, key recovery or read-only sharing. The browser saves the key with the local workspace. Disconnect before giving anyone access to that browser, and remember that disconnecting leaves local drawings intact. Do not put keys in tickets, screenshots, URLs or Git. Clearing site data removes the local copy and key.

Changes upload after an idle period. Reopen Projects or choose **Sync now** to check for remote updates. After working offline, reconnect and confirm **Up to date** before leaving the device. If two copies diverge, **Keep both versions** preserves the remote project and adds the local version with a new ID. Resolve differences manually. **Remove cloud data** clears the remote snapshot after confirmation. It leaves device copies intact.

Each encrypted snapshot can hold up to **4,000,000 bytes after compression**, with a 100 MiB uncompressed ceiling. Image-heavy libraries may exceed that limit. Local editing and file export still work. Personal element sets and device preferences stay local. The backend stores a current snapshot without revision history or live collaboration.

## Develop and verify

Use a recent supported Node.js with npm. Development and static preview support all local tools. The storage endpoint runs on Netlify Functions. For local backend work use `netlify dev` with a development site and test data.

```sh
npm ci
npm run dev
npm run build
npm run preview -- --host 0.0.0.0 --port 4173 --strictPort
```

Use HTTPS for iPad testing. A plain LAN address may lack Web Crypto, service workers or additional input samples. To work offline, first open the production site while online and let the application cache finish. The hosted and localhost origins have separate storage. Use file export and import to transfer existing local projects.

```sh
npm test
npm run typecheck
npx playwright install webkit
npm run test:browser
# With a production preview running on port 4173
npm run test:offline
npm run test:stress
ENGINE=webkit npm run test:stress
node tests/eraser-stress.mjs
npm run test:zoom
npm run test:soak
ENGINE=chromium npm run test:zoom
ENGINE=chromium npm run test:soak
CLOUD_STRESS=1 npx playwright test tests/cloud.spec.js
```

For a manual stress test, [download Solar network](study/examples/solar-network.crackup) and use **Projects → Import sketch**. Its 120 linked screens contain 19,200 editable layers. Each automated stress run starts with an isolated browser profile, generates this layout, adds 800 strokes, checks navigation and history, and verifies the project after autosave, reload, download and reimport. Set `STRESS_URL` to change the target origin. The test uses local storage on that origin and leaves cloud sync off. See the [performance results](study/verification.md#large-project-stress-test).

Browser tests use installed Google Chrome and Playwright WebKit. Set `PORT` to run them beside another checkout's dev server. Every spec inherits that base URL. `reuseExistingServer` accepts whatever already listens on the port, so check that it serves this checkout. Set `STRESS_URL` only to test a deployment, which skips development fixtures. `PAD_ERASE_SECONDS` shortens the paired erase stress test. The default cloud test runs the real function handler against a temporary in-memory store. For an end-to-end test against a deployed site, set `CLOUD_TEST_URL` to its HTTPS origin and run `npx playwright test tests/cloud.spec.js`. It creates a random test library and removes its contents on success.

**Before the next production deploy.** The component sandbox (`/sandbox/*`) has its own headers in `netlify.toml`. Netlify applies every matching rule, so check a draft deploy with `curl -I <draft>/sandbox/runtime.html`: the sandbox needs exactly its own `Content-Security-Policy` and `X-Frame-Options: SAMEORIGIN`. If the site-wide values are joined in as well, the live component previews stay blank (they fail closed). Every other path must still send `X-Frame-Options: DENY` and the site-wide policy.

## Release workflow

Commit each major change separately after checking the relevant tests. Push the reviewed branch to GitHub. Production deploys are explicit. A push alone does not release changes. From a checkout linked to the correct Netlify project, run `npm run build`, then `netlify deploy --no-build` for a draft. Verify it before running `netlify deploy --prod --no-build` with the same output. The site uses the function and headers in [netlify.toml](netlify.toml). No storage credentials belong in the browser bundle.

See [verification and known limits](study/verification.md) before claiming Apple hardware or native file parity.

## M10: Browser Extension and Localhost Bridge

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
## Pad intent sync, freehand promotion and voice notes (M11)

**Pad sync.** A Mac and an iPad that both advertise the `intent` capability share `project.intent`. The pad sees the Mac's notes, references, links and rules, and can annotate in Studio. An older peer without the capability is simply never sent intent, and a pad without it offers no Annotate tool. The Mac owns history and storage: a pad edit is one ordinary Mac commit with its own undo entry, and the Mac's Undo removes it. The pad has its own **Undo note** and **Redo note** buttons that undo only that pad's note edits, as new edits.

**Modes.** The strip above the pad's tools switches between *Companion* (the minimal Quick Draw surface), *Mirrored* (Studio, one shared camera) and *Independent* (Studio, the pad keeps its own camera and does not move the Mac's).

**Promotion.** After you circle part of a screen, a pill offers *Make annotation*; after an arrow from a reference to a screen it offers *Link reference* (the reference link popover), and between two screens *Link screens* (a navigation link). The ink is always kept, and the pill only suggests: dismiss it or ignore it.

**Voice and handwriting.** In the annotation inspector, *Dictate text* uses the browser's speech recognition where it exists and *Record audio* attaches a bounded audio note (60 s, 500 KB, 20 per sketch). Where either is missing the Text field is the editable transcript. An annotation made from ink keeps the ink and the Text field is its transcription; nothing is recognised automatically.

See [the M11 contract](study/feature-expansion.md#milestone-11-contract).
