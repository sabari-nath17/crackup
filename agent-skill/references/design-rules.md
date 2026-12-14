# Design Rules Reference

Design rules encode persistent design decisions that cascade through the project hierarchy, eliminating drift and ensuring consistency across implementations.

## Rule Hierarchy and Precedence

Rules inherit from general to specific:

```
Project
  ↓
Screen Group
  ↓
Screen
  ↓
Component
  ↓
Instance
  ↓
Region (annotation)
  ↓
State
```

**Precedence:** The most specific rule wins. A `region` rule overrides a `screen` rule, which overrides a `project` rule.

**Explicit overrides:** A rule with `overrides: true` explicitly supersedes inherited rules at the same level.

## Rule Categories

### colors

Color tokens and semantic color decisions.

**Key examples:**
- `brand.primary`: `#3b82f6`
- `brand.secondary`: `#8b5cf6`
- `surface.base`: `#ffffff`
- `text.primary`: `#1f2937`
- `text.secondary`: `#6b7280`
- `semantic.success`: `#10b981`
- `semantic.error`: `#ef4444`

**Value formats:**
- Hex: `#3b82f6`
- RGB: `rgb(59, 130, 246)`
- RGBA: `rgba(59, 130, 246, 0.9)`
- HSL: `hsl(217, 91%, 60%)`
- CSS variable: `var(--color-primary)`
- Design token object: `{"colorSpace": "sRGB", "hex": "#3b82f6"}`

**Usage:**
```json
{
  "code": "RUL-001",
  "category": "colors",
  "key": "brand.primary",
  "value": "#3b82f6",
  "level": "project",
  "target": ""
}
```

Apply this color to all primary actions, links, and accents unless a more specific rule overrides it.

---

### typography

Font families, sizes, weights, and line heights.

**Key examples:**
- `font.family.sans`: `"Inter", system-ui, sans-serif`
- `font.family.mono`: `"Fira Code", monospace`
- `font.size.base`: `16px`
- `font.size.heading.large`: `32px`
- `font.weight.normal`: `400`
- `font.weight.bold`: `700`
- `line-height.tight`: `1.25`
- `line-height.normal`: `1.5`

**Value formats:**
- Font family: `"Inter", system-ui, sans-serif`
- Size: `16px`, `1rem`, `clamp(14px, 2vw, 18px)`
- Weight: `400`, `700`, `bold`
- Line height: `1.5`, `24px`

**Usage:**
```json
{
  "code": "RUL-012",
  "category": "typography",
  "key": "heading.large.size",
  "value": "32px",
  "level": "project",
  "target": ""
}
```

Apply 32px font-size to all large headings project-wide.

---

### spacing

Padding, margin, gap, and layout spacing.

**Key examples:**
- `spacing.base`: `8px`
- `spacing.small`: `4px`
- `spacing.medium`: `16px`
- `spacing.large`: `24px`
- `spacing.section`: `48px`
- `component.card.padding`: `16px 24px`
- `component.button.padding`: `12px 20px`

**Value formats:**
- Single: `8px`, `0.5rem`
- Two-value: `16px 24px` (vertical horizontal)
- Four-value: `8px 16px 12px 16px` (top right bottom left)

**Usage:**
```json
{
  "code": "RUL-025",
  "category": "spacing",
  "key": "component.card.padding",
  "value": "16px 24px",
  "level": "component",
  "target": "card-component-id"
}
```

Apply 16px vertical, 24px horizontal padding to all card components unless a specific instance overrides.

---

### geometry

Border radius, border width, and component dimensions.

**Key examples:**
- `radius.small`: `4px`
- `radius.medium`: `8px`
- `radius.large`: `12px`
- `radius.full`: `9999px`
- `border.width.thin`: `1px`
- `border.width.thick`: `2px`
- `component.button.height`: `40px`

**Value formats:**
- Radius: `4px`, `8px`, `50%`, `9999px`
- Width: `1px`, `2px`
- Dimensions: `40px`, `clamp(36px, 10vw, 44px)`

**Usage:**
```json
{
  "code": "RUL-033",
  "category": "geometry",
  "key": "component.button.radius",
  "value": "8px",
  "level": "project",
  "target": ""
}
```

Apply 8px border-radius to all buttons.

---

### layout

Flex, grid, alignment, and density settings.

