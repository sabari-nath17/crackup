# Mockup 4.6.3 · web reconstruction study

13 December 2026 · [Open the hosted editor](https://crackup-studio.netlify.app/) · [Verification](verification.md) · [Architecture and test plan](architecture.md) · [Machine-readable inventory](evidence/inventory.json)

## What matters most

The product connects three tasks in one document. A designer outlines an idea, turns parts into editable objects and tests navigation without exporting to a separate prototyping tool. The critical implementation decision is to keep ink, objects, frames and links separately addressable. A flattened illustration would make the last two tasks impossible.

The web version opens **Trail Finder** with three editable screens. Preview the first card, use the back button, visit the saved list from the heart, then return to Design. The sample illustrates the prototype model. Its search field and filters are wireframe objects. Their behavior is defined by the designer's links.

## Source ledger

A captured page establishes what the publisher said. Parsed files establish what was in this particular archive. Neither establishes native performance or universal availability. The last column of the workflow matrix describes our implementation and limitations.

| Question | Status and confidence | Evidence and limits |
|---|---|---|
| Site scope | Answered, high | [Product site](https://getmockup.app/) · REA `ev_f3cbeab2dd8541a04c4622471f60e36dde66fd138eb7627a1ec205b5d483dd38`. Advertises at least 45 frames, 12 tools, over 100 presets and over 5,000 symbols. |
| Guide coverage | Answered, high for documented workflows | [Notion guide](https://apprimestudio.notion.site/Mockup-User-Guide-e8233c2c50dd408f9f9e33037d0d6166) · REA `ev_ac92661c62995979e21fce7335a6bc04359942cb578629498bf9acf047de4b1d`. Public index plus separate browser reads of the 21 chapters below. |
| Version and device support | Answered for listing | [US App Store](https://apps.apple.com/us/app/mockup-ui-ux-design/id1527554407) lists iPhone, iPad and Mac with Apple Vision compatibility. It does not establish a separate spatial editor. The supplied archive reports 4.6.3 (228). |
| Exact frame picker | Partial | Metadata and [4.5 release](https://apprime.studio/2026/09/25/mockup-4-5-brings-iphone-duo-and-iphone-18-pro-to-your-canvas/) support Duo cover and inner displays and 18 Pro variants. The site picker image groups multiple models per size and includes widgets and icons. Model strings also describe the host, so they cannot establish a complete picker roster. Our [97 audited layouts](dimensions.md) distinguish device points, generic viewports and display modes. |
| Element kits and symbols | Answered for this archive only, high | Binary plist counts below supersede lower marketing thresholds for inventory. OS, variant and purchase availability remain untested. |
| Runtime internals | Unresolved | No installation or execution of the modified app. No proof of a native storage engine, recognition algorithm, billing state or brush implementation. |

REA launched temporary Chrome profiles, navigated to each public URL, waited 5.5 seconds, retained final URL and accessibility data, and closed both owned processes. [Public evidence](evidence/public.json) contains captures and projections. No network bodies were requested. The Notion connector could not read the publisher’s workspace. Public chapter content was available through Firecrawl.

### Shipped resources

The user-supplied archive has SHA-256 `c4ce7e34dbab6ae2ff6f9ed107a68aa79f815b7304269d040c744db14d28bc5b`. The filename advertises modification. Treat results as observations of that file only. No code or private drawing payloads from it are required by this app.

* REA archive inventory `ev_ce4286630a31102ac6573850c1fa5546be20602cbb208337bba3d1fc6e5f82d2` covers the central directory. The container reports 365 entries including directories. REA flagged 58,551 unaccounted bytes across four ranges starting at 47,587,952. Completeness is partial. This says nothing about the purpose of those bytes.
* A resource-only staging directory contained the main plist, symbol index and asset catalog. REA plist inspection `ev_25ca41f8f709cabc08d60cb051b78f4a7d29922b9b10da35bad6cec9b0cb9d33` shows registered extensions. REA catalog inspection `ev_6c5a9389c8684ebb161b1284b1377002357da3bb703208fe3206555677d00474` reports 841 rendition records. Only 35 were paged. Renditions do not equal templates.
* Reproduce the independent typed plist counts with `python3 study/inventory.py "/path/to/file.ipa"`. This reads selected ZIP members in memory. [Inventory](evidence/inventory.json) includes every observed control label, the demo keys and numeric totals. The raw archive and full local REA resource checkpoint stay outside the project.
* The four sample sketches contain rows, columns, groups, text styles, a start location, drawing data and a thumbnail. Their grid sizes are 5×2, 3×1, 1×1 and 3×1. The document extensions are .mckp and .mockup, with .mckpe for individual elements and .mckps for sets. No decoding of stroke data or cross-format guarantees are implied.

| Kit | Entries | Web handling |
|---|---:|---|
| Basics (ME0001) | 28 | General controls, dialogs, media and input |
| Web (ME0011) | 18 | Navigation, forms, headers, footers and cards |
| iOS 18 (ME0012) | 70 | Bars, rows, menus, authentication and date controls |
| iPadOS 18 (ME0013) | 13 | Tablet navigation, tab layouts and sheets |
| iOS 27 (ME0016) | 66 | Toolbar variants, controls, forms and sheets |
| iPadOS 27 (ME0017) | 11 | Large titles, sidebars, tabs and sheet |
| iPhone Duo (ME0018) | 7 | Status bar, toolbars and tabs |

These 213 records correspond to 213 original editable compositions in [sets.js](../src/sets.js). The [extended catalog](../src/catalog.js) adds 114 compositions. Another 48 [design kit adaptations](kits.md) bring the total to 375. These are independent control designs with similar functions. The symbol index holds 6,195 distinct **names**, not 6,195 glyph files. Our searchable catalog contains 5,579 Tabler outlines, 1,373 Tabler fills and 1,512 Phosphor symbols in five styles. The 14,512 total counts style variants. Families overlap.

## Workflow matrix

| Public chapter | Native intent | Web implementation and remaining gaps |
|---|---|---|
| [1 · Create your first sketch](https://apprimestudio.notion.site/Create-your-first-sketch-c823d5317c82826eb36e816400746669) | Start a sketch with a named frame. | Blank sketch or editable example. Add from + and rename via title. New documents can remain frameless. |
| [2 · Customize your canvas](https://apprimestudio.notion.site/Customize-your-canvas-7b03d5317c8283caad50011d59e21298) | Grid, layout guides, snapping, mask, fit and lock. | Dots, lines, spacing, background, rows, columns, margins, gutters, two snapping targets, fit and lock. Clipping uses the object center. Unconverted ink stays visible. |
| [3 · Add and manage frames](https://apprimestudio.notion.site/Add-and-manage-frames-d7f3d5317c82822eb8bf8171e709639a) | Expand by one row or column. Hide, clone content, swap or clear. | Use Canvas & input for expansion. Move or duplicate frames with their contents. Clear and delete are distinct. Edge pull, swapping and empty-frame cleanup prompts remain open. |
| [4 · Draw and erase](https://apprimestudio.notion.site/Draw-and-erase-e6c3d5317c828388a2910103b081ce7d) | Tool properties, stroke or partial erasure, ruler and hold recognition. | 12 pressure and tilt profiles, size, alpha, colors, whole and partial erasers with optional object removal, automatic or hold recognition. Line tool handles straight segments. Texture, ruler rotation and PencilKit brush parity remain open. |
| [5 · Add and edit text](https://apprimestudio.notion.site/Add-and-edit-text-75a3d5317c82830e8bff8169911632b8) | Text wraps, can receive handwriting and supports local styles. | Real textarea accepts system handwriting insertion when available. Formatting and reusable styles work at object level. No direct conversion of existing ink, missing-font reconciliation or linked style propagation. |
| [6 · Add and edit images](https://apprimestudio.notion.site/Add-and-edit-images-e8e3d5317c8283c4a3aa810c61ae3ada) | Place, adjust and reuse images. | Photo chooser, file drop, paste, opacity, size, corners and element saving. Raster files up to 20 MB. No Image Playground. |
| [7 · Add and style shapes](https://apprimestudio.notion.site/Add-and-style-shapes-cd03d5317c8282af9a3d01da91dcc791) | Shape styling includes multiple fills, strokes, shadows and glass. | Box, ellipse, arrow, line, solid, linear and radial colors, angle, stroke, dash, shadows, rotation and opacity. Image fills, angular gradients and native glass remain open. |
| [8 · Add and customize symbols](https://apprimestudio.notion.site/Add-and-customize-symbols-3773d5317c8282e19ca901ffc9e42fcc) | Search, render, style or replace a system symbol. | Local search with exact results first, two icon families, variant switching, stroke and size. No Apple glyphs, hierarchical SF rendering or variable symbol effects. |
| [9 · Use and manage library elements](https://apprimestudio.notion.site/Use-and-manage-library-elements-f903d5317c8282d9973f01637159a1b1) | Insert, drill into, save and share element sets. | Tap or drag, double-click to edit a child, group, ungroup and save locally. Seven mapped kits plus general components. Custom sets use one personal collection. Community publication and native set interchange remain open. |
| [10 · Select and edit objects](https://apprimestudio.notion.site/Select-and-edit-objects-63c3d5317c828282bae30151a1c8aa69) | Select, lock, transform, align, distribute and copy. | Selection tool, Shift, multi-select, marquee, polygon lasso, handles, clipboard, lock and alignment. Alignment uses the selection or frame bounds. No OS PencilKit clipboard. |
| [11 · Group objects and manage layers](https://apprimestudio.notion.site/Group-objects-and-manage-layers-3dc3d5317c8281cd9d53c74db1b8e0bd) | Group content. Original strokes render separately above objects. | Separate stroke layer, conversion and front/back actions. Single-depth groups. Arbitrarily nested group editing and one-step layer movements remain open. |
| [12 · Create and preview a prototype](https://apprimestudio.notion.site/Create-and-preview-a-prototype-54b3d5317c8282428d59814492a82fc7) | Mark a start, connect objects, choose movement, navigate back and reveal hits. | Prototype, drawn rectangular hotspots, destination chooser, Back, None, slide, fade, instant, preview, touch and hold to leave immersive view. Preview is app-level full canvas. |
| [13 · Export your sketch](https://apprimestudio.notion.site/Export-your-sketch-5fe3d5317c82830aa82881167f321b8f) | Export by area, format and quality. | PNG, multi-frame ZIP, raster PDF, selection bounds, viewport, sketch, per-frame and .crackup JSON. Region limit 64 MP. No grid in export or native editing interchange. |
| [14 · Collaborate with SharePlay](https://apprimestudio.notion.site/Collaborate-with-SharePlay-36b3d5317c8283ed8eff01d01cb0a703) | A host collaborates over FaceTime or Messages and participants can keep copies. | File handoff and optional asynchronous library sync. No live session or participant protocol. |
| [15 · Find and browse your work](https://apprimestudio.notion.site/Find-and-browse-your-work-cae3d5317c82825789450192cf116d34) | Search and browse recent or deleted sketches as grids or lists. | Recents, Browse, Trash, global search, grid/list, folder navigation. Sort criteria are fixed. |
| [16 · Organize projects and sketches](https://apprimestudio.notion.site/Organize-projects-and-sketches-b783d5317c82830d8be381e9d7c84eff) | Nested projects with moves, duplicates, trash and imports. | Folders, rename, move, duplicate, restore and .crackup import with fresh project IDs. No multi-item browser operations. |
| [17 · Back up and restore your work](https://apprimestudio.notion.site/Back-up-and-restore-your-work-d3f3d5317c8282f888f581ac1c769983) | Independent backups complement cloud sync. | IndexedDB with localStorage fallback. Export an editable copy for separate backup. Optional encrypted library sync can keep both conflicting copies. No scheduled version history. |
| [18 · Use touch and Apple Pencil gestures](https://apprimestudio.notion.site/Use-touch-and-Apple-Pencil-gestures-f893d5317c8283b0b2d301ef2a888fbc) | Touch defaults, Pencil gestures and configurable shortcuts. | Pen input, finger preference, touch exclusion, pinch, pan, two / three / four finger taps, hover when provided. Use the toolbar and Sketch menu in place of hardware-only actions. |
| [19 · Keyboard shortcuts](https://apprimestudio.notion.site/Keyboard-shortcuts-6323d5317c8282afa001019872bf41e5) | Desktop editing and insertion shortcuts. | Ctrl or Command with Z, Shift Z, X, C, V, D, G and E. Arrow keys, Space, Delete and direct tool letters. Browser-reserved shortcuts may take priority. |
| [20 · Widgets and shortcuts](https://apprimestudio.notion.site/Widgets-and-shortcuts-4073d5317c8281a0867eef5c7a108163) | Siri, Shortcuts, Control Center, Spotlight and widgets. | Web manifest and offline app shell on secure origins. Widget frame presets are design targets only. |
| [21 · Mockup Studio Membership](https://apprimestudio.notion.site/Mockup-Studio-Membership-9ab3d5317c8282e69f7801fea52f0501) | Unlimited free creation with paid libraries and features. | The independent web implementation has no purchase gate. The documented paid plan is studied below. |

## Product differences that affect planning

**Commercial boundary.** The [site pricing section](https://getmockup.app/#plans) lists US $0, $9.99 monthly, $29.99 yearly and $119.99 lifetime. The [membership chapter](https://apprimestudio.notion.site/Mockup-Studio-Membership-9ab3d5317c8282e69f7801fea52f0501?pvs=25) confirms an eligible annual seven-day trial. The website also shows a seven-day offer near monthly. Check the actual purchase screen for eligibility. The [US store](https://apps.apple.com/us/app/mockup-ui-ux-design/id1527554407) lists additional prices without unambiguous plan mappings. The documented premium features include expanded frames, element sets, symbol selection, prototyping, shape detection, PNG, clean PDFs and nested projects. The guide does not identify sync as a paid-only feature.

**Handoff.** Release 4.3 in the [version history](https://apps.apple.com/us/app/mockup-ui-ux-design/id1527554407) describes SwiftUI snippets for supported iOS 26 elements. A whole project compiler would be a different feature. We attach 37 examples to eligible elements. They are templates that do not automatically track later styling changes.

**Input and adaptation.** The [4.4 announcement](https://apprime.studio/2026/09/14/mockup-4-4-introduces-an-adaptive-design-experience-an-all-new-library-and-more/) describes a repositionable tool strip, adaptive workspace, left library, element naming and image generation. [4.1](https://apprime.studio/2026/01/12/mockup-introduces-new-liquid-glass-elements-expanded-style-options-object-alignment-and-more/) adds glass, shadows, gradients and alignment. [The prototype announcement](https://apprime.studio/2024/03/08/mockup-introduces-prototype-mask-in-frames/) distinguishes frame clipping from navigable connections. [Earlier arrangement notes](https://apprime.studio/2023/02/10/mockup-3-4-brings-in-arrangement-options-pasteboard-support-new-tv-template-and-more/) explain the separate drawing layer. The guide and resource set are more recent than many screenshots.

**Release decision.** Treat this build as a browser wireframing tool with offline documents and optional cloud storage. The native gaps of highest consequence are physical Pencil validation, real-time collaboration and interoperable sharing. Validate those before advertising equivalent hardware support, collaboration or file compatibility.
