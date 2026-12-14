// Regressions from the independent Milestone 2 review.
import { test, expect } from '@playwright/test'
import {
  btn,
  bar,
  note,
  png,
  upload,
  download,
  frameBox,
  drag,
  pickFrame,
  setField,
} from './annotate.helpers.js'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const frame = (id, x, extra = {}) => ({
  id,
  type: 'frame',
  name: id,
  x,
  y: 0,
  w: 400,
  h: 800,
  fill: '#ffffff',
  ...extra,
})
const ann = (n, fields = {}) => ({
  id: 'n' + n,
  code: 'ANN-' + String(n).padStart(3, '0'),
  screen: 'a',
  region: [0.1, 0.1, 0.3, 0.25],
  text: 'Note ' + n,
  ...fields,
})
const sketch = (items, annotations = []) => ({
  id: 'review',
  name: 'Review',
  updated: 1,
  items,
  intent: { schemaVersion: 2, annotations },
})
// A point in frame-local [0..1] coordinates, as drawn on screen (rotation included).
const at = (p, id, x, y) =>
  p
    .locator(`.board g[data-id="${id}"]:not([cursor]) > rect`)
    .first()
    .evaluate(
      (r, [x, y]) => {
        const q = new DOMPoint(r.width.baseVal.value * x, r.height.baseVal.value * y).matrixTransform(
          r.getScreenCTM(),
        )
        return { x: q.x, y: q.y }
      },
      [x, y],
    )

test('a visible annotation never blocks a Prototype hotspot', async ({ page: p }) => {
  const hot = {
    id: 'hot',
    type: 'rect',
    name: 'Hotspot',
    x: 30,
    y: 70,
    w: 140,
    h: 220,
    hotspot: true,
    link: 'b',
    fill: 'none',
    stroke: 'none',
  }
  await upload(p, sketch([frame('a', 0), frame('b', 500), hot], [ann(1, { action: 'Preserve' })]))
  await expect(note(p, 'ANN-001')).toBeVisible()
  await p.getByRole('radio', { name: 'Prototype' }).click()
  await expect(note(p, 'ANN-001')).toBeVisible()
  // The annotation's left border runs through the hotspot at local x = 0.1.
  const q = await at(p, 'a', 0.1, 0.2)
  const hit = await p.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-note]') != null,
    q,
  )
  expect(hit).toBe(false)
  await p.mouse.click(q.x, q.y)
  await expect(p.locator('.panel.prototype')).toBeVisible()
  await expect(p.locator('.panel.prototype h4')).toHaveText('Hotspot')
  // Every child is inert, whatever its own pointer-events attribute says.
  const inert = await p
    .locator('.notes *')
    .evaluateAll((els) => els.every((e) => getComputedStyle(e).pointerEvents === 'none'))
  expect(inert).toBe(true)
  await p.getByRole('radio', { name: 'Design' }).click()
  const live = await p
    .locator('.notes [data-note-body] + rect')
    .first()
    .evaluate((e) => getComputedStyle(e).pointerEvents)
  expect(live).toBe('stroke')
})

