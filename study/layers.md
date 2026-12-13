# Layers and tablet controls

## What broke

| Severity | Field | Reproduction | Result before the fix | Fix |
| --- | --- | --- | --- | --- |
| Broken | Pairing button | 820 and 1,024 px wide | A media rule hid it at every width through 1,110 px. | Removed the hiding rule. The tablet control sits next to the sketch title and Layers in `src/ui.jsx:91`. |
| Broken | Layers button | 320 and 390 px portrait, Prototype mode | Its center was outside the visible part of the horizontally scrolling drawing tools. The Prototype toolbar did not have this button. | Moved it to the header in both modes in `src/ui.jsx:84`. The title can shrink in `src/style.css:146`. |
| Broken | Empty sketch | Zero objects | The panel looked like a failed load. | An empty message explains how to add a layer. No matches has a separate Clear search action in `src/panels.jsx:594`. |
| Broken | Layer label | Three spaces | The row had an icon and no readable name. | Trim names, fall back to content or type, and identify empty text as Untitled text in `src/panels.jsx:564`. |
| Fragile | Long identifier | `bartholomew.fitzgerald@northwind-industries-holdings.example.com` | The ellipsis hid the ending with no way to reveal it in the list. | Show the full name on hover and in a wrapping caption after tapping in `src/panels.jsx:1173`. |
| Fragile | Hidden layer | Arabic text with hidden set | The label appeared but the artwork was missing, with no visible explanation in the list. | An eye button indicates visibility and toggles it independently of selection in `src/panels.jsx:634`. |

## Decisions

Keep a fixed row height for reliable keyboard scrolling across large documents. Preserve full strings in the data and put long, wrapping text in Style. Keep the existing UI SDK controls and Lucide icons. This project has no shadcn configuration or Tailwind setup. The empty state and native scroll region use the existing component and styling conventions.

## What held up

The original list already rendered only the nearby rows. The revised list keeps that behavior and reveals the selected item when reopened. The keyboard check jumps from the first row to the last at the 20,000-layer import limit. One-letter names, Vietnamese accents, emoji sequences, CJK and Arabic labels remained readable. The editor supports a light theme. Physical iPad interaction and actual Safari tab chrome remain unverified.

## Data coverage

| Rendered value | Source | Type | Limit | Optional |
| --- | --- | --- | --- | --- |
| Sketch title | project.name | string | No field limit found | No |
| Layer name, caption and tooltip | item.name, text, icon, type | string | No field limit found | All except type |
| Type icon | item.type | enum | Nine supported project types | No |
| Row key | item.id | identifier | Safe integer or 1–128 allowed characters, unique on import | No |
| Lock and eye | item.locked, item.hidden | flags | Defaults to off | Yes |
| Selection | editor.selectedIds | set | Bounded by current selection | Yes |
| Rows and match count | project.items, search | array, integer | Import limit of 20,000 items and 100 MiB per file | Zero is valid |
| Search, clear action, button labels and status | query, pairing phase, action and layer name | string | No search length limit found | Empty query shows the full list |

See `src/io.js:281` and `src/io.js:331`. The test data uses the same editor project boundary as the sample. Run `npm run dev` and open [the development fixture](http://localhost:5173/?layers-test=worst). The bottom control switches between Demo data, Worst case, Empty, One, 1,000 rows and 20,000 rows. The URL preserves the choice. This route bypasses the project library and is excluded from production.

## Reordering and installed builds, 14 December

The grip beside each layer accepts a mouse, finger or stylus. Its scroll container keeps pointer capture while virtualized rows mount and unmount. The drop line indicates which edge will receive the layer. A drop commits once, and a cancelled gesture leaves the order intact. The chevrons and Option/Alt + arrow keys run the same move. Each row addresses one object, even within a group. Locked layers cannot be dragged. A filtered move places the object next to the destination without changing the relative order of the other objects.

The list shows the frontmost artwork first, then device backgrounds. The renderer keeps only consecutive topmost strokes on the fast ink surface. A stroke below a shape draws with the other objects, in the saved order. Preview, artwork export, project thumbnails and the paired drawing pad share this renderer. The stress test moves a stroke between the two rendering surfaces and checks Undo.

The editor and Projects now show **Pair iPad** in text. The hosted [direct link](https://crackup-studio.netlify.app/pair) bypasses old cached home pages and opens the host panel or asks for a sketch. No invitation is issued until the user chooses **Create pairing code**. The service worker activates after it finishes caching the new build, leaves the current drawing open, and uses the network for subsequent online launches. The local preview serves the pairing handler with a temporary in-memory mailbox.
