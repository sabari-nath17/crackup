// Popup: choose a mode and start. It closes as soon as the page takes focus, so
// the work and the review live in the background worker and the review tab.
const settings = { mode: 'viewport', metadata: true, delaySeconds: 3, stepCount: 3, viewports: ['desktop', 'tablet', 'mobile'] }
const $ = (id) => document.getElementById(id)
const NEEDS_PAGE = ['element', 'region', 'sequential', 'delayed']

function setStatus(text, kind = 'ok') {
  $('status').className = 'status ' + (kind === 'error' ? 'error' : kind === 'busy' ? 'busy' : kind === 'warning' ? 'warning' : 'ok')
  document.querySelector('.status-text').textContent = text
}

async function load() {
  const saved = await chrome.storage.local.get('captureSettings')
  Object.assign(settings, saved.captureSettings || {})
  $('captureMetadata').checked = settings.metadata !== false
  $('delaySeconds').value = settings.delaySeconds
  $('stepCount').value = settings.stepCount
  document.querySelectorAll('.viewport-checks input').forEach((cb) => (cb.checked = settings.viewports.includes(cb.value)))
  select(settings.mode, false)
  refresh()
}
const save = () => chrome.storage.local.set({ captureSettings: settings })

function select(mode, persist = true) {
  settings.mode = mode
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode)
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode))
  })
  $('delayConfig').classList.toggle('hidden', mode !== 'delayed')
  $('responsiveConfig').classList.toggle('hidden', mode !== 'responsive')
  $('sequentialConfig').classList.toggle('hidden', mode !== 'sequential')
  if (persist) save()
}

async function refresh() {
  const state = await chrome.runtime.sendMessage({ action: 'state' }).catch(() => null)
  if (!state) return
  if (state.status && state.status.text) setStatus(state.status.text, state.status.kind)
  $('targets').textContent = state.tabs.length
    ? 'Crackup is open at ' + state.tabs.map((t) => t.origin).join(', ')
    : 'Open Crackup in a tab to send captures.'
}

async function start() {
  const button = $('captureBtn')
  button.disabled = true
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || tab.id == null) throw new Error('No active tab.')
    if (/^(chrome|edge|about|chrome-extension):/.test(tab.url || '')) throw new Error('Browser pages cannot be captured.')
    if (settings.mode === 'responsive') {
      // Responsive capture reopens the page in new windows: ask for its origin on demand.
      const origin = new URL(tab.url).origin + '/*'
      if (!(await chrome.permissions.contains({ origins: [origin] })) && !(await chrome.permissions.request({ origins: [origin] })))
        throw new Error('Responsive capture needs access to this site.')
    }
    const reply = await chrome.runtime.sendMessage({
      action: 'start',
      tabId: tab.id,
      mode: settings.mode,
      options: { metadata: settings.metadata, delaySeconds: settings.delaySeconds, stepCount: settings.stepCount, viewports: settings.viewports },
    })
    if (!reply || !reply.ok) throw new Error((reply && reply.error) || 'Could not start.')
    setStatus('Capturing…', 'busy')
    if (NEEDS_PAGE.includes(settings.mode)) window.close()
  } catch (e) {
    setStatus(e.message, 'error')
  } finally {
    button.disabled = false
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => select(b.dataset.mode)))
  $('captureMetadata').addEventListener('change', (e) => ((settings.metadata = e.target.checked), save()))
  $('delaySeconds').addEventListener('change', (e) => ((settings.delaySeconds = Math.min(10, Math.max(1, parseInt(e.target.value, 10) || 3))), save()))
  $('stepCount').addEventListener('change', (e) => ((settings.stepCount = Math.min(10, Math.max(2, parseInt(e.target.value, 10) || 3))), save()))
  document.querySelectorAll('.viewport-checks input').forEach((cb) =>
    cb.addEventListener('change', () => {
      settings.viewports = [...document.querySelectorAll('.viewport-checks input:checked')].map((el) => el.value)
      save()
    }),
  )
  $('captureBtn').addEventListener('click', start)
  load()
})
chrome.runtime.onMessage.addListener((m) => {
  if (m && m.action === 'status' && m.status) setStatus(m.status.text, m.status.kind)
})
