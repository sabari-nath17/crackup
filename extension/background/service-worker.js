// Background service worker for orchestrating captures and bridge communication
let crackupConnection = {
  connected: false,
  tabId: null,
  nonce: null
}

// Listen for extension installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('Crackup Capture extension installed')
})

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'captureTab') {
    captureVisibleTab().then(sendResponse)
    return true
  } else if (message.action === 'stitchScreenshots') {
    stitchScreenshots(message.screenshots, message.dimensions).then(sendResponse)
    return true
  } else if (message.action === 'captureWithViewport') {
    captureWithViewport(message.viewport, message.url).then(sendResponse)
    return true
  } else if (message.action === 'sendToCrackup') {
    sendToCrackup(message.data).then(sendResponse)
    return true
  } else if (message.action === 'checkConnection') {
    sendResponse({ connected: crackupConnection.connected })
    return false
  } else if (message.action === 'registerCrackup') {
    // Called by Crackup app when it's ready to receive
    crackupConnection.connected = true
    crackupConnection.tabId = sender.tab?.id
    crackupConnection.nonce = message.nonce
    sendResponse({ success: true })
    return false
  }
})

async function captureVisibleTab() {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(null, {
      format: 'png',
      quality: 100
    })
    return { dataUrl }
  } catch (error) {
    console.error('Failed to capture tab:', error)
    return { error: error.message }
  }
}

async function stitchScreenshots(screenshots, dimensions) {
  try {
    // Create offscreen canvas for stitching
    const canvas = new OffscreenCanvas(dimensions.width, dimensions.height)
    const ctx = canvas.getContext('2d')

    // Load and draw each screenshot
    let yOffset = 0
    for (const dataUrl of screenshots) {
      const img = await loadImage(dataUrl)
      ctx.drawImage(img, 0, yOffset)
      yOffset += img.height
    }

    // Convert to data URL
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const stitched = await blobToDataUrl(blob)

    return { stitched }
  } catch (error) {
    console.error('Failed to stitch screenshots:', error)
    return { error: error.message }
  }
}

async function captureWithViewport(viewport, url) {
  try {
    // Create new window with specific viewport
    const window = await chrome.windows.create({
      url: url,
      width: viewport.width,
      height: viewport.height,
      type: 'popup'
    })

    // Wait for page to load
    await new Promise(resolve => setTimeout(resolve, 2000))

    // Capture
    const dataUrl = await chrome.tabs.captureVisibleTab(window.id, {
      format: 'png',
      quality: 100
    })

    // Close window
    await chrome.windows.remove(window.id)

    return { success: true, image: dataUrl }
  } catch (error) {
    console.error('Failed to capture with viewport:', error)
    return { success: false, error: error.message }
  }
}

async function sendToCrackup(data) {
  try {
    if (!crackupConnection.connected || !crackupConnection.tabId) {
      // Try to find Crackup tab
      const tabs = await chrome.tabs.query({ url: ['http://localhost:5205/*', 'https://crackup-studio.netlify.app/*'] })

      if (tabs.length > 0) {
        crackupConnection.tabId = tabs[0].id
        crackupConnection.connected = true
      } else {
        return {
          success: false,
          error: 'Crackup workspace not found. Please open Crackup in a tab.'
        }
      }
    }

    // Send message to Crackup tab
    await chrome.tabs.sendMessage(crackupConnection.tabId, {
      action: 'crackupReceiveCapture',
      data: data,
      nonce: crackupConnection.nonce,
      source: 'crackup-extension'
    })

    return { success: true }
  } catch (error) {
    console.error('Failed to send to Crackup:', error)
    crackupConnection.connected = false
    return {
      success: false,
      error: 'Failed to communicate with Crackup. Make sure the workspace is open.'
    }
  }
}

// Helper functions
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = dataUrl
  })
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
