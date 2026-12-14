// Capture orchestration and the review handoff (M10). The popup closes the moment
// the user clicks into the page, so everything that must outlive it lives here.
// Nothing is sent anywhere until the user presses Send on the review page.

const PRESETS = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 1024, height: 1366 },
  mobile: { width: 390, height: 844 },
}
const MAX_FULLPAGE = 12000 // CSS px, so the stitched canvas stays inside browser limits
const MODES = ['viewport', 'fullpage', 'element', 'region', 'delayed', 'responsive', 'sequential']

let pending = null // { id, capture }
let status = { text: '', kind: 'idle' }
const crackupTabs = new Map() // tabId -> { origin, title, at }

const session = chrome.storage.session
async function remember() {
  try {
    await session.set({ crackupTabs: [...crackupTabs], status })
  } catch (e) {}
}
const ready = (async () => {
  try {
    const saved = await session.get(['crackupTabs', 'status', 'pending'])
    for (const [id, v] of saved.crackupTabs || []) if (!crackupTabs.has(id)) crackupTabs.set(id, v)
    if (saved.status) status = saved.status
    if (saved.pending && !pending) pending = saved.pending
  } catch (e) {}
})()

function setStatus(text, kind = 'idle') {
  status = { text, kind }
  remember()
  chrome.runtime.sendMessage({ action: 'status', status }).catch(() => {})
  chrome.action.setBadgeText({ text: kind === 'error' ? '!' : kind === 'busy' ? '…' : '' }).catch(() => {})
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (crackupTabs.delete(tabId)) remember()
})

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // Extension pages (popup, review) are not "the page": only content scripts are.
  const fromPage = !!sender.tab && !String(sender.url || '').startsWith(chrome.runtime.getURL(''))
  const own = sender.id === chrome.runtime.id
  if (!own || !message) return
  handle(message, sender, fromPage).then(respond, (e) => respond({ ok: false, error: String((e && e.message) || e) }))
  return true
})

async function handle(message, sender, fromPage) {
  await ready
  switch (message.action) {
    // Only the relay content script (on a Crackup origin) may register a tab.
    case 'relayReady':
      if (!fromPage) return { ok: false }
      crackupTabs.set(sender.tab.id, { origin: String(message.origin), title: String(message.title || ''), at: Date.now() })
      remember()
      return { ok: true }
    case 'state':
      return { status, tabs: tabList(), pending: !!pending }
    case 'start':
      if (fromPage) return { ok: false }
      start(message).catch((e) => setStatus('Capture failed: ' + e.message, 'error'))
      return { ok: true }
    case 'getPending':
      if (fromPage) return { ok: false }
      return pending ? { ok: true, id: pending.id, capture: pending.capture, tabs: tabList() } : { ok: false }
    case 'discard':
      if (fromPage) return { ok: false }
      pending = null
      session.remove('pending').catch(() => {})
      setStatus('')
      return { ok: true }
    case 'send':
      if (fromPage) return { ok: false }
      return deliver(message.tabId, message.id)
    default:
      return { ok: false, error: 'Unknown action' }
  }
}

function tabList() {
  return [...crackupTabs].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.at - a.at)
}

async function deliver(tabId, id) {
  if (!pending || pending.id !== id) return { ok: false, error: 'This capture is no longer pending.' }
  if (!crackupTabs.has(tabId)) return { ok: false, error: 'Open Crackup in a tab, then try again.' }
  const { capture } = pending
  const payload = {
    v: 1,
    mode: capture.mode,
    group: capture.group === true,
    linked: capture.linked === true,
    captures: capture.captures,
  }
  try {
    const result = await chrome.tabs.sendMessage(tabId, { action: 'deliver', id, payload })
    if (result && result.ok) {
      pending = null
      session.remove('pending').catch(() => {})
      setStatus('Sent to Crackup.', 'ok')
    }
    return result || { ok: false, error: 'No answer from Crackup.' }
  } catch (e) {
    crackupTabs.delete(tabId)
    remember()
    return { ok: false, error: 'Could not reach Crackup. Reload that tab and try again.' }
  }
}

