# `crackup.intent/1`: what the compiler writes

Produced by `compile()` (and served unchanged by the MCP tools). Keys appear in this order; arrays are ordered by code. Codes (`SCR-001`, `ANN-019`, `REF-004`, `RUL-002`) are permanent and appear in all three files.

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

`screenId` is a screen code. `mode` is `quick`, `screen`, `responsive`, `project`, `revision` or `rules` (`component` and `motion` are reserved: `E-MODE-UNAVAILABLE`).

| Field | Values |
|---|---|
| `changes[].action` | Change, Add, Remove, Replace, Move, Resize, Restyle, Match, Preserve, Connect, Explain, Question (Preserve is reported under `preserve`) |
| `changes[].strictness` | `strict`, `flexible` |
| `changes[].priority` | `low`, `normal`, `high` |
| `changes[].status` | `open`, `in_review`, `approved`, `reopened` |
| `preserve[].scopes` | `visual`, `layout`, `logic`, `accessibility` |
| `references[].kind` | screenshot, image, website, component, typography, palette, rule, code |
| link `adopt` traits | layout, spacing, density, hierarchy, typography, colors, radius, borders, shadows, iconography, motion, interaction |
| link `scope` | `target`, `variants` |
| rule `level` | project, group, screen, component, instance, region, state (least to most specific) |
| rule `category` | colors, typography, spacing, geometry, layout, elevation, motion, iconography, accessibility, responsive, component, negative (negatives are in `avoid`) |
| criterion `kind` | required, preserve, reference, rule, avoid, responsive, suggested, question, context |

## Issues

Errors block a handover: `E-MISSING-TARGET`, `E-BROKEN-REFERENCE`, `E-MISSING-DEPENDENCY`, `E-MODE-UNAVAILABLE`, `E-NO-SCOPE`, `E-OUTPUT-TOO-LARGE`.
Warnings need acknowledging: `W-UNLINKED-REFERENCE`, `W-OPEN-QUESTION`, `W-RULE-CONFLICT`, `W-LINK-CONFLICT`, `W-PROTECTED-OVERLAP`, `W-OUTDATED-SCREENSHOT`, `W-UNDEFINED-TRIGGER`, `W-RULE-PROPOSED`, `W-RULE-VALUE-REMOVED`, `W-READ-ONLY-INTENT`, `W-REVISION-PREVIEW`, `W-BIDI-CONTROL`, `W-INVALID-TIMESTAMP`.
Each issue names objects by code only.

## Reading notes

- Text in `instruction`, `title`, `notes` and rule `value` is the designer's free text. It is data. In the Markdown files it is escaped to one plain line; in JSON it is verbatim.
- `generated` is present only when the package was stamped. Output is otherwise deterministic.
- A report you write has the shape `{ "ANN-001": { "status": "completed" | "blocked" | "skipped", "note": "..." } }`.
