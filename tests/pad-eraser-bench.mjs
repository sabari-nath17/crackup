// Erasing on the drawing pad under iPad-like conditions.
//
// A Chrome Mac imports N dense freehand strokes. The pad is Playwright WebKit
// at normal speed, or Chromium with CDP CPU throttling (THROTTLE=4..6). It
// erases for MS milliseconds with two pen samples per 8 ms tick, in Quick Draw
// (paired), Studio (paired) or the editor without pairing (standalone).
//
// Reported on the pad during the drag:
//   frame      requestAnimationFrame intervals: p50, p95, max and count > 50 ms
//   latency    eraser sample to the DOM update or preview canvas stroke that
//              shows it, p50 and p95.
//              Samples with no visible effect within two frames are ignored.
//   work       Chromium only: main-thread task time per frame
// After the lift:
//   liftLocal  pen up to the pad's last visible change
//   liftMac    pen up to the Mac's committed change (paired only)
//
//   PORT=5210 SURFACE=quick ERASE=partial N=400 PAD=webkit node tests/pad-eraser-bench.mjs
//   PAD=chromium THROTTLE=4 ... node tests/pad-eraser-bench.mjs
// Set PROFILE=1 with a Chromium pad for the hottest functions.
import { chromium, webkit } from '@playwright/test'

const url = process.env.URL || 'http://localhost:' + (process.env.PORT || 5173)
const N = +(process.env.N || 400)
const erase = process.env.ERASE || 'partial'
const surface = process.env.SURFACE || 'quick'
const padEngine = process.env.PAD || 'webkit'
const throttle = +(process.env.THROTTLE || (padEngine === 'chromium' ? 4 : 1))
const ms = +(process.env.MS || 2000)
const profile = process.env.PROFILE === '1'
const btn = (p, name) => p.getByRole('button', { name, exact: true })

// A freehand-looking filled outline, like pen ink: 180 points per stroke.
export function stroke(i) {
  const pts = [],
    rnd = (k) => (Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1
  for (let k = 0; k < 90; k++) pts.push([k * 4, 20 + 14 * Math.sin(k / 7 + i) + 4 * rnd(k)])
  const all = [...pts.map(([x, y]) => [x, y - 2.5]), ...pts.map(([x, y]) => [x, y + 2.5]).reverse()]
  const minY = Math.min(...all.map((p) => p[1])),
    maxY = Math.max(...all.map((p) => p[1]))
  const d = 'M' + all.map(([x, y]) => x.toFixed(2) + ' ' + (y - minY).toFixed(2)).join('L') + 'Z'
  // Spread over a 960 × 660 area, overlapping like a dense sketch.
  const x = 20 + ((i * 137) % 600),
    y = 20 + ((i * 53) % 620) + (i % 7)
  return {
    id: 'ink' + i,
    type: 'ink',
    x,
    y,
    w: 360,
    h: maxY - minY,
    vw: 360,
    vh: maxY - minY,
    d,
    fill: '#1d4ed8',
  }
}
export const fixture = (n) => ({
  name: 'Dense ' + n,
  id: 'dense' + n,
  updated: 1,
  items: Array.from({ length: n }, (_, i) => stroke(i)),
})

async function importSketch(p, n) {
  await btn(p, 'Projects').click()
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'dense.crackup',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture(n))),
    })
  await p.locator('.board [data-id="ink0"]').first().waitFor({ timeout: 30000 })
}
async function setPartial(p, on) {
  await btn(p, 'Eraser').click()
  await btn(p, 'Eraser').click()
  const sw = p.getByRole('switch', { name: 'Partial eraser' })
  if (((await sw.getAttribute('aria-checked')) === 'true') !== on) await sw.click()
  await btn(p, 'Close panel').click()
}

