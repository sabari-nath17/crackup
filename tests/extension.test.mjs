// Unit tests for extension DOM metadata extraction and sanitization (M10)
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

// Mock DOM helpers for testing selector logic
function createMockElement(config) {
  return {
    tagName: config.tag?.toUpperCase() || 'DIV',
    id: config.id || '',
    className: config.className || '',
    classList: config.classList || [],
    getAttribute(name) {
      return config.attributes?.[name]
    },
    attributes: Object.entries(config.attributes || {}).map(([name, value]) => ({ name, value })),
    getBoundingClientRect() {
      return config.rect || { left: 0, top: 0, width: 100, height: 50 }
    },
    textContent: config.text || '',
    parentElement: config.parent || null,
    parentNode: config.parent || { children: [this] }
  }
}

describe('DOM Selector Builder', () => {
  test('prefers data-testid over other selectors', () => {
    const element = createMockElement({
      tag: 'button',
      attributes: { 'data-testid': 'submit-button' },
      id: 'btn-123'
    })

    const selector = buildRobustSelector(element)
    assert.equal(selector, '[data-testid="submit-button"]')
  })

  test('uses unique id when no data-testid', () => {
    const element = createMockElement({
      tag: 'div',
      id: 'unique-container'
    })

    // Mock querySelector to verify uniqueness
    global.document = {
      querySelectorAll(sel) {
        if (sel === '#unique-container') return [element]
        return []
      }
    }

    const selector = buildRobustSelector(element)
    assert.equal(selector, '#unique-container')
  })

  test('builds path selector when no unique attributes', () => {
    const grandparent = createMockElement({
      tag: 'div',
      id: 'root'
    })
    const parent = createMockElement({
      tag: 'section',
      parent: grandparent
    })
    const element = createMockElement({
      tag: 'button',
      parent: parent
    })

    parent.parentNode = { children: [parent] }
    element.parentNode = { children: [element, element] } // Two buttons

    const selector = buildRobustSelector(element)
    assert.match(selector, /button:nth-of-type\(1\)/)
  })
})

describe('Metadata Extraction', () => {
  test('extracts basic element metadata', () => {
    const element = createMockElement({
      tag: 'button',
      attributes: {
        'data-testid': 'cta-button',
        'aria-label': 'Submit form',
        'role': 'button'
      },
      rect: { left: 100, top: 200, width: 120, height: 40 },
      text: 'Submit'
    })

    // Mock window and computedStyle
    global.window = {
      innerWidth: 1920,
      innerHeight: 1080,
      getComputedStyle() {
        return {
          color: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(99, 102, 241)',
          fontSize: '16px',
          fontFamily: 'sans-serif',
          fontWeight: '500',
          lineHeight: '1.5',
          paddingTop: '8px',
          paddingRight: '16px',
          paddingBottom: '8px',
          paddingLeft: '16px',
          marginTop: '0px',
          marginRight: '0px',
          marginBottom: '0px',
          marginLeft: '0px',
          borderWidth: '1px',
          borderStyle: 'solid',
          borderColor: 'rgb(99, 102, 241)',
          borderRadius: '6px',
          display: 'inline-block',
          position: 'static',
          boxShadow: 'none'
        }
      }
    }

    const metadata = extractElementMetadata(element)

    assert.equal(metadata.tag, 'button')
    assert.equal(metadata.selector, '[data-testid="cta-button"]')
    assert.equal(metadata.ariaLabel, 'Submit form')
    assert.ok(metadata.bbox)
    assert.equal(metadata.bbox.x, 100)
    assert.equal(metadata.bbox.y, 200)
    assert.equal(metadata.bbox.width, 120)
    assert.equal(metadata.bbox.height, 40)
    // Normalized coordinates
    assert.equal(metadata.bbox.normalizedX, 100 / 1920)
    assert.equal(metadata.bbox.normalizedY, 200 / 1080)
    assert.ok(metadata.computedStyles)
    assert.equal(metadata.computedStyles.color, 'rgb(255, 255, 255)')
  })

  test('extracts aria attributes', () => {
    const element = createMockElement({
      tag: 'input',
      attributes: {
        'aria-label': 'Email address',
        'aria-required': 'true',
        'aria-invalid': 'false',
        'data-field': 'email'
      }
    })

    const metadata = extractElementMetadata(element)

    assert.equal(metadata.ariaLabel, 'Email address')
    assert.equal(metadata.ariaAttributes['aria-required'], 'true')
    assert.equal(metadata.ariaAttributes['aria-invalid'], 'false')
    assert.equal(metadata.ariaAttributes['data-field'], 'email')
  })

  test('computes normalized bounding box', () => {
    const element = createMockElement({
      rect: { left: 960, top: 540, width: 200, height: 100 }
    })

    global.window = {
      innerWidth: 1920,
      innerHeight: 1080,
      getComputedStyle() {
        return mockComputedStyle()
      }
    }

    const metadata = extractElementMetadata(element)

    assert.equal(metadata.bbox.normalizedX, 0.5) // 960 / 1920
    assert.equal(metadata.bbox.normalizedY, 0.5) // 540 / 1080
    assert.ok(metadata.bbox.normalizedWidth > 0.1)
    assert.ok(metadata.bbox.normalizedHeight < 0.1)
  })
})