**Key examples:**
- `layout.density`: `comfortable` / `compact`
- `layout.grid.columns`: `12`
- `layout.grid.gap`: `24px`
- `layout.sidebar.width`: `240px`
- `layout.content.max-width`: `1280px`

**Value formats:**
- Density: `comfortable`, `compact`
- Dimensions: `240px`, `1280px`, `80%`
- Numbers: `12`

**Usage:**
```json
{
  "code": "RUL-040",
  "category": "layout",
  "key": "content.max-width",
  "value": "1280px",
  "level": "project",
  "target": ""
}
```

Constrain main content width to 1280px project-wide.

---

### elevation

Shadow scales and layering.

**Key examples:**
- `elevation.low`: `0 1px 3px rgba(0,0,0,0.12)`
- `elevation.medium`: `0 4px 6px rgba(0,0,0,0.1)`
- `elevation.high`: `0 10px 15px rgba(0,0,0,0.1)`

**Value formats:**
- Box shadow: `0 1px 3px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.06)`
- None: `none`

**Usage:**
```json
{
  "code": "RUL-048",
  "category": "elevation",
  "key": "component.card.shadow",
  "value": "0 1px 3px rgba(0,0,0,0.12)",
  "level": "component",
  "target": "card-component-id"
}
```

Apply subtle shadow to card components.

---

### motion

Animation duration, easing, and timing.

**Key examples:**
- `motion.duration.fast`: `150ms`
- `motion.duration.normal`: `250ms`
- `motion.duration.slow`: `400ms`
- `motion.easing.default`: `cubic-bezier(0.4, 0.0, 0.2, 1)`
- `motion.easing.enter`: `cubic-bezier(0.0, 0.0, 0.2, 1)`
- `motion.easing.exit`: `cubic-bezier(0.4, 0.0, 1, 1)`

**Value formats:**
- Duration: `150ms`, `0.3s`
- Easing: `ease-in-out`, `cubic-bezier(0.4, 0.0, 0.2, 1)`
- JSON array: `[0.4, 0.0, 0.2, 1]`

**Usage:**
```json
{
  "code": "RUL-055",
  "category": "motion",
  "key": "transition.duration",
  "value": "250ms",
  "level": "project",
  "target": ""
}
```

Default all transitions to 250ms unless overridden.

**Reduced motion:** Always implement `prefers-reduced-motion` fallback, typically instant state swaps or very short durations (<100ms).

---

### iconography

Icon library, size, and style.

**Key examples:**
- `icon.library`: `lucide`
- `icon.size.small`: `16px`
- `icon.size.medium`: `20px`
- `icon.size.large`: `24px`
- `icon.stroke-width`: `2px`

**Usage:**
```json
{
  "code": "RUL-062",
  "category": "iconography",
  "key": "icon.size.default",
  "value": "20px",
  "level": "project",
  "target": ""
}
```

Default icon size is 20×20px.

---

### accessibility

Contrast, focus, and keyboard navigation standards.

**Key examples:**
- `a11y.contrast.target`: `WCAG AA` / `WCAG AAA`
- `a11y.focus.ring.color`: `#3b82f6`
- `a11y.focus.ring.width`: `2px`
- `a11y.focus.ring.offset`: `2px`

**Usage:**
```json
{
  "code": "RUL-070",
  "category": "accessibility",
  "key": "focus.ring.color",
  "value": "#3b82f6",
  "level": "project",
  "target": ""
}
```

All focus indicators use brand primary color.

**Verification:** Check implemented colors meet stated contrast targets. Verify keyboard navigation follows focus ring rules.

---

### responsive

Breakpoints and responsive behavior patterns.

**Key examples:**
- `responsive.breakpoint.tablet`: `768px`
- `responsive.breakpoint.desktop`: `1024px`
- `responsive.sidebar.behavior`: `collapse` / `stack` / `hide`

**Usage:**
```json
{
  "code": "RUL-078",
  "category": "responsive",
  "key": "breakpoint.tablet",
  "value": "768px",
  "level": "project",
  "target": ""
}
```

Tablet breakpoint at 768px viewport width.

---

### component

Component-specific rules.

**Key examples:**
- `component.card.min-width`: `280px`
- `component.button.min-height`: `40px`
- `component.input.border-color`: `#d1d5db`

