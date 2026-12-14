import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const bar = (p) => p.getByRole('dialog', { name: 'New annotation' })
const note = (p, code) => p.locator(`[data-note][data-code="${code}"]`)

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

// A solid PNG made by the browser, as a data URL.
const png = (p, w, h, color = '#3b82f6') =>
  p.evaluate(
    ([w, h, color]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const x = c.getContext('2d')
      x.fillStyle = color
      x.fillRect(0, 0, w, h)
      return c.toDataURL('image/png')
    },
    [w, h, color],
  )
const project = (src) => ({
  id: 'm2',
  name: 'Annotate',
  updated: 1,
  items: [
    { id: 'a', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Shot', src, x: 0, y: 0, w: 400, h: 800 },
    { id: 'b', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
  ],
})
async function upload(p, data) {
  await btn(p, 'Projects').click()
  await p.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'sketch.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(btn(p, 'Preview')).toBeVisible()
}
async function download(p) {
  await p.evaluate(() => document.activeElement?.blur())
  const pending = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  return JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
}
const frameBox = (p, id) => p.locator(`.board g[data-id="${id}"]:not([cursor]) > rect`).first().boundingBox()
// Drag in normalized frame coordinates. Equal start and end points tap.
async function drag(p, id, [x0, y0], [x1, y1] = [x0, y0]) {
  const f = await frameBox(p, id)
  await p.mouse.move(f.x + x0 * f.width, f.y + y0 * f.height)
  await p.mouse.down()
  if (x1 !== x0 || y1 !== y0) await p.mouse.move(f.x + x1 * f.width, f.y + y1 * f.height, { steps: 6 })
  await p.mouse.up()
}
async function pickFrame(p, id) {
  if (!(await btn(p, 'Select').getAttribute('aria-pressed'))?.includes('true')) await btn(p, 'Select').click()
  await p.locator(`.board g[data-id="${id}"][cursor]`).first().click()
  if (await btn(p, 'Style').isVisible()) await btn(p, 'Style').click()
  await expect(p.locator('.screen-meta')).toBeVisible()
}
async function setField(p, label, value) {
  const f = p.locator('.panel').getByLabel(label, { exact: true })
  await f.fill(String(value))
  await f.press('Enter')
}
// The on-screen region, relative to its frame, in 0..1.
async function relative(p, code, id) {
  const f = await frameBox(p, id)
  const r = await note(p, code).locator('rect[data-note-body]').boundingBox()
  return [(r.x - f.x) / f.width, (r.y - f.y) / f.height, r.width / f.width, r.height / f.height]
}
const close = (a, b, d = 0.01) => a.every((v, i) => Math.abs(v - b[i]) <= d)
async function pixels(p, file) {
  const data = await fs.readFile(file, 'base64')
  return p.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    let h = 0
    for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) >>> 0
    return [c.width, c.height, h]
  }, data)
}
async function exportPng(p) {
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Area').selectOption('canvas')
  const pending = p.waitForEvent('download')
  await btn(p, 'Export PNG').click()
  return pixels(p, await (await pending).path())
}