test('alignment warnings use the stable baseline on the screen they were invoked from', async ({
  page: p,
}) => {
  const src = await png(p, 400, 800)
  const shot = {
    id: 'shot',
    type: 'image',
    name: 'Shot',
    src,
    x: 0,
    y: 0,
    w: 400,
    h: 800,
    crop: [0.1, 0.2, 0.8, 0.7],
  }
  const inner = frame('b', 25, { name: 'Nested', y: 50, w: 350, h: 700 })
  await upload(
    p,
    sketch([frame('a', 0), shot, inner], [ann(1), ann(2, { screen: 'b', region: [0.55, 0.6, 0, 0] })]),
  )
  const replace = async (w, expected = 'commit') => {
    await pickFrame(p, 'b')
    const chooser = p.waitForEvent('filechooser')
    await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
    const next = await png(p, w, 800)
    await (
      await chooser
    ).setFiles({ name: 'r.png', mimeType: 'image/png', buffer: Buffer.from(next.split(',')[1], 'base64') })
    if (expected === 'commit')
      await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', next)
    return (await download(p)).intent.screens
  }
  let screens = await replace(416)
  expect([screens.b.aspect, screens.b.alignment]).toEqual([0.5, undefined])
  // Small steps add up: 400 → 416 → 432 is 8% from the baseline.
  screens = await replace(432)
  expect(screens.b.alignment).toEqual({ previous: 0.5, next: 0.54 })
  expect(screens.a.alignment).toBeUndefined()
  await expect(p.locator('.alignment-warning')).toContainText('0.5 → 0.54')
  // Dismiss hides it but keeps the baseline.
  await p.locator('.alignment-warning').getByRole('button', { name: 'Dismiss' }).click()
  await expect(p.locator('.alignment-warning')).toHaveCount(0)
  screens = (await download(p)).intent.screens
  expect(screens.b).toMatchObject({ aspect: 0.5, alignment: { previous: 0.5, next: 0.54, dismissed: true } })
  screens = await replace(600)
  expect(screens.b.alignment).toEqual({ previous: 0.5, next: 0.75 })
  await expect(p.locator('.alignment-warning')).toBeVisible()
  // Returning to the baseline clears it. The crop and annotations survive.
  screens = await replace(400)
  expect(screens.b.alignment).toBeUndefined()
  const data = await download(p)
  expect(data.items.find((o) => o.id === 'shot').crop).toEqual([0.1, 0.2, 0.8, 0.7])
  expect(data.intent.annotations.map((a) => a.region)).toEqual([
    [0.1, 0.1, 0.3, 0.25],
    [0.55, 0.6, 0, 0],
  ])

  // An unreadable file leaves the screenshot and history untouched.
  const before = data.items.find((o) => o.id === 'shot').src
  await pickFrame(p, 'b')
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
  const truncated = Buffer.from((await png(p, 50, 50)).split(',')[1], 'base64').subarray(0, 40)
  await (await chooser).setFiles({ name: 'broken.png', mimeType: 'image/png', buffer: truncated })
  await expect(p.locator('.toast')).toContainText('could not be read')
  expect((await download(p)).items.find((o) => o.id === 'shot').src).toBe(before)
  await btn(p, 'Undo').click()
  expect((await download(p)).intent.screens.b.alignment).toEqual({ previous: 0.5, next: 0.75 })
})

test('rotated frames place, hit and promote annotations in their own coordinates', async ({ page: p }) => {
  const ink = {
    id: 'ink',
    type: 'ink',
    x: 80,
    y: 250,
    w: 200,
    h: 20,
    rotation: 90,
    d: 'M0 0 L200 0 L200 20 L0 20 Z',
    vw: 200,
    vh: 20,
    drawn: true,
    fill: '#222222',
  }
  await upload(
    p,
    sketch([frame('a', 0, { rotation: 90 }), ink, frame('b', 700)], [ann(1, { region: [0.1, 0.1, 0, 0] })]),
  )
  const want = await at(p, 'a', 0.1, 0.1)
  const pin = await note(p, 'ANN-001')
    .locator('circle')
    .first()
    .evaluate((c) => {
      const q = new DOMPoint(+c.getAttribute('cx'), +c.getAttribute('cy')).matrixTransform(c.getScreenCTM())
      return { x: q.x, y: q.y }
    })
  expect(Math.abs(pin.x - want.x) + Math.abs(pin.y - want.y)).toBeLessThan(1)
  // A tap on a point that is only inside the frame once rotated still annotates it.
  await p.keyboard.press('n')
  const q = await at(p, 'a', 0.5, 0.05)
  await p.mouse.click(q.x, q.y)
  await expect(bar(p)).toBeVisible()
  await p.keyboard.press('Enter')
  let data = await download(p)
  const tapped = data.intent.annotations[1].region
  expect(Math.abs(tapped[0] - 0.5) + Math.abs(tapped[1] - 0.05)).toBeLessThan(0.01)
  // Promoted rotated ink covers the stroke as drawn.
  await p.keyboard.press('v')
  const b = await p.locator('.board g[data-id="ink"]').first().boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await btn(p, 'Make annotation').click()
  await p.keyboard.press('Enter')
  data = await download(p)
  const r = data.intent.annotations.at(-1).region
  // In the frame's own axes the tall stroke is wide: 200 x 20 of 400 x 800, part off the frame.
  expect(r[3]).toBeCloseTo(20 / 800, 3)
  expect(r[2]).toBeGreaterThan(r[3] * 10)
})

