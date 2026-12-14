// Popup UI controller for capture modes and settings
let currentMode = 'viewport'
let captureState = {
  mode: 'viewport',
  captureMetadata: true,
  stripSensitive: true,
  delaySeconds: 3,
  viewports: ['desktop', 'tablet', 'mobile'],
  stepCount: 3,
  currentStep: 0
}

// Initialize popup
document.addEventListener('DOMContentLoaded', () => {
  loadSettings()
  attachEventListeners()
  updateStatus()
})

function loadSettings() {
  chrome.storage.local.get(['captureSettings'], (result) => {
    if (result.captureSettings) {
      Object.assign(captureState, result.captureSettings)
      applySettings()
    }
  })
}

function saveSettings() {
  chrome.storage.local.set({ captureSettings: captureState })
}

function applySettings() {
  document.getElementById('captureMetadata').checked = captureState.captureMetadata
  document.getElementById('stripSensitive').checked = captureState.stripSensitive
  document.getElementById('delaySeconds').value = captureState.delaySeconds
  document.getElementById('stepCount').value = captureState.stepCount

  // Apply active mode
  const modeBtn = document.querySelector(`[data-mode="${captureState.mode}"]`)
  if (modeBtn) {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'))
    modeBtn.classList.add('active')
    showModeConfig(captureState.mode)
  }
}

function attachEventListeners() {
  // Mode selection
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode
      selectMode(mode)
    })
  })

  // Settings
  document.getElementById('captureMetadata').addEventListener('change', (e) => {
    captureState.captureMetadata = e.target.checked
    saveSettings()
  })

  document.getElementById('stripSensitive').addEventListener('change', (e) => {
    captureState.stripSensitive = e.target.checked
    saveSettings()
  })

  document.getElementById('delaySeconds').addEventListener('change', (e) => {
    captureState.delaySeconds = parseInt(e.target.value, 10)
    saveSettings()
  })

  document.getElementById('stepCount').addEventListener('change', (e) => {
    captureState.stepCount = parseInt(e.target.value, 10)
    saveSettings()
  })

  // Viewport checkboxes
  document.querySelectorAll('.viewport-checks input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => {
      captureState.viewports = Array.from(
        document.querySelectorAll('.viewport-checks input:checked')
      ).map(el => el.value)
      saveSettings()
    })
  })

  // Actions
  document.getElementById('captureBtn').addEventListener('click', startCapture)
  document.getElementById('cancelBtn').addEventListener('click', cancelCapture)
  document.getElementById('sendBtn').addEventListener('click', sendToCrackup)
  document.getElementById('retryBtn').addEventListener('click', retryCapture)
}

function selectMode(mode) {
  captureState.mode = mode
  currentMode = mode

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode)
  })

  showModeConfig(mode)
  saveSettings()
}

function showModeConfig(mode) {
  document.getElementById('delayConfig').classList.toggle('hidden', mode !== 'delayed')
  document.getElementById('responsiveConfig').classList.toggle('hidden', mode !== 'responsive')
  document.getElementById('sequentialConfig').classList.toggle('hidden', mode !== 'sequential')
}

async function startCapture() {
  const captureBtn = document.getElementById('captureBtn')
  captureBtn.disabled = true
  captureBtn.textContent = 'Capturing...'

  try {
    // Get current tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })

    if (!tab) {
      throw new Error('No active tab found')
    }

    // Request permissions if needed
    const hasPermission = await chrome.permissions.contains({
      permissions: ['activeTab', 'scripting']
    })

    if (!hasPermission) {
      setStatus('Requesting permissions...', 'warning')
      await chrome.permissions.request({
        permissions: ['activeTab', 'scripting']
      })
    }

    // Send capture message to content script
    const message = {
      action: 'startCapture',
      mode: captureState.mode,
      options: {
        captureMetadata: captureState.captureMetadata,
        stripSensitive: captureState.stripSensitive,
        delaySeconds: captureState.delaySeconds,
        viewports: captureState.viewports,
        stepCount: captureState.stepCount
      }
    }

    chrome.tabs.sendMessage(tab.id, message, (response) => {
      if (chrome.runtime.lastError) {
        // Content script not injected yet, inject it
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content/capture.js']
        }, () => {
          // Try again after injection
          chrome.tabs.sendMessage(tab.id, message, handleCaptureResponse)
        })
      } else {
        handleCaptureResponse(response)
      }
    })
  } catch (error) {
    setStatus(`Error: ${error.message}`, 'error')
    captureBtn.disabled = false
    captureBtn.textContent = 'Start Capture'
  }
}

