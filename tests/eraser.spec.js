import { test, expect } from '@playwright/test'
// The central config supplies baseURL from PORT. STRESS_URL explicitly targets another origin.
test.use(process.env.STRESS_URL ? { baseURL: process.env.STRESS_URL } : {})
import fs from 'node:fs/promises'
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
const frame = { id: 'screen', type: 'frame', kind: 'plain', x: 0, y: 0, w: 800, h: 500, fill: '#ffffff' }
const bar = {
  id: 'bar',
  type: 'ink',
  x: 175,
  y: 100,
  w: 450,
  h: 20,
  vw: 90,
  vh: 20,
  d: 'M0 0H90V20H0Z',
  fill: '#111111',
}
const layer = (p, id) => p.locator('.board [data-id="' + id + '"]:not([cursor])')
async function init(p, items) {
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto('/')
  await click(p, 'Projects')
  await p.locator('input[type=file]').setInputFiles({
    name: 'Eraser.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ name: 'Eraser', id: 'eraser', updated: 1, items: [frame, ...items] }),
    ),
  })
  await layer(p, 'screen').waitFor()
  return await p
    .locator('.board>g')
    .first()
    .evaluate((g) => {
      const m = g.getScreenCTM()
      return { x: m.e, y: m.f, z: m.a }
    })
}
const at = (m, x, y) => [m.x + x * m.z, m.y + y * m.z]
async function sweep(p, m, a, b, steps = 1) {
  await p.mouse.move(...at(m, ...a))
  await p.mouse.down()
  await p.mouse.move(...at(m, ...b), { steps })
  await p.mouse.up()
}
const settings = async (p, name) => {
  await click(p, 'Eraser')
  await p.getByRole('switch', { name }).click()
}
async function png(p, points) {
  await click(p, 'Export')
  const file = p.waitForEvent('download')
  await click(p, 'Export PNG')
  const data = await fs.readFile(await (await file).path(), 'base64')
  return p.evaluate(
    async ({ data, points }) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return points.map(
        ([x, y]) =>
          ctx.getImageData(Math.round((x * img.width) / 800), Math.round((y * img.height) / 500), 1, 1)
            .data[0],
      )
    },
    { data, points },
  )
}
test('Partial drag cuts pixels and preserves both ends, undo, redo, reload and reimport', async ({
  page: p,
}) => {
  const m = await init(p, [bar])
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await sweep(p, m, [400, 60], [400, 180])
  const mask = layer(p, 'bar').locator('mask')
  await expect(mask).toHaveCount(1)
  await click(p, 'Undo')
  await expect(mask).toHaveCount(0)
  await click(p, 'Redo')
  await expect(mask).toHaveCount(1)
  await p.waitForTimeout(250)
  await p.reload()
  await mask.waitFor({ state: 'attached' })
  const points = [
    [350, 110],
    [400, 110],
    [450, 110],
  ]
  expect(await png(p, points)).toEqual([17, 255, 17])
  const file = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  await click(p, 'Projects')
  await p.locator('input[type=file]').setInputFiles(await (await file).path())
  await mask.waitFor({ state: 'attached' })
  expect(await png(p, points)).toEqual([17, 255, 17])
})
test('Hit testing respects rotation, cancellation, grouped strokes, protected layers and object mode', async ({
  page: p,
}) => {
  const m = await init(p, [
    { ...bar, x: 260, y: 230, w: 280, rotation: 90, group: 'rotated' },
    { ...bar, id: 'lock', locked: true, y: 405 },
    { ...bar, id: 'hidden', hidden: true, y: 445 },
    { type: 'rect', fill: '#336699', id: 'block', x: 80, y: 60, w: 90, h: 90, group: 'card' },
  ])
  await click(p, 'Eraser')
  await p.mouse.click(...at(m, 320, 240))
  await expect(layer(p, 'bar')).toHaveCount(1)
  await p.mouse.move(...at(m, 400, 180))
  await p.mouse.down()
  // Mid-gesture the preview hides the layer in place. Escape shows it again.
  await expect(layer(p, 'bar')).toBeHidden()
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await expect(layer(p, 'bar')).toHaveCount(1)
  await expect(layer(p, 'bar')).toBeVisible()
  await click(p, 'Eraser')
  await sweep(p, m, [360, 160], [480, 160])
  await expect(layer(p, 'bar')).toHaveCount(0)
  await p.mouse.click(...at(m, 100, 80))
  await expect(layer(p, 'block')).toHaveCount(1)
  await settings(p, 'Include objects')
  await p.mouse.click(...at(m, 100, 80))
  await expect(layer(p, 'block')).toHaveCount(0)
  await sweep(p, m, [220, 380], [220, 480])
  await expect(layer(p, 'lock')).toHaveCount(1)
  await expect(layer(p, 'screen')).toHaveCount(1)
  await click(p, 'Undo')
  await expect(layer(p, 'block')).toHaveCount(1)
})
test('Auto-recognized and drawn shapes erase on the first gesture including a pen release without moves', async ({
  page: p,
}) => {
  const m = await init(p, [])
  await click(p, 'Pen')
  await click(p, 'Pen')
  await p.locator('.pen select').last().selectOption('auto')
  await sweep(p, m, [130, 95], [420, 95], 25)
  const strokes = p.locator('.board [data-id]:not([cursor]) line')
  await expect(strokes).toHaveCount(1)
  await click(p, 'Eraser')
  await p.locator('.board').evaluate(
    (el, [a, b]) => {
      const old = el.setPointerCapture
      el.setPointerCapture = () => {}
      for (const [type, [x, y]] of [
        ['down', a],
        ['up', b],
      ])
        el.dispatchEvent(
          new PointerEvent('pointer' + type, {
            pointerType: 'pen',
            pointerId: 35,
            button: 0,
            clientX: x,
            clientY: y,
            bubbles: true,
          }),
        )
      el.setPointerCapture = old
    },
    [at(m, 280, 30), at(m, 280, 170)],
  )
  await expect(strokes).toHaveCount(0)
  await click(p, 'Undo')
  await expect(strokes).toHaveCount(1)
  await click(p, 'Shapes')
  await click(p, 'Ellipse')
  await sweep(p, m, [190, 210], [440, 340])
  await click(p, 'Eraser')
  await p.mouse.click(...at(m, 315, 275))
  await expect(p.locator('.board [data-id] ellipse')).toHaveCount(1)
  await p.mouse.click(...at(m, 315, 210))
  await expect(p.locator('.board [data-id] ellipse')).toHaveCount(0)
})

