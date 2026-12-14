---
name: crackup-visual-direction
description: Interpret Crackup visual direction packages - structured screen annotations, references, design rules, and protected regions for precise UI implementation
---

# Crackup Visual Direction Skill

Use this skill when you receive a Crackup handover package (`.crackup` file, ZIP export, or via MCP connection) containing visual direction for UI implementation. This skill teaches you to interpret structured design intent accurately.

## When to Use This Skill

- You receive `intent.json`, `instructions.md`, or `acceptance-criteria.md` from a Crackup export
- You connect to a Crackup project via MCP
- You're implementing changes described with annotation codes (`ANN-001`, `SCR-003`, etc.)
- You need to apply visual references while preserving specific properties
- You must respect protected regions and existing functionality

## Core Principles

1. **Codes are canonical.** Every screen (`SCR-###`), annotation (`ANN-###`), reference (`REF-###`), and rule (`RUL-###`) has a permanent code. Use these codes in all status reports and when asking clarifying questions.

2. **Normalized regions are relative.** Region coordinates `[x, y, w, h]` are in the range `0.0` to `1.0` relative to the parent screen's bounding box. A pin annotation has `w = h = 0`. Pixel coordinates are provided for convenience but always defer to normalized coordinates for precision.

3. **Strictness matters.** `strict: true` annotations are hard requirements that must be verified in acceptance criteria. `strict: false` annotations are flexible suggestions where you can apply your judgment while honoring the intent.

4. **Preserve overrides all.** `Preserve` annotations with protected scopes (`visual`, `layout`, `logic`, `accessibility`) and properties are non-negotiable constraints. Never modify anything in a protected region unless explicitly overridden by a more specific annotation.

5. **Adopt only what's listed.** When a reference maps to a target with an `adopt` list, apply ONLY those specific traits (e.g., `spacing`, `motion`, `typography`). Preserve all other properties of the target. An empty `adopt` list means the reference is context only.

6. **Rules cascade.** Design rules inherit from `project → group → screen → component → instance → region → state`. The most specific rule wins. `overrides: true` explicitly supersedes inherited rules. Respect the precedence hierarchy.

7. **Negatives are "avoid" rules.** Rules with `category: "negative"` describe anti-patterns to avoid (e.g., "No heavy drop shadows"). These never conflict and accumulate across scopes.

8. **Motion fields are specifications.** When an annotation or component includes motion properties (duration, easing, trigger, reduced-motion fallback), implement them as specified. Default to `prefers-reduced-motion` support.

9. **Stop on ambiguity.** If two annotations conflict, a reference is missing, or intent is unclear, pause and report the specific issue with annotation codes. Never guess or proceed with uncertain assumptions.

10. **Self-check against criteria.** Before reporting completion, verify your changes against every acceptance criterion in `acceptance-criteria.md`. Each criterion lists its source code (`ANN-###`, `RUL-###`, etc.).

## Reading Intent Files

### intent.json Structure

See [`references/intent-schema.md`](references/intent-schema.md) for the complete schema (`crackup.intent/1`).

Key sections:
- **targets**: Screens in scope with metadata (route, platform, viewport, theme, breakpoint)
- **changes**: Semantic annotations with action, region, strictness, affected properties, and references
- **references**: Visual/code references with selective property adoption per link
- **designRules**: Project-wide and scoped approved design decisions
- **preserve**: Explicit protection constraints with scopes and properties
- **acceptanceCriteria**: Generated checklist derived from strict annotations and rules
- **issues**: Blocking errors and acknowledged warnings

### Annotation Actions

| Action | Intent | Implementation Guidance |
|--------|--------|------------------------|
| `Change` | Modify an existing element | Update properties while maintaining identity and structure |
| `Add` | Introduce a new element | Insert without disrupting existing layout or logic |
| `Remove` | Delete a selected element | Clean up references and restore surrounding layout |
| `Replace` | Substitute with another design | Swap completely, applying traits from references if linked |
| `Move` | Relocate an element | Reposition while maintaining relationships and responsive behavior |
| `Resize` | Adjust dimensions or proportions | Scale or reflow, respecting minimum/maximum constraints |
| `Restyle` | Alter visual properties only | Change appearance without affecting layout or logic |
| `Match` | Inherit specific traits from a reference | Apply adopted traits precisely as specified in the reference link |
| `Preserve` | Explicitly forbid changes | Do not modify; protected scopes and properties are listed |
| `Connect` | Define navigation or behavior | Implement interaction (click, hover, focus) with specified destination or effect |
| `Explain` | Provide domain or data context | Use as background information; not a code change |
| `Question` | Open design decision flagged | Requires clarification before implementation; ask for guidance |

### Reference Property Mapping

When a reference links to a target with `adopt` traits:

**Structure and form:**
- `layout`: Flexbox/grid direction, alignment, wrapping
- `spacing`: Padding, margin, gaps
- `density`: Compact vs. comfortable spacing scale
- `hierarchy`: Visual weight, grouping, nesting

**Visual styling:**
- `typography`: Font family, size, weight, line height
- `colors`: Background, foreground, border colors
- `radius`: Border radius values
- `borders`: Border width, style
- `shadows`: Box shadow, elevation
- `iconography`: Icon set, size, style

**Behavior:**
- `motion`: Transitions, animations, timing
- `interaction`: Hover, focus, active states

**Example:**
```json
{
  "code": "REF-004",
  "kind": "component",
  "title": "ProductCard",
  "links": [{
    "target": "ANN-012",
    "adopt": ["spacing", "motion", "shadows"],
    "sentence": "Adopt spacing, motion and shadows from REF-004. Preserve all other properties of ANN-012."
  }]
}
```

