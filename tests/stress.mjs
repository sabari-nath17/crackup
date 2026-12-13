// Standalone stress workload in an ephemeral Playwright profile.
// This does not contact the cloud API or touch an existing user's library.
import { idleClock } from './cadence.mjs'
import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
const origin = process.env.STRESS_URL || 'http://localhost:4173'
const pages = Number(process.env.STRESS_FRAMES || 120)
const workload = Number(process.env.STRESS_STROKES || 800)
const items = []
for (let i = 0; i < pages; i++) {
  const x = (i % 15) * 480,
    y = Math.floor(i / 15) * 950
  const color = ['#6846df', '#077761', '#2760ce'][i % 3]
  const add = (type, l, t, w, h, fill, extra = {}) =>
    items.push({ id: 'l' + items.length, type, x: x + l, y: y + t, w, h, fill, ...extra })
  const text = (name, l, t, size, bold = false) =>
    add('text', l, t, 322, size * 1.2, '#221e38', { text: name, fontSize: size, bold })
  add('frame', 0, 0, 390, 844, '#ffffff', {
    id: 'f' + i,
    kind: 'phone',
    radius: 45,
    status: true,
    name: 'Station ' + (i + 1),
  })
  text('Station ' + (i + 1), 24, 74, 32, true)
  text('Hourly power generation', 24, 122, 18)
  for (let j = 0; j < 5; j++) {
    const top = 170 + j * 111
    add('rect', 18, top, 354, 100, '#f6f5fc', { radius: 16 })
    text(['North', 'East', 'South', 'West', 'Central'][j] + ' array', 32, top + 9, 16, true)
    add('ellipse', 339, top + 14, 9, 9, color)
    for (let k = 0; k < 28; k++) {
      const n = 9 + Math.round(45 * (0.5 + 0.5 * Math.sin(k / 6 + i / 5 + j * 2)))
      add('rect', 32 + 11.7 * k, top + 90 - n, 8, n, color, { radius: 3 })
    }
  }
  add('rect', 20, 749, 350, 58, color, { radius: 23, link: 'f' + ((i + 1) % pages) })
  add('text', 42, 765, 260, 28, '#ffffff', {
    text: 'Next station  →',
    fontSize: 19,
    bold: true,
    link: 'f' + ((i + 1) % pages),
  })
}
const doc = { name: 'Solar network', id: 'solar', updated: Date.now(), items, start: 'f0' }
assert.equal(items.length, pages * 160)
let file = Buffer.from(JSON.stringify(doc))
if (process.env.SAVE_SAMPLE) await fs.writeFile(process.env.SAVE_SAMPLE, file)
if (process.env.ONLY_SAMPLE) process.exit()
const engine = process.env.ENGINE === 'webkit' ? webkit : chromium
const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
const b = await browser.newPage({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' })
try {
  const errors = []
  b.on('pageerror', (e) => errors.push(e.message))
  b.setDefaultTimeout(60000)
  const click = (name) =>
    b
      .locator('button[aria-label="' + name + '"]')
      .first()
      .click()
  const tick = () =>
    b.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const idle = await idleClock(b)
  await b.goto(origin)
  await click('Projects')
  const t0 = performance.now()
  await b
    .locator('input[type=file]')
    .setInputFiles({ name: 'Solar.crackup', mimeType: 'application/json', buffer: file })
  await b.locator('.board [data-id="f0"]').first().waitFor()
  await tick()
  console.log(
    'open',
    engine.name(),
    items.length,
    file.length,
    Math.round(performance.now() - t0),
    'ms',
    await b.locator('body *').count(),
    'nodes',
  )
  const cycle = async (mode, n = 60) =>
    b.evaluate(
      async ({ mode, n, idle }) => {
        const svg = document.querySelector('.board')
        const g = svg.firstElementChild
        const cam = () => g.transform.baseVal.getItem(0).matrix
        const el = svg.querySelector('[data-id=f0]')
        svg.setPointerCapture = () => {}
        const emit = (kind, x, y, id = 1, pointerType = 'mouse') =>
          (kind === 'down' && mode === 'drag' ? el : svg).dispatchEvent(
            new PointerEvent('pointer' + kind, {
              clientX: x,
              clientY: y,
              bubbles: true,
              pointerId: id,
              pointerType,
              button: 0,
              buttons: kind === 'up' ? 0 : 1,
              pressure: 0.6,
            }),
          )
        const tick = () => new Promise(requestAnimationFrame)
        const intervals = []
        const initial = [cam().e, cam().f]
        let prev = await tick()
        if (mode === 'drag') emit('down', 80, 130)
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < 4; j++) {
            if (mode === 'pan' || mode === 'zoom') {
              let d = i % 20 < 10 ? 1 : -1
              svg.dispatchEvent(
                new WheelEvent('wheel', {
                  deltaX: mode === 'pan' ? d * 1.5 : 0,
                  deltaY: d * 2,
                  clientX: 525,
                  clientY: 380,
                  bubbles: true,
                  cancelable: true,
                  ctrlKey: mode === 'zoom',
                }),
              )
            } else if (mode === 'drag') emit('move', 85 + i + j, 130 + Math.sin(i / 8) * 12)
          }
          if (mode === 'pen') {
            emit('down', 280, 310 + (i % 240), 11, 'pen')
            emit('down', 300, 444, 17, 'touch')
            for (let k = 0; k < 55; k++)
              emit('move', 281 + k * 3, 310 + (i % 240) + Math.sin(k / 6) * 12, 11, 'pen')
            emit('up', 446, 310 + (i % 240), 11, 'pen')
            emit('up', 300, 444, 17, 'touch')
          }
          const now = await tick()
          intervals.push(now - prev)
          prev = now
        }
        if (mode === 'drag') emit('up', 147, 140)
        await new Promise((resolve) => setTimeout(resolve, 300))
        intervals.sort((a, b) => a - b)
        return {
          p50: Math.round(intervals[Math.floor(n * 0.5)]),
          p95: Math.round(intervals[Math.floor(n * 0.95)]),
          max: Math.round(intervals.at(-1)),
          overBudget: intervals.filter((ms) => ms > 1.5 * idle).length,
          drift: Math.round(Math.abs(cam().e - initial[0]) + Math.abs(cam().f - initial[1])),
        }
      },
      { mode, n, idle },
    )
  for (let mode of ['pan', 'zoom', 'drag']) {
    const result = await cycle(mode)
    console.log(mode, result)
    if (!process.env.BASELINE) assert.equal(result.drift, 0)
  }
  await click('Undo')
  await click('Redo')
  await click('Undo')
  await click('Preview')
  await b.locator('.screen [data-link=f1]').last().click()
  await b.locator('.viewbar b').filter({ hasText: 'Station 2' }).waitFor()
  await click('Close preview')
  await click('Pen')
  const stats = await cycle('pen', workload)
  console.log('pen', workload, stats)
  assert.equal(stats.drift, 0)
  // Exercise browser hit testing and pointer capture across both SVG layers.
  await click('Eraser')
  const countInk = () => b.locator('.surface [data-id]:not([cursor])').count()
  const before = await countInk()
  await b.mouse.move(355, 285)
  await b.mouse.down()
  await b.mouse.move(355, 575, { steps: 32 })
  await b.mouse.up()
  await tick()
  const erased = before - (await countInk())
  console.log('Erased', erased, 'strokes in one gesture')
  assert.equal(erased, workload)
  await click('Undo')
  await tick()
  assert.equal(await countInk(), before)
  await b.waitForTimeout(600)
  await b.reload()
  await b.locator('.board [data-id=f0]').first().waitFor()
  const download = b.waitForEvent('download')
  await b.keyboard.press('Control+s')
  const path = await (await download).path()
  const output = JSON.parse(await fs.readFile(path, 'utf8'))
  assert.equal(output.items.length, items.length + workload)
  assert.equal(output.items.at(-1).type, 'ink')
  assert.deepEqual(output.items.slice(0, items.length), items)
  await click('Layers')
  const list = b.locator('.layers .picker-results')
  await list.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  await b.locator('.layer-list [data-index="' + (output.items.length - 1) + '"]').waitFor()
  const mounted = await b.locator('.layer-list [data-index]').count()
  assert.ok(mounted < 45)
  console.log('Mounted', mounted, 'rows at end of', output.items.length, 'layers')
  if (workload > 0 && items.length >= 2000) {
    const stroke = output.items[items.length]
    const strokePath = '[data-id="' + stroke.id + '"]'
    await list.evaluate((el, row) => {
      el.scrollTop = Math.max(0, (row - 3) * parseFloat(getComputedStyle(el).getPropertyValue('--pitch')))
    }, workload)
    await b.locator('.ink-plane ' + strokePath).waitFor()
    await b.locator('.layer-entry').filter({ has: b.locator('[data-index="' + (workload - 1) + '"]') })
      .locator('.layer-step').last().click()
    await b.locator('.layout-plane ' + strokePath).waitFor()
    await click('Undo')
    await b.locator('.ink-plane ' + strokePath).waitFor()
    console.log('Moved a stroke behind text and undid it across the two SVG surfaces')
  }
  await click('Close panel')
  await click('Projects')
  await b.locator('input[type=file]').setInputFiles({
    name: 'Restored.crackup',
    mimeType: 'application/json',
    buffer: await fs.readFile(path),
  })
  await b.locator('.board [data-id=f0]').first().waitFor()
  const backup = b.waitForEvent('download')
  await b.keyboard.press('Control+s')
  const restored = JSON.parse(await fs.readFile(await (await backup).path(), 'utf8'))
  assert.deepEqual(restored.items, output.items)
  assert.deepEqual(errors, [])
  console.log(
    'Validated',
    output.items.length,
    'layers, navigation, drag history, pen and palm, autosave, reload, export and reimport',
  )
} finally {
  await browser.close()
}
