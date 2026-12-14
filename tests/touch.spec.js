import { test, expect } from '@playwright/test'
test.use({
  baseURL: process.env.STRESS_URL || `http://localhost:${process.env.PW_PORT || 5173}`,
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  serviceWorkers: 'block',
})
const tap = (page, name) => page.getByRole('button', { name, exact: true }).tap()
const marks = (page) => page.locator('.board [data-id] path[transform^="scale"]')
async function actions(p) {
  const chrome = p.context().browser().browserType().name() === 'chromium'
  const session = chrome ? await p.context().newCDPSession(p) : null
  return async (type, coords, r = 8) => {
    if (chrome)
      return session.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: coords.map(([x, y], id) => ({
          x,
          y,
          id,
          radiusX: r,
          radiusY: r,
          force: 0.6,
        })),
      })
    await p.evaluate(
      ({ type, coords, r }) => {
        const old = window.touchpoints || []
        const active = type === 'End' ? old : coords
        for (const [i, [x, y]] of active.entries()) {
          if (type === 'Start' && old[i]) continue
          const el = type === 'Start' ? document.elementFromPoint(x, y) : document.querySelector('.board')
          el.dispatchEvent(
            new PointerEvent('pointer' + { Start: 'down', Move: 'move', End: 'up' }[type], {
              pointerType: 'touch',
              pointerId: 11 + i,
              clientX: x,
              clientY: y,
              button: 0,
              buttons: type === 'End' ? 0 : 1,
              width: r * 2,
              height: r * 2,
              bubbles: true,
              cancelable: true,
            }),
          )
        }
        window.touchpoints = coords
      },
      { type, coords, r },
    )
  }
}
for (const [width, height] of [
  [390, 844],
  [820, 1180],
  [1024, 768],
])
  test('default touch drawing and navigation ' + width, async ({ page: p }) => {
    test.setTimeout(60000)
    p.on('pageerror', (e) => {
      throw e
    })
    await p.setViewportSize({ width, height })
    await p.goto('/', { waitUntil: 'domcontentloaded' })
    await tap(p, 'Projects')
    await tap(p, 'New sketch')
    await tap(p, 'Pen')
    const g = p.locator('.board>g').first()
    const before = await g.getAttribute('transform')
    const send = await actions(p)
    const drag = async (x, y, dx, dy, r = 8) => {
      await send('Start', [[x, y]], r)
      for (let n = 1; n <= 8; n++) await send('Move', [[x + (n * dx) / 8, y + (n * dy) / 8]], r)
      await send('End', [])
    }
    await drag(90, 265, 170, 60)
    // A pen stroke should add ink without moving the camera.
    await expect(marks(p)).toHaveCount(1, { timeout: 1200 })
    await expect(g).toHaveAttribute('transform', before)
    await tap(p, 'Eraser')
    await drag(175, 210, 0, 175)
    await expect(marks(p)).toHaveCount(0)
    await tap(p, 'Undo')
    await expect(marks(p)).toHaveCount(1)
    await tap(p, 'Marker')
    await send('Start', [[110, 260]])
    await send('Start', [
      [110, 260],
      [230, 260],
    ])
    await send('Move', [
      [80, 260],
      [260, 260],
    ])
    await send('End', [])
    await expect(g).not.toHaveAttribute('transform', before)
    await expect(marks(p)).toHaveCount(1)
    await tap(p, 'Pan')
    const zoomed = await g.getAttribute('transform')
    await drag(130, 255, 90, 70)
    await expect(g).not.toHaveAttribute('transform', zoomed)
    const panned = await g.getAttribute('transform')
    await p.setViewportSize({ width, height: height - 64 })
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await expect(g).toHaveAttribute('transform', panned)
    await tap(p, 'Pencil')
    await drag(130, 330, 80, 10, 20)
    await expect(marks(p)).toHaveCount(2)
    await p.reload({ waitUntil: 'domcontentloaded' })
    await expect(marks(p)).toHaveCount(2)
  })

