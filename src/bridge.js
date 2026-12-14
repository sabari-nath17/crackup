// App-side receiver for browser-extension captures (M10).
//
// Channel: window.postMessage from the extension's content script on this origin.
// A message is accepted only if all of these hold: it came from this very window
// (not a frame, not another window), from this origin, with the per-session nonce
// the app announced, and a payload that survives `validatePayload`. Nothing the
// page or the extension sent is trusted: every string is cleaned, every number
// bounded, every field whitelisted, and the result is committed through the
// canonical intent guard (`applyIntent`, run by `commit`) against the latest state.
import { ensureScreens, entries, limits, routeProblem } from './intent.ts'
import { isRaster } from './safeData.js'
import { box, uid } from './model.js'

export const modes = ['viewport', 'fullpage', 'element', 'region', 'delayed', 'responsive', 'sequential']
export const maxCaptures = 10
export const maxImageChars = 28e6
// Entries one project may hold in `extensionCaptures` (intent allows 20000 extra in all).
export const captureBudget = 14000
const themes = ['light', 'dark']
const styleKeys = ['color', 'background', 'font', 'size', 'weight', 'line', 'padding', 'margin', 'radius', 'display', 'position']
const attrNames = new Set([
  'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-expanded', 'aria-selected', 'aria-checked', 'aria-pressed',
  'aria-current', 'aria-disabled', 'aria-hidden', 'aria-haspopup', 'aria-controls',
  'data-testid', 'data-test', 'data-cy', 'data-qa', 'data-state', 'data-variant', 'data-theme',
])
const formTags = new Set(['input', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'output'])
const guardedTypes = new Set(['password', 'email', 'tel', 'number', 'url', 'search', 'date', 'datetime-local', 'month', 'week', 'time', 'hidden'])

// The data guard refuses `url(` and `javascript:` in any string, so they are cut.
export function text(value, max = 200) {
  if (typeof value !== 'string') return ''
  const s = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/url\s*\(/gi, 'url[')
    .replace(/javascript\s*:/gi, 'javascript-')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > max ? s.slice(0, max) : s
}
const num = (n, min, max, places = 4) => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const p = 10 ** places
  return Math.round(Math.min(max, Math.max(min, n)) * p) / p
}
const int = (n, min, max) => (Number.isInteger(n) && n >= min && n <= max ? n : null)
const plainObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o)

export function cleanElement(raw) {
  if (!plainObject(raw)) return null
  const tag = text(raw.tag, 30).toLowerCase()
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null
  const sel = text(raw.sel, 240)
  if (!sel) return null
  if (!Array.isArray(raw.box) || raw.box.length !== 4) return null
  const boxed = raw.box.map((n) => num(n, 0, 1))
  if (boxed.includes(null)) return null
  const out = { sel, tag, role: text(raw.role, 30), box: boxed }
  if (Array.isArray(raw.px) && raw.px.length === 4) {
    const px = raw.px.map((n) => num(n, -1e6, 1e6, 1))
    if (!px.includes(null)) out.px = px
  }
  if (plainObject(raw.styles)) {
    const styles = {}
    for (const k of styleKeys) if (typeof raw.styles[k] === 'string') styles[k] = text(raw.styles[k], 60)
    out.styles = styles
  }
  if (plainObject(raw.parent)) {
    out.parent = {
      tag: text(raw.parent.tag, 30).toLowerCase(),
      display: text(raw.parent.display, 30),
      direction: text(raw.parent.direction, 30),
      columns: text(raw.parent.columns, 60),
    }
  }
  // Defence in depth: a form control or a field flagged sensitive keeps its
  // geometry and styles only, whatever the sender claims.
  const inputType = text(raw.type, 20).toLowerCase()
  const sensitive = raw.sensitive === true || tag === 'textarea' || tag === 'select' || (tag === 'input' && (!inputType || guardedTypes.has(inputType) || inputType === 'text'))
  if (sensitive) {
    out.sensitive = true
    return out
  }
  if (formTags.has(tag)) return out
  const t = text(raw.text, 80)
  if (t) out.text = t
  const label = text(raw.label, 80)
  if (label) out.label = label
  const testid = text(raw.testid, 80)
  if (testid) out.testid = testid
  if (inputType) out.type = inputType
  if (Array.isArray(raw.attrs)) {
    const attrs = []
    for (const pair of raw.attrs.slice(0, 12)) {
      if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' && attrNames.has(pair[0]) && typeof pair[1] === 'string')
        attrs.push([pair[0], text(pair[1], 80)])
    }
    if (attrs.length) out.attrs = attrs
  }
  return out
}

