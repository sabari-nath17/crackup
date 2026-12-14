# MCP Tools Reference

This document describes the Model Context Protocol (MCP) tools provided by the Crackup server for direct agent connectivity.

## Server Configuration

**Protocol:** stdio (JSON-RPC 2.0)  
**Transport:** Standard input/output  
**Node version:** 26+  
**Authentication:** Per-project token (via environment variable or parameter)

## Security Model

**Read-only access:** All `get_*` and `list_*` tools read approved design intent only. Agents cannot modify project files, design rules, or annotations.

**Write isolation:** Only `report_implementation` and `submit_review_artifact` write data, and only to staging files:
- Implementation reports → `<project>.reports.json`
- Review artifacts → staging directory

**Token scope:** Each project has its own token. A token grants access to one project only.

**Write protection:** Server never writes to the original `.crackup` project file. All agent writes are isolated and must be imported by the user through the app UI.

---

## Tools

### list_projects

**Purpose:** List projects available to the agent.

**Parameters:**
- `token` (required): Authentication token

**Returns:**
```json
{
  "projects": [
    {
      "id": "project-id",
      "name": "Shop App",
      "path": "/path/to/project.crackup"
    }
  ]
}
```

**Usage:**
```bash
# MCP request
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "list_projects",
    "arguments": {
      "token": "project-token-here"
    }
  }
}
```

**Errors:**
- `401 Unauthorized`: Invalid or missing token

---

### get_project_context

**Purpose:** Retrieve high-level project summary, available screens, and active scope.

**Parameters:**
- `token` (required): Authentication token

**Returns:**
```json
{
  "project": {
    "name": "Shop App",
    "screenCount": 12,
    "annotationCount": 45,
    "referenceCount": 8
  },
  "screens": [
    { "code": "SCR-001", "name": "Home", "route": "/home" },
    { "code": "SCR-002", "name": "Product Detail", "route": "/product/:id" }
  ],
  "scope": "Full project"
}
```

**Usage:** Call first to understand what screens and annotations are available before fetching details.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Project not found

---

### list_screens

**Purpose:** List all captured screens with metadata and revision information.

**Parameters:**
- `token` (required): Authentication token

**Returns:**
```json
{
  "screens": [
    {
      "code": "SCR-001",
      "name": "Home",
      "route": "/home",
      "platform": "web",
      "viewport": "1440 × 900",
      "device": "Desktop",
      "theme": "light",
      "breakpoint": "desktop",
      "annotationCount": 8,
      "hasRevisions": false
    },
    {
      "code": "SCR-002",
      "name": "Product Detail",
      "route": "/product/:id",
      "platform": "web",
      "viewport": "1440 × 900",
      "device": "Desktop",
      "theme": "light",
      "breakpoint": "desktop",
      "annotationCount": 12,
      "hasRevisions": true,
      "latestRevision": "REV-005"
    }
  ]
}
```

**Usage:** Use screen codes to fetch individual screen images and annotations.

**Errors:**
- `401 Unauthorized`: Invalid or missing token

---

### get_screen

**Purpose:** Fetch a screen's image (with redactions baked), metadata, and DOM context.

**Parameters:**
- `token` (required): Authentication token
- `screenCode` (required): Screen code (e.g., "SCR-001")
- `format` (optional): "png" (default) | "jpeg" | "webp"

**Returns:**
```json
{
  "code": "SCR-001",
  "name": "Home",
  "route": "/home",
  "platform": "web",
  "viewport": "1440 × 900",
  "device": "Desktop",
  "theme": "light",
  "breakpoint": "desktop",
  "size": { "width": 1440, "height": 2400 },
  "image": {
    "data": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
    "format": "png",
    "width": 1440,
    "height": 2400,
    "redacted": true
  },
  "metadata": {
    "captured": "2024-12-15T10:30:00Z",
    "source": "browser-extension",
    "url": "https://example.com/home"
  },
  "domContext": {
    "selectors": {
      "[0.1, 0.1, 0.4, 0.1]": ".hero-heading",
      "[0.3, 0.5, 0.35, 0.4]": ".product-card:nth-child(1)"
    }
  }
}
```

**Redaction:** If the screen has redaction masks, they are automatically baked into the returned image. Sensitive data never reaches the agent.

