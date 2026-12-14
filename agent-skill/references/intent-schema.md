# Intent JSON Schema (`crackup.intent/1`)

This document describes the structure of `intent.json` exported from Crackup or served via MCP.

## Root Structure

```typescript
{
  schema: "crackup.intent/1"
  mode: "quick" | "screen" | "responsive" | "project" | "revision" | "rules" | "component" | "motion"
  task: string  // Human-readable scope description
  generated?: string  // ISO 8601 timestamp (only when compiled with `now`)
  project: { name: string }
  targets: SpecScreen[]
  changes: SpecAnnotation[]
  references: SpecReference[]
  designRules: {
    rules: SpecRule[]
    avoid: SpecNegativeRule[]
  }
  responsive: ResponsiveGroup[]
  preserve: SpecProtection[]
  acceptanceCriteria: AcceptanceCriterion[]
  issues: Issue[]
}
```

## targets: Screen Metadata

```typescript
interface SpecScreen {
  screenId: string         // Human code (SCR-001)
  name: string
  route?: string
  platform?: "web" | "ios" | "android" | "desktop" | "other"
  viewport?: string        // e.g. "1440 × 900"
  device?: string          // e.g. "Desktop", "iPhone 14 Pro"
  theme?: "light" | "dark"
  breakpoint?: "desktop" | "tablet" | "mobile"
  variantOf?: string       // Parent screen code (SCR-002)
  notes?: string
  size: { width: number; height: number }  // Pixel dimensions
  outdatedScreenshot?: boolean  // True if alignment drift >5%
}
```

## changes: Semantic Annotations

```typescript
interface SpecAnnotation {
  code: string            // ANN-001
  screenId: string        // Parent screen code
  action: "Change" | "Add" | "Remove" | "Replace" | "Move" | "Resize" | 
          "Restyle" | "Match" | "Preserve" | "Connect" | "Explain" | "Question"
  instruction: string     // User-written intent
  strictness: "strict requirement" | "flexible suggestion"
  priority: "low" | "normal" | "high"
  status: "open" | "in_review" | "approved" | "reopened"
  
  region: {
    normalized: [number, number, number, number]  // [x, y, w, h] in 0..1
    pixels: { x: number; y: number; width: number; height: number }
  }
  
  affects?: string[]      // Property list for non-Preserve actions
  
  references?: string[]   // REF codes linked to this annotation
  
  interaction?: {         // For Connect action
    navigatesTo: string[] // Target screen codes
  } | null
  
  protectedBy?: string[]  // ANN codes of Preserve regions overlapping this
}
```

## references: Visual and Code References

```typescript
interface SpecReference {
  code: string            // REF-001
  kind: "screenshot" | "image" | "website" | "component" | 
        "typography" | "palette" | "rule" | "code"
  title: string
  source?: string         // URL for website/component kinds
  cropped?: boolean       // True if reference shows only a sub-region
  
  links: ReferenceLink[]
}

interface ReferenceLink {
  target: string          // Screen code (SCR-001) or Annotation code (ANN-012)
  adopt: string[]         // Trait list: ["spacing", "motion", "colors"], etc.
  preserveOthers: boolean // Always true; explicit in export
  scope: "target" | "variants"  // Applies to target only or target + variants
  via?: string            // Screen code when inherited through variants
  sentence: string        // Generated English description
}
```

**Traits:**
- Structure and form: `layout`, `spacing`, `density`, `hierarchy`
- Visual styling: `typography`, `colors`, `radius`, `borders`, `shadows`, `iconography`
- Behavior: `motion`, `interaction`

## designRules: Persistent Design Memory

```typescript
interface SpecRule {
  code: string            // RUL-001
  category: "colors" | "typography" | "spacing" | "geometry" | "layout" | 
            "elevation" | "motion" | "iconography" | "accessibility" | 
            "responsive" | "component"
  key: string             // Dotted path: "brand.primary", "radius.card"
  value: string           // Token value: "#3b82f6", "8px", "16px 24px"
  level: "project" | "group" | "screen" | "component" | "instance" | "region" | "state"
  target: string          // Empty for project, group/screen/annotation ID otherwise
  appliesTo?: string[]    // Screen or annotation codes this rule reaches
}

interface SpecNegativeRule {
  code: string            // RUL-005
  value: string           // "No heavy drop shadows"
  level: "project" | "group" | "screen" | ...
  target: string
}
```

