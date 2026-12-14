// Content script for capturing screens and extracting DOM metadata
(function() {
  'use strict'

  let captureState = {
    active: false,
    mode: null,
    options: {},
    overlay: null,
    selector: null,
    sequentialCaptures: [],
    responsiveCaptures: []
  }

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startCapture') {
      startCapture(message.mode, message.options)
      sendResponse({ success: true })
    } else if (message.action === 'cancelCapture') {
      cancelCapture()
      sendResponse({ success: true })
    }
    return true
  })

  async function startCapture(mode, options) {
    captureState.active = true
    captureState.mode = mode
    captureState.options = options

    try {
      switch (mode) {
        case 'viewport':
          await captureViewport()
          break
        case 'fullpage':
          await captureFullPage()
          break
        case 'element':
          await captureElement()
          break
        case 'region':
          await captureRegion()
          break
        case 'delayed':
          await captureDelayed()
          break
        case 'responsive':
          await captureResponsive()
          break
        case 'sequential':
          await captureSequential()
          break
        default:
          throw new Error(`Unknown mode: ${mode}`)
      }
    } catch (error) {
      chrome.runtime.sendMessage({
        action: 'captureError',
        error: error.message
      })
    }
  }

  function cancelCapture() {
    captureState.active = false
    if (captureState.overlay) {
      captureState.overlay.remove()
      captureState.overlay = null
    }
    if (captureState.selector) {
      captureState.selector.remove()
      captureState.selector = null
    }
  }

  async function captureViewport() {
    const screenshot = await captureScreenshot()
    const metadata = captureState.options.captureMetadata
      ? await extractPageMetadata()
      : null

    sendCaptureComplete({
      image: screenshot,
      metadata: metadata,
      mode: 'viewport'
    })
  }

  async function captureFullPage() {
    chrome.runtime.sendMessage({
      action: 'captureProgress',
      status: 'Capturing full page...'
    })

    // Scroll and stitch strategy
    const originalScroll = { x: window.scrollX, y: window.scrollY }
    const pageHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight
    )
    const pageWidth = Math.max(
      document.documentElement.scrollWidth,
      document.body.scrollWidth
    )
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth

    const screenshots = []
    const steps = Math.ceil(pageHeight / viewportHeight)

    for (let i = 0; i < steps; i++) {
      window.scrollTo(0, i * viewportHeight)
      await new Promise(resolve => setTimeout(resolve, 100)) // Let page settle

      const screenshot = await captureScreenshot()
      screenshots.push(screenshot)

      chrome.runtime.sendMessage({
        action: 'captureProgress',
        status: `Captured ${i + 1} of ${steps} sections...`
      })
    }

    // Restore scroll
    window.scrollTo(originalScroll.x, originalScroll.y)

    // Stitch screenshots (send to background for canvas stitching)
    const result = await new Promise(resolve => {
      chrome.runtime.sendMessage({
        action: 'stitchScreenshots',
        screenshots: screenshots,
        dimensions: { width: viewportWidth, height: pageHeight }
      }, resolve)
    })

    const metadata = captureState.options.captureMetadata
      ? await extractPageMetadata()
      : null

    sendCaptureComplete({
      image: result.stitched,
      metadata: metadata,
      mode: 'fullpage'
    })
  }

  async function captureElement() {
    // Create element selector overlay
    captureState.selector = createElementSelector()
    document.body.appendChild(captureState.selector)

    // Wait for element selection
    return new Promise((resolve) => {
      captureState.selector.addEventListener('elementSelected', async (e) => {
        const element = e.detail.element
        const rect = element.getBoundingClientRect()

        // Scroll element into view if needed
        element.scrollIntoView({ behavior: 'smooth', block: 'center' })
        await new Promise(r => setTimeout(r, 300))

        const screenshot = await captureScreenshot()
        const metadata = captureState.options.captureMetadata
          ? await extractElementMetadata(element)
          : null

        captureState.selector.remove()
        captureState.selector = null

        sendCaptureComplete({
          image: screenshot,
          metadata: metadata,
          element: metadata,
          mode: 'element',
          crop: {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
          }
        })

        resolve()
      })
    })
  }

  async function captureRegion() {
    // Create region selector overlay
    captureState.selector = createRegionSelector()
    document.body.appendChild(captureState.selector)

    return new Promise((resolve) => {
      captureState.selector.addEventListener('regionSelected', async (e) => {
        const region = e.detail.region

        const screenshot = await captureScreenshot()
        const metadata = captureState.options.captureMetadata
          ? await extractPageMetadata()
          : null

        captureState.selector.remove()
        captureState.selector = null

        sendCaptureComplete({
          image: screenshot,
          metadata: metadata,
          mode: 'region',
          crop: region
        })

        resolve()
      })
    })
  }

  async function captureDelayed() {
    const delay = captureState.options.delaySeconds || 3
    const countdown = createCountdownOverlay(delay)
    document.body.appendChild(countdown)

    for (let i = delay; i > 0; i--) {
      countdown.textContent = i
      await new Promise(r => setTimeout(r, 1000))
    }

    countdown.remove()

    const screenshot = await captureScreenshot()
    const metadata = captureState.options.captureMetadata
      ? await extractPageMetadata()
      : null

    sendCaptureComplete({
      image: screenshot,
      metadata: metadata,
      mode: 'delayed'
    })
  }

  async function captureResponsive() {
    const viewports = captureState.options.viewports || ['desktop', 'tablet', 'mobile']
    const presets = {
      desktop: { width: 1920, height: 1080 },
      tablet: { width: 1024, height: 1366 },
      mobile: { width: 390, height: 844 }
    }

    captureState.responsiveCaptures = []

    for (const viewport of viewports) {
      const size = presets[viewport]
      chrome.runtime.sendMessage({
        action: 'captureProgress',
        status: `Capturing ${viewport} viewport...`
      })

      // Request background to resize and capture
      const result = await new Promise(resolve => {
        chrome.runtime.sendMessage({
          action: 'captureWithViewport',
          viewport: size,
          url: window.location.href
        }, resolve)
      })

      if (result.success) {
        captureState.responsiveCaptures.push({
          viewport: viewport,
          size: size,
          image: result.image,
          metadata: captureState.options.captureMetadata
            ? await extractPageMetadata()
            : null
        })
      }
    }

    sendCaptureComplete({
      captures: captureState.responsiveCaptures,
      mode: 'responsive',
      group: true
    })
  }

  async function captureSequential() {
    const stepCount = captureState.options.stepCount || 3
    captureState.sequentialCaptures = []

    // Show step indicator
    const stepIndicator = createStepIndicator(stepCount)
    document.body.appendChild(stepIndicator)

    return new Promise((resolve) => {
      let currentStep = 0

      const captureStep = async () => {
        currentStep++
        stepIndicator.querySelector('.current-step').textContent = currentStep

        const screenshot = await captureScreenshot()
        const metadata = captureState.options.captureMetadata
          ? await extractPageMetadata()
          : null

        captureState.sequentialCaptures.push({
          step: currentStep,
          image: screenshot,
          metadata: metadata
        })

        if (currentStep >= stepCount) {
          stepIndicator.remove()
          sendCaptureComplete({
            captures: captureState.sequentialCaptures,
            mode: 'sequential',
            group: true,
            linked: true
          })
          resolve()
        } else {
          stepIndicator.querySelector('.next-btn').onclick = captureStep
        }
      }

      stepIndicator.querySelector('.next-btn').onclick = captureStep
      captureStep()
    })
  }

  async function captureScreenshot() {
    // Request screenshot from background (uses chrome.tabs.captureVisibleTab)
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'captureTab' }, (response) => {
        resolve(response.dataUrl)
      })
    })
  }

  async function extractPageMetadata() {
    const url = window.location.href
    const route = window.location.pathname
    const viewport = {
      width: window.innerWidth,
      height: window.innerHeight
    }

    // Extract all visible interactive elements
    const elements = Array.from(
      document.querySelectorAll('a, button, input, select, textarea, [role="button"], [role="link"]')
    ).filter(el => isElementVisible(el))
      .map(el => extractElementMetadata(el))

    return {
      url: url,
      route: route,
      viewport: viewport,
      title: document.title,
      platform: 'web',
      theme: detectTheme(),
      elements: captureState.options.stripSensitive
        ? elements.map(sanitizeElement)
        : elements,
      timestamp: Date.now()
    }
  }

  function extractElementMetadata(element) {
    const rect = element.getBoundingClientRect()
    const computedStyle = window.getComputedStyle(element)

    // Build robust selector
    const selector = buildRobustSelector(element)

    // Get all aria attributes
    const ariaAttrs = {}
    for (const attr of element.attributes) {
      if (attr.name.startsWith('aria-') || attr.name.startsWith('data-')) {
        ariaAttrs[attr.name] = attr.value
      }
    }

    // Extract computed styles
    const styles = {
      color: computedStyle.color,
      backgroundColor: computedStyle.backgroundColor,
      fontSize: computedStyle.fontSize,
      fontFamily: computedStyle.fontFamily,
      fontWeight: computedStyle.fontWeight,
      lineHeight: computedStyle.lineHeight,
      padding: {
        top: computedStyle.paddingTop,
        right: computedStyle.paddingRight,
        bottom: computedStyle.paddingBottom,
        left: computedStyle.paddingLeft
      },
      margin: {
        top: computedStyle.marginTop,
        right: computedStyle.marginRight,
        bottom: computedStyle.marginBottom,
        left: computedStyle.marginLeft
      },
      border: {
        width: computedStyle.borderWidth,
        style: computedStyle.borderStyle,
        color: computedStyle.borderColor,
        radius: computedStyle.borderRadius
      },
      display: computedStyle.display,
      position: computedStyle.position,
      boxShadow: computedStyle.boxShadow
    }

    // Parent layout context
    const parent = element.parentElement
    const parentLayout = parent ? {
      display: window.getComputedStyle(parent).display,
      flexDirection: window.getComputedStyle(parent).flexDirection,
      gridTemplateColumns: window.getComputedStyle(parent).gridTemplateColumns
    } : null

    return {
      selector: selector,
      tag: element.tagName.toLowerCase(),
      text: element.textContent?.trim().substring(0, 100),
      role: element.getAttribute('role') || getImplicitRole(element),
      ariaLabel: element.getAttribute('aria-label'),
      ariaAttributes: ariaAttrs,
      bbox: {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        // Normalized to viewport
        normalizedX: rect.left / window.innerWidth,
        normalizedY: rect.top / window.innerHeight,
        normalizedWidth: rect.width / window.innerWidth,
        normalizedHeight: rect.height / window.innerHeight
      },
      styles: styles,
      parentLayout: parentLayout,
      computedStyles: {
        color: computedStyle.color,
        backgroundColor: computedStyle.backgroundColor,
        typography: {
          fontSize: computedStyle.fontSize,
          fontFamily: computedStyle.fontFamily,
          fontWeight: computedStyle.fontWeight,
          lineHeight: computedStyle.lineHeight
        },
        spacing: {
          padding: `${computedStyle.paddingTop} ${computedStyle.paddingRight} ${computedStyle.paddingBottom} ${computedStyle.paddingLeft}`,
          margin: `${computedStyle.marginTop} ${computedStyle.marginRight} ${computedStyle.marginBottom} ${computedStyle.marginLeft}`
        },
        border: {
          width: computedStyle.borderWidth,
          radius: computedStyle.borderRadius,
          color: computedStyle.borderColor
        }
      }
    }
  }

  function buildRobustSelector(element) {
    // Preference order: data-testid > id > unique class > tag path
    const testId = element.getAttribute('data-testid')
    if (testId) {
      return `[data-testid="${testId}"]`
    }

    const id = element.id
    if (id && document.querySelectorAll(`#${id}`).length === 1) {
      return `#${id}`
    }

    // Try to build a unique class-based selector
    if (element.className) {
      const classes = Array.from(element.classList).filter(c => !c.match(/^(active|hover|focus)/))
      for (const cls of classes) {
        const selector = `${element.tagName.toLowerCase()}.${cls}`
        if (document.querySelectorAll(selector).length === 1) {
          return selector
        }
      }
    }

    // Build path from body
    const path = []
    let current = element
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase()

      if (current.id) {
        selector += `#${current.id}`
        path.unshift(selector)
        break
      }

      const siblings = Array.from(current.parentNode?.children || [])
        .filter(el => el.tagName === current.tagName)
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1
        selector += `:nth-of-type(${index})`
      }

      path.unshift(selector)
      current = current.parentElement
    }

    return path.join(' > ')
  }

  function sanitizeElement(element) {
    // Strip sensitive form values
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

  function isElementVisible(element) {
    const rect = element.getBoundingClientRect()
    const style = window.getComputedStyle(element)

    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0'
    )
  }

  function getImplicitRole(element) {
    const tag = element.tagName.toLowerCase()
    const roleMap = {
      a: 'link',
      button: 'button',
      input: 'textbox',
      select: 'combobox',
      textarea: 'textbox',
      img: 'img',
      nav: 'navigation',
      main: 'main',
      header: 'banner',
      footer: 'contentinfo'
    }
    return roleMap[tag] || null
  }

  function detectTheme() {
    const bgColor = window.getComputedStyle(document.body).backgroundColor
    const rgb = bgColor.match(/\d+/g)?.map(Number) || [255, 255, 255]
    const brightness = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000
    return brightness > 128 ? 'light' : 'dark'
  }

  function createElementSelector() {
    const overlay = document.createElement('div')
    overlay.id = 'crackup-element-selector'
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 2147483647;
      cursor: crosshair;
      background: rgba(99, 102, 241, 0.1);
    `

    let highlighted = null

    overlay.addEventListener('mousemove', (e) => {
      const target = document.elementFromPoint(e.clientX, e.clientY)
      if (target && target !== overlay && target !== highlighted) {
        if (highlighted) {
          highlighted.style.outline = ''
        }
        highlighted = target
        highlighted.style.outline = '2px solid #6366f1'
      }
    })

    overlay.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()

      const target = document.elementFromPoint(e.clientX, e.clientY)
      if (target && target !== overlay) {
        if (highlighted) {
          highlighted.style.outline = ''
        }
        overlay.dispatchEvent(new CustomEvent('elementSelected', {
          detail: { element: target }
        }))
      }
    })

    return overlay
  }

  function createRegionSelector() {
    const overlay = document.createElement('div')
    overlay.id = 'crackup-region-selector'
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 2147483647;
      cursor: crosshair;
      background: rgba(99, 102, 241, 0.05);
    `

    const selection = document.createElement('div')
    selection.style.cssText = `
      position: absolute;
      border: 2px dashed #6366f1;
      background: rgba(99, 102, 241, 0.1);
      pointer-events: none;
    `
    overlay.appendChild(selection)

    let startX, startY, isDrawing = false

    overlay.addEventListener('mousedown', (e) => {
      startX = e.clientX
      startY = e.clientY
      isDrawing = true
      selection.style.left = startX + 'px'
      selection.style.top = startY + 'px'
      selection.style.width = '0'
      selection.style.height = '0'
    })

    overlay.addEventListener('mousemove', (e) => {
      if (!isDrawing) return

      const currentX = e.clientX
      const currentY = e.clientY
      const width = Math.abs(currentX - startX)
      const height = Math.abs(currentY - startY)
      const left = Math.min(startX, currentX)
      const top = Math.min(startY, currentY)

      selection.style.left = left + 'px'
      selection.style.top = top + 'px'
      selection.style.width = width + 'px'
      selection.style.height = height + 'px'
    })

    overlay.addEventListener('mouseup', (e) => {
      if (!isDrawing) return
      isDrawing = false

      const rect = selection.getBoundingClientRect()
      overlay.dispatchEvent(new CustomEvent('regionSelected', {
        detail: {
          region: {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
          }
        }
      }))
    })

    return overlay
  }

  function createCountdownOverlay(seconds) {
    const overlay = document.createElement('div')
    overlay.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      z-index: 2147483647;
      font-size: 120px;
      font-weight: bold;
      color: #6366f1;
      text-shadow: 0 0 20px rgba(99, 102, 241, 0.5);
      pointer-events: none;
    `
    overlay.textContent = seconds
    return overlay
  }

  function createStepIndicator(totalSteps) {
    const indicator = document.createElement('div')
    indicator.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 2147483647;
      padding: 16px 24px;
      background: white;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      font-family: system-ui, sans-serif;
    `

    indicator.innerHTML = `
      <div style="margin-bottom: 8px; font-size: 14px; color: #666;">
        Step <span class="current-step">0</span> of ${totalSteps}
      </div>
      <button class="next-btn" style="
        padding: 8px 16px;
        background: #6366f1;
        color: white;
        border: none;
        border-radius: 6px;
        cursor: pointer;
        font-size: 14px;
        font-weight: 500;
      ">Capture Step</button>
    `

    return indicator
  }

  function sendCaptureComplete(data) {
    chrome.runtime.sendMessage({
      action: 'captureComplete',
      data: data
    })
  }
})()
