# Annotation Actions Reference

This guide details how to interpret and implement each of the 12 semantic annotation actions.

## Change

**Intent:** Modify an existing UI element's properties while maintaining its identity and position in the structure.

**Affects:** Specified in `affects` array (e.g., `["typography", "color", "spacing"]`)

**Implementation:**
- Locate the target element using screen code, route, and normalized region
- Update only the properties listed in `affects`
- Preserve element identity, DOM structure, and unlisted properties
- Maintain existing event handlers and data bindings unless explicitly in `affects`

**Example:**
```json
{
  "code": "ANN-001",
  "action": "Change",
  "instruction": "Increase heading size and weight",
  "affects": ["typography"],
  "region": { "normalized": [0.1, 0.1, 0.4, 0.1] }
}
```

Implementation: Update font-size and font-weight for the heading in that region. Keep color, spacing, and all other properties unchanged.

---

## Add

**Intent:** Introduce a new UI element that doesn't currently exist.

**Affects:** Describes properties of the new element

**Implementation:**
- Insert new element at or near the specified region
- Apply properties from `affects` and design rules
- Integrate without disrupting existing layout flow
- Ensure responsive behavior matches screen breakpoint
- If reference is linked, adopt specified traits from it

**Example:**
```json
{
  "code": "ANN-007",
  "action": "Add",
  "instruction": "Add a search input above the table",
  "affects": ["layout", "spacing"],
  "region": { "normalized": [0.0, 0.2, 1.0, 0.08] },
  "references": ["REF-012"]
}
```

Implementation: Insert search input component spanning full width, 20% down the screen. Adopt layout and spacing from REF-012. Apply project design rules for inputs.

---

## Remove

**Intent:** Delete a specific UI element completely.

**Implementation:**
- Identify target element within region
- Remove element and its children from DOM
- Clean up associated event listeners and data bindings
- Reflow surrounding layout to fill the gap
- Ensure no orphaned references or broken relationships

**Example:**
```json
{
  "code": "ANN-003",
  "action": "Remove",
  "instruction": "Remove the redundant secondary CTA",
  "region": { "normalized": [0.7, 0.9, 0.2, 0.08] }
}
```

Implementation: Delete the button in that region. Adjust parent container spacing to close the gap.

---

## Replace

**Intent:** Substitute one UI element with a different component or design.

**Implementation:**
- Remove existing element within region
- Insert replacement component or structure
- If reference is linked, adopt all traits unless `adopt` list specifies otherwise
- Maintain position and approximate size
- Preserve any data bindings or state management from original unless instructed otherwise

**Example:**
```json
{
  "code": "ANN-009",
  "action": "Replace",
  "instruction": "Replace card with product card design from REF-004",
  "region": { "normalized": [0.1, 0.3, 0.3, 0.4] },
  "references": ["REF-004"]
}
```

Implementation: Remove existing card. Insert new card matching REF-004's structure, styling, and behavior. Keep data source and routing if not specified in reference adoption.

---

## Move

**Intent:** Relocate an element to a different position without changing its appearance or functionality.

**Affects:** Typically `["layout", "position"]`

**Implementation:**
- Identify element within source region
- Move to target position (described in instruction or implied by new region)
- Maintain element's internal structure and styling
- Update parent-child relationships as needed
- Preserve responsive behavior and breakpoint rules

**Example:**
```json
{
  "code": "ANN-014",
  "action": "Move",
  "instruction": "Move filter controls above the table",
  "affects": ["layout"],
  "region": { "normalized": [0.0, 0.7, 0.3, 0.1] }
}
```

Implementation: Relocate filter controls from bottom region to above the table (instruction specifies target). Reflow both source and destination areas.

---

## Resize

**Intent:** Adjust element dimensions or proportions without changing content or behavior.

**Affects:** Typically `["size", "layout", "spacing"]`

**Implementation:**
- Scale element to new dimensions
- Maintain aspect ratio unless instruction specifies otherwise
- Reflow internal content (text wrap, image scaling)
- Apply responsive constraints (min/max width, media queries)
- Preserve functionality and interactions

