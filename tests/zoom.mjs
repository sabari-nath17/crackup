// Use the same workload on a clean production preview and on the deployed site.
import { idleClock } from './cadence.mjs'
import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const engine = process.env.ENGINE === 'chromium' ? chromium : webkit
const browser = await engine.launch(engine === webkit ? {} : { channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 1194, height: 834 },
    deviceScaleFactor: 2,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const idle = await idleClock(page)
  await page.goto(process.env.STRESS_URL || 'http://localhost:4173')
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles(fileURLToPath(new URL('../study/examples/solar-network.crackup', import.meta.url)))
  await page.locator('.board [data-id=f119]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  for (const mode of (process.env.MODES || 'wheel,pinch,wide').split(',')) {
    const data = await page.evaluate(
      async ({ mode, idle }) => {
        const el = document.querySelector('.board'),
          grid = document.querySelector('.grid-paper'),
          tick = () => new Promise(requestAnimationFrame)
        const r = el.getBoundingClientRect()
        const x = Math.round(r.left + r.width / 2),
          y = Math.round(r.top + r.height / 2)
        // Untrusted synthetic touches don't participate in platform pointer capture.
        el.setPointerCapture = () => {}
        const touch = (type, id, dx) =>
          el.dispatchEvent(
            new PointerEvent('pointer' + type, {
              pointerType: 'touch',
              pointerId: id,
              bubbles: true,
              clientX: x + dx,
              clientY: y,
              button: 0,
              buttons: type === 'up' ? 0 : 1,
              width: 8,
              height: 10,
            }),
          )
        const matrix = () => el.firstElementChild.getCTM()
        const start = matrix(),
          ts = []
        const pinch = mode !== 'wheel'
        if (pinch) {
          touch('down', 71, -120)
          touch('down', 72, 120)
        }
        let previous = await tick(),
          maxScale = 0
        const gridSizes = new Set()
        for (let i = 1; i <= 180; i++) {
          if (pinch) {
            const d = Math.round(
              120 * Math.exp((mode === 'wide' ? 1.3 : 0.38) * Math.sin((i * Math.PI) / 30)),
            )
            touch('move', 71, -d)
            touch('move', 72, d)
          } else
            for (let j = 0; j < 4; j++)
              el.dispatchEvent(
                new WheelEvent('wheel', {
                  bubbles: true,
                  cancelable: true,
                  ctrlKey: true,
                  clientX: x,
                  clientY: y,
                  deltaY: (i - 1) % 20 < 10 ? 2 : -2,
                }),
              )
          const now = await tick()
          ts.push(now - previous)
          previous = now
          maxScale = Math.max(
            maxScale,
            Math.abs(Math.log(Number(el.style.transform.match(/scale\(([^)]+)/)?.[1] || 1))),
          )
          gridSizes.add(grid.style.backgroundSize)
        }
        if (pinch) {
          touch('up', 71, -120)
          touch('up', 72, 120)
        }
        await new Promise((resolve) => setTimeout(resolve, 320))
        const end = matrix()
        ts.sort((a, b) => a - b)
        return {
          p50: Math.round(ts[89]),
          p95: Math.round(ts[170]),
          max: Math.round(ts.at(-1)),
          overBudget: ts.filter((t) => t > 1.5 * idle).length,
          gridSizes: gridSizes.size,
          moved: maxScale > 0.15,
          drift: Math.max(
            Math.abs(start.e - end.e),
            Math.abs(start.f - end.f),
            100 * Math.abs(start.a - end.a),
          ),
          settled:
            !el.style.transform &&
            document.querySelector('.layout-plane > g').getAttribute('transform') ===
              el.firstElementChild.getAttribute('transform'),
        }
      },
      { mode, idle },
    )
    console.log(engine.name(), mode, JSON.stringify(data))
    assert.ok(data.moved && data.gridSizes > 1 && data.settled && data.drift < 0.01)
    if (process.env.P95_LIMIT)
      assert.ok(data.p95 <= Number(process.env.P95_LIMIT), mode + ' exceeded p95 budget')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