**domContext:** When available (from browser extension captures), provides CSS selectors mapped to normalized regions for precise element targeting.

**Usage:**
```bash
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "get_screen",
    "arguments": {
      "token": "project-token-here",
      "screenCode": "SCR-001"
    }
  }
}
```

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Screen code not found
- `422 Unprocessable Entity`: Screen has redactions but baking failed

---

### get_annotations

**Purpose:** Fetch targeted semantic annotations and normalized coordinates.

**Parameters:**
- `token` (required): Authentication token
- `screenCode` (optional): Filter to one screen
- `status` (optional): Filter by status ("open" | "in_review" | "approved" | "reopened")
- `action` (optional): Filter by action type

**Returns:**
```json
{
  "annotations": [
    {
      "code": "ANN-001",
      "screenCode": "SCR-001",
      "action": "Change",
      "instruction": "Increase heading size and weight",
      "strictness": "strict requirement",
      "priority": "high",
      "status": "open",
      "region": {
        "normalized": [0.1, 0.1, 0.4, 0.1],
        "pixels": { "x": 144, "y": 240, "width": 576, "height": 240 }
      },
      "affects": ["typography"],
      "references": ["REF-008"],
      "protectedBy": []
    },
    {
      "code": "ANN-002",
      "screenCode": "SCR-001",
      "action": "Preserve",
      "instruction": "Keep existing navigation logic",
      "strictness": "strict requirement",
      "priority": "high",
      "status": "open",
      "region": {
        "normalized": [0.0, 0.0, 0.2, 1.0],
        "pixels": { "x": 0, "y": 0, "width": 288, "height": 2400 }
      },
      "protects": ["logic", "accessibility"],
      "protectedProperties": ["click handlers", "keyboard shortcuts"],
      "references": []
    }
  ]
}
```

**Usage:** Fetch all annotations, then process by priority and dependency order.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Screen code not found (when screenCode filter used)

---

### get_references

**Purpose:** Fetch reference assets and adopted property lists.

**Parameters:**
- `token` (required): Authentication token
- `referenceCode` (optional): Fetch specific reference

**Returns:**
```json
{
  "references": [
    {
      "code": "REF-004",
      "kind": "component",
      "title": "ProductCard",
      "source": "https://ui.shadcn.com/components/card",
      "cropped": false,
      "image": {
        "data": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
        "format": "png",
        "width": 350,
        "height": 420
      },
      "links": [
        {
          "targetCode": "ANN-012",
          "targetType": "annotation",
          "adopt": ["spacing", "motion", "shadows"],
          "scope": "target",
          "sentence": "Adopt spacing, motion and shadows from REF-004. Preserve all other properties of ANN-012."
        }
      ]
    }
  ]
}
```

**Reference kinds:**
- `screenshot`: Visual design reference
- `image`: Static image reference
- `website`: Live website reference (source URL provided)
- `component`: UI component from library
- `typography`: Typography sample
- `palette`: Color palette
- `rule`: Design rule reference
- `code`: Code snippet reference

**Usage:** When implementing an annotation with `references` array, fetch those references to understand what traits to adopt.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Reference code not found

---

### get_component_spec

**Purpose:** Fetch component props, states, dependencies, and motion rules.

**Parameters:**
- `token` (required): Authentication token
- `componentCode` (required): Component code (e.g., "CMP-001")

**Returns (until Milestone 9):**
```json
{
  "error": "Component specifications are not available until Milestone 9"
}
```

**Future return format (M9):**
```json
{
  "code": "CMP-001",
  "name": "ProductCard",
  "framework": "react",
  "dependencies": ["lucide-react", "@radix-ui/react-slot"],
  "props": {
    "title": { "type": "string", "required": true },
    "image": { "type": "string", "required": true },
    "price": { "type": "number", "required": true },
    "variant": { "type": "default | compact", "default": "default" }
  },
  "states": {
    "default": {},
    "hover": { "transitions": ["shadow", "transform"] },
    "focused": { "transitions": ["outline"] }
  },
  "motion": {
    "hover": {
      "duration": "250ms",
      "easing": "cubic-bezier(0.4, 0.0, 0.2, 1)",
      "properties": ["box-shadow", "transform"]
    }
  }
}
```