test('hardware eraser tip and partial cuts on legacy horizontal rules survive import', async ({
  page: p,
}) => {
  const m = await init(p, [
    bar,
    {
      id: 'rule',
      type: 'line',
      x: 120,
      y: 250,
      w: 560,
      h: 0,
      stroke: '#111111',
      fill: 'none',
      strokeWidth: 6,
    },
  ])
  await click(p, 'Pen')
  await p.locator('.board').evaluate(
    (board, [clientX, clientY]) => {
      for (const phase of ['down', 'up'])
        board.dispatchEvent(
          new PointerEvent('pointer' + phase, {
            pointerType: 'pen',
            pointerId: 77,
            bubbles: true,
            button: 5,
            buttons: phase === 'down' ? 32 : 0,
            clientX,
            clientY,
            pressure: 0.5,
          }),
        )
    },
    at(m, 320, 110),
  )
  await expect(layer(p, 'bar')).toHaveCount(0)
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await click(p, 'Close panel')
  await sweep(p, m, [400, 200], [400, 300])
  await expect(layer(p, 'rule').locator('mask')).toHaveCount(1)
  const file = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  await click(p, 'Projects')
  await p.locator('input[type=file]').setInputFiles(await (await file).path())
  await expect(layer(p, 'rule').locator('mask')).toHaveCount(1)
  expect(
    await png(p, [
      [350, 250],
      [400, 250],
      [450, 250],
    ]),
  ).toEqual([17, 255, 17])
})

// A partial scrub previews through one canvas over the ink layer, then commits
// per-stroke cuts that look exactly the same.
const strokes = (n) =>
  Array.from({ length: n }, (_, i) => ({ ...bar, id: 'bar' + i, y: 80 + i * 30, h: 20, fill: '#1d4ed8' }))
async function screenshotBoard(p) {
  // Leave the hover ring out of both pictures.
  await p.addStyleTag({ content: '.board g[pointer-events="none"] > circle { visibility: hidden !important }' })
  return p.locator('.board').screenshot({ animations: 'disabled' })
}
const blockDiff = (p, during, after) =>
  p.evaluate(
    async ([a, b]) => {
      const load = (s) =>
        new Promise((r) => {
          const i = new Image()
          i.onload = () => r(i)
          i.src = 'data:image/png;base64,' + s
        })
      const [x, y] = await Promise.all([load(a), load(b)])
      const read = (img) => {
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d')
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height).data
      }
      const [u, v] = [read(x), read(y)]
      // Compare 8×8 block averages: a missing or extra cut changes whole blocks,
      // while a renderer's one-pixel edge shift does not. WebKit antialiases the
      // edges of a masked group one pixel differently, which a full shifted row
      // in a 4×4 block scores at about 110, over the threshold. In an 8×8 block
      // it stays under 60 while uncovered ink still scores about 440.
      const W = x.width,
        H = x.height
      let off = 0,
        blocks = 0
      for (let by = 0; by + 8 <= H; by += 8)
        for (let bx = 0; bx + 8 <= W; bx += 8) {
          let diff = 0
          for (let c = 0; c < 3; c++) {
            let su = 0,
              sv = 0
            for (let j = 0; j < 8; j++)
              for (let i = 0; i < 8; i++) {
                const k = ((by + j) * W + bx + i) * 4 + c
                su += u[k]
                sv += v[k]
              }
            diff += Math.abs(su - sv) / 64
          }
          blocks++
          if (diff > 60) off++
        }
      return off / blocks
    },
    [during.toString('base64'), after.toString('base64')],
  )