test('duplicating a screen copies its annotations, and the eraser skips cropped-away pixels', async ({
  page: p,
}) => {
  const src = await png(p, 400, 800)
  const stroke = {
    id: 's1',
    type: 'ink',
    x: 40,
    y: 100,
    w: 100,
    h: 20,
    d: 'M0 0 L100 0 L100 20 L0 20 Z',
    vw: 100,
    vh: 20,
    fill: '#222222',
  }
  const shot = {
    id: 'shot',
    type: 'image',
    name: 'Shot',
    src,
    x: 0,
    y: 0,
    w: 400,
    h: 800,
    crop: [0.5, 0, 0.5, 1],
  }
  await upload(
    p,
    sketch(
      [frame('a', 0), shot, stroke, frame('b', 500)],
      [ann(1, { ink: ['s1'] }), ann(2, { screen: 'b' })],
    ),
  )
  await pickFrame(p, 'a')
  await p.locator('.panel').getByRole('button', { name: 'Duplicate', exact: true }).click()
  let data = await download(p)
  const copy = data.items.find((o) => o.type === 'frame' && !['a', 'b'].includes(o.id))
  const copied = data.intent.annotations.filter((a) => a.screen === String(copy.id))
  expect(copied.map((a) => a.code)).toEqual(['ANN-003'])
  const inkCopy = data.items.find((o) => o.type === 'ink' && o.id !== 's1')
  expect(copied[0]).toMatchObject({
    text: 'Note 1',
    region: [0.1, 0.1, 0.3, 0.25],
    ink: [String(inkCopy.id)],
  })
  expect(copied[0].id).not.toBe('n1')
  await btn(p, 'Undo').click()
  expect((await download(p)).intent.annotations).toHaveLength(2)

  // Whole-object eraser over the cropped-away left half: nothing goes.
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await btn(p, 'Eraser').click()
  await btn(p, 'Eraser').click()
  if (!(await p.getByRole('switch', { name: 'Include objects' }).isChecked()))
    await p.getByRole('switch', { name: 'Include objects' }).click()
  await btn(p, 'Close panel').click()
  await drag(p, 'a', [0.2, 0.5], [0.3, 0.7])
  data = await download(p)
  expect(data.items.some((o) => o.id === 'shot')).toBe(true)
  // Over the visible half it erases as before.
  await drag(p, 'a', [0.7, 0.5], [0.8, 0.7])
  data = await download(p)
  expect(data.items.some((o) => o.id === 'shot')).toBe(false)
  await btn(p, 'Undo').click()
  // Selection handles follow the visible part.
  await p.keyboard.press('v')
  const f = await frameBox(p, 'a')
  await p.mouse.click(f.x + f.width * 0.75, f.y + f.height * 0.5)
  const sel = await p.locator('[data-selection] > rect').first().boundingBox()
  expect(Math.abs(sel.x - (f.x + f.width / 2))).toBeLessThan(8)
})

test('keyboard: Escape cancels a draft from anywhere and panel rows focus the inspector', async ({
  page: p,
}) => {
  await upload(p, sketch([frame('a', 0), frame('b', 500)], [ann(1)]))
  await p.keyboard.press('n')
  await drag(p, 'b', [0.2, 0.2], [0.5, 0.4])
  await expect(p.getByLabel('Instruction')).toBeFocused()
  // Leave the bar for another control. WebKit's Tab skips buttons, so focus one directly.
  await p.keyboard.press('Shift+Tab')
  await btn(p, 'Zoom in').focus()
  expect(await p.evaluate(() => !!document.activeElement?.closest('.note-bar'))).toBe(false)
  await p.keyboard.press('Escape')
  await expect(bar(p)).toHaveCount(0)
  expect((await download(p)).intent.annotations).toHaveLength(1)
  // Activating a row with Enter moves focus into the inspector.
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Annotations' }).click()
  await p.locator('.note-row').first().focus()
  await p.keyboard.press('Enter')
  await expect(p.locator('.note-inspector')).toBeVisible()
  await expect(p.locator('.note-inspector').getByLabel('Action')).toBeFocused()
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('a real tap opens the bar with focus in the instruction', async ({ page: p, browserName }) => {
    test.skip(browserName !== 'chromium', 'isMobile is Chromium-only')
    await upload(p, sketch([frame('a', 0), frame('b', 500)]))
    await p.keyboard.press('0')
    await btn(p, 'Annotate').click()
    const q = await at(p, 'a', 0.5, 0.5)
    await p.touchscreen.tap(q.x, q.y)
    await expect(bar(p)).toBeVisible()
    await expect(p.getByLabel('Instruction')).toBeFocused()
    await p.waitForTimeout(400)
    await expect(p.getByLabel('Instruction')).toBeFocused()
    await p.keyboard.type('Tapped')
    await p.keyboard.press('Enter')
    expect((await download(p)).intent.annotations[0].text).toBe('Tapped')
  })
})

