import { test, expect } from '@playwright/test'

// iPad-sized, touch-enabled browser contexts. Pointer sequences simulate
// digitizer readings and palm geometry, not hardware rejection or latency.
test.use({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tools', JSON.stringify({ finger: true })))
  await page.goto('/')
  await expect(page).toHaveTitle(/Crackup/)
  await expect(page.locator('.board')).toBeVisible()
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  await page.getByRole('button', { name: 'Pen', exact: true }).tap()
})

async function send(page, ...sequence) {
  await page.locator('.board').evaluate((board, events) => {
    for (const [kind, id, x, y, extra = {}] of events) {
      const { batch, ...props } = extra
      const event = new PointerEvent(kind === 'lost' ? 'lostpointercapture' : 'pointer' + kind, {
        pointerType: id === 9 ? 'pen' : 'touch',
        pointerId: id,
        bubbles: true,
        cancelable: true,
        buttons: kind === 'up' ? 0 : 1,
        button: 0,
        clientX: x,
        clientY: y,
        pressure: 0.5,
        width: 12,
        height: 14,
        ...props,
      })
      if (batch) Object.defineProperty(event, 'getCoalescedEvents', { value: () => batch })
      board.dispatchEvent(event)
    }
    return new Promise(requestAnimationFrame)
  }, sequence)
}

const layers = (page) => page.locator('.board > g > g[data-id]:not([cursor]), .board > g > g[data-ink-run] > g[data-id]:not([cursor])')
const preview = (page, x, y) =>
  page.locator('canvas.live').evaluate(
    (canvas, [x, y]) => {
      const r = canvas.getBoundingClientRect()
      const pixels = canvas
        .getContext('2d')
        .getImageData(
          Math.round(((x - r.left) * canvas.width) / r.width) - 2,
          Math.round(((y - r.top) * canvas.height) / r.height) - 2,
          5,
          5,
        )
      return pixels.data.some((v) => v > 0)
    },
    [x, y],
  )

test('palm-first contact, hover, coalesced tip and simultaneous touches produce one undoable stroke', async ({
  page,
}) => {
  const n = await layers(page).count()
  const board = page.locator('.board > g').first()
  const start = await board.getAttribute('transform')
  await send(
    page,
    ['down', 1, 150, 300, { width: 78, height: 51 }],
    ['move', 1, 480, 390],
    ['down', 2, 190, 330],
    ['move', 2, 350, 340],
    ['move', 9, 360, 350, { buttons: 0, pressure: 0 }],
    ['up', 2, 350, 340],
    ['down', 3, 200, 300],
    ['move', 3, 300, 300],
    ['up', 3, 300, 300],
    ['down', 9, 360, 350, { pressure: 0 }],
    ['down', 4, 450, 300],
    [
      'move',
      9,
      600,
      350,
      {
        batch: [
          { clientX: 415, clientY: 345, pressure: 0.15 },
          { clientX: 450, clientY: 280, pressure: 1, altitudeAngle: 0.35, azimuthAngle: 1.5, twist: 33 },
          { clientX: 490, clientY: 345, pressure: 0.45 },
        ],
      },
    ],
    ['move', 4, 700, 410],
    ['up', 1, 480, 390],
    ['up', 4, 700, 410],
  )
  expect(await preview(page, 600, 350)).toBe(true)
  expect(await preview(page, 190, 330)).toBe(false)
  await send(
    page,
    ['up', 9, 600, 350, { pressure: 0 }],
    ['lost', 9, 600, 350],
    ['down', 5, 200, 300],
    ['move', 5, 260, 320],
    ['up', 5, 260, 320],
  )
  expect(await preview(page, 600, 350)).toBe(false)
  await expect(layers(page)).toHaveCount(n + 1)
  await expect(layers(page).last().locator('path')).toHaveAttribute('d', /Q.*Q.*Q/)
  await expect(board).toHaveAttribute('transform', start)
  await page.keyboard.press('Control+z')
  await expect(layers(page)).toHaveCount(n)
})

test('a late light pressure reading replaces the provisional dot before the next frame', async ({ page }) => {
  await page.keyboard.press('Control+4')
  const coverage = () =>
    page.locator('canvas.live').evaluate((canvas) => {
      const rect = canvas.getBoundingClientRect()
      const x = Math.round(((400 - rect.left) * canvas.width) / rect.width)
      const y = Math.round(((350 - rect.top) * canvas.height) / rect.height)
      const pixels = canvas.getContext('2d').getImageData(x - 30, y - 30, 60, 60).data
      let alpha = 0
      for (let i = 3; i < pixels.length; i += 4) alpha += pixels[i]
      return alpha
    })
  await send(page, ['down', 9, 400, 350, { pressure: 0 }])
  const initial = await coverage()
  await send(page, ['move', 9, 400, 350, { pressure: 0.2 }])
  const light = await coverage()
  expect(light).toBeGreaterThan(0)
  expect(light).toBeLessThan(initial)
  await send(page, ['cancel', 9, 400, 350])
  expect(await coverage()).toBe(0)
})