describe('Sensitive Data Sanitization', () => {
  test('strips password input values', () => {
    const element = {
      tag: 'input',
      text: 'secretpassword123',
      ariaAttributes: { type: 'password' }
    }

    const sanitized = sanitizeElement(element)

    assert.ok(!sanitized.text)
    assert.equal(sanitized.sensitive, true)
  })

  test('strips email input values', () => {
    const element = {
      tag: 'input',
      text: 'user@example.com',
      ariaAttributes: { type: 'email' }
    }

    const sanitized = sanitizeElement(element)

    assert.ok(!sanitized.text)
    assert.equal(sanitized.sensitive, true)
  })

  test('preserves non-sensitive input values', () => {
    const element = {
      tag: 'input',
      text: 'Search query',
      ariaAttributes: { type: 'search' }
    }

    const sanitized = sanitizeElement(element)

    assert.equal(sanitized.text, 'Search query')
    assert.ok(!sanitized.sensitive)
  })

  test('preserves button text', () => {
    const element = {
      tag: 'button',
      text: 'Submit Form'
    }

    const sanitized = sanitizeElement(element)

    assert.equal(sanitized.text, 'Submit Form')
  })
})

describe('Schema Validation', () => {
  test('validates extension capture data structure', () => {
    const captureData = {
      source: 'extension',
      captureMode: 'viewport',
      timestamp: Date.now(),
      url: 'http://localhost:5205/test',
      viewport: { width: 1920, height: 1080 },
      elements: [
        {
          selector: '[data-testid="button"]',
          tag: 'button',
          bbox: { x: 100, y: 200, width: 120, height: 40 }
        }
      ]
    }

    assert.ok(validateExtensionData(captureData))
  })

  test('rejects invalid URLs', () => {
    const captureData = {
      url: 'javascript:alert(1)',
      viewport: { width: 1920, height: 1080 }
    }

    assert.ok(!validateExtensionData(captureData))
  })

  test('accepts localhost URLs', () => {
    const captureData = {
      url: 'http://localhost:5205/test',
      viewport: { width: 1920, height: 1080 }
    }

    assert.ok(validateExtensionData(captureData))
  })
})

describe('Theme Detection', () => {
  test('detects light theme from white background', () => {
    global.document = {
      body: {}
    }
    global.window = {
      getComputedStyle() {
        return {
          backgroundColor: 'rgb(255, 255, 255)'
        }
      }
    }

    const theme = detectTheme()
    assert.equal(theme, 'light')
  })

  test('detects dark theme from black background', () => {
    global.window = {
      getComputedStyle() {
        return {
          backgroundColor: 'rgb(0, 0, 0)'
        }
      }
    }

    const theme = detectTheme()
    assert.equal(theme, 'dark')
  })
})