**Rule Precedence:** `project` → `group` → `screen` → `component` → `instance` → `region` → `state`

The most specific level wins. `overrides: true` explicitly supersedes same-level rules.

## responsive: Responsive Variants

```typescript
interface ResponsiveGroup {
  base: string            // Base screen code
  screens: {
    screenId: string
    breakpoint: "desktop" | "tablet" | "mobile"
    viewport: string
    platform: string
  }[]
}
```

## preserve: Protected Regions

```typescript
interface SpecProtection {
  code: string            // ANN-002 (a Preserve annotation)
  screenId: string
  scopes: ("visual" | "layout" | "logic" | "accessibility")[]  // Empty = all
  protectedProperties: string[]  // Empty = all properties
  region: {
    normalized: [number, number, number, number]
    pixels: { x: number; y: number; width: number; height: number }
  }
  instruction: string
}
```

## acceptanceCriteria: Generated Checklist

```typescript
interface AcceptanceCriterion {
  id: string              // AC-001, AC-002, ...
  source: string          // ANN-012, RUL-003, REF-004, etc.
  kind: "required" | "preserve" | "reference" | "rule" | "avoid" | 
        "responsive" | "suggested" | "question" | "context"
  text: string            // Verification statement
}
```

**Kinds:**
- `required`: Strict annotations
- `preserve`: Protected regions
- `reference`: Reference adoptions
- `rule`: Approved design rules
- `avoid`: Negative rules
- `responsive`: Variant relationships
- `suggested`: Flexible annotations
- `question`: Open decisions
- `context`: Background information

## issues: Validation Results

```typescript
interface Issue {
  code: string            // E-MISSING-TARGET, W-RULE-CONFLICT, etc.
  severity: "error" | "warning"
  refs: string[]          // Object codes involved, sorted
  message: string         // User-facing description
  key: string             // code:refs for acknowledgement tracking
  acknowledged?: boolean  // True if user acknowledged this warning
}
```

**Blocking Errors (must fix before implementation):**
- `E-MISSING-TARGET`: Annotation's screen was deleted
- `E-BROKEN-REFERENCE`: Referenced image or component is missing or broken
- `E-MISSING-DEPENDENCY`: Required component or state not in project
- `E-NO-SCOPE`: Screen list doesn't match any screens in project
- `E-OUTPUT-TOO-LARGE`: Generated file exceeds 8 MB limit
- `E-MODE-UNAVAILABLE`: Mode requires unreleased milestone features

**Warnings (may proceed with acknowledgement):**
- `W-UNLINKED-REFERENCE`: Reference in scope has no links
- `W-OPEN-QUESTION`: Unapproved Question annotation
- `W-RULE-CONFLICT`: Conflicting rules at same scope level
- `W-LINK-CONFLICT`: References adopt same trait for one target
- `W-PROTECTED-OVERLAP`: Non-Preserve annotation overlaps Preserve region
- `W-OUTDATED-SCREENSHOT`: Screenshot replaced and alignment drifted >5%
- `W-UNDEFINED-TRIGGER`: Connect annotation with no navigation target
- `W-RULE-PROPOSED`: Proposed rule (not yet approved)
- `W-RULE-VALUE-REMOVED`: Rule value was unsafe and removed
- `W-READ-ONLY-INTENT`: Project opened with read-only intent
- `W-REVISION-PREVIEW`: Revision mode preview (until M7)
- `W-BIDI-CONTROL`: Bidirectional control characters detected

## Compilation Modes

| Mode | Scope | Use Case |
|------|-------|----------|
| `quick` | Selected annotations | Fast feedback on specific changes |
| `screen` | One screen + annotations | Single-screen implementation |
| `responsive` | Variant group | Multi-breakpoint implementation |
| `project` | All screens | Full project handover |
| `revision` | Open/reopened annotations | Re-implementation after review |
| `rules` | Design memory only | Extract approved design system |
| `component` | Component-scoped (M9) | Reserved for future |
| `motion` | Motion-scoped (M9) | Reserved for future |

## Determinism

The same project input with the same options always produces byte-identical output:
- All arrays ordered by human code (SCR, ANN, REF, RUL)
- Object keys in fixed order
- Timestamp appears only when `now` option is passed
- Codes remain stable across exports and MCP queries