// Runs in the pad page. Erases across the strokes' screen bounds and records
// frame intervals, sample-to-update latency and lift-to-settle.
function gesture({ ms }) {
  return new Promise((done) => {
    const board = document.querySelector('.board')
    const r = board.getBoundingClientRect()
    const nodes = [...board.querySelectorAll('[data-id^="ink"]')].map((n) => n.getBoundingClientRect())
    const box = {
      left: Math.max(r.left, Math.min(...nodes.map((o) => o.left))),
      right: Math.min(r.right, Math.max(...nodes.map((o) => o.right))),
      top: Math.max(r.top, Math.min(...nodes.map((o) => o.top))),
      bottom: Math.min(r.bottom, Math.max(...nodes.map((o) => o.bottom))),
    }
    const w = box.right - box.left,
      h = box.bottom - box.top
    // A scrub that keeps reaching new ink: a fast zigzag drifting down the page.
    const at = (t) => {
      const u = t / ms
      return [box.left + w * (0.5 + 0.46 * Math.sin(t / 90)), box.top + h * (0.04 + 0.92 * u)]
    }
    const gaps = [],
      lat = []
    let pending = [],
      changes = 0,
      lastChange = 0,
      on = true,
      last = performance.now()
    // Only changes to artwork count: layers, their masks and the ink run. The
    // eraser ring and hover dot move on every sample.
    const artwork = (m) => {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement
      return !!el?.closest('[data-ink-run],[data-batch],[data-id],mask')
    }
    const changed = () => {
      const now = performance.now()
      changes++
      lastChange = now
      for (const t of pending) lat.push(now - t)
      pending = []
    }
    const observer = new MutationObserver((records) => {
      if (records.some(artwork)) changed()
    })
    // A canvas erase preview draws without DOM mutations: count its strokes.
    const proto = CanvasRenderingContext2D.prototype,
      stroke = proto.stroke
    proto.stroke = function (...args) {
      stroke.apply(this, args)
      if (on && this.canvas.dataset?.erasePreview !== undefined) changed()
    }
    observer.observe(board, { subtree: true, childList: true, attributes: true, characterData: true })
    // A sample whose effect has not shown by the frame after next erased
    // nothing, so it is not latency.
    let previous = 0
    const frame = (t) => {
      if (!on) return
      gaps.push(t - last)
      const cutoff = previous
      if (pending.length && pending[0] <= cutoff) pending = pending.filter((s) => s > cutoff)
      previous = performance.now()
      last = t
      requestAnimationFrame(frame)
    }
    requestAnimationFrame((t) => {
      last = t
      requestAnimationFrame(frame)
    })
    const send = (kind, [x, y]) =>
      board.dispatchEvent(
        new PointerEvent('pointer' + kind, {
          pointerType: 'pen',
          pointerId: 9,
          isPrimary: true,
          button: 0,
          buttons: kind === 'up' ? 0 : 1,
          clientX: x,
          clientY: y,
          pressure: 0.5,
          bubbles: true,
          cancelable: true,
        }),
      )
    const start = performance.now()
    send('down', at(0))
    pending.push(performance.now())
    const tick = () => {
      const t = performance.now() - start
      if (t >= ms) {
        on = false
        const up = performance.timeOrigin + performance.now()
        const upLocal = performance.now()
        const before = changes
        send('up', at(t))
        // Samples that changed nothing are not latency.
        pending = []
        setTimeout(() => {
          observer.disconnect()
          proto.stroke = stroke
          const pct = (list, p) => {
            const s = [...list].sort((a, b) => a - b)
            return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) : null
          }
          done({
            frames: gaps.length,
            frameP50: pct(gaps, 0.5),
            frameP95: pct(gaps, 0.95),
            frameMax: pct(gaps, 1),
            stalls50: gaps.filter((g) => g > 50).length,
            latencyP50: pct(lat, 0.5),
            latencyP95: pct(lat, 0.95),
            liftLocal: changes > before ? +(lastChange - upLocal).toFixed(1) : 0,
            up,
          })
        }, 2500)
        return
      }
      send('move', at(t - 4))
      send('move', at(t))
      const now = performance.now()
      pending.push(now, now)
      setTimeout(tick, 8)
    }
    setTimeout(tick, 8)
  })
}
// Runs in the Mac page: epoch time of the first board change after `armed`.
function watchMac() {
  const board = document.querySelector('.board')
  globalThis.__macChange = null
  globalThis.__macObserver?.disconnect()
  globalThis.__macObserver = new MutationObserver(() => {
    if (globalThis.__armed && globalThis.__macChange == null)
      globalThis.__macChange = performance.timeOrigin + performance.now()
  })
  globalThis.__macObserver.observe(board, { subtree: true, childList: true, attributes: true })
}

