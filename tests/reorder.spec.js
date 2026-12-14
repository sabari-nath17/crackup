import { test, expect } from '@playwright/test'

test.use({
  baseURL: process.env.STRESS_URL || `http://localhost:${process.env.PW_PORT || 5173}`,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 1120, height: 800 },
})
const button = (page, name) => page.getByRole('button', { name, exact: true })
const labels = (page) => page.locator('.layer-entry .row')
const grip = (page, index) => page.locator('.layer-grip').nth(index)
const shape = { type: 'rect', x: 0, y: 0, w: 120, h: 100, fill: '#8055ff' }
const items = [
  { ...shape, id: 'base', name: 'Base', locked: true },
  { ...shape, id: 'paper', name: 'Paper' },
  {
    ...shape,
    id: 'mark',
    name: 'Mark',
    type: 'ink',
    d: 'M0 0H120V100H0Z',
    vw: 120,
    vh: 100,
    fill: '#308020',
  },
]
async function open(page, layers = items) {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.goto('/')
  await button(page, 'Projects').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'Overlap.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ name: 'Overlap', id: 'overlap', updated: 1, items: layers })),
  })
  await page.locator('.board').waitFor()
  await button(page, 'Layers').click()
}
const top = (page) =>
  page
    .locator('.board [data-id="paper"]')
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document
        .elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        .map((e) => e.closest('[data-id]')?.dataset.id)
        .find(Boolean)
    })

test('move ink below overlapping shape, undo, redo, keyboard move and reload', async ({ page }) => {
  await open(page)
  await expect(labels(page)).toHaveText(['Mark', 'Paper', 'Base'])
  expect(await top(page)).toBe('mark')
  await expect(button(page, 'Move up Base · 3')).toBeDisabled()
  await button(page, 'Move down Mark · 1').tap()
  await expect(labels(page)).toHaveText(['Paper', 'Mark', 'Base'])
  expect(await top(page)).toBe('paper')
  await button(page, 'Undo').tap()
  expect(await top(page)).toBe('mark')
  await button(page, 'Redo').tap()
  await expect(labels(page)).toHaveText(['Paper', 'Mark', 'Base'])
  await labels(page).nth(1).press('Alt+ArrowUp')
  expect(await top(page)).toBe('mark')
  await grip(page, 0).dragTo(grip(page, 1))
  await expect(labels(page)).toHaveText(['Paper', 'Mark', 'Base'])
  expect(await top(page)).toBe('paper')
  await page.reload()
  await button(page, 'Layers').click()
  await expect(labels(page)).toHaveText(['Paper', 'Mark', 'Base'])
  expect(await top(page)).toBe('paper')
})

test('move across a virtualized list, cancel interrupted drag and reorder filtered matches', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  await open(
    page,
    Array.from({ length: 300 }, (_, i) => ({ ...shape, id: 'layer' + i, name: 'Layer ' + i })),
  )
  const first = await grip(page, 0).boundingBox()
  const list = await page.locator('.layers .picker-results').boundingBox()
  const x = first.x + 12,
    y = first.y + 22
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, list.y + list.height - 2, { steps: 8 })
  await expect
    .poll(() => page.locator('.layers .picker-results').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(750)
  await page.mouse.up()
  await expect(page.locator('.layer-entry.on .row')).toHaveText('Layer 299')
  const index = Number(await page.locator('.layer-entry.on .row').getAttribute('data-index'))
  expect(index).toBeGreaterThan(15)
  await button(page, 'Undo').tap()
  await page.getByLabel('Search layers').fill('Layer 29')
  await expect(labels(page).first()).toHaveText('Layer 299')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 90, { steps: 4 })
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  await expect(labels(page).first()).toHaveText('Layer 299')
  await grip(page, 0).dragTo(grip(page, 2))
  await expect(labels(page).nth(2)).toHaveText('Layer 299')
})

test('finger drag on the grip changes layer order without panning the canvas', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  await open(page)
  const before = await page.locator('.board>g').first().getAttribute('transform')
  const pos = await grip(page, 0).boundingBox()
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
  for (const offset of [0, 8, 16, 28, 40, 44, null]) {
    if (!cdp) {
      // WebKit has no CDP. Exercise the window fallback with synthetic touch events.
      await page.evaluate(
        ({ offset, pos }) => {
          const target = offset === 0 ? document.querySelector('.layer-grip') : window
          target.dispatchEvent(
            new PointerEvent(offset == null ? 'pointerup' : offset ? 'pointermove' : 'pointerdown', {
              pointerType: 'touch',
              pointerId: 7,
              bubbles: true,
              clientX: pos.x + 14,
              clientY: pos.y + 22 + (offset ?? 44),
              button: 0,
              buttons: offset == null ? 0 : 1,
            }),
          )
        },
        { offset, pos },
      )
      continue
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: offset === null ? 'touchEnd' : offset === 0 ? 'touchStart' : 'touchMove',
      touchPoints: offset === null ? [] : [{ x: pos.x + 14, y: pos.y + 22 + offset }],
    })
  }
  await expect(labels(page)).toHaveText(['Paper', 'Mark', 'Base'])
  expect(await page.locator('.board>g').first().getAttribute('transform')).toBe(before)
})