**Example:**
```json
{
  "code": "ANN-018",
  "action": "Resize",
  "instruction": "Narrow sidebar to 240px",
  "affects": ["size", "layout"],
  "region": { "normalized": [0.0, 0.0, 0.25, 1.0] }
}
```

Implementation: Reduce sidebar width from current size to 240px. Adjust main content area to utilize freed space.

---

## Restyle

**Intent:** Change only visual appearance (colors, typography, borders, shadows) without affecting layout, structure, or behavior.

**Affects:** Typically visual properties only: `["color", "typography", "border", "shadow"]`

**Implementation:**
- Update visual styling properties
- Do NOT change dimensions, position, or layout flow
- Do NOT modify DOM structure or event handlers
- Apply design rules for visual categories
- Maintain accessibility (contrast, focus indicators)

**Example:**
```json
{
  "code": "ANN-022",
  "action": "Restyle",
  "instruction": "Soften card styling with lighter background and subtle shadow",
  "affects": ["color", "shadow"],
  "region": { "normalized": [0.1, 0.2, 0.35, 0.5] }
}
```

Implementation: Adjust background-color and box-shadow only. Keep all layout, spacing, and content unchanged.

---

## Match

**Intent:** Apply specific traits from a reference to a target element.

**Requires:** Linked reference with `adopt` list

**Implementation:**
- Fetch reference asset and analyze adopted traits
- Apply ONLY the traits listed in `adopt` array
- Preserve all other properties of target element
- If `scope: "variants"`, apply to responsive variants as well
- Check for `W-LINK-CONFLICT` if multiple references adopt same trait

**Example:**
```json
{
  "code": "ANN-026",
  "action": "Match",
  "instruction": "Match typography hierarchy from design system",
  "references": ["REF-008"],
  "region": { "normalized": [0.0, 0.0, 1.0, 0.15] }
}
```

Reference link:
```json
{
  "code": "REF-008",
  "links": [{
    "target": "ANN-026",
    "adopt": ["typography"],
    "sentence": "Adopt typography from REF-008. Preserve all other properties."
  }]
}
```

Implementation: Apply font-family, font-size, font-weight, and line-height from REF-008 to the header region. Keep existing colors, spacing, layout, and all other properties unchanged.

---

## Preserve

**Intent:** Explicitly protect specific aspects of an element from modification.

**Scopes:** `["visual", "layout", "logic", "accessibility"]` (empty = all scopes)

**Protected Properties:** Specific properties to shield (empty = all properties in scopes)

**Implementation:**
- Treat preserved region as read-only for specified scopes
- If another annotation overlaps, check `protectedBy` array and `W-PROTECTED-OVERLAP` warning
- More specific annotation (smaller region, higher priority) may override
- When in doubt, ask for clarification before modifying
- Document preservation in implementation notes

**Scope Definitions:**
- `visual`: Colors, typography, borders, shadows, images, icons
- `layout`: Position, dimensions, flex/grid, spacing, alignment, responsive behavior
- `logic`: Click handlers, data bindings, API calls, state management, business logic
- `accessibility`: ARIA attributes, roles, labels, keyboard navigation, focus management

**Example:**
```json
{
  "code": "ANN-030",
  "action": "Preserve",
  "instruction": "Keep existing navigation logic and keyboard shortcuts",
  "protects": ["logic", "accessibility"],
  "protectedProperties": ["click handlers", "keyboard shortcuts", "focus order"],
  "region": { "normalized": [0.0, 0.0, 0.2, 1.0] }
}
```

Implementation: Do not modify any click handlers, keyboard event listeners, or focus management in the sidebar. Visual and layout changes are allowed unless they conflict with accessibility.

---

## Connect

**Intent:** Define an interactive trigger that navigates to another screen or triggers a behavior.

**Requires:** `interaction.navigatesTo` with target screen codes

**Implementation:**
- Identify clickable/tappable element within region
- Implement navigation to target screen (route lookup from screen metadata)
- Apply appropriate interaction pattern (button click, card click, link, etc.)
- Add hover, focus, and active states per design rules
- Ensure keyboard accessibility (Enter/Space)
- Implement motion/transition if specified in design rules or references