test('annotate, follow the frame, replace and crop the screenshot, round trip and orphan', async ({
  page: p,
}) => {
  await upload(p, project(await png(p, 400, 800)))

  // A region with defaults, picked by keyboard: Shift+Tab reaches the checked pill.
  await btn(p, 'Annotate').click()
  await drag(p, 'a', [0.1, 0.1], [0.6, 0.3])
  await expect(bar(p)).toBeVisible()
  await expect(p.getByLabel('Instruction')).toBeFocused()
  await expect(p.getByRole('radio', { name: 'Change' })).toHaveAttribute('aria-checked', 'true')
  await p.keyboard.press('Shift+Tab')
  await expect(p.getByRole('radio', { name: 'Change' })).toBeFocused()
  await p.keyboard.press('ArrowRight')
  await expect(p.getByRole('radio', { name: 'Add' })).toBeFocused()
  await expect(p.getByRole('radio', { name: 'Add' })).toHaveAttribute('aria-checked', 'true')
  await p.getByRole('radio', { name: 'Resize' }).click()
  await p.getByLabel('Instruction').fill('Make the hero taller')
  await p.keyboard.press('Enter')
  await expect(bar(p)).toHaveCount(0)
  await expect(note(p, 'ANN-001')).toBeVisible()

  // A pin with every default, kept by clicking away.
  await drag(p, 'b', [0.5, 0.5])
  await expect(bar(p)).toBeVisible()
  await p.mouse.click(5, 400)
  await expect(bar(p)).toHaveCount(0)
  await expect(note(p, 'ANN-002')).toBeVisible()

  // Escape discards a brand-new one. A press outside any frame does nothing.
  await drag(p, 'a', [0.2, 0.6], [0.4, 0.7])
  await p.keyboard.press('Escape')
  await expect(bar(p)).toHaveCount(0)
  const f = await frameBox(p, 'a')
  await p.mouse.click(f.x + f.width * 1.13, f.y + 20)
  await expect(bar(p)).toHaveCount(0)
  await expect(p.locator('.toast')).toContainText('Start on a frame')

  let data = await download(p)
  expect(data.intent.annotations).toHaveLength(2)
  const [region, pin] = data.intent.annotations
  expect(region).toMatchObject({
    code: 'ANN-001',
    screen: 'a',
    action: 'Resize',
    text: 'Make the hero taller',
  })
  expect(region).toMatchObject({ strict: false, priority: 'normal', status: 'open', affects: [], ink: [] })
  expect(close(region.region, [0.1, 0.1, 0.5, 0.2])).toBe(true)
  expect(pin).toMatchObject({ code: 'ANN-002', screen: 'b', action: 'Change', text: '' })
  expect(close(pin.region, [0.5, 0.5, 0, 0])).toBe(true)
  expect(close(await relative(p, 'ANN-001', 'a'), region.region)).toBe(true)

  // Move and resize the frame: the region follows without being rewritten.
  await pickFrame(p, 'a')
  await setField(p, 'X', -300)
  await setField(p, 'W', 600)
  expect(close(await relative(p, 'ANN-001', 'a'), region.region)).toBe(true)
  data = await download(p)
  expect(data.items.find((o) => o.id === 'a')).toMatchObject({ x: -300, w: 600 })
  expect(data.intent.annotations[0].region).toEqual(region.region)
  await btn(p, 'Undo').click()
  await btn(p, 'Undo').click()
  expect(close(await relative(p, 'ANN-001', 'a'), region.region)).toBe(true)

  // Replace the screenshot with a square one: ids and annotations stay, a warning appears.
  await pickFrame(p, 'a')
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
  const square = await png(p, 800, 800, '#ef4444')
  await (
    await chooser
  ).setFiles({
    name: 'square.png',
    mimeType: 'image/png',
    buffer: Buffer.from(square.split(',')[1], 'base64'),
  })
  await expect(p.locator('.alignment-warning')).toContainText('0.5 → 1')
  data = await download(p)
  const shot = data.items.find((o) => o.id === 'shot')
  expect(shot.src).toBe(square)
  expect(data.intent.screens.a.alignment).toEqual({ previous: 0.5, next: 1 })
  expect(data.intent.annotations.map((a) => a.code)).toEqual(['ANN-001', 'ANN-002'])
  await expect(note(p, 'ANN-001')).toBeVisible()
  // Undo restores the old bytes and clears the warning, redo brings both back.
  await btn(p, 'Undo').click()
  expect((await download(p)).items.find((o) => o.id === 'shot').src).not.toBe(square)
  await btn(p, 'Redo').click()
  await pickFrame(p, 'a')
  await expect(p.locator('.alignment-warning')).toBeVisible()
  await p.locator('.alignment-warning').getByRole('button', { name: 'Dismiss' }).click()
  await expect(p.locator('.alignment-warning')).toHaveCount(0)
  await btn(p, 'Undo').click()
  await pickFrame(p, 'a')
  await expect(p.locator('.alignment-warning')).toBeVisible()

  // Crop non-destructively, then uncrop. The annotation stays on the frame.
  await btn(p, 'Close panel').click()
  await btn(p, 'Select').click()
  await p.mouse.click(f.x + f.width * 0.8, f.y + f.height * 0.8)
  await btn(p, 'Style').click()
  await setField(p, 'Left %', 10)
  await setField(p, 'Bottom %', 25)
  await expect(p.locator('.board clipPath[id^="cropmain"] rect')).toHaveAttribute('width', '360')
  data = await download(p)
  expect(data.items.find((o) => o.id === 'shot').crop).toEqual([0.1, 0, 0.9, 0.75])
  expect(data.items.find((o) => o.id === 'shot').src).toBe(square)
  expect(close(await relative(p, 'ANN-001', 'a'), region.region)).toBe(true)
  await p.locator('.panel').getByRole('button', { name: 'Remove crop' }).click()
  await expect(p.locator('.board clipPath[id^="cropmain"]')).toHaveCount(0)
  expect((await download(p)).items.find((o) => o.id === 'shot').crop).toBeUndefined()
  await btn(p, 'Undo').click()
  await expect(p.locator('.board clipPath[id^="cropmain"]')).toHaveCount(1)
  await btn(p, 'Undo').click()
  await btn(p, 'Undo').click()
  await expect(p.locator('.board clipPath[id^="cropmain"]')).toHaveCount(0)
  await btn(p, 'Redo').click()
  await btn(p, 'Redo').click()
  await expect(p.locator('.board clipPath[id^="cropmain"]')).toHaveCount(1)

  // Reload from IndexedDB.
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await expect(note(p, 'ANN-001')).toBeVisible()
  await expect(note(p, 'ANN-002')).toBeVisible()
  expect(close(await relative(p, 'ANN-001', 'a'), region.region)).toBe(true)

  // PNG export never contains annotation pixels.
  const shown = await exportPng(p)
  await btn(p, 'Sketch menu').click()
  await p.getByRole('switch', { name: 'Show annotations' }).click()
  await expect(note(p, 'ANN-001')).toHaveCount(0)
  const hidden = await exportPng(p)
  expect(shown).toEqual(hidden)
  await btn(p, 'Sketch menu').click()
  await p.getByRole('switch', { name: 'Show annotations' }).click()
  await expect(note(p, 'ANN-001')).toBeVisible()

  // Hidden in Preview, visible in Prototype.
  await p.getByRole('radio', { name: 'Prototype' }).click()
  await expect(note(p, 'ANN-001')).toBeVisible()
  await p.getByRole('radio', { name: 'Design' }).click()
  await btn(p, 'Preview').click()
  await expect(p.locator('.preview')).toBeVisible()
  await expect(p.locator('.preview [data-note]')).toHaveCount(0)
  await btn(p, 'Close preview').click()

  // .crackup export and re-import through Projects.
  data = await download(p)
  await upload(p, { ...data, name: 'Again' })
  await expect(note(p, 'ANN-001')).toBeVisible()
  const again = await download(p)
  expect(again.intent.annotations).toEqual(data.intent.annotations)
  expect(again.intent.seq.ANN).toBe(2)

  // Deleting the frame orphans its annotations. Undo restores them.
  await pickFrame(p, 'a')
  await p.locator('.panel').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(note(p, 'ANN-001')).toHaveCount(0)
  data = await download(p)
  expect(data.intent.annotations[0]).toMatchObject({ code: 'ANN-001', orphaned: true })
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Annotations' }).click()
  await expect(p.locator('.note-group.orphans')).toContainText('ANN-001')
  await expect(p.locator('.note-count')).toContainText('1 orphaned')
  await btn(p, 'Undo').click()
  await expect(note(p, 'ANN-001')).toBeVisible()
  expect((await download(p)).intent.annotations[0].orphaned).toBeUndefined()
  await btn(p, 'Redo').click()
  // Reattach the orphan to another screen.
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Annotations' }).click()
  await p.getByLabel('Reattach ANN-001 to a screen').selectOption('b')
  await expect(note(p, 'ANN-001')).toBeVisible()
  data = await download(p)
  expect(data.intent.annotations[0]).toMatchObject({ screen: 'b' })
  expect(data.intent.annotations[0].orphaned).toBeUndefined()
})