test('Preserve shows the effective protection and records protected properties', async ({ page: p }) => {
  await upload(p, sketch([frame('a', 0)], [ann(1, { action: 'Preserve', protects: [] })]))
  await p.keyboard.press('v')
  await note(p, 'ANN-001').locator('.note-badge').click()
  for (const s of ['All', 'Visual', 'Layout', 'Logic & data', 'Accessibility', 'All properties'])
    await expect(btn(p, s)).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Layout').click()
  await btn(p, 'copy').click()
  let a = (await download(p)).intent.annotations[0]
  expect(a).toMatchObject({ protects: ['visual', 'logic', 'accessibility'], protectedProperties: ['copy'] })
  await expect(btn(p, 'All')).toHaveAttribute('aria-pressed', 'false')
  await expect(btn(p, 'All properties')).toHaveAttribute('aria-pressed', 'false')
  await btn(p, 'All').click()
  await btn(p, 'All properties').click()
  a = (await download(p)).intent.annotations[0]
  expect(a).toMatchObject({
    protects: ['visual', 'layout', 'logic', 'accessibility'],
    protectedProperties: [],
  })
  void setField
})

// Round 2 of the review.
const choose = async (p, src, frameId = 'a') => {
  await pickFrame(p, frameId)
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'r.png',
    mimeType: 'image/png',
    buffer: Buffer.from(src.split(',')[1], 'base64'),
  })
}
const shotSrc = async (p) => (await download(p)).items.find((o) => o.id === 'shot').src

test('A: a thin raster and a replacement past capacity are refused, and accepted ones re-import', async ({
  page: p,
}) => {
  const src = await png(p, 400, 800)
  const shot = { id: 'shot', type: 'image', name: 'Shot', src, x: 0, y: 0, w: 400, h: 800 }
  await upload(p, sketch([frame('a', 0), shot], [ann(1)]))
  // 1 x 25,000 decodes, but its ratio is unusable as a screenshot.
  await choose(p, await png(p, 1, 25000))
  await expect(p.locator('.toast')).toContainText('too narrow or too wide')
  expect(await shotSrc(p)).toBe(src)
  // An extreme but usable shape is stored at full precision and re-imports.
  const thin = await png(p, 1, 999)
  await choose(p, thin)
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', thin)
  let data = await download(p)
  expect(data.intent.screens.a.alignment).toEqual({ previous: 0.5, next: 1 / 999 })
  await upload(p, { ...data, name: 'Again' })
  expect((await download(p)).intent.screens.a.alignment.next).toBe(1 / 999)

  // At capacity: the replacement would not re-import, so nothing changes.
  const filler = (n) => [{ fill: new Array(n).fill(0) }]
  const base = { ...sketch([frame('a', 0), { ...shot, src }], [ann(1)]), id: 'full', name: 'Full' }
  await upload(p, base)
  data = await download(p)
  const { intentCost, limits, ensureScreens } = await import('../src/intent.ts')
  // Opening never writes, so count the screen record the first edit adds.
  const room = limits.total - intentCost(ensureScreens(data)) - 2
  await upload(p, { ...data, intent: { ...data.intent, redactions: filler(room) } })
  expect(intentCost(ensureScreens(await download(p)))).toBe(limits.total)
  await choose(p, await png(p, 500, 800))
  await expect(p.locator('.toast')).toContainText('as much intent')
  data = await download(p)
  expect(data.items.find((o) => o.id === 'shot').src).toBe(src)
  expect(data.intent.screens?.a?.alignment).toBeUndefined()
  // What is saved still imports.
  await upload(p, { ...data, name: 'Full again' })
  await expect(btn(p, 'Preview')).toBeVisible()
})