test('restore finger input on a device with old Pencil settings', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.addInitScript(() => localStorage.setItem('tools', JSON.stringify({ penOnly: true, finger: false })))
  await p.goto('/', { waitUntil: 'domcontentloaded' })
  await tap(p, 'Pen')
  const n = await marks(p).count()
  await p.touchscreen.tap(132, 298)
  await expect(marks(p)).toHaveCount(n)
  await tap(p, 'Enable touch')
  await p.touchscreen.tap(132, 298)
  await expect(marks(p)).toHaveCount(n + 1)
  await tap(p, 'Pen')
  await p.getByRole('switch', { name: 'Finger drawing' }).tap()
  await tap(p, 'Close panel')
  await tap(p, 'Enable finger drawing')
  await p.touchscreen.tap(150, 350)
  await expect(marks(p)).toHaveCount(n + 2)
})
test('a tablet project cannot disable input on another device', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/', { waitUntil: 'domcontentloaded' })
  await tap(p, 'Projects')
  await p.locator('input[type=file]').setInputFiles({
    name: 'Tablet.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        name: 'Tablet',
        id: 'tab',
        updated: 1,
        items: [],
        settings: { finger: false, penOnly: true },
      }),
    ),
  })
  await tap(p, 'Pen')
  await p.touchscreen.tap(165, 330)
  await expect(marks(p)).toHaveCount(1)
})

test('a large fingertip can select, pan, pinch and draw with palm rejection on', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/', { waitUntil: 'domcontentloaded' })
  await tap(p, 'Projects')
  await tap(p, 'New sketch')
  const send = await actions(p)
  const scene = p.locator('.board>g').first()
  const start = await scene.getAttribute('transform')
  const drag = async (x, y, dx, dy) => {
    await send('Start', [[x, y]], 28)
    await send('Move', [[x + dx / 2, y + dy / 2]], 30)
    await send('Move', [[x + dx, y + dy]], 30)
    await send('End', [])
  }
  await tap(p, 'Pan')
  await drag(92, 250, 100, 80)
  await expect(scene).not.toHaveAttribute('transform', start, {
    timeout: 1500,
  })
  const shifted = await scene.getAttribute('transform')
  await send(
    'Start',
    [
      [120, 280],
      [205, 280],
    ],
    27,
  )
  await send(
    'Move',
    [
      [91, 290],
      [251, 290],
    ],
    30,
  )
  await send('End', [])
  await expect(scene).not.toHaveAttribute('transform', shifted)
  await tap(p, 'Pen')
  await drag(91, 315, 140, 25)
  await expect(marks(p)).toHaveCount(1)
  await tap(p, 'Select')
  const ink = marks(p).first()
  const zoomed = await scene.getAttribute('transform')
  const before = await ink.boundingBox()
  await drag(161, 328, 50, 75)
  await expect(scene).toHaveAttribute('transform', zoomed)
  await expect.poll(async () => (await ink.boundingBox()).y - before.y).toBeGreaterThan(65)
})

test('Select pans empty space with a finger by default', async ({ page: p }) => {
  await p.setViewportSize({ width: 820, height: 1180 })
  await p.goto('/', { waitUntil: 'domcontentloaded' })
  await tap(p, 'Projects')
  await tap(p, 'New sketch')
  const scene = p.locator('.board>g').first()
  const start = await scene.getAttribute('transform')
  const send = await actions(p)
  await send('Start', [[380, 400]])
  await send('Move', [[410, 450]])
  await send('Move', [[470, 495]])
  await send('End', [])
  await expect(scene).not.toHaveAttribute('transform', start, {
    timeout: 1500,
  })
})

test('interrupted touch and refused capture leave the next gesture usable', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/', { waitUntil: 'domcontentloaded' })
  await tap(p, 'Pen')
  const count = await marks(p).count()
  await p.locator('.board').evaluate((board) => {
    const down = (pointerId, width, height) =>
      board.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerType: 'touch',
          pointerId,
          width,
          height,
          isPrimary: true,
          clientX: 196,
          clientY: 300,
          bubbles: true,
          cancelable: true,
        }),
      )
    down(41, 72, 20)
    down(42, 72, 20)
    down(43, 16, 16)
    // No pointerup from this contact. The next primary pointer must recover.
    board.setPointerCapture = () => {
      throw new DOMException('Unavailable', 'NotFoundError')
    }
  })
  await expect(p.getByRole('status')).toContainText('Touch filtered')
  await p.touchscreen.tap(196, 360)
  await expect(marks(p)).toHaveCount(count + 1)
})
