// App-side bridge receiver for extension captures (M10)
// Secure postMessage channel with validation through applyIntent
import { applyIntent, normalizeIntent, screenInfo } from './intent.ts'
import { isRaster, checkIntentData } from './safeData.js'
import { uid } from './model.js'

// Per-session nonce for pairing security
let sessionNonce = null
let bridgeReady = false

export function initBridge(commit, getProject) {
  if (bridgeReady) return

  // Generate session nonce
  sessionNonce = generateNonce()
  bridgeReady = true

  // Listen for extension messages
  window.addEventListener('message', async (event) => {
    // Validate origin for localhost and production
    const allowedOrigins = [
      window.location.origin,
      'http://localhost:5205',
      'https://crackup-studio.netlify.app'
    ]

    if (!allowedOrigins.includes(event.origin)) {
      return
    }

    const message = event.data
    if (message.action !== 'crackupReceiveCapture') {
      return
    }

    if (message.source !== 'crackup-extension') {
      return
    }

    // Validate nonce (if set)
    if (sessionNonce && message.nonce && message.nonce !== sessionNonce) {
      console.warn('Bridge: Invalid nonce, rejecting capture')
      return
    }

    try {
      await handleExtensionCapture(message.data, commit, getProject)
    } catch (error) {
      console.error('Bridge: Failed to handle capture:', error)
      showBridgeError('Failed to process capture: ' + error.message)
    }
  })

  // Register with extension if present
  if (window.chrome?.runtime) {
    try {
      chrome.runtime.sendMessage({
        action: 'registerCrackup',
        nonce: sessionNonce
      })
    } catch (e) {
      // Extension not installed, silent fail
    }
  }

  console.log('Bridge initialized with nonce:', sessionNonce)
}

async function handleExtensionCapture(data, commit, getProject) {
  const project = getProject()

  if (!project) {
    throw new Error('No active project')
  }

  // Validate capture data structure
  if (!data.image) {
    throw new Error('No image in capture data')
  }

  // Check if image is valid raster
  if (!isRaster(data.image)) {
    throw new Error('Invalid image format')
  }

  // Handle different capture modes
  if (data.mode === 'responsive' || data.mode === 'sequential') {
    // Multiple captures - create a group
    await handleMultiCapture(data, commit, project)
  } else {
    // Single capture
    await handleSingleCapture(data, commit, project)
  }
}