**Example:**
```json
{
  "code": "ANN-033",
  "action": "Connect",
  "instruction": "Clicking card opens project detail page",
  "interaction": { "navigatesTo": ["SCR-003"] },
  "region": { "normalized": [0.1, 0.3, 0.35, 0.45] }
}
```

Target screen:
```json
{
  "screenId": "SCR-003",
  "route": "/project/:id",
  "name": "Project Detail"
}
```

Implementation: Wrap card in clickable element, navigate to `/project/:id` on click. Add hover state, cursor pointer, and keyboard handling.

---

## Explain

**Intent:** Provide domain context, data requirements, or background information.

**NOT an implementation task:** Use as reference for understanding data flow, business logic, or user expectations.

**Implementation:**
- Read instruction for context
- Apply understanding to related implementation tasks
- Document insights in code comments if relevant
- Do not create UI changes based on Explain alone
- Use to inform decisions on ambiguous annotations

**Example:**
```json
{
  "code": "ANN-036",
  "action": "Explain",
  "instruction": "This chart displays real-time project status updates fetched every 30 seconds via WebSocket",
  "region": { "normalized": [0.5, 0.2, 0.45, 0.6] }
}
```

Implementation: No code changes directly from this annotation. Use this context when implementing related Change or Add annotations affecting the chart region.

---

## Question

**Intent:** Flag an open design decision that requires clarification before implementation.

**Implementation:**
- Do NOT proceed with implementation
- Report the question in status update
- Request clarification from project owner
- Reference question code (ANN-###) in clarification request
- Note question appears in `issues` array as `W-OPEN-QUESTION`

**Example:**
```json
{
  "code": "ANN-040",
  "action": "Question",
  "instruction": "Should this filter panel collapse into a drawer on tablet breakpoint?",
  "region": { "normalized": [0.0, 0.1, 0.3, 0.9] }
}
```

Implementation: Block on this annotation. Report status:
```json
{
  "ANN-040": {
    "status": "blocked",
    "note": "Question requires decision: tablet breakpoint behavior for filter panel"
  }
}
```

Request answer before proceeding with tablet responsive implementation.

---

## Priority and Strictness

All actions respect priority and strictness:

**Priority:**
- `high`: Implement first; critical to functionality or user experience
- `normal`: Standard implementation order
- `low`: Nice-to-have; implement after higher priority items

**Strictness:**
- `strict: true`: Hard requirement; must verify in acceptance criteria
- `strict: false`: Flexible suggestion; use judgment while honoring intent

---

## Combining Actions with References and Rules

Annotations may combine action, references, and rules:

```json
{
  "code": "ANN-045",
  "action": "Change",
  "instruction": "Update button styling to match design system",
  "affects": ["color", "spacing", "radius"],
  "references": ["REF-015"],
  "region": { "normalized": [0.4, 0.85, 0.2, 0.08] }
}
```

Effective rules:
```json
{
  "category": "spacing",
  "key": "button.padding",
  "value": "12px 24px"
},
{
  "category": "geometry",
  "key": "button.radius",
  "value": "8px"
}
```

Reference link:
```json
{
  "code": "REF-015",
  "links": [{
    "target": "ANN-045",
    "adopt": ["colors"],
    "sentence": "Adopt colors from REF-015. Preserve all other properties."
  }]
}
```

Implementation:
1. Apply colors from REF-015 (background, text, border)
2. Apply spacing rule: `padding: 12px 24px`
3. Apply geometry rule: `border-radius: 8px`
4. Preserve existing typography, shadow, motion, and logic

---

## Status Reporting

Report implementation status per annotation code:

| Status | Meaning | Use When |
|--------|---------|----------|
| `completed` | Successfully implemented | Change verified and working |
| `blocked` | Cannot proceed | Missing dependency, unclear intent, unanswered Question |
| `skipped` | Intentionally deferred | Lower priority, out of scope for current phase |

Include a note explaining what was done (for completed) or why blocked/skipped.
