// Long strokes exercise preview batches across display frames, in contrast
// to stress.mjs which commits a full stroke in every frame.
import { idleClock } from './cadence.mjs'
import { chromium, webkit } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const engine = process.env.ENGINE === 'chromium' ? chromium : webkit
const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
try {
  const page = await browser.newPage({
    viewport: { width: 1194, height: 834 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).tap()
  const idle = await idleClock(page)
  await page.goto(process.env.STRESS_URL || 'http://localhost:4173')
  await click('Projects')
  await page
    .locator('input[type=file]')
    .setInputFiles(fileURLToPath(new URL('../study/examples/solar-network.crackup', import.meta.url)))
  const board = page.locator('.board')
  await board.locator('[data-id=f119]').waitFor()
  await click('Pen')
  await click('Pen')
  const choose = page.locator('.pen select').first()
  const tools = (await choose.locator('option').allTextContents()).slice(0, -1)
  assert.equal(tools.length, 12)
  const frames = []
  for (const [n, name] of tools.entries()) {
    if (n === 6) {
      await page.setViewportSize({ width: 834, height: 1194 })
      await page.waitForTimeout(350)
    }
    if (n) {
      await click('Sketch menu')
      await click('Drawing tools')
    }
    await choose.selectOption(name)
    await click('Close panel')
    const result = await board.evaluate(async (el, n) => {
      const capture = el.setPointerCapture
      el.setPointerCapture = () => {}
      const send = (type, i, hand = false) => {
        const t = i / 768
        el.dispatchEvent(
          new PointerEvent('pointer' + type, {
            pointerType: hand ? 'touch' : 'pen',
            pointerId: hand ? 49 : 11,
            buttons: type === 'up' ? 0 : 1,
            button: 0,
            bubbles: true,
            cancelable: true,
            clientX: hand ? 180 + (i % 80) : 150 + 525 * t,
            clientY: hand ? 470 : 215 + n * 28 + 32 * Math.sin(t * 24),
            width: hand ? 65 : 1,
            height: hand ? 47 : 1,
            pressure: type === 'up' ? 0 : 0.5 + 0.49 * Math.sin(12 * t),
            tiltX: Math.round(65 * Math.sin(9 * t)),
            tiltY: Math.round(40 * Math.cos(9 * t)),
            twist: i % 360,
          }),
        )
      }
      const tick = () => new Promise(requestAnimationFrame)
      const first = el.firstElementChild.getAttribute('transform')
      const times = []
      let t = await tick()
      send('down', 0, true)
      send('down', 0)
      for (let i = 0; i < 48; i++) {
        for (let j = 1; j <= 16; j++) send('move', i * 16 + j)
        send('move', i, true)
        const time = await tick()
        times.push(time - t)
        t = time
      }
      send('up', 768)
      send('up', 768, true)
      await tick()
      await tick()
      el.setPointerCapture = capture
      return {
        times,
        steady: first === el.firstElementChild.getAttribute('transform'),
        count: el.querySelectorAll('path[transform^="scale"]').length,
      }
    }, n)
    assert.ok(result.steady, name + ' moved camera')
    assert.equal(result.count, n + 1, name + ' failed to commit a single path')
    frames.push(...result.times)
  }
  await page.waitForTimeout(650)
  await page.reload()
  await board.locator('[data-id=f119]').waitFor()
  const file = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const { items } = JSON.parse(await fs.readFile(await (await file).path(), 'utf8'))
  assert.equal(items.length, 19212)
  assert.ok(items.slice(-12).every((i) => i.type === 'ink' && i.d.length > 1000))
  assert.deepEqual(errors, [])
  frames.sort((a, b) => a - b)
  const p95 = Math.round(frames[Math.ceil(0.95 * frames.length) - 1])
  console.log(engine.name(), tools.length, 'tools, 9216 moves, 576 competing palm moves, rotation + reload', {
    p95,
    max: Math.round(frames.at(-1)),
    overBudget: frames.filter((t) => t > idle * 1.5).length,
  })
  if (process.env.P95_LIMIT) assert.ok(p95 <= Number(process.env.P95_LIMIT))
} finally {
  await browser.close()
}
