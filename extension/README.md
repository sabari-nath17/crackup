# Crackup Capture Browser Extension (M10)

A Manifest V3 Chrome extension for capturing screens with DOM metadata and sending them to the Crackup visual direction workspace.

## Features

### Capture Modes
- **Viewport**: Capture the visible browser area
- **Full Page**: Scroll and stitch the entire scrollable page
- **Element**: Hover-pick a specific DOM element
- **Region**: Drag to select an arbitrary rectangular area
- **Delayed**: Countdown timer for capturing dropdowns, tooltips, and hover states
- **Responsive**: Auto-capture across multiple viewport presets (desktop, tablet, mobile)
- **Sequential**: Multi-step flow capture into a linked screen group

### DOM Metadata Extraction
- **Robust CSS selectors** (preferring data-testid > id > unique class > path)
- **Aria attributes and roles** for accessibility context
- **Computed styles** (colors, typography, spacing, borders, shadows)
- **Bounding boxes** normalized to the captured image
- **Parent layout context** (flex, grid, display properties)
- **Viewport and route** information
- **Automatic sensitive data stripping** (passwords, emails, etc.)

### Security & Privacy
- **activeTab** permission requested on demand
- **Optional host permissions** for localhost and development
- **Pre-send review popup** shows image and metadata before transmission
- **Form value sanitization** automatically strips sensitive inputs
- **No passive history collection**

## Installation

### For Development
1. Navigate to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select the `extension/` directory

### For Testing with Crackup
1. Load the extension (see above)
2. Open Crackup workspace at `http://localhost:5205`
3. Navigate to the page you want to capture
4. Click the extension icon and choose a capture mode
5. Review the preview and click "Send to Crackup"

## Architecture

### Files
- `manifest.json` - MV3 manifest with permissions and configuration
- `popup/` - Extension popup UI for capture mode selection
- `content/capture.js` - Content script for page capture and metadata extraction
- `background/service-worker.js` - Background orchestration and bridge relay

### Communication Flow
```
Extension Popup → Content Script → Background Worker → Crackup App
                                        ↓
                        (Bridge validates via applyIntent)
                                        ↓
                        Creates Screen with metadata in intent
```

### Bridge Security
- Per-session nonce for pairing
- Origin validation (localhost:5205 and production domain)
- Schema validation through `applyIntent` and intent.ts
- postMessage isolation with explicit source checking

## DOM Metadata Schema

Captured metadata follows this structure (stored in `intent.extensionCaptures[frameId]`):

```json
{
  "source": "extension",
  "captureMode": "viewport",
  "timestamp": 1734234567890,
  "url": "http://localhost:3000/dashboard",
  "viewport": {
    "width": 1920,
    "height": 1080
  },
  "elements": [
    {
      "selector": "[data-testid=\"submit-button\"]",
      "tag": "button",
      "text": "Submit",
      "role": "button",
      "ariaLabel": "Submit form",
      "bbox": {
        "x": 100,
        "y": 200,
        "width": 120,
        "height": 40,
        "normalizedX": 0.052,
        "normalizedY": 0.185,
        "normalizedWidth": 0.0625,
        "normalizedHeight": 0.037
      },
      "computedStyles": {
        "color": "rgb(255, 255, 255)",
        "backgroundColor": "rgb(99, 102, 241)",
        "typography": { ... },
        "spacing": { ... }
      }
    }
  ]
}
```

## Testing

```bash
# Unit tests for selector, metadata, and sanitization
npm test tests/extension.test.mjs

# Playwright integration tests
# Start dev server first: PORT=5205 npm run dev
PORT=5205 npx playwright test tests/extension.spec.js
```

## Limitations

- **Responsive mode**: Uses window resizing or DevTools emulation when available
- **Full page capture**: May timeout on extremely long pages (>10,000px)
- **Element metadata**: Limited to visible, interactive elements in viewport
- **Localhost**: Works seamlessly; remote requires optional host permissions

## Future Enhancements (Deferred to Integration)

- M7 integration: "Send as new revision for review" UI prompt
- Component source mapping from dev builds
- Interaction recording (WebM/MP4 clips)
- Advanced selector strategies (XPath, CSS combinators)