function handleCaptureResponse(response) {
  const captureBtn = document.getElementById('captureBtn')

  if (response && response.success) {
    if (response.preview) {
      showPreview(response)
    } else {
      setStatus('Capture started', 'success')
      if (captureState.mode === 'element' || captureState.mode === 'region') {
        setStatus('Select on the page...', 'warning')
      }
    }
  } else {
    setStatus(`Capture failed: ${response?.error || 'Unknown error'}`, 'error')
    captureBtn.disabled = false
    captureBtn.textContent = 'Start Capture'
  }
}

function showPreview(captureData) {
  const preview = document.getElementById('preview')
  const previewContent = document.getElementById('previewContent')

  // Store for sending
  preview.dataset.captureData = JSON.stringify(captureData)

  // Build preview
  let html = '<div class="preview-info">'

  if (captureData.image) {
    html += `<img src="${captureData.image}" style="max-width: 100%; border-radius: 4px; margin-bottom: 8px;" alt="Captured screen">`
  }

  if (captureData.metadata) {
    const meta = captureData.metadata
    html += '<div class="metadata-summary">'
    html += `<p><strong>URL:</strong> ${meta.url || 'Unknown'}</p>`
    html += `<p><strong>Viewport:</strong> ${meta.viewport?.width || 0}×${meta.viewport?.height || 0}</p>`
    if (meta.selector) {
      html += `<p><strong>Selector:</strong> <code>${meta.selector}</code></p>`
    }
    if (meta.elements) {
      html += `<p><strong>Elements:</strong> ${meta.elements.length} captured</p>`
    }
    html += '</div>'
  }

  html += '</div>'
  previewContent.innerHTML = html
  preview.classList.remove('hidden')

  document.getElementById('captureBtn').classList.add('hidden')
}

function sendToCrackup() {
  const preview = document.getElementById('preview')
  const captureData = JSON.parse(preview.dataset.captureData || '{}')

  setStatus('Sending to Crackup...', 'warning')

  // Send to background script to relay to Crackup
  chrome.runtime.sendMessage({
    action: 'sendToCrackup',
    data: captureData
  }, (response) => {
    if (response && response.success) {
      setStatus('Sent successfully!', 'success')
      setTimeout(() => window.close(), 1500)
    } else {
      setStatus(`Failed to send: ${response?.error || 'Unknown error'}`, 'error')
    }
  })
}

function retryCapture() {
  document.getElementById('preview').classList.add('hidden')
  document.getElementById('captureBtn').classList.remove('hidden')
  document.getElementById('captureBtn').disabled = false
  document.getElementById('captureBtn').textContent = 'Start Capture'
  setStatus('Ready to capture', 'success')
}

function cancelCapture() {
  // Send cancel to content script
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (tab) {
      chrome.tabs.sendMessage(tab.id, { action: 'cancelCapture' })
    }
  })

  document.getElementById('cancelBtn').classList.add('hidden')
  document.getElementById('captureBtn').disabled = false
  document.getElementById('captureBtn').textContent = 'Start Capture'
  setStatus('Capture cancelled', 'warning')
}

function setStatus(text, type = 'success') {
  const status = document.getElementById('status')
  const statusText = status.querySelector('.status-text')

  statusText.textContent = text
  status.className = 'status ' + type
}

function updateStatus() {
  // Check if connected to Crackup
  chrome.runtime.sendMessage({ action: 'checkConnection' }, (response) => {
    if (response && response.connected) {
      setStatus('Connected to Crackup', 'success')
    } else {
      setStatus('Not connected - Open Crackup workspace', 'warning')
    }
  })
}

// Listen for messages from background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'captureProgress') {
    setStatus(message.status, 'warning')
  } else if (message.action === 'captureComplete') {
    showPreview(message.data)
  } else if (message.action === 'captureError') {
    setStatus(`Error: ${message.error}`, 'error')
    document.getElementById('captureBtn').disabled = false
    document.getElementById('captureBtn').textContent = 'Start Capture'
  }
})