test('partial scrub previews on one canvas and commits the identical cuts', async ({ page: p }) => {
  const m = await init(p, strokes(8))
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await click(p, 'Close panel')
  await p.mouse.move(...at(m, 300, 60))
  await p.mouse.down()
  await p.mouse.move(...at(m, 420, 340), { steps: 12 })
  await p.mouse.move(...at(m, 520, 60), { steps: 12 })
  // Mid-drag: a canvas over the board stands in for the hidden ink run, and no
  // stroke has a new mask yet.
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(1)
  await expect(p.locator('.board g[data-ink-run]')).toHaveCSS('visibility', 'hidden')
  await expect(p.locator('.board [data-id^="bar"] mask')).toHaveCount(0)
  const during = await screenshotBoard(p)
  await p.mouse.up()
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(0)
  await expect(p.locator('.board g[data-ink-run]')).toHaveCSS('visibility', 'visible')
  await expect(p.locator('.board [data-id^="bar"] mask')).toHaveCount(8)
  const after = await screenshotBoard(p)
  const diff = await blockDiff(p, during, after)
  expect(diff).toBeLessThan(0.0005)
})
test('a protected stroke on the ink layer keeps the per-stroke preview', async ({ page: p }) => {
  const m = await init(p, [...strokes(3), { ...bar, id: 'locked', y: 260, locked: true }])
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await click(p, 'Close panel')
  await p.mouse.move(...at(m, 400, 60))
  await p.mouse.down()
  await p.mouse.move(...at(m, 400, 320), { steps: 10 })
  await expect(p.locator('.board mask#erase-trail')).toHaveCount(0)
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(0)
  await expect(p.locator('.board [data-id^="bar"] mask')).toHaveCount(3)
  await p.mouse.up()
  await expect(layer(p, 'locked').locator('mask')).toHaveCount(0)
  await expect(p.locator('.board [data-id^="bar"] mask')).toHaveCount(3)
})
test('a second scrub over cut strokes previews on the canvas exactly as it commits', async ({ page: p }) => {
  const m = await init(p, strokes(8))
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await click(p, 'Close panel')
  await sweep(p, m, [300, 60], [420, 340])
  await expect(p.locator('.board [data-id^="bar"] mask')).toHaveCount(8)
  await p.mouse.move(...at(m, 260, 340))
  await p.mouse.down()
  await p.mouse.move(...at(m, 560, 60), { steps: 14 })
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(1)
  const during = await screenshotBoard(p)
  await p.mouse.up()
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(0)
  const after = await screenshotBoard(p)
  expect(await blockDiff(p, during, after)).toBeLessThan(0.0005)
})
test('ink with a shadow previews through the trail mask instead of the canvas', async ({ page: p }) => {
  const m = await init(p, [...strokes(3), { ...bar, id: 'shade', y: 200, shadow: true }])
  await click(p, 'Eraser')
  await settings(p, 'Partial eraser')
  await click(p, 'Close panel')
  await p.mouse.move(...at(m, 400, 60))
  await p.mouse.down()
  await p.mouse.move(...at(m, 400, 320), { steps: 10 })
  await expect(p.locator('canvas[data-erase-preview]')).toHaveCount(0)
  await expect(p.locator('.board mask#erase-trail')).toHaveCount(1)
  await p.mouse.up()
  await expect(p.locator('.board mask#erase-trail')).toHaveCount(0)
  await expect(p.locator('.board [data-id] mask')).toHaveCount(4)
})
test('moving free ink previews live inside the ink-run wrapper', async ({ page: p }) => {
  const m = await init(p, strokes(2))
  await click(p, 'Select')
  await p.mouse.move(...at(m, 300, 90))
  await p.mouse.down()
  await p.mouse.move(...at(m, 340, 130), { steps: 6 })
  // Mid-drag, only the dragged stroke's node carries the preview transform.
  await expect(layer(p, 'bar0')).toHaveAttribute('transform', /^translate\((39\.99|40)[\d.]* (39\.99|40)[\d.]*\)/)
  await expect(layer(p, 'bar1')).not.toHaveAttribute('transform', /^translate\((39\.99|40)[\d.]* (39\.99|40)[\d.]*\)/)
  await p.mouse.up()
  await expect(layer(p, 'bar0')).not.toHaveAttribute('transform', /^translate\((39\.99|40)[\d.]* (39\.99|40)[\d.]*\)/)
})