async function handleSingleCapture(data, commit, project) {
  const { image, metadata, mode, crop } = data

  // Check for existing screen with matching route
  const existingScreen = metadata?.route
    ? findScreenByRoute(project, metadata.route)
    : null

  if (existingScreen) {
    // Offer revision flow
    const shouldRevise = await confirmRevision(existingScreen, metadata)

    if (shouldRevise) {
      await createRevision(existingScreen, image, metadata, commit, project)
      showBridgeSuccess('Sent as new revision for review')
      return
    }
  }

  // Create new screen
  const frameId = uid()
  const imageItem = {
    id: uid(),
    type: 'image',
    x: 100,
    y: 100,
    w: 800,
    h: 600,
    src: image,
    crop: crop ? [
      crop.x / data.viewport?.width || 0,
      crop.y / data.viewport?.height || 0,
      crop.width / data.viewport?.width || 1,
      crop.height / data.viewport?.height || 1
    ] : undefined
  }

  const frame = {
    id: frameId,
    type: 'frame',
    x: 50,
    y: 50,
    w: imageItem.w + 48,
    h: imageItem.h + 48,
    name: metadata?.title || 'Captured Screen',
    device: inferDevice(metadata?.viewport)
  }

  // Build screen metadata with extension context
  const screenData = {
    name: metadata?.title || frame.name,
    route: metadata?.route || '',
    platform: metadata?.platform || 'web',
    theme: metadata?.theme || 'light',
    viewport: metadata?.viewport ? `${metadata.viewport.width}×${metadata.viewport.height}` : '',
    notes: buildCaptureNotes(data)
  }

  // Store DOM metadata in new intent field (extension context)
  const extensionData = metadata ? {
    source: 'extension',
    captureMode: mode,
    timestamp: metadata.timestamp || Date.now(),
    url: metadata.url,
    viewport: metadata.viewport,
    elements: metadata.elements || [],
    theme: metadata.theme
  } : null

  // Apply through intent guard
  commit((state) => {
    const nextItems = [...state.items, frame, imageItem]

    // Create screen record with extension data
    const nextIntent = state.intent ? { ...state.intent } : {
      schemaVersion: 4,
      seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
      screens: {},
      annotations: [],
      references: [],
      links: [],
      rules: {},
      revisions: [],
      components: [],
      groups: [],
      redactions: [],
      extensionCaptures: {} // M10 field
    }

    // Ensure extensionCaptures exists
    if (!nextIntent.extensionCaptures) {
      nextIntent.extensionCaptures = {}
    }

    // Add screen
    nextIntent.screens[frameId] = screenData

    // Store extension metadata
    if (extensionData) {
      nextIntent.extensionCaptures[frameId] = extensionData
    }

    // Validate through applyIntent
    const result = applyIntent({ ...state, items: nextItems }, nextIntent)

    if (!result.ok) {
      throw new Error(result.message || 'Failed to apply intent')
    }

    return {
      ...state,
      items: nextItems,
      intent: result.intent
    }
  })

  showBridgeSuccess(`Captured ${mode} screen`)
}

async function handleMultiCapture(data, commit, project) {
  const { captures, mode, group, linked } = data

  if (!captures || captures.length === 0) {
    throw new Error('No captures in multi-capture data')
  }

  const frames = []
  let xOffset = 100

  for (const capture of captures) {
    const frameId = uid()
    const imageItem = {
      id: uid(),
      type: 'image',
      x: xOffset + 24,
      y: 124,
      w: 800,
      h: 600,
      src: capture.image
    }

    const frameName = mode === 'responsive'
      ? `${capture.viewport} - ${capture.metadata?.title || 'Screen'}`
      : `Step ${capture.step} - ${capture.metadata?.title || 'Screen'}`

    const frame = {
      id: frameId,
      type: 'frame',
      x: xOffset,
      y: 100,
      w: imageItem.w + 48,
      h: imageItem.h + 48,
      name: frameName,
      device: inferDevice(capture.metadata?.viewport)
    }

    frames.push({ frame, imageItem, frameId, metadata: capture.metadata })
    xOffset += frame.w + 50
  }

  commit((state) => {
    const allItems = []
    const nextIntent = state.intent ? { ...state.intent } : {
      schemaVersion: 4,
      seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
      screens: {},
      annotations: [],
      references: [],
      links: [],
      rules: {},
      revisions: [],
      components: [],
      groups: [],
      redactions: [],
      extensionCaptures: {}
    }

    if (!nextIntent.extensionCaptures) {
      nextIntent.extensionCaptures = {}
    }

    // Create group if requested
    let groupId = null
    if (group) {
      groupId = uid()
      if (!nextIntent.groups) {
        nextIntent.groups = []
      }
      nextIntent.groups.push({
        id: groupId,
        name: `${mode} capture - ${new Date().toLocaleString()}`,
        screens: frames.map(f => f.frameId)
      })
    }

    // Add all frames and screens
    for (const { frame, imageItem, frameId, metadata } of frames) {
      allItems.push(frame, imageItem)

      nextIntent.screens[frameId] = {
        name: frame.name,
        route: metadata?.route || '',
        platform: metadata?.platform || 'web',
        theme: metadata?.theme || 'light',
        viewport: metadata?.viewport ? `${metadata.viewport.width}×${metadata.viewport.height}` : ''
      }

      if (metadata) {
        nextIntent.extensionCaptures[frameId] = {
          source: 'extension',
          captureMode: mode,
          timestamp: metadata.timestamp || Date.now(),
          url: metadata.url,
          viewport: metadata.viewport,
          elements: metadata.elements || []
        }
      }
    }

    const result = applyIntent({ ...state, items: [...state.items, ...allItems] }, nextIntent)

    if (!result.ok) {
      throw new Error(result.message || 'Failed to apply multi-capture intent')
    }

    return {
      ...state,
      items: [...state.items, ...allItems],
      intent: result.intent
    }
  })

  showBridgeSuccess(`Captured ${captures.length} ${mode} screens`)
}