Implement: Apply only the spacing, motion, and shadow properties from REF-004 to the annotation target. Keep existing colors, typography, borders, and all other properties unchanged.

### Protected Regions

`Preserve` annotations define what must not change:

**Scopes:**
- `visual`: Appearance, colors, typography, visual styling
- `layout`: Structure, positioning, responsive behavior
- `logic`: Business logic, data handling, API contracts
- `accessibility`: ARIA attributes, keyboard navigation, focus management

**Properties:**
An empty `protectedProperties` array means ALL properties in the specified scopes are protected. A populated list protects only those specific properties (e.g., `["click handler", "data source"]`).

**Overlaps:**
When a `Change` annotation overlaps a `Preserve` region, check for `W-PROTECTED-OVERLAP` warnings. The more specific annotation (smaller region or higher priority) takes precedence, but verify intent before proceeding.

## Working with MCP

When connected via MCP to a Crackup project:

1. **Start with context:** Call `get_project_context` to understand scope and routes
2. **List screens:** Use `list_screens` to see available screens and their codes
3. **Fetch specific data:** Call `get_screen`, `get_annotations`, `get_references`, `get_design_rules`, and `get_protected_regions` as needed
4. **Get pending work:** Use `get_pending_changes` to focus on `open` or `reopened` annotations only
5. **Report progress:** Call `report_implementation` with structured status keyed by annotation code
6. **Submit artifacts:** Use `submit_review_artifact` to upload updated screenshots for visual review

**Security:** Every MCP call requires a per-project token (via environment variable or parameter). Never attempt to modify the project file directly - writes go only to staging files.

## Implementation Workflow

### 1. Ingest and Validate

- Read `intent.json` or fetch via MCP
- Check `issues` array for blocking errors (`E-MISSING-TARGET`, `E-BROKEN-REFERENCE`, `E-MISSING-DEPENDENCY`)
- Note warnings (`W-OPEN-QUESTION`, `W-RULE-CONFLICT`, `W-PROTECTED-OVERLAP`)
- Confirm `ready: true` or list acknowledged warnings

### 2. Plan Changes

- Group annotations by screen and dependency order
- Identify references and fetch assets
- Resolve design rules and check for conflicts
- Map protected regions to avoid

### 3. Implement

- Process annotations in priority order (high → normal → low)
- For each annotation:
  - Locate the target using code, route, and normalized region
  - Apply the specified action
  - Adopt traits from references as listed
  - Respect protected regions
  - Apply effective design rules
  - Implement motion specifications
- Preserve all functionality in `Preserve` regions
- Handle `Question` annotations by flagging and requesting clarification

### 4. Verify

- Self-check each change against acceptance criteria
- Verify no unintended changes in protected regions
- Test responsive behavior for variant screens
- Validate motion with reduced-motion fallback
- Check accessibility (ARIA, keyboard navigation)

### 5. Report

- Call `report_implementation` with status per annotation code:
  - `completed`: Successfully implemented
  - `blocked`: Missing dependency or unclear intent (explain why)
  - `skipped`: Intentionally deferred (explain why)
- Submit updated screenshots via `submit_review_artifact` for visual comparison
- Include notes on trade-offs or interpretations made

## Status Reporting Format

When reporting implementation status:

```json
{
  "ANN-001": {
    "status": "completed",
    "note": "Increased heading size to 32px and weight to 700"
  },
  "ANN-002": {
    "status": "completed",
    "note": "Navigation preserved - no layout or logic changes"
  },
  "ANN-003": {
    "status": "blocked",
    "note": "Question annotation requires decision: should collapse on tablet?"
  },
  "ANN-004": {
    "status": "completed",
    "note": "Added onClick handler navigating to SCR-003 /detail"
  }
}
```

## Edge Cases and Guidance

**Conflicting references:** If two references adopt the same trait for one target, check for `W-LINK-CONFLICT` in issues. The first reference in document order typically wins, but verify intent.

**Variant screens:** When `scope: "variants"` applies a reference to responsive variants, implement consistently across all breakpoints unless a variant has a local override.

**Missing assets:** If `E-BROKEN-REFERENCE` appears, the reference image or component is unavailable. Report blocked and request the asset.

**Outdated screenshots:** `W-OUTDATED-SCREENSHOT` with alignment drift >5% suggests the screen may have changed. Verify region coordinates still map correctly.

**Rule conflicts:** `W-RULE-CONFLICT` indicates competing rules at the same scope level. Apply the rule marked `overrides: true`, or the first in document order if none override.

**Component specs:** Call `get_component_spec` for detailed component metadata (props, states, dependencies). Until Milestone 9, this returns "not available."

**Redacted screens:** Redaction masks are baked into exported images. Blurred or masked regions indicate sensitive data removed from visual reference.

## Related Skills

- **General UI taste skills:** This skill provides project-specific decisions; taste skills supply aesthetic craft and best practices. Use both together.
- **Accessibility skills:** Augment `accessibility` scope protections with WCAG compliance checks.
- **Framework-specific skills:** Apply Crackup intent within your target framework's idioms (React, Vue, SwiftUI, etc.).

## References

- [Intent JSON Schema](references/intent-schema.md)
- [Annotation Actions Reference](references/annotation-actions.md)
- [Design Rules Reference](references/design-rules.md)
- [MCP Tools Reference](references/mcp-tools.md)

## Questions?

When you encounter ambiguity:
1. Check `issues` for warnings you may have missed
2. Review `acceptance-criteria.md` for related requirements
3. Report the specific annotation code and ask for clarification
4. Never proceed with an uncertain interpretation

---

**Version:** 1.0  
**Schema:** `crackup.intent/1`  
**License:** MIT
