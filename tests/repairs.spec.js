import { test, expect } from '@playwright/test'
test.use({
  baseURL: process.env.STRESS_URL || `http://localhost:${process.env.PW_PORT || 5173}`,
  viewport: { width: 1194, height: 834 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
})
const tap = (p, name) => p.getByRole('button', { name, exact: true }).tap()
const marks = (p) => p.locator('.board path[transform^="scale"]')
async function blank(p) {
  await tap(p, 'Projects')
  await tap(p, 'New sketch')
  await expect(p.locator('.board [data-id]')).toHaveCount(0)
}
async function stroke(p, kind, points) {
  await p.evaluate(
    ({ kind, points }) => {
      const el = document.elementFromPoint(...points[0])
      for (const [i, [x, y]] of points.entries()) {
        const op = i === 0 ? 'down' : i === points.length - 1 ? 'up' : 'move'
        el.dispatchEvent(
          new PointerEvent('pointer' + op, {
            pointerType: kind,
            pointerId: 7,
            bubbles: true,
            cancelable: true,
            button: 0,
            buttons: op === 'up' ? 0 : 1,
            clientX: x,
            clientY: y,
            width: 4,
            height: 4,
            pressure: 0.5,
          }),
        )
      }
    },
    { kind, points },
  )
  await p.evaluate(() => new Promise(requestAnimationFrame))
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.goto('/')
  await expect(page.locator('.board [data-id=explore]:not([cursor])')).toBeVisible()
})

test('tap away from typed text or edited text once, then undo and reload', async ({ page: p }) => {
  await blank(p)
  await tap(p, 'Text')
  await p.touchscreen.tap(265, 266)
  const draft = p.getByLabel('Text content')
  await draft.fill('First draft')
  await p.touchscreen.tap(501, 480)
  await expect(draft).toHaveCount(0)
  const label = p.locator('.board tspan')
  await expect(label).toHaveText('First draft')
  await label.dblclick()
  await draft.fill('Second draft')
  await p.touchscreen.tap(603, 503)
  await expect(label).toHaveText('Second draft')
  await tap(p, 'Undo')
  await expect(label).toHaveText('First draft')
  await p.reload()
  await expect(label).toHaveText('First draft')
})
test('finger erasing with default settings, Pencil erasing and undo preserve the camera', async ({
  page: p,
}) => {
  await blank(p)
  await tap(p, 'Pen')
  await stroke(p, 'mouse', [
    [250, 300],
    [350, 300],
    [450, 300],
  ])
  await expect(marks(p)).toHaveCount(1)
  await tap(p, 'Eraser')
  const camera = p.locator('.board > g').first()
  const start = await camera.getAttribute('transform')
  for (const kind of ['touch', 'pen']) {
    await stroke(p, kind, [
      [350, 150],
      [350, 450],
    ])
    await expect(marks(p)).toHaveCount(0)
    await expect(camera).toHaveAttribute('transform', start)
    await tap(p, 'Undo')
    await expect(marks(p)).toHaveCount(1)
  }
})
test('lasso a stroke with Pencil then drag it twice without making extra marks', async ({ page: p }) => {
  await blank(p)
  await tap(p, 'Pen')
  await stroke(p, 'pen', [
    [250, 300],
    [350, 300],
    [450, 300],
  ])
  const ink = marks(p)
  await expect(ink).toHaveCount(1)
  const before = await ink.boundingBox()
  await tap(p, 'Lasso')
  await stroke(p, 'pen', [
    [200, 245],
    [510, 245],
    [510, 364],
    [200, 364],
    [200, 245],
  ])
  await expect(p.locator('[data-selection]')).toBeVisible()
  for (const x of [350, 390]) {
    await stroke(p, 'pen', [
      [x, 300],
      [x + 25, 300],
      [x + 40, 300],
    ])
  }
  await expect(ink).toHaveCount(1)
  expect((await ink.boundingBox()).x - before.x).toBeCloseTo(80, 0)
})
test('locked frame keeps its children through keyboard deletion and undo', async ({ page: p }) => {
  const frame = p.locator('.board [data-id=explore]:not([cursor])').first()
  const b = await frame.boundingBox()
  const layers = p.locator('.board [data-id]')
  const count = await layers.count()
  await p.mouse.click(b.x + 5, b.y + b.height / 2)
  await tap(p, 'Style')
  await tap(p, 'Lock')
  await tap(p, 'Close panel')
  await p.keyboard.press('Delete')
  await expect(layers).toHaveCount(count)
  await tap(p, 'Undo')
  await expect(layers).toHaveCount(count)
})
test('draw an invisible hotspot, link, preview, return and remove it', async ({ page: p }) => {
  await p.getByRole('radio', { name: 'Prototype' }).tap()
  await tap(p, 'Draw hotspot')
  const b = await p.locator('.board [data-id=explore]:not([cursor])').first().boundingBox()
  await stroke(p, 'pen', [
    [b.x + 20, b.y + 43],
    [b.x + 130, b.y + 80],
  ])
  await tap(p, '2 · Trail details')
  await tap(p, 'Preview')
  const links = p.locator('.preview [data-link=details]')
  await expect(links).toHaveCount(2)
  await links.last().tap()
  await expect(p.locator('.viewbar b')).toHaveText('Trail details')
  await tap(p, 'Close preview')
  await tap(p, 'Delete hotspot')
  await tap(p, 'Preview')
  await expect(links).toHaveCount(1)
})