**Usage:**
```json
{
  "code": "RUL-085",
  "category": "component",
  "key": "button.min-height",
  "value": "40px",
  "level": "component",
  "target": "button-component-id"
}
```

Ensure all button instances meet 40px minimum height.

---

### negative

Anti-patterns to avoid. Negative rules have free-text values, no `key`, and never conflict with each other.

**Examples:**
```json
{
  "code": "RUL-090",
  "category": "negative",
  "value": "No heavy drop shadows (max elevation.medium)",
  "level": "project",
  "target": ""
},
{
  "code": "RUL-091",
  "category": "negative",
  "value": "Avoid generic purple gradients",
  "level": "project",
  "target": ""
}
```

**Usage:** Treat as constraints during implementation. If a design choice would violate a negative rule, flag it and propose an alternative.

---

## Rule Application

### Effective Rules

For any annotation or screen, resolve effective rules by walking up the hierarchy:

1. Start at the target's scope level (region, screen, group, project)
2. Collect rules at each level for each category+key
3. Most specific level wins
4. At the same level, `overrides: true` wins, else first rule in document order
5. Apply resolved rules during implementation

**Example:**

Project rule:
```json
{ "category": "spacing", "key": "card.padding", "value": "16px", "level": "project" }
```

Screen rule:
```json
{ "category": "spacing", "key": "card.padding", "value": "12px", "level": "screen", "target": "home" }
```

For annotations on screen "home", use `12px` padding (screen rule wins). For other screens, use `16px` (project rule applies).

### Conflicts

If two rules at the same level disagree:

```json
{
  "code": "W-RULE-CONFLICT",
  "severity": "warning",
  "refs": ["RUL-025", "RUL-026"],
  "message": "Rules RUL-025 and RUL-026 conflict on spacing.card.padding at screen SCR-001"
}
```

**Resolution:**
1. Check for `overrides: true` on one rule - it wins
2. Otherwise, apply first rule in document order (lowest code number)
3. Document chosen resolution in implementation notes

### Status and Validity

**Approved rules:** `status: "approved"` - Apply during implementation

**Proposed rules:** `status: "proposed"` - Treat as suggestions; not requirements

**Value removed:** `valueRemoved: true` - Rule value was unsafe (contained `url(` or `javascript:`); ignore this rule

**Token types:** `tokenType` indicates W3C Design Token type (e.g., `color`, `dimension`). Use for export and import fidelity.

**Aliases:** `alias` shows original token reference (e.g., `{colors.brand.primary}`). Use for traceability but apply the resolved `value`.

### Version History

Approved rules track changes:

```json
{
  "version": 3,
  "value": "12px",
  "history": [
    { "version": 1, "value": "16px", "updated": 1702300000000 },
    { "version": 2, "value": "14px", "updated": 1702400000000 }
  ]
}
```

Apply current `value`. History is for reference only.

---

## Export and Import

**Design token JSON export:** Rules export as W3C Design Tokens 2025.10 format with DTCG objects, aliases, and conflicts in `$extensions['app.crackup']`.

**CSS export:** Rules export as CSS custom properties with conflicting values listed in header comments.

Both formats re-import cleanly to the same rule set.

---

## MCP Access

Via `get_design_rules` MCP tool:

**Returns:**
```json
{
  "rules": [
    {
      "code": "RUL-001",
      "category": "colors",
      "key": "brand.primary",
      "value": "#3b82f6",
      "level": "project",
      "target": "",
      "appliesTo": ["SCR-001", "SCR-002", "SCR-003"]
    }
  ],
  "avoid": [
    {
      "code": "RUL-090",
      "value": "No heavy drop shadows",
      "level": "project",
      "target": ""
    }
  ]
}
```

**appliesTo:** Lists screen or annotation codes this rule reaches (useful for scoped rules).

---

## Implementation Checklist

When implementing with design rules:

- [ ] Fetch effective rules for target screen/annotation
- [ ] Resolve conflicts per precedence hierarchy
- [ ] Apply approved rules only (skip proposed and valueRemoved)
- [ ] Check negative rules and avoid specified patterns
- [ ] Document any rule you couldn't apply (with reason)
- [ ] Verify accessibility rules meet stated targets
- [ ] Test responsive rules at specified breakpoints
- [ ] Include `prefers-reduced-motion` fallback for motion rules