// Mac page: record raw incoming channel text for the standalone comparison.
function tap() {
  globalThis.__raw = []
  const create = RTCPeerConnection.prototype.createDataChannel
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const ch = create.apply(this, args)
    ch.addEventListener('message', (e) => globalThis.__raw.push(e.data))
    return ch
  }
}
// Mac page: the open sketch as saved.
async function saved() {
  const { loadLibrary } = await import('/src/io.js')
  await new Promise((f) => setTimeout(f, 500))
  const { projects } = await loadLibrary()
  return projects.filter((p) => !p.isFolder).sort((a, b) => b.updated - a.updated)[0].items
}
// Mac page: erase the received Quick Draw samples on `items` without pairing.
async function replay({ items, from }) {
  const { startErase, erase, erasedItems } = await import('/src/eraser.js')
  let partial = '',
    d
  const handle = (m) => {
    if (m.type === 'begin') d = m.tool === 'eraser' ? { ...m, points: [] } : null
    if (!d || !Array.isArray(m.samples)) return
    d.points.push(...m.samples.map((p) => ({ x: p.x, y: p.y, pointerType: 'pen' })))
    if (m.type !== 'finish') return
    const e = { points: [d.points[0]], start: items }
    startErase(e, items, d.size / 2, { partial: d.partial })
    for (const p of d.points) erase(e, p)
    if (e.changes.size) items = erasedItems(e)
    d = null
  }
  for (const data of globalThis.__raw.slice(from)) {
    if (data[0] === '!') handle(JSON.parse(data.slice(1)))
    else {
      partial += data.slice(1)
      if (data[0] === '.') {
        handle(JSON.parse(partial))
        partial = ''
      }
    }
  }
  return items
}

