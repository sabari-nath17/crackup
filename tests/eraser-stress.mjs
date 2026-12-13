// Cross all twelve types of ink with partial cuts. Verify each cut after
// history travel and after downloading and reimporting the editable vector file.
import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const p = await browser.newPage({
      viewport: { width: 1194, height: 834 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(12000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (name) => p.getByRole('button', { name, exact: true }).tap()
    await p.goto(process.env.STRESS_URL || 'http://localhost:4173')
    await click('Projects')
    await click('New sketch')
    const board = p.locator('.board')
    await click('Pen')
    await click('Pen')
    const choose = p.locator('.pen select').first()
    const tools = (await choose.locator('option').allTextContents()).filter((n) => n !== 'eraser')
    assert.equal(tools.length, 12)
    await p.getByLabel('Shape detection').selectOption('off')
    for (const [i, name] of tools.entries()) {
      if (i) await p.locator('.dock .drawing[aria-pressed="true"]').click()
      await choose.selectOption(name)
      await click('Close panel')
      await board.evaluate(async (el, i) => {
        for (let n = 0; n < 24; n++) {
          const y = 152 + 42 * i + 1.5 * n
          for (let k = 0; k <= 40; k++) {
            const phase = k === 0 ? 'down' : k === 40 ? 'up' : 'move'
            el.dispatchEvent(
              new PointerEvent('pointer' + phase, {
                pointerType: 'pen',
                pointerId: 11,
                button: 0,
                buttons: k === 40 ? 0 : 1,
                bubbles: true,
                clientX: 200 + 16 * k,
                clientY: y,
                pressure: 0.55,
                tiltX: 22,
              }),
            )
          }
          await new Promise((r) => setTimeout(r, 0))
        }
      }, i)
    }
    const ink = board.locator('path[fill][transform^="scale"]')
    assert.equal(await ink.count(), 288)
    await click('Eraser')
    await click('Eraser')
    const partial = p.getByRole('switch', { name: 'Partial eraser' })
    await partial.click()
    await click('Close panel')
    const sweep = async (x) => {
      await p.mouse.move(x, 135)
      await p.mouse.down()
      await p.mouse.move(x, 675, { steps: 6 })
      await p.mouse.up()
    }
    const read = async () => {
      const file = p.waitForEvent('download')
      await p.keyboard.press('Control+s')
      const path = await (await file).path()
      return { path, items: JSON.parse(await fs.readFile(path, 'utf8')).items }
    }
    for (let i = 0; i < 12; i++) await sweep(250 + i * 48)
    const { path, items } = await read()
    assert.equal(items.length, 288)
    for (const o of items) {
      const centers = new Set((o.cuts || []).map((c) => Math.round(c[0] * o.w + o.x)))
      assert.equal(centers.size, 12)
    }
    await click('Eraser')
    await partial.click()
    await click('Close panel')
    await sweep(225)
    assert.equal(await ink.count(), 0)
    await click('Undo')
    assert.deepEqual((await read()).items, items)
    await click('Redo')
    assert.equal(await ink.count(), 0)
    await click('Projects')
    await p.locator('input[type=file]').setInputFiles(path)
    await board.locator('mask').first().waitFor({ state: 'attached' })
    assert.deepEqual((await read()).items, items)
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      'verified 288 strokes across 12 tools, 3456 partial cuts, full wipe, undo, redo, reimport',
    )
  } finally {
    await browser.close()
  }
}