// Page context for one screen. URLs lose query, hash and credentials.
export function cleanMetadata(raw) {
  if (!plainObject(raw)) return null
  let url = ''
  try {
    const u = new URL(String(raw.url))
    if (u.protocol === 'http:' || u.protocol === 'https:') url = text(u.origin + u.pathname, 300)
  } catch {}
  let route = typeof raw.route === 'string' ? raw.route : ''
  if (!route.startsWith('/') || routeProblem(route) || route.length > 200 || /[?#]/.test(route)) route = ''
  const vw = plainObject(raw.viewport) ? int(raw.viewport.width, 1, 20000) : null
  const vh = plainObject(raw.viewport) ? int(raw.viewport.height, 1, 20000) : null
  const out = {
    url,
    route,
    title: text(raw.title, 120),
    viewport: vw && vh ? { width: vw, height: vh } : null,
    dpr: num(raw.dpr, 0.5, 8, 2) || 1,
    theme: themes.includes(raw.theme) ? raw.theme : 'light',
    timestamp: Number.isSafeInteger(raw.timestamp) && raw.timestamp > 0 ? raw.timestamp : 0,
    elements: [],
  }
  if (Array.isArray(raw.elements)) for (const e of raw.elements.slice(0, 40)) {
    const c = cleanElement(e)
    if (c) out.elements.push(c)
  }
  return out
}

// Validate a whole payload. `measure(src)` returns the decoded {w, h} (the page
// supplies an Image decoder; tests supply a stub). Never throws.
export async function validatePayload(raw, measure) {
  try {
    if (!plainObject(raw) || raw.v !== 1) return fail('This capture uses an unknown format.')
    if (!modes.includes(raw.mode)) return fail('Unknown capture mode.')
    if (!Array.isArray(raw.captures) || !raw.captures.length || raw.captures.length > maxCaptures) return fail('A capture holds 1 to ' + maxCaptures + ' screens.')
    const captures = []
    let total = 0
    for (const [i, c] of raw.captures.entries()) {
      if (!plainObject(c)) return fail('A capture entry is malformed.')
      if (typeof c.image !== 'string' || c.image.length > maxImageChars || !isRaster(c.image)) return fail('A screenshot is not a PNG, JPEG, WebP or GIF image.')
      total += c.image.length
      if (total > maxImageChars) return fail('The captures are too large to send together.')
      const size = await measure(c.image)
      if (!size || !(size.w > 0 && size.h > 0) || size.w > 30000 || size.h > 30000) return fail('A screenshot could not be decoded.')
      captures.push({
        image: c.image,
        size,
        label: text(c.label, 80),
        step: raw.mode === 'sequential' ? i + 1 : 0,
        metadata: c.metadata == null ? null : cleanMetadata(c.metadata),
      })
    }
    return {
      ok: true,
      mode: raw.mode,
      group: raw.mode === 'responsive' || raw.mode === 'sequential' ? raw.group !== false : false,
      linked: raw.mode === 'sequential' && raw.linked !== false,
      captures,
    }
  } catch {
    return fail('This capture could not be read.')
  }
  function fail(message) {
    return { ok: false, message }
  }
}

const decode = (src) =>
  new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => resolve(null)
    img.src = src
  })

// ---- committing ----

const GAP = 80
const MAX_SIDE = 2400

function frameSize(capture) {
  const m = capture.metadata
  // CSS pixels when the device pixel ratio is known; never a huge frame.
  const dpr = m && m.dpr ? m.dpr : 1
  let w = capture.size.w / dpr,
    h = capture.size.h / dpr
  const k = Math.min(1, MAX_SIDE / Math.max(w, h))
  return { w: Math.max(40, Math.round(w * k)), h: Math.max(40, Math.round(h * k)) }
}

function captureRecord(payload, capture) {
  const m = capture.metadata
  const rec = { source: 'extension', mode: payload.mode, captured: m ? m.timestamp : 0 }
  if (capture.step) rec.step = capture.step
  if (capture.label) rec.label = capture.label
  if (m) Object.assign(rec, { url: m.url, route: m.route, title: m.title, viewport: m.viewport, dpr: m.dpr, theme: m.theme, elements: m.elements })
  rec.image = { w: capture.size.w, h: capture.size.h }
  return rec
}