test('predicted pen positions draw a temporary tip and stay out of the committed stroke', async ({ page }) => {
  const n = await layers(page).count()
  await send(page, ['down', 9, 400, 350])
  const paintTip = (x, predictedX) =>
    page.locator('.board').evaluate(
      async (board, { x, predictedX }) => {
        const move = new PointerEvent('pointermove', {
          pointerType: 'pen',
          pointerId: 9,
          buttons: 1,
          bubbles: true,
          pressure: 0.5,
          clientX: x,
          clientY: 350,
        })
        Object.defineProperty(move, 'getPredictedEvents', {
          value: () =>
            predictedX
              ? [{ clientX: predictedX, clientY: 350, pressure: 0.5, timeStamp: move.timeStamp + 8 }]
              : [],
        })
        board.dispatchEvent(move)
        await new Promise(requestAnimationFrame)
        const tip = document.querySelector('.live > svg > path')
        return tip.hasAttribute('d') ? tip.getBoundingClientRect().right : null
      },
      { x, predictedX },
    )
  expect(await paintTip(440, 490)).toBeGreaterThan(485)
  expect(await paintTip(450)).toBeNull()
  expect(await paintTip(460, 510)).toBeGreaterThan(505)
  await expect(page.locator('.live > svg > path[d]')).toHaveCount(0)
  expect(await paintTip(465, 515)).toBeGreaterThan(510)
  await send(page, ['up', 9, 470, 350])
  await expect(page.locator('.live > svg > path[d]')).toHaveCount(0)
  await expect(layers(page)).toHaveCount(n + 1)
  const right = await layers(page)
    .last()
    .locator('path')
    .evaluate((path) => path.getBoundingClientRect().right)
  expect(right).toBeLessThan(480)
})

test('finger tap, expanding palm, cancelled tap and pinch with a resting palm keep history intact', async ({
  page,
}) => {
  const n = await layers(page).count()
  await page.touchscreen.tap(350, 350)
  await expect(layers(page)).toHaveCount(n + 1)
  await send(
    page,
    ['down', 1, 300, 300],
    ['move', 1, 330, 300, { height: 55 }],
    ['up', 1, 330, 300],
    ['down', 2, 300, 300],
    ['down', 3, 600, 300],
    ['cancel', 3, 600, 300],
    ['up', 2, 300, 300],
  )
  await expect(layers(page)).toHaveCount(n + 1)
  const scale = () =>
    page
      .locator('.board > g')
      .first()
      .evaluate((g) => g.getCTM().a)
  const before = await scale()
  await send(
    page,
    ['down', 4, 120, 280, { width: 75 }],
    ['down', 5, 300, 300],
    ['down', 6, 500, 300],
    ['move', 6, 600, 300],
    ['up', 4, 120, 280],
    ['up', 6, 600, 300],
    ['up', 5, 300, 300],
  )
  expect(await scale()).toBeCloseTo(before * 1.5, 4)
  await send(page, ['down', 1, 300, 300], ['down', 2, 500, 300], ['up', 1, 300, 300], ['up', 2, 500, 300])
  await expect(layers(page)).toHaveCount(n)
  await send(
    page,
    ['down', 1, 300, 300],
    ['down', 2, 500, 300],
    ['down', 3, 700, 300],
    ['up', 3, 700, 300],
    ['up', 2, 500, 300],
    ['up', 1, 300, 300],
  )
  await expect(layers(page)).toHaveCount(n + 1)
})

test('lost capture, escape and undo during a stroke discard the preview and ignore late lifts', async ({
  page,
}) => {
  const n = await layers(page).count()
  await page.touchscreen.tap(350, 350)
  await expect(layers(page)).toHaveCount(n + 1)
  for (const key of ['lost', 'Escape', 'Control+z']) {
    await send(page, ['down', 9, 400, 400], ['move', 9, 600, 400])
    expect(await preview(page, 500, 400)).toBe(true)
    if (key === 'lost') await send(page, ['lost', 9, 600, 400])
    else await page.keyboard.press(key)
    expect(await preview(page, 500, 400)).toBe(false)
    await send(page, ['up', 9, 600, 400])
    await expect(layers(page)).toHaveCount(key === 'Control+z' ? n : n + 1)
  }
})