async function createRevision(existingScreen, image, metadata, commit, project) {
  // For M7 integration: create revision entry
  // Simplified for M10 - just document the pattern

  const revisionNote = `Extension capture: ${metadata?.url || 'Unknown URL'}\nTimestamp: ${new Date().toLocaleString()}`

  commit((state) => {
    const nextIntent = { ...state.intent }

    if (!nextIntent.revisions) {
      nextIntent.revisions = []
    }

    const revisionId = uid()
    nextIntent.revisions.push({
      id: revisionId,
      code: `REV-${String(nextIntent.seq.REV + 1).padStart(3, '0')}`,
      screen: existingScreen.id,
      image: image,
      metadata: metadata,
      notes: revisionNote,
      created: Date.now(),
      updated: Date.now()
    })

    nextIntent.seq.REV += 1

    const result = applyIntent(state, nextIntent)

    if (!result.ok) {
      throw new Error(result.message || 'Failed to create revision')
    }

    return {
      ...state,
      intent: result.intent
    }
  })
}

function findScreenByRoute(project, route) {
  if (!project.intent?.screens) return null

  for (const [frameId, screen] of Object.entries(project.intent.screens)) {
    if (screen.route === route) {
      const frame = project.items.find(item => String(item.id) === frameId)
      return frame ? { id: frameId, frame, screen } : null
    }
  }

  return null
}

function inferDevice(viewport) {
  if (!viewport) return undefined

  const width = viewport.width

  if (width >= 1920) return 'Desktop 1920×1080'
  if (width >= 1280) return 'Desktop 1280×800'
  if (width >= 1024) return 'iPad Pro 1024×1366'
  if (width >= 768) return 'iPad 768×1024'
  if (width >= 390) return 'iPhone 14 Pro 390×844'

  return undefined
}

function buildCaptureNotes(data) {
  const lines = []
  lines.push('Captured via Crackup Extension')
  lines.push(`Mode: ${data.mode}`)

  if (data.metadata?.url) {
    lines.push(`URL: ${data.metadata.url}`)
  }

  if (data.metadata?.elements) {
    lines.push(`Interactive elements: ${data.metadata.elements.length}`)
  }

  return lines.join('\n')
}

async function confirmRevision(existingScreen, metadata) {
  // For now, auto-confirm revisions
  // In production UI, this would show a dialog
  return true
}

function showBridgeSuccess(message) {
  // TODO: Integrate with app's notification system
  console.log('Bridge success:', message)

  // Show temporary toast
  const toast = document.createElement('div')
  toast.textContent = message
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    padding: 12px 20px;
    background: #10b981;
    color: white;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    z-index: 10000;
    font-family: system-ui, sans-serif;
    font-size: 14px;
  `

  document.body.appendChild(toast)
  setTimeout(() => toast.remove(), 3000)
}

function showBridgeError(message) {
  console.error('Bridge error:', message)

  const toast = document.createElement('div')
  toast.textContent = message
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    padding: 12px 20px;
    background: #ef4444;
    color: white;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    z-index: 10000;
    font-family: system-ui, sans-serif;
    font-size: 14px;
  `

  document.body.appendChild(toast)
  setTimeout(() => toast.remove(), 5000)
}

function generateNonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}