// ---- capture ----

const call = async (tabId, name, ...args) => {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (n, a) => globalThis.CrackupPage[n](...a),
    args: [name, args],
  })
  return r && r.result
}
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['lib/meta.js', 'content/page.js'] })
}

let lastShot = 0
async function shot(windowId) {
  // captureVisibleTab allows two calls a second.
  const wait = lastShot + 600 - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  lastShot = Date.now()
  return chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
}
async function bitmapOf(dataUrl) {
  return createImageBitmap(await (await fetch(dataUrl)).blob())
}
async function toDataUrl(canvas) {
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return 'data:image/png;base64,' + btoa(s)
}
async function crop(dataUrl, rect, scale) {
  const bmp = await bitmapOf(dataUrl)
  const x = Math.max(0, Math.round(rect.x * scale)), y = Math.max(0, Math.round(rect.y * scale))
  const w = Math.min(bmp.width - x, Math.round(rect.w * scale)), h = Math.min(bmp.height - y, Math.round(rect.h * scale))
  if (w < 2 || h < 2) throw new Error('The selection is outside the visible page.')
  const canvas = new OffscreenCanvas(w, h)
  canvas.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, w, h)
  return { image: await toDataUrl(canvas), size: { w, h } }
}
async function sizeOf(dataUrl) {
  const b = await bitmapOf(dataUrl)
  return { w: b.width, h: b.height }
}

async function start({ tabId, windowId, mode, options = {} }) {
  if (!MODES.includes(mode)) throw new Error('Unknown capture mode.')
  pending = null
  setStatus('Capturing…', 'busy')
  const delay = Math.min(10, Math.max(1, Number(options.delaySeconds) || 3))
  const steps = Math.min(10, Math.max(2, Number(options.stepCount) || 3))
  const meta = options.metadata !== false
  const tab = await chrome.tabs.get(tabId)
  windowId = tab.windowId
  await inject(tabId)
  let capture = null
  try {
    if (mode === 'viewport' || mode === 'delayed') {
      if (mode === 'delayed') await call(tabId, 'countdown', delay)
      capture = { mode, captures: [await viewport(tabId, windowId, meta)] }
    } else if (mode === 'fullpage') {
      capture = { mode, captures: [await fullPage(tabId, windowId, meta)] }
    } else if (mode === 'element' || mode === 'region') {
      const rect = await call(tabId, mode === 'element' ? 'pickElement' : 'pickRegion')
      if (!rect) return setStatus('Capture cancelled.')
      const info = await call(tabId, 'info')
      const image = await shot(windowId)
      const bmp = await sizeOf(image)
      const scale = bmp.w / info.w
      const cropped = await crop(image, rect, scale)
      const metadata = meta ? await call(tabId, 'metadata', { area: rect, picked: mode === 'element' }) : null
      capture = { mode, captures: [{ image: cropped.image, imageSize: cropped.size, metadata, label: metadata && metadata.title }] }
    } else if (mode === 'sequential') {
      const list = []
      for (let i = 1; i <= steps; i++) {
        const action = await call(tabId, 'step', i, steps)
        if (action !== 'capture') break
        const c = await viewport(tabId, windowId, meta)
        list.push({ ...c, step: i })
      }
      if (!list.length) return setStatus('Capture cancelled.')
      capture = { mode, captures: list, group: true, linked: true }
    } else if (mode === 'responsive') {
      capture = { mode, captures: await responsive(tab, options.viewports, meta), group: true }
    }
  } finally {
    call(tabId, 'cancel').catch(() => {})
  }
  if (!capture || !capture.captures.length) throw new Error('Nothing was captured.')
  pending = { id: crypto.randomUUID(), capture }
  session.set({ pending }).catch(() => {}) // best effort: the session quota is small
  setStatus('Review the capture, then send it.', 'ok')
  await chrome.tabs.create({ url: chrome.runtime.getURL('review/review.html') })
}