test('inspector edits, selection, handles, delete key and the panel', async ({ page: p }) => {
  await upload(p, project(await png(p, 400, 800)))
  await p.keyboard.press('n')
  await drag(p, 'a', [0.2, 0.2], [0.5, 0.4])
  await p.getByRole('radio', { name: 'Preserve' }).click()
  await p.getByLabel('Instruction').fill('Keep the header as is')
  await p.keyboard.press('Enter')
  await drag(p, 'b', [0.3, 0.3], [0.6, 0.5])
  await p.getByRole('radio', { name: 'Question' }).click()
  await p.getByLabel('Instruction').fill('Is this list paginated?')
  await p.keyboard.press('Enter')
  // Selecting the badge selects the annotation, not the image beneath.
  await p.keyboard.press('v')
  await note(p, 'ANN-001').locator('.note-badge').click()
  await expect(p.locator('.panel.annotation')).toBeVisible()
  await expect(p.locator('.note-inspector > h4')).toContainText('ANN-001')
  await expect(btn(p, 'Style')).toHaveCount(0)
  // Preserve protects every scope by default and is drawn distinctly.
  for (const s of ['All', 'Visual', 'Layout', 'Logic & data', 'Accessibility', 'All properties'])
    await expect(p.getByRole('button', { name: s, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(note(p, 'ANN-001').locator('rect[data-note-body]')).toHaveAttribute('fill', 'url(#note-hatch)')
  await expect(note(p, 'ANN-002').locator('rect[data-note-body]')).toHaveAttribute('stroke-dasharray', /.+/)
  await p.getByRole('button', { name: 'Accessibility', exact: true }).click()
  await p.locator('.panel').getByLabel('Strictness').selectOption('strict')
  await p.locator('.panel').getByLabel('Priority').selectOption('high')
  await p.locator('.panel').getByLabel('Status').selectOption('in_review')
  await p.getByRole('button', { name: 'color', exact: true }).click()
  await p.locator('.panel').getByLabel('Other property').fill('empty state')
  await p.locator('.panel').getByLabel('Other property').press('Enter')
  await p.locator('.panel').getByLabel('Annotation text').fill('Keep the header\nand its logo')
  await p.locator('.panel').getByLabel('Strictness').focus()
  let data = await download(p)
  expect(data.intent.annotations[0]).toMatchObject({
    action: 'Preserve',
    strict: true,
    priority: 'high',
    status: 'in_review',
    affects: [],
    protectedProperties: ['color', 'empty state'],
    protects: ['visual', 'layout', 'logic'],
    text: 'Keep the header\nand its logo',
  })
  // Each change is one undo step.
  await btn(p, 'Undo').click()
  expect((await download(p)).intent.annotations[0].text).toBe('Keep the header as is')

  // Move and resize with handles writes normalized coordinates.
  await note(p, 'ANN-001').locator('.note-badge').click()
  const before = await note(p, 'ANN-001').locator('rect[data-note-body]').boundingBox()
  await p.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await p.mouse.down()
  await p.mouse.move(before.x + before.width / 2 + 40, before.y + before.height / 2 + 20, { steps: 5 })
  await p.mouse.up()
  const se = note(p, 'ANN-001').locator('[data-note-handle="se"]')
  const h = await se.boundingBox()
  await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await p.mouse.down()
  await p.mouse.move(h.x + h.width / 2 + 30, h.y + h.height / 2 + 30, { steps: 5 })
  await p.mouse.up()
  data = await download(p)
  const r = data.intent.annotations[0].region
  const f = await frameBox(p, 'a')
  expect(r[0]).toBeCloseTo(0.2 + 40 / f.width, 2)
  expect(r[1]).toBeCloseTo(0.2 + 20 / f.height, 2)
  expect(r[2]).toBeCloseTo(0.3 + 30 / f.width, 2)
  expect(r[3]).toBeCloseTo(0.2 + 30 / f.height, 2)
  expect(close(await relative(p, 'ANN-001', 'a'), r)).toBe(true)
  // The image beneath did not move.
  expect(data.items.find((o) => o.id === 'shot')).toMatchObject({ x: 0, y: 0 })

  // Panel: grouped by screen, filters, search, counts and click-to-jump.
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Annotations' }).click()
  await expect(p.locator('.note-group')).toHaveCount(2)
  await expect(p.locator('.note-count')).toHaveText('2 annotations')
  await p.locator('.panel').getByLabel('Action').selectOption('Question')
  await expect(p.locator('.note-count')).toHaveText('1 of 2 annotations')
  await p.locator('.panel').getByLabel('Action').selectOption('')
  await p.locator('.panel').getByLabel('Strictness').selectOption('strict')
  await expect(p.locator('.note-row')).toHaveCount(1)
  await p.locator('.panel').getByLabel('Strictness').selectOption('')
  await p.getByLabel('Search annotations').fill('paginated')
  await expect(p.locator('.note-row')).toHaveCount(1)
  await p.locator('.note-row').click()
  await expect(p.locator('.note-inspector > h4')).toContainText('ANN-002')
  // Delete removes the selected annotation in one undo step.
  await p.evaluate(() => document.activeElement?.blur())
  await p.keyboard.press('Delete')
  await expect(note(p, 'ANN-002')).toHaveCount(0)
  await btn(p, 'Undo').click()
  await expect(note(p, 'ANN-002')).toBeVisible()
  // Codes are never reused after undo.
  for (let i = 0; i < 12 && (await note(p, 'ANN-002').count()); i++) await btn(p, 'Undo').click()
  await expect(note(p, 'ANN-002')).toHaveCount(0)
  await p.keyboard.press('n')
  await drag(p, 'b', [0.5, 0.8])
  await p.keyboard.press('Enter')
  await expect(note(p, 'ANN-003')).toBeVisible()
  // Focus left the bar, so tool shortcuts work again.
  await p.keyboard.press('v')
  await expect(btn(p, 'Select')).toHaveAttribute('aria-pressed', 'true')
})

test('ink, eraser and lasso still work, the eraser skips annotations and ink promotes', async ({
  page: p,
}) => {
  await upload(p, project(await png(p, 400, 800)))
  await p.keyboard.press('n')
  await drag(p, 'b', [0.1, 0.1], [0.9, 0.5])
  await p.keyboard.press('Enter')
  // Draw across the annotation, then erase the stroke through it.
  await btn(p, 'Pen').click()
  await drag(p, 'b', [0.2, 0.3], [0.7, 0.35])
  let data = await download(p)
  const ink = data.items.filter((o) => o.type === 'ink')
  expect(ink).toHaveLength(1)
  await btn(p, 'Eraser').click()
  await drag(p, 'b', [0.45, 0.2], [0.45, 0.45])
  data = await download(p)
  expect(data.items.filter((o) => o.type === 'ink')).toHaveLength(0)
  expect(data.intent.annotations).toHaveLength(1)
  await expect(note(p, 'ANN-001')).toBeVisible()

  // Lasso selects ink, never annotations, and offers to promote it.
  await btn(p, 'Pen').click()
  await drag(p, 'b', [0.3, 0.7], [0.6, 0.8])
  await btn(p, 'Lasso').click()
  const f = await frameBox(p, 'b')
  const pt = (x, y) => [f.x + x * f.width, f.y + y * f.height]
  await p.mouse.move(...pt(0.05, 0.05))
  await p.mouse.down()
  for (const [x, y] of [
    [0.95, 0.05],
    [0.95, 0.95],
    [0.05, 0.95],
    [0.05, 0.06],
  ])
    await p.mouse.move(...pt(x, y), { steps: 4 })
  await p.mouse.up()
  await expect(btn(p, 'Make annotation')).toBeVisible()
  await btn(p, 'Make annotation').click()
  await expect(bar(p)).toContainText('Keeps 1 ink stroke')
  await p.getByLabel('Instruction').fill('Circle means bigger')
  await p.keyboard.press('Enter')
  data = await download(p)
  const strokes = data.items.filter((o) => o.type === 'ink')
  expect(strokes).toHaveLength(1)
  const promoted = data.intent.annotations[1]
  expect(promoted).toMatchObject({ code: 'ANN-002', screen: 'b', ink: [String(strokes[0].id)] })
  const s = strokes[0]
  expect(close(promoted.region, [(s.x - 500) / 400, s.y / 800, s.w / 400, s.h / 800], 0.002)).toBe(true)
})