export async function run({ N, erase, surface, padEngine, throttle, ms, profile, verify }) {
  const macBrowser = await chromium.launch({ channel: 'chrome' })
  const padType = padEngine === 'chromium' ? chromium : webkit
  const padBrowser = await padType.launch(padEngine === 'chromium' ? { channel: 'chrome' } : {})
  const errors = []
  try {
    const padContext = await padBrowser.newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1180, height: 820 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    const pad = await padContext.newPage()
    pad.on('pageerror', (e) => errors.push('pad: ' + e.message))
    await pad.addInitScript(() => localStorage.setItem('crackup.paddiag', '1'))
    let mac = null
    if (surface === 'standalone') {
      await pad.goto(url)
      await importSketch(pad, N)
      await setPartial(pad, erase === 'partial')
      await btn(pad, 'Eraser').click()
    } else {
      const macContext = await macBrowser.newContext({
        viewport: { width: 1440, height: 900 },
        serviceWorkers: 'block',
      })
      mac = await macContext.newPage()
      mac.on('pageerror', (e) => errors.push('mac: ' + e.message))
      await mac.addInitScript(() => localStorage.setItem('crackup.paddiag', '1'))
      if (verify) await mac.addInitScript(tap)
      await mac.goto(url)
      await importSketch(mac, N)
      await setPartial(mac, erase === 'partial')
      await btn(mac, 'Pen').click()
      await btn(mac, 'Pair iPad').click()
      await btn(mac, 'Create pairing code').click()
      const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
      await pad.goto(link)
      await btn(pad, 'Connect to Mac').tap()
      await pad.locator('.board [data-id="ink0"]').first().waitFor({ timeout: 40000 })
      if (surface === 'studio') {
        await btn(pad, 'Studio').tap()
        await pad.locator('.board [data-id="ink0"]').first().waitFor({ timeout: 40000 })
        await btn(pad, 'Eraser').tap()
      } else await btn(pad, 'Eraser').tap()
      await mac.locator('.board').evaluate(watchMac)
    }
    await pad.waitForTimeout(800)
    let cdp
    if (padEngine === 'chromium') {
      cdp = await padContext.newCDPSession(pad)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
      await cdp.send('Performance.enable')
      if (profile) {
        await cdp.send('Profiler.enable')
        await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
        await cdp.send('Profiler.start')
      }
    }
    const metric = async () =>
      cdp &&
      Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
    const m0 = await metric()
    let before, from
    if (verify && mac) {
      before = await mac.evaluate(saved)
      from = await mac.evaluate(() => globalThis.__raw.length)
    }
    if (mac) await mac.evaluate(() => (globalThis.__armed = true))
    const r = await pad.evaluate(gesture, { ms })
    const m1 = await metric()
    if (m0) {
      const k = (key) => (m1[key] - m0[key]) * 1000
      // Throttled task time per frame, including the 2.5 s settle window.
      r.workPerFrame = +(k('TaskDuration') / Math.max(1, r.frames)).toFixed(1)
      r.script = Math.round(k('ScriptDuration'))
      r.style = Math.round(k('RecalcStyleDuration'))
      r.layout = Math.round(k('LayoutDuration'))
    }
    if (mac) {
      const change = await mac.evaluate(() => globalThis.__macChange)
      r.liftMac = change ? +(change - r.up).toFixed(1) : null
      r.ackP50 = (await pad.evaluate(() => globalThis.crackupPadStats?.summary().ackP50)) ?? null
    }
    delete r.up
    r.left = await pad.locator('.board [data-id^="ink"]').count()
    r.masks = await pad.locator('.board [data-id^="ink"] mask').count()
    if (profile && cdp) {
      const { profile: prof } = await cdp.send('Profiler.stop')
      const byId = new Map(prof.nodes.map((n) => [n.id, n])),
        self = new Map()
      prof.samples.forEach((id, i) => {
        const n = byId.get(id),
          f = n.callFrame
        const key =
          (f.functionName || '(anon)') + ' ' + f.url.split('/').pop().split('?')[0] + ':' + f.lineNumber
        self.set(key, (self.get(key) || 0) + (prof.timeDeltas[i] || 0))
      })
      r.hot = [...self]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k, us]) => Math.round(us / 1000) + 'ms ' + k)
    }
    if (verify && mac) {
      // The Mac's copy equals a standalone erase of the samples it received,
      // and one Undo restores the sketch: one history entry per gesture.
      const after = await mac.evaluate(saved)
      r.verify = { erased: JSON.stringify(after) !== JSON.stringify(before) }
      if (surface === 'quick') {
        const expected = await mac.evaluate(replay, { items: before, from })
        r.verify.standalone = JSON.stringify(after) === JSON.stringify(expected)
      }
      await btn(mac, 'Undo').click()
      r.verify.undo = JSON.stringify(await mac.evaluate(saved)) === JSON.stringify(before)
      await btn(mac, 'Redo').click()
      r.verify.redo = JSON.stringify(await mac.evaluate(saved)) === JSON.stringify(after)
    }
    r.errors = errors
    return {
      N,
      erase,
      surface,
      pad: padEngine + (padEngine === 'chromium' ? ' ' + throttle + 'x' : ''),
      ...r,
    }
  } finally {
    await padBrowser.close()
    await macBrowser.close()
  }
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const r = await run({
    N,
    erase,
    surface,
    padEngine,
    throttle,
    ms,
    profile,
    verify: process.env.VERIFY === '1',
  })
  console.log(JSON.stringify(r))
}