// The commit function body: pure given the latest state. Returns a patch, or
// { refuse: message }. `choice` is 'new' or 'revision' (revision only for one capture).
export function planCapture(state, payload, choice, now = Date.now()) {
  if (!state.intent) return { refuse: 'This sketch cannot take captures right now.' }
  if (choice === 'revision') return planRevision(state, payload, payload.captures[0], now)
  const items = state.items
  const origin = items.length ? box(items) : { x: 0, y: 0, w: 0, h: 0 }
  let x = items.length ? origin.x + origin.w + GAP : 100
  const y = items.length ? origin.y : 100
  const added = []
  const placed = []
  for (const capture of payload.captures) {
    const { w, h } = frameSize(capture)
    const frame = {
      type: 'frame', id: uid(), name: text(capture.label || (capture.metadata && capture.metadata.title) || 'Captured screen', 80) || 'Captured screen',
      device: capture.metadata && capture.metadata.viewport ? capture.metadata.viewport.width + '×' + capture.metadata.viewport.height : 'Capture',
      x, y, w, h, radius: 0, fill: '#ffffff', status: false,
    }
    const image = { type: 'image', id: uid(), name: frame.name, src: capture.image, x, y, w, h }
    added.push(frame, image)
    placed.push({ frame, capture })
    x += w + GAP
  }
  if (payload.linked) {
    // A sequential flow is a prototype path: each step links to the next.
    for (const [i, p] of placed.entries()) if (placed[i + 1]) p.frame.link = placed[i + 1].frame.id
  }
  const nextItems = [...items, ...added]
  let intent = ensureScreens({ items: nextItems, intent: state.intent })
  const screens = { ...intent.screens }
  const captures = { ...(intent.extensionCaptures || {}) }
  // Records of screens that no longer exist go with them.
  for (const key of Object.keys(captures)) if (!screens[key] || screens[key].deleted) delete captures[key]
  let trimmed = false
  for (const { frame, capture } of placed) {
    const key = String(frame.id)
    const m = capture.metadata
    const note = ['Captured with the browser extension (' + payload.mode + ').', m && m.url ? 'Page: ' + m.url : ''].filter(Boolean).join('\n')
    screens[key] = {
      ...screens[key],
      name: frame.name,
      platform: 'web',
      theme: m ? m.theme : 'light',
      ...(m && m.route ? { route: m.route } : {}),
      ...(m && m.viewport ? { viewport: m.viewport.width + '×' + m.viewport.height } : {}),
      notes: note,
    }
    let rec = captureRecord(payload, capture)
    if (entries({ ...captures, [key]: rec }, limits.extra) > captureBudget) {
      rec = { ...rec, elements: [] }
      trimmed = true
    }
    captures[key] = rec
  }
  intent = { ...intent, screens, extensionCaptures: captures }
  if (payload.group) {
    intent.groups = [
      ...intent.groups,
      { id: uid(), name: text(payload.mode + ' capture', limits.groupName), screens: placed.map((p) => String(p.frame.id)) },
    ]
  }
  return { items: nextItems, intent, note: trimmed ? 'Some element details were left out to stay within the intent budget.' : '' }
}

function planRevision(state, payload, capture, now) {
  const route = capture.metadata && capture.metadata.route
  const target = findScreenByRoute(state, route)
  if (!target) return { refuse: 'The screen for that route is gone.' }
  const frame = state.items.find((o) => String(o.id) === target.key)
  const image = {
    type: 'image', id: uid(), name: 'Revision for ' + (target.screen.code || target.key), src: capture.image,
    x: frame.x, y: frame.y, w: frame.w, h: frame.h, hidden: true, revisionOf: target.key,
  }
  const base = state.intent
  const seq = base.seq.REV + 1
  const revision = {
    id: uid(),
    code: 'REV-' + String(seq).padStart(3, '0'),
    screen: target.key,
    source: 'extension',
    // M7 reads this: a pending revision has an image layer and no review verdict yet.
    status: 'pending',
    image: String(image.id),
    created: now,
    capture: captureRecord(payload, capture),
  }
  const intent = { ...base, seq: { ...base.seq, REV: seq }, revisions: [...base.revisions, revision] }
  return { items: [...state.items, image], intent, revised: target.screen.code || '' }
}

export function findScreenByRoute(state, route) {
  if (!route || !state.intent) return null
  const live = new Set(state.items.filter((o) => o.type === 'frame').map((o) => String(o.id)))
  for (const [key, screen] of Object.entries(state.intent.screens)) {
    if (!screen.deleted && screen.route === route && live.has(key)) return { key, screen }
  }
  return null
}

// ---- the receiver ----

function nonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// A small, accessible choice dialog. Resolves with the chosen value, or null.
function ask(title, body, choices) {
  return new Promise((resolve) => {
    const shade = document.createElement('div')
    shade.setAttribute('data-testid', 'bridge-dialog')
    shade.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:16px'
    const card = document.createElement('div')
    card.setAttribute('role', 'dialog')
    card.setAttribute('aria-modal', 'true')
    card.setAttribute('aria-label', title)
    card.style.cssText = 'background:#fff;color:#111;max-width:420px;width:100%;border-radius:14px;padding:20px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.3)'
    const h = document.createElement('h2')
    h.textContent = title
    h.style.cssText = 'margin:0 0 6px;font-size:16px'
    const p = document.createElement('p')
    p.textContent = body
    p.style.cssText = 'margin:0 0 14px'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;flex-direction:column;gap:8px'
    const done = (v) => {
      shade.remove()
      document.removeEventListener('keydown', onKey, true)
      resolve(v)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        done(null)
      }
    }
    for (const [i, c] of choices.entries()) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = c.label
      b.setAttribute('data-choice', c.value ?? 'cancel')
      b.style.cssText = 'min-height:44px;border-radius:10px;border:1px solid #6366f1;font:inherit;cursor:pointer;' + (i === 0 ? 'background:#6366f1;color:#fff' : 'background:#fff;color:#4338ca')
      b.addEventListener('click', () => done(c.value))
      row.append(b)
    }
    card.append(h, p, row)
    shade.append(card)
    document.addEventListener('keydown', onKey, true)
    document.body.append(shade)
    row.firstChild.focus()
  })
}

/** Start listening. `api` = { commit, notify, getState } where getState returns the
 * latest { items, intent } and commit takes a function of the latest state. */
export function initBridge(api, options = {}) {
  const secret = nonce()
  const measure = options.measure || decode
  const choose = options.ask || ask
  let busy = false
  const reply = (id, ok, message) => window.postMessage({ app: 'crackup', type: 'bridge-result', id, ok, message }, location.origin)
  const announce = () => window.postMessage({ app: 'crackup', type: 'bridge-ready', nonce: secret }, location.origin)

  async function receive(d) {
    const payload = await validatePayload(d.payload, measure)
    if (!payload.ok) return reply(d.id, false, payload.message)
    let choice = 'new'
    const state = api.getState()
    const match = payload.captures.length === 1 && state ? findScreenByRoute(state, payload.captures[0].metadata && payload.captures[0].metadata.route) : null
    if (match) {
      choice = await choose('This route already has a screen', (match.screen.code || 'A screen') + ' uses ' + match.screen.route + '. Send the capture as a new revision to review, or add it as a new screen?', [
        { label: 'Send as new revision for review', value: 'revision' },
        { label: 'Add as a new screen', value: 'new' },
        { label: 'Cancel', value: null },
      ])
      if (!choice) return reply(d.id, false, 'Cancelled in Crackup.')
    }
    // Planned against the latest state at commit time, never a snapshot taken earlier.
    let result = null
    const ok = api.commit((latest) => {
      const plan = planCapture(latest, payload, choice)
      if (plan.refuse) {
        result = plan
        api.notify(plan.refuse)
        return null
      }
      result = plan
      return { items: plan.items, intent: plan.intent }
    })
    if (!ok) return reply(d.id, false, (result && result.refuse) || 'Crackup could not add the capture.')
    const n = payload.captures.length
    const message = result.revised
      ? 'Sent as a new revision for ' + result.revised + '.'
      : 'Added ' + n + (n === 1 ? ' screen' : ' screens') + ' from the extension.' + (result.note ? ' ' + result.note : '')
    api.notify(message)
    reply(d.id, true, message)
  }

  const onMessage = (event) => {
    // Same window, same origin: no frame, popup or other site can reach this.
    if (event.source !== window || event.origin !== location.origin) return
    const d = event.data
    if (!plainObject(d) || d.app !== 'crackup') return
    if (d.type === 'bridge-hello') return announce()
    if (d.type !== 'capture' || d.source !== 'crackup-extension') return
    if (typeof d.id !== 'string' || typeof d.nonce !== 'string' || d.nonce !== secret) return
    if (busy) return reply(d.id, false, 'Crackup is still handling another capture.')
    busy = true
    receive(d)
      .catch(() => reply(d.id, false, 'Crackup could not add the capture.'))
      .finally(() => (busy = false))
  }
  window.addEventListener('message', onMessage)
  announce()
  return () => window.removeEventListener('message', onMessage)
}