async function viewport(tabId, windowId, meta) {
  const info = await call(tabId, 'info')
  const image = await shot(windowId)
  const metadata = meta ? await call(tabId, 'metadata', { area: { x: 0, y: 0, w: info.w, h: info.h } }) : null
  return { image, imageSize: await sizeOf(image), metadata, label: metadata && metadata.title }
}

async function fullPage(tabId, windowId, meta) {
  const info = await call(tabId, 'info')
  const height = Math.min(info.docH, MAX_FULLPAGE)
  const parts = []
  let scale = 1
  for (let y = 0, n = 0; y < height && n < 30; y += info.h, n++) {
    const at = Math.min(y, Math.max(0, height - info.h))
    const actual = await call(tabId, 'scrollTo', at)
    const image = await shot(windowId)
    const bmp = await bitmapOf(image)
    scale = bmp.width / info.w
    parts.push({ bmp, y: actual })
  }
  await call(tabId, 'restoreScroll', info.sx, info.sy)
  const canvas = new OffscreenCanvas(parts[0].bmp.width, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  for (const p of parts) ctx.drawImage(p.bmp, 0, Math.round(p.y * scale))
  const image = await toDataUrl(canvas)
  let metadata = null
  if (meta) {
    // Boxes are page coordinates: measure from the top, then put the scroll back.
    await call(tabId, 'scrollTo', 0)
    metadata = await call(tabId, 'metadata', { area: { x: 0, y: 0, w: info.w, h: height } })
    await call(tabId, 'restoreScroll', info.sx, info.sy)
  }
  return { image, imageSize: { w: canvas.width, h: canvas.height }, metadata, label: metadata && metadata.title }
}

// Responsive capture opens one popup window per viewport on the page's URL. This
// needs host access to the page's origin, and reloads it: state held only in
// memory is lost. Chrome cannot resize one tab to an arbitrary viewport from an
// extension, and DevTools emulation is not available to extensions without the
// debugger permission, which this package does not request.
async function responsive(tab, names, meta) {
  const url = tab.url
  if (!url || !/^https?:/.test(url)) throw new Error('Responsive capture needs an http or https page.')
  const list = (Array.isArray(names) && names.length ? names : Object.keys(PRESETS)).filter((n) => PRESETS[n])
  const out = []
  for (const name of list) {
    const want = PRESETS[name]
    // A preset taller than the screen is refused: fall back to the tallest that fits.
    let win = null
    for (const height of [want.height, 1000, 800, 600]) {
      try {
        win = await chrome.windows.create({ url, type: 'popup', width: want.width, height: Math.min(height, want.height), focused: true })
        break
      } catch (e) {}
    }
    if (!win) throw new Error('Chrome could not open a window for the ' + name + ' viewport.')
    const tabId = win.tabs[0].id
    try {
      await loaded(tabId)
      await inject(tabId)
      // The window size includes browser chrome: grow it until the viewport matches.
      for (let i = 0; i < 2; i++) {
        const info = await call(tabId, 'info')
        if (info.w === want.width && info.h === want.height) break
        const current = await chrome.windows.get(win.id)
        try {
          await chrome.windows.update(win.id, {
            width: Math.max(200, current.width + (want.width - info.w)),
            height: Math.max(200, current.height + (want.height - info.h)),
          })
        } catch (e) {
          break // the screen cannot hold this size: keep what the window got
        }
        await new Promise((r) => setTimeout(r, 300))
      }
      await new Promise((r) => setTimeout(r, 500))
      const c = await viewport(tabId, win.id, meta)
      out.push({ ...c, label: c.metadata ? name + ' ' + c.metadata.viewport.width + '×' + c.metadata.viewport.height : name })
    } finally {
      await chrome.windows.remove(win.id).catch(() => {})
    }
  }
  return out
}
function loaded(tabId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject, new Error('The page took too long to load.')), 20000)
    function done(fn, v) {
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(on)
      fn(v)
    }
    function on(id, info) {
      if (id === tabId && info.status === 'complete') done(resolve)
    }
    chrome.tabs.onUpdated.addListener(on)
    chrome.tabs.get(tabId).then((t) => t.status === 'complete' && done(resolve))
  })
}