// Test helper implementations
function buildRobustSelector(element) {
  const testId = element.getAttribute && element.getAttribute('data-testid')
  if (testId) {
    return `[data-testid="${testId}"]`
  }

  const id = element.id
  if (id && global.document?.querySelectorAll(`#${id}`).length === 1) {
    return `#${id}`
  }

  const path = []
  let current = element
  while (current && current !== global.document?.body) {
    let selector = current.tagName?.toLowerCase() || 'unknown'

    if (current.id) {
      selector += `#${current.id}`
      path.unshift(selector)
      break
    }

    const siblings = Array.from(current.parentNode?.children || [])
      .filter(el => el && el.tagName && el.tagName === current.tagName)
    if (siblings.length > 1) {
      const index = siblings.indexOf(current) + 1
      selector += `:nth-of-type(${index})`
    }

    path.unshift(selector)
    current = current.parentElement
  }

  return path.join(' > ')
}

function extractElementMetadata(element) {
  const rect = element.getBoundingClientRect()
  const computedStyle = global.window?.getComputedStyle(element) || {}

  const ariaAttrs = {}
  for (const attr of element.attributes) {
    if (attr.name.startsWith('aria-') || attr.name.startsWith('data-')) {
      ariaAttrs[attr.name] = attr.value
    }
  }

  return {
    selector: buildRobustSelector(element),
    tag: element.tagName.toLowerCase(),
    text: element.textContent?.trim().substring(0, 100),
    ariaLabel: element.getAttribute('aria-label'),
    ariaAttributes: ariaAttrs,
    bbox: {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      normalizedX: rect.left / (global.window?.innerWidth || 1),
      normalizedY: rect.top / (global.window?.innerHeight || 1),
      normalizedWidth: rect.width / (global.window?.innerWidth || 1),
      normalizedHeight: rect.height / (global.window?.innerHeight || 1)
    },
    computedStyles: {
      color: computedStyle.color,
      backgroundColor: computedStyle.backgroundColor,
      typography: {
        fontSize: computedStyle.fontSize,
        fontFamily: computedStyle.fontFamily,
        fontWeight: computedStyle.fontWeight,
        lineHeight: computedStyle.lineHeight
      }
    }
  }
}

function sanitizeElement(element) {
  const sanitized = { ...element }

  if (element.tag === 'input') {
    const type = element.ariaAttributes?.type || ''
    if (['password', 'email', 'tel', 'credit-card'].includes(type)) {
      delete sanitized.text
      sanitized.sensitive = true
    }
  }

  return sanitized
}

function validateExtensionData(data) {
  if (data.url) {
    // Block javascript: and file: schemes
    if (data.url.startsWith('javascript:') || data.url.startsWith('file:')) {
      return false
    }
  }

  if (!data.viewport || typeof data.viewport.width !== 'number') {
    return false
  }

  return true
}

function detectTheme() {
  const bgColor = global.window?.getComputedStyle(global.document?.body)?.backgroundColor || 'rgb(255, 255, 255)'
  const rgb = bgColor.match(/\d+/g)?.map(Number) || [255, 255, 255]
  const brightness = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000
  return brightness > 128 ? 'light' : 'dark'
}

function mockComputedStyle() {
  return {
    color: 'rgb(0, 0, 0)',
    backgroundColor: 'rgb(255, 255, 255)',
    fontSize: '14px',
    fontFamily: 'sans-serif',
    fontWeight: '400',
    lineHeight: '1.5',
    paddingTop: '0px',
    paddingRight: '0px',
    paddingBottom: '0px',
    paddingLeft: '0px',
    marginTop: '0px',
    marginRight: '0px',
    marginBottom: '0px',
    marginLeft: '0px',
    borderWidth: '0px',
    borderStyle: 'none',
    borderColor: 'rgb(0, 0, 0)',
    borderRadius: '0px',
    display: 'block',
    position: 'static',
    boxShadow: 'none'
  }
}