**Usage:** Currently returns an error. In M9, use to understand component API and implement correctly.

**Errors:**
- `501 Not Implemented`: Feature not available until M9

---

### get_design_rules

**Purpose:** Fetch approved Persistent Design Memory tokens and constraints.

**Parameters:**
- `token` (required): Authentication token
- `category` (optional): Filter by category
- `scope` (optional): Filter by scope level and target (e.g., `{"level": "screen", "target": "home"}`)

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
      "appliesTo": ["SCR-001", "SCR-002", "SCR-003"],
      "status": "approved"
    },
    {
      "code": "RUL-025",
      "category": "spacing",
      "key": "component.card.padding",
      "value": "16px 24px",
      "level": "component",
      "target": "card-component-id",
      "appliesTo": ["SCR-001", "SCR-003"],
      "status": "approved"
    }
  ],
  "avoid": [
    {
      "code": "RUL-090",
      "value": "No heavy drop shadows (max elevation.medium)",
      "level": "project",
      "target": ""
    }
  ],
  "conflicts": [
    {
      "category": "spacing",
      "key": "card.padding",
      "level": "screen",
      "target": "home",
      "rules": ["RUL-025", "RUL-026"],
      "resolution": "RUL-025 (first in document order)"
    }
  ]
}
```

**Usage:** Apply design rules during implementation. Respect rule precedence hierarchy. Check `avoid` list for anti-patterns.

**Errors:**
- `401 Unauthorized`: Invalid or missing token

---

### get_protected_regions

**Purpose:** Fetch explicit `Preserve` constraints with scopes and properties.

**Parameters:**
- `token` (required): Authentication token
- `screenCode` (optional): Filter to one screen

**Returns:**
```json
{
  "protected": [
    {
      "code": "ANN-002",
      "screenCode": "SCR-001",
      "instruction": "Keep existing navigation logic and keyboard shortcuts",
      "scopes": ["logic", "accessibility"],
      "protectedProperties": ["click handlers", "keyboard shortcuts", "focus order"],
      "region": {
        "normalized": [0.0, 0.0, 0.2, 1.0],
        "pixels": { "x": 0, "y": 0, "width": 288, "height": 2400 }
      }
    }
  ]
}
```

**Scope meanings:**
- `visual`: Colors, typography, borders, shadows, images, icons
- `layout`: Position, dimensions, spacing, alignment, responsive behavior
- `logic`: Click handlers, data bindings, API calls, state management
- `accessibility`: ARIA attributes, keyboard navigation, focus management

**Protected properties:** Empty array = all properties in specified scopes are protected.

**Usage:** Before modifying any region, check if it overlaps a protected region. If so, verify scopes allow the modification.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Screen code not found (when screenCode filter used)

---

### get_pending_changes

**Purpose:** Fetch only open or reopened annotations (excludes approved and in_review).

**Parameters:**
- `token` (required): Authentication token
- `screenCode` (optional): Filter to one screen

**Returns:**
```json
{
  "pending": [
    {
      "code": "ANN-001",
      "screenCode": "SCR-001",
      "action": "Change",
      "instruction": "Increase heading size and weight",
      "status": "open",
      "priority": "high",
      "strictness": "strict requirement",
      "region": { ... },
      "affects": ["typography"],
      "references": ["REF-008"]
    },
    {
      "code": "ANN-040",
      "screenCode": "SCR-002",
      "action": "Question",
      "instruction": "Should this filter panel collapse on tablet?",
      "status": "open",
      "priority": "normal",
      "strictness": "flexible suggestion",
      "region": { ... }
    }
  ],
  "count": 2
}
```

**Usage:** Use for revision mode or incremental implementation. Focus on pending work only.

**Errors:**
- `401 Unauthorized`: Invalid or missing token

---

### report_implementation

**Purpose:** Submit structured status mapping completed work to annotation codes.

**Parameters:**
- `token` (required): Authentication token
- `report` (required): Status map keyed by annotation code

**Request:**
```json
{
  "token": "project-token-here",
  "report": {
    "ANN-001": {
      "status": "completed",
      "note": "Increased heading to 32px weight 700"
    },
    "ANN-002": {
      "status": "completed",
      "note": "Navigation preserved - no changes"
    },
    "ANN-040": {
      "status": "blocked",
      "note": "Question requires decision on tablet behavior"
    }
  }
}
```

**Status values:**
- `completed`: Successfully implemented
- `blocked`: Cannot proceed (missing dependency, unclear intent, unanswered Question)
- `skipped`: Intentionally deferred (lower priority, out of scope)

**Returns:**
```json
{
  "success": true,
  "reportFile": "project-name.reports.json",
  "annotationsReported": 3
}
```

**Server behavior:**
- Writes report to `<project>.reports.json` staging file
- Never modifies the project file itself
- App imports this file to update annotation statuses

**Usage:** Call after completing a batch of annotations. Report all annotations you attempted, with appropriate status and explanatory notes.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `422 Unprocessable Entity`: Invalid annotation code or malformed report

---

### submit_review_artifact

**Purpose:** Upload updated build screenshots to trigger Implementation Review.

**Parameters:**
- `token` (required): Authentication token
- `screenCode` (required): Screen code being revised
- `image` (required): Base64-encoded image data or data URL
- `format` (optional): "png" (default) | "jpeg" | "webp"
- `note` (optional): Implementation note

**Request:**
```json
{
  "token": "project-token-here",
  "screenCode": "SCR-001",
  "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
  "format": "png",
  "note": "Implemented ANN-001, ANN-002, ANN-005"
}
```

**Returns:**
```json
{
  "success": true,
  "revisionCode": "REV-012",
  "staged": true,
  "note": "Review artifact staged for user import"
}
```

**Server behavior:**
- Saves image to staging directory
- Never creates revision nodes directly in project
- App imports staged artifacts and creates `supersedes` edges

**Usage:** After implementing changes for a screen, capture an updated screenshot and submit it. User reviews in the app's Implementation Review interface.

**Errors:**
- `401 Unauthorized`: Invalid or missing token
- `404 Not Found`: Screen code not found
- `413 Payload Too Large`: Image exceeds size limit
- `422 Unprocessable Entity`: Invalid image format

---

## Write Isolation Verification

The MCP server proves write isolation in tests:

**Test:** Hash project file before and after any write operation (`report_implementation`, `submit_review_artifact`)

**Requirement:** Hashes must match. The server must never modify the project file itself.

**Staging files:**
- `<project>.reports.json`: Implementation reports
- `<project>.staging/`: Review artifact images

**Import flow:**
1. Agent writes to staging files via MCP
2. User clicks "Import agent report" in app
3. App reads staging files and applies changes via `applyIntent`
4. Staging files are archived or deleted after import

---

## Security Best Practices

**Token management:**
- Store tokens in environment variables, not in code
- Use separate tokens per project
- Revoke tokens when agent access is no longer needed

**Read-only mindset:**
- Agents read approved intent only
- Never attempt to modify project files directly
- All writes go through staging files

**Redaction respect:**
- Redacted images have sensitive data removed
- Never attempt to reconstruct or reverse redactions
- If redaction fails, server returns an error rather than unredacted data

**Error handling:**
- 401 Unauthorized: Check token validity
- 404 Not Found: Verify codes exist via `list_screens` or `get_project_context`
- 422 Unprocessable Entity: Validate request structure
- 501 Not Implemented: Feature not yet available (e.g., component specs until M9)

---

## Typical Workflow

1. **Authenticate:** Call `list_projects` with token to verify access
2. **Get context:** Call `get_project_context` to understand scope
3. **List screens:** Call `list_screens` to see available screens
4. **Fetch data:**
   - `get_screen` for images
   - `get_annotations` for change instructions
   - `get_references` for reference assets
   - `get_design_rules` for design constraints
   - `get_protected_regions` for preservation requirements
5. **Implement:** Apply changes per annotations, respecting rules and protections
6. **Report:** Call `report_implementation` with status per annotation
7. **Submit artifacts:** Call `submit_review_artifact` with updated screenshots

---

## Limitations (Milestone 8)

- Component specs (`get_component_spec`) return "not available until M9"
- Motion storyboards not yet accessible (M9)
- Revision timeline and history not yet exposed (M7)
- Review status and partial approvals not yet writable (M7)

These features will be added in later milestones.
