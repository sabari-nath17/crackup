// Pair a WebKit pad with a Chrome Mac, then erase continuously across a dense
// sketch. Records link diagnostics on both ends and compares the Mac copy with
// a standalone erase of exactly the samples the Mac received.
import { test, expect, webkit } from '@playwright/test'
import fs from 'node:fs/promises'
test.use({ viewport: { width: 1340, height: 900 }, serviceWorkers: 'block' })
const seconds = Number(process.env.PAD_ERASE_SECONDS || 60)
const btn = (p, name) => p.getByRole('button', { name, exact: true })

// Record raw incoming channel text on the Mac for the standalone comparison.
const tap = () => {
  localStorage.setItem('crackup.paddiag', '1')
  globalThis.__raw = []
  const create = RTCPeerConnection.prototype.createDataChannel
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const ch = create.apply(this, args)
    ch.addEventListener('message', (e) => globalThis.__raw.push(e.data))
    return ch
  }
}

test('a long continuous erase stays responsive, bounded and identical to a standalone erase', async ({
  page: mac,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chrome hosts a WebKit pad')
  test.setTimeout((seconds * 2 + 150) * 1000)
  const errors = []
  mac.on('pageerror', (e) => errors.push(e.message))
  await mac.addInitScript(tap)
  await mac.goto('/')
  await btn(mac, 'Projects').click()
  await btn(mac, 'New sketch').click()
  // Dense sketch: 240 strokes drawn locally on the Mac.
  await btn(mac, 'Pen').click()
  await mac.locator('.board').evaluate(async (el) => {
    const r = el.getBoundingClientRect()
    for (let n = 0; n < 240; n++) {
      const y = 140 + n * 2.6
      for (let k = 0; k <= 40; k++) {
        const kind = k === 0 ? 'down' : k === 40 ? 'up' : 'move'
        el.dispatchEvent(
          new PointerEvent('pointer' + kind, {
            pointerType: 'pen',
            pointerId: 3,
            button: 0,
            buttons: k === 40 ? 0 : 1,
            bubbles: true,
            clientX: r.left + 330 + 17 * k,
            clientY: r.top + y + 6 * Math.sin(k / 3 + n),
            pressure: 0.5,
          }),
        )
      }
      await new Promise((f) => setTimeout(f, 0))
    }
  })
  await expect(mac.locator('.board [data-id]')).toHaveCount(240, { timeout: 20000 })
  // Partial erase on the Mac, which the pad follows.
  await btn(mac, 'Eraser').click()
  await btn(mac, 'Eraser').click()
  const partial = mac.getByRole('switch', { name: 'Partial eraser' })
  if ((await partial.getAttribute('aria-checked')) !== 'true') await partial.click()
  await btn(mac, 'Close panel').click()
  await btn(mac, 'Pen').click()
  await btn(mac, 'Pair iPad').click()
  await btn(mac, 'Create pairing code').click()
  const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
  const browser = await webkit.launch({ channel: '' })
  try {
    const pad = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1024, height: 1366 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    pad.on('pageerror', (e) => errors.push(e.message))
    await pad.addInitScript(() => localStorage.setItem('crackup.paddiag', '1'))
    await pad.goto(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.locator('.board [data-id]')).toHaveCount(240, { timeout: 35000 })
    await btn(pad, 'Eraser').tap()
    const { io } = await mac.evaluate(async () => ({ io: !!(await import('/src/io.js')) }))
    expect(io).toBe(true)
    const before = await mac.evaluate(async () => {
      const { loadLibrary } = await import('/src/io.js')
      await new Promise((f) => setTimeout(f, 400))
      const { projects } = await loadLibrary()
      return projects.filter((p) => !p.isFolder).sort((a, b) => b.updated - a.updated)[0]
    })
    expect(before.items.length).toBe(240)
    const box = await pad.locator('.board').evaluate((el) => {
      const r = [...el.querySelectorAll('[data-id]')].map((n) => n.getBoundingClientRect())
      const b = el.getBoundingClientRect()
      return {
        left: Math.min(...r.map((o) => o.left)) - b.left,
        right: Math.max(...r.map((o) => o.right)) - b.left,
        top: Math.min(...r.map((o) => o.top)) - b.top,
        bottom: Math.max(...r.map((o) => o.bottom)) - b.top,
      }
    })
    await mac.evaluate(() => globalThis.crackupPadStats.reset())
    await pad.evaluate(() => globalThis.crackupPadStats.reset())
    mac.__rawStart = await mac.evaluate(() => globalThis.__raw.length)
    // Partial gestures of ten seconds, then one whole-stroke gesture. Two pen
    // samples per 8 ms tick approximate a 240 Hz Pencil.
    const gestures = Math.max(1, Math.round(seconds / 10))
    const run = (index, ms, frac = 1) =>
      pad.locator('.board').evaluate(
        (el, { box, index, ms, frac }) =>
          new Promise((done) => {
            const r = el.getBoundingClientRect()
            const w = (box.right - box.left) * frac,
              h = (box.bottom - box.top) * frac
            const start = performance.now()
            let i = 0
            const at = (t) => {
              const u = t / 1400 + index * 0.37
              return [
                r.left + box.left + w * (0.5 + 0.48 * Math.sin(u * 2.3)),
                r.top + box.top + h * (0.5 + 0.48 * Math.sin(u * 0.9 + index)),
              ]
            }
            const send = (kind, [x, y]) =>
              el.dispatchEvent(
                new PointerEvent('pointer' + kind, {
                  pointerType: 'pen',
                  pointerId: 9,
                  button: 0,
                  buttons: kind === 'up' ? 0 : 1,
                  clientX: x,
                  clientY: y,
                  pressure: 0.5,
                  bubbles: true,
                  cancelable: true,
                }),
              )
            send('down', at(0))
            const tick = () => {
              const t = performance.now() - start
              if (t >= ms) {
                send('up', at(t))
                return done()
              }
              send('move', at(t - 4))
              send('move', at(t))
              i++
              setTimeout(tick, 8)
            }
            tick()
          }),
        { box, index, ms, frac },
      )
    for (let g = 0; g < gestures; g++) await run(g, (seconds * 1000 * 5) / 6 / gestures)
    await btn(mac, 'Eraser').click()
    await btn(mac, 'Eraser').click()
    await partial.click()
    await btn(mac, 'Close panel').click()
    await expect.poll(() => pad.evaluate(() => 1)).toBe(1)
    await pad.waitForTimeout(500)
    await run(gestures, (seconds * 1000) / 6, 0.3)
    // Let the last commit arrive.
    await expect(btn(pad, 'Undo')).toBeEnabled()
    await pad.waitForTimeout(1500)
    const padSummary = await pad.evaluate(() => globalThis.crackupPadStats.summary())
    const macSummary = await mac.evaluate(() => globalThis.crackupPadStats.summary())
    const alive = await pad.locator('.board').isVisible()
    // Standalone: replay the received eraser samples on the original items.
    const compare = await mac.evaluate(
      async ({ before, from }) => {
        const { startErase, erase, erasedItems } = await import('/src/eraser.js')
        const { loadLibrary } = await import('/src/io.js')
        let partial = '',
          items = before.items,
          d,
          gestures = 0
        const handle = (m) => {
          if (m.type === 'begin') d = m.tool === 'eraser' ? { ...m, points: [] } : null
          if (!d || !Array.isArray(m.samples)) return
          if (m.type === 'scene') return
          d.points.push(...m.samples.map((p) => ({ x: p.x, y: p.y, pointerType: 'pen' })))
          if (m.type !== 'finish') return
          const e = { points: [d.points[0]], start: items }
          startErase(e, items, d.size / 2, { partial: d.partial })
          for (const p of d.points) erase(e, p, () => {})
          if (e.raf != null) cancelAnimationFrame(e.raf)
          if (e.changes.size) items = erasedItems(e)
          gestures++
          d = null
        }
        for (const data of globalThis.__raw.slice(from)) {
          if (data[0] === '!') handle(JSON.parse(data.slice(1)))
          else {
            partial += data.slice(1)
            if (data[0] === '.') {
              const m = JSON.parse(partial)
              partial = ''
              handle(m)
            }
          }
        }
        await new Promise((f) => setTimeout(f, 600))
        const { projects } = await loadLibrary()
        const after = projects.find((p) => p.id === before.id)
        const cuts = after.items.reduce((n, o) => n + (o.cuts?.length || 0), 0)
        return {
          gestures,
          same: JSON.stringify(after.items) === JSON.stringify(items),
          count: after.items.length,
          expected: items.length,
          cuts,
          bytes: JSON.stringify(after.items).length,
        }
      },
      { before, from: mac.__rawStart },
    )
    const report = { seconds, pad: padSummary, mac: macSummary, compare, alive }
    console.log(JSON.stringify(report, null, 1))
    await fs.mkdir('test-results', { recursive: true })
    await fs.writeFile(
      'test-results/pad-erase-stress' + (process.env.PAD_LABEL ? '-' + process.env.PAD_LABEL : '') + '.json',
      JSON.stringify(report, null, 1),
    )
    expect(alive).toBe(true)
    expect(compare.gestures).toBe(gestures + 1)
    expect(compare.same).toBe(true)
    expect(compare.count).toBeLessThan(240)
    expect(compare.count).toBeGreaterThan(0)
    expect(padSummary.disconnects + macSummary.disconnects).toBe(0)
    if (process.env.PAD_STRICT !== '0') {
      expect(padSummary.maxBuffered).toBeLessThan(512 * 1024)
      expect(macSummary.maxBuffered).toBeLessThan(512 * 1024)
      expect(padSummary.msgsOutPerSec).toBeLessThan(130)
      // Timing runs beside other browser workers. Hold the typical lift to the
      // 250 ms target and allow a single outlier up to a 1 s ceiling. The
      // correctness checks above stay exact.
      expect(macSummary.liftP95).toBeLessThan(250)
      expect(macSummary.longTaskMax).toBeLessThan(1000)
      expect(padSummary.ackP95).toBeLessThan(1000)
    }
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

test('pen strokes from the pad paint locally and reach the Mac quickly', async ({
  page: mac,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chrome hosts a WebKit pad')
  test.setTimeout(150000)
  const errors = []
  mac.on('pageerror', (e) => errors.push(e.message))
  await mac.addInitScript(() => localStorage.setItem('crackup.paddiag', '1'))
  await mac.goto('/')
  await btn(mac, 'Projects').click()
  await btn(mac, 'New sketch').click()
  await btn(mac, 'Pair iPad').click()
  await btn(mac, 'Create pairing code').click()
  const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
  const browser = await webkit.launch({ channel: '' })
  try {
    const pad = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1366, height: 1024 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    pad.on('pageerror', (e) => errors.push(e.message))
    await pad.addInitScript(() => localStorage.setItem('crackup.paddiag', '1'))
    await pad.goto(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
    await mac.evaluate(() => globalThis.crackupPadStats.reset())
    await pad.evaluate(() => globalThis.crackupPadStats.reset())
    const strokes = Number(process.env.PAD_STROKES || 40)
    // Each stroke lasts about 400 ms with two samples per 8 ms tick. The pad's
    // own canvas must show ink before any message could have come back.
    const local = await pad.locator('.board').evaluate(
      (el, strokes) =>
        new Promise((done) => {
          const r = el.getBoundingClientRect()
          const live = document.querySelector('canvas.live')
          const ctx = live.getContext('2d')
          const painted = []
          let n = 0
          const send = (kind, x, y) =>
            el.dispatchEvent(
              new PointerEvent('pointer' + kind, {
                pointerType: 'pen',
                pointerId: 5,
                button: 0,
                buttons: kind === 'up' ? 0 : 1,
                clientX: r.left + x,
                clientY: r.top + y,
                pressure: 0.6,
                bubbles: true,
                cancelable: true,
              }),
            )
          const stroke = () => {
            if (n === strokes) return done(painted)
            const y = 120 + (n % 30) * 24,
              x0 = 160 + Math.floor(n / 30) * 520
            let k = 0
            const t0 = performance.now()
            send('down', x0, y)
            let seen = false
            const look = () => {
              if (seen) return
              // Read only the pixels around the contact point.
              const c = live.getBoundingClientRect(),
                k = live.width / c.width
              const data = ctx.getImageData(
                (r.left + x0 - c.left - 12) * k,
                (r.top + y - c.top - 12) * k,
                24 * k,
                24 * k,
              ).data
              if (data.some((v) => v)) {
                seen = true
                painted.push(performance.now() - t0)
              } else requestAnimationFrame(look)
            }
            requestAnimationFrame(look)
            const tick = () => {
              if (++k > 50) {
                send('up', x0 + 400, y + 10)
                n++
                return setTimeout(stroke, 60)
              }
              send('move', x0 + k * 4, y + Math.sin(k / 4) * 8)
              send('move', x0 + k * 8, y + Math.sin(k / 2) * 8)
              setTimeout(tick, 8)
            }
            tick()
          }
          stroke()
        }),
      strokes,
    )
    await expect(mac.locator('.board [data-id]')).toHaveCount(strokes, { timeout: 20000 })
    await expect(pad.locator('.board [data-id]')).toHaveCount(strokes)
    await pad.waitForTimeout(500)
    const sorted = [...local].sort((a, b) => a - b)
    const report = {
      strokes,
      localPaintP50: Math.round(sorted[Math.floor(sorted.length / 2)]),
      localPaintP95: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
      pad: await pad.evaluate(() => globalThis.crackupPadStats.summary()),
      mac: await mac.evaluate(() => globalThis.crackupPadStats.summary()),
    }
    console.log(JSON.stringify(report, null, 1))
    await fs.mkdir('test-results', { recursive: true })
    await fs.writeFile(
      'test-results/pad-draw-latency' + (process.env.PAD_LABEL ? '-' + process.env.PAD_LABEL : '') + '.json',
      JSON.stringify(report, null, 1),
    )
    expect(report.pad.disconnects).toBe(0)
    if (process.env.PAD_STRICT !== '0') {
      expect(report.localPaintP95).toBeLessThan(100)
      expect(report.pad.ackP95).toBeLessThan(500)
      expect(report.pad.msgsOutPerSec).toBeLessThan(130)
    }
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})