test('B: a replacement after a huge screenshot stays undoable', async ({ page: p }) => {
  test.setTimeout(120000)
  const small = await png(p, 400, 800)
  const shot = { id: 'shot', type: 'image', name: 'Shot', src: small, x: 0, y: 0, w: 400, h: 800 }
  await upload(p, sketch([frame('a', 0), shot], [ann(1)]))
  // A noisy 3700 x 2100 PNG is about 41 MB of base64, over the 32 MiB cap alone.
  const huge = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3700
    c.height = 2100
    const x = c.getContext('2d')
    const d = x.createImageData(3700, 2100)
    let s = 7
    for (let i = 0; i < d.data.length; i++) {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      d.data[i] = i % 4 === 3 ? 255 : s & 255
    }
    x.putImageData(d, 0, 0)
    return c.toDataURL('image/png')
  })
  expect(huge.length).toBeGreaterThan(32 * 1024 * 1024)
  await choose(p, huge)
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', huge, {
    timeout: 30000,
  })
  await btn(p, 'Undo').click()
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', small)
  await expect(btn(p, 'Redo')).toBeEnabled()
  await btn(p, 'Redo').click()
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', huge)
  const next = await png(p, 400, 800, '#22c55e')
  await choose(p, next)
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', next)
  await expect(p.locator('.toast')).toContainText('This replacement can still be undone')
  await expect(btn(p, 'Undo')).toBeEnabled()
  await btn(p, 'Undo').click()
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', huge)
  await btn(p, 'Redo').click()
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', next)
})

test('C and D: rotated screens own their screenshots and rotated crops select what is visible', async ({
  page: p,
}) => {
  const src = await png(p, 350, 470)
  const shot = { id: 'shot', type: 'image', name: 'Shot', src, x: 325, y: 165, w: 350, h: 470 }
  await upload(p, sketch([frame('a', 0, { rotation: 90 }), shot], [ann(1)]))
  // The screenshot's centre is inside the rotated frame, so the Screen offers it.
  await pickFrame(p, 'a')
  await expect(p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' })).toBeVisible()
  // Replacing through the image's own Style reports to the rotated screen.
  await btn(p, 'Close panel').click()
  await p.keyboard.press('v')
  const b = await p.locator('.board g[data-id="shot"]').first().boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await btn(p, 'Style').click()
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.image-tools').getByRole('button', { name: 'Replace screenshot' }).click()
  const wide = await png(p, 800, 470)
  await (
    await chooser
  ).setFiles({
    name: 'w.png',
    mimeType: 'image/png',
    buffer: Buffer.from(wide.split(',')[1], 'base64'),
  })
  await expect(p.locator('.board g[data-id="shot"] image').first()).toHaveAttribute('href', wide)
  const data = await download(p)
  expect(data.intent.screens.a.alignment).toEqual({ previous: 350 / 470, next: 800 / 470 })

  // A rotated, cropped image is selected by its visible, turned part.
  const img = {
    id: 'turned',
    type: 'image',
    name: 'Turned',
    src,
    x: 600,
    y: 300,
    w: 600,
    h: 150,
    rotation: 90,
    crop: [0, 0, 0.5, 1],
  }
  await upload(p, sketch([frame('b', 1300), img]))
  await p.keyboard.press('v')
  const drawn = await p.locator('.board g[data-id="turned"] image').first().boundingBox()
  await p.mouse.click(drawn.x + drawn.width / 2, drawn.y + drawn.height * 0.3)
  const sel = await p.locator('[data-selection] > rect').first().boundingBox()
  // Turned 90 degrees, the visible half is tall and narrow on screen.
  expect(sel.height).toBeGreaterThan(sel.width * 1.5)
})

test('E: duplicating a screen keeps its screenshot baseline', async ({ page: p }) => {
  const src = await png(p, 400, 800)
  const shot = { id: 'shot', type: 'image', name: 'Shot', src, x: 0, y: 0, w: 400, h: 800 }
  await upload(p, sketch([frame('a', 0), shot], [ann(1)]))
  await choose(p, await png(p, 600, 800))
  await expect(p.locator('.alignment-warning')).toBeVisible()
  await p.locator('.panel').getByRole('button', { name: 'Duplicate', exact: true }).click()
  const data = await download(p)
  const copy = data.items.find((o) => o.type === 'frame' && o.id !== 'a')
  expect(data.intent.screens[copy.id]).toMatchObject({
    aspect: 0.5,
    alignment: { previous: 0.5, next: 0.75 },
  })
  await btn(p, 'Style').click()
  await expect(p.locator('.alignment-warning')).toBeVisible()
})
