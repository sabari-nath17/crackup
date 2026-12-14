import { test, expect } from '@playwright/test'
import {
  btn,
  note,
  png,
  upload,
  download,
  frameBox,
  pickFrame,
  setField,
  exportPng,
} from './annotate.helpers.js'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const linkBar = (p) => p.locator('.link-bar')
const frame = (id, x, extra = {}) => ({
  id,
  type: 'frame',
  name: id === 's1' ? 'Home' : 'Detail',
  x,
  y: 0,
  w: 400,
  h: 800,
  fill: '#ffffff',
  ...extra,
})
async function sketch(p, extra = [], intent) {
  const shot = await png(p, 300, 200, '#0ea5e9')
  const other = await png(p, 300, 200, '#f97316')
  return {
    id: 'm3',
    name: 'References',
    updated: 1,
    items: [
      frame('s1', 0),
      frame('s2', 500),
      { id: 'img', type: 'image', name: 'Stripe shot', src: shot, x: 1000, y: 100, w: 300, h: 200 },
      { id: 'img2', type: 'image', name: 'Linear shot', src: other, x: 1000, y: 450, w: 300, h: 200 },
      ...extra,
    ],
    ...(intent ? { intent } : {}),
  }
}
async function selectLayer(p, id) {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await p.keyboard.press('v')
  const b = await p.locator(`.board g[data-id="${id}"]:not([cursor])`).first().boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}
async function mark(p, id) {
  await selectLayer(p, id)
  await btn(p, 'Mark as reference').click()
}
// Drag from a reference's handle to a point in a frame (normalized).
async function connect(p, refCode, frameId, x = 0.5, y = 0.5) {
  const handle = p.locator(`[data-ref-mark] [data-ref-handle]`).nth(refCode === 'REF-001' ? 0 : 1)
  const h = await handle.boundingBox()
  const f = await frameBox(p, frameId)
  await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await p.mouse.down()
  await p.mouse.move(f.x + f.width * x, f.y + f.height * y, { steps: 8 })
  await p.mouse.up()
  await expect(linkBar(p)).toBeVisible()
}
const chip = (p, trait) => linkBar(p).locator(`[data-trait="${trait}"]`)

test('mark, link by connector and inspector, chips, sentence, conflicts and hover', async ({ page: p }) => {
  await upload(p, await sketch(p))
  await mark(p, 'img')
  await expect(p.locator('[data-ref-mark] text').first()).toHaveText('REF-001')

  // Connector: drag the handle onto a screen, toggle chips, watch the sentence.
  await connect(p, 'REF-001', 's1')
  await expect(linkBar(p)).toContainText('REF-001 → SCR-001 Home')
  await expect(linkBar(p).locator('.link-sentence')).toHaveText(
    'Use REF-001 Stripe shot as context for SCR-001 Home. Adopt no properties from it.',
  )
  await chip(p, 'motion').click()
  await chip(p, 'spacing').click()
  await chip(p, 'layout').click()
  await expect(chip(p, 'spacing')).toHaveAttribute('aria-pressed', 'true')
  await expect(linkBar(p).locator('.link-sentence')).toHaveText(
    'Adopt layout, spacing and motion from REF-001 Stripe shot. Preserve all other properties of SCR-001 Home.',
  )
  await p.keyboard.press('Enter')
  await expect(linkBar(p)).toHaveCount(0)
  let data = await download(p)
  expect(data.intent.references[0]).toMatchObject({ code: 'REF-001', item: 'img', kind: 'image' })
  expect(data.intent.links).toHaveLength(1)
  expect(data.intent.links[0]).toMatchObject({
    target: { kind: 'screen', id: 's1' },
    adopt: ['layout', 'spacing', 'motion'],
  })

  // Inspector: Link to… with a searchable list. Escape cancels a new link.
  await mark(p, 'img2')
  await btn(p, 'Style').click()
  await p.locator('.ref-meta summary', { hasText: 'Link to' }).click()
  await p.getByLabel('Find a target for REF-002').fill('home')
  await p.locator('.link-to .row', { hasText: 'SCR-001 Home' }).click()
  await expect(linkBar(p)).toBeVisible()
  await expect(chip(p, 'layout')).toBeFocused()
  await p.keyboard.press('Escape')
  await expect(linkBar(p)).toHaveCount(0)
  expect((await download(p)).intent.links).toHaveLength(1)
  // Again, keyboard only: Space toggles a chip, click-away keeps.
  await p.locator('.link-to .row', { hasText: 'SCR-001 Home' }).click()
  await chip(p, 'layout').focus()
  await p.keyboard.press('Space')
  await chip(p, 'colors').click()
  await p.mouse.click(5, 400)
  await expect(linkBar(p)).toHaveCount(0)
  data = await download(p)
  expect(data.intent.links).toHaveLength(2)

  // Both adopt layout on SCR-001: a conflict shows in the inspector and the panel.
  await selectLayer(p, 'img2')
  await btn(p, 'Style').click()
  await expect(p.locator('.ref-meta h4 .warn-chip')).toHaveText('1 conflict')
  await expect(p.locator('.ref-link-row .warn-chip')).toContainText('layout: also from REF-001')
  await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'References' }).click()
  await expect(p.locator('.refs-panel .note-count')).toContainText('2 references · 1 conflict')
  await expect(p.locator('.refs-panel li').first()).toContainText('1 link')

  // Hover a panel row: its targets light up. Hover a screen label: its references light up.
  await p.locator('.refs-panel li').first().hover()
  await expect(p.locator('[data-hl-screen="s1"]')).toHaveClass(/hl/)
  await btn(p, 'Close panel').click()
  await p.locator('[data-screen-label="s1"]').hover()
  await expect(p.locator('[data-ref-mark]').first()).toHaveClass(/hl/)
  await expect(p.locator('[data-ref-mark]').nth(1)).toHaveClass(/hl/)
  await p.mouse.move(5, 790)
  await expect(p.locator('.hl')).toHaveCount(0)

  // Undo removes the latest link, redo brings back the same one.
  const before = (await download(p)).intent.links
  await btn(p, 'Undo').click()
  expect((await download(p)).intent.links).toHaveLength(1)
  await btn(p, 'Redo').click()
  expect((await download(p)).intent.links).toEqual(before)
})

test('links survive move, resize, rotate, replace, reference crop, reload and round trip', async ({
  page: p,
}) => {
  const shot = await png(p, 400, 800, '#e5e7eb')
  const base = await sketch(p, [
    { id: 'home-shot', type: 'image', name: 'Home shot', src: shot, x: 0, y: 0, w: 400, h: 800 },
  ])
  await upload(p, base)
  await mark(p, 'img')
  await connect(p, 'REF-001', 's1')
  await chip(p, 'typography').click()
  await p.keyboard.press('Enter')
  const original = (await download(p)).intent.links

  // Move and resize the target screen.
  await pickFrame(p, 's1')
  await setField(p, 'X', -200)
  await setField(p, 'W', 500)
  // Replace its screenshot.
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
  const wide = await png(p, 600, 800, '#d1d5db')
  await (
    await chooser
  ).setFiles({ name: 'w.png', mimeType: 'image/png', buffer: Buffer.from(wide.split(',')[1], 'base64') })
  await expect(p.locator('.board g[data-id="home-shot"] image').first()).toHaveAttribute('href', wide)
  // Crop the reference itself, not the artwork.
  await selectLayer(p, 'img')
  await btn(p, 'Style').click()
  await setField(p, 'Reference left %', 25)
  await setField(p, 'Reference bottom %', 50)
  let data = await download(p)
  expect(data.intent.references[0].crop).toEqual([0.25, 0, 0.75, 0.5])
  expect(data.items.find((o) => o.id === 'img').crop).toBeUndefined()
  expect(data.intent.links).toEqual(original)
  await expect(p.locator('[data-ref-crop]')).toHaveCount(1)
  await expect(p.locator('.ref-link-row .link-sentence')).toContainText('the cropped part of REF-001')

  // Reload from IndexedDB.
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await expect(p.locator('[data-link]')).toHaveCount(1)
  // .crackup export and Projects import round trip.
  data = await download(p)
  await upload(p, { ...data, name: 'Again' })
  const again = await download(p)
  expect(again.intent.references).toEqual(data.intent.references)
  expect(again.intent.links).toEqual(data.intent.links)

  // A rotated target keeps its link and its halo turns with it.
  await upload(p, {
    ...again,
    id: 'rot',
    name: 'Rotated',
    items: again.items.map((o) => (o.id === 's1' ? { ...o, rotation: 90 } : o)),
  })
  await expect(p.locator('[data-hl-screen="s1"]')).toHaveAttribute('transform', /rotate\(90/)
  expect((await download(p)).intent.links).toEqual(again.intent.links)
})

test('Focus Mode isolates a screen and what links to it, and exits cleanly', async ({ page: p }) => {
  await upload(
    p,
    await sketch(p, [{ id: 'txt', type: 'text', text: 'Hello', x: 20, y: 20, w: 100, h: 30, fontSize: 20 }]),
  )
  await mark(p, 'img')
  await connect(p, 'REF-001', 's1')
  await p.keyboard.press('Enter')
  await pickFrame(p, 's1')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  await expect(btn(p, 'Exit focus')).toBeVisible()
  const ids = () =>
    p
      .locator('.board g[data-id]:not([cursor])')
      .evaluateAll((els) => [...new Set(els.map((e) => e.dataset.id))].sort())
  expect(await ids()).toEqual(['img', 's1', 'txt'])
  await btn(p, 'Exit focus').click()
  expect(await ids()).toEqual(['img', 'img2', 's1', 's2', 'txt'])
  // A plain frame with nothing linked focuses on itself.
  await pickFrame(p, 's2')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  expect(await ids()).toEqual(['s2'])
  await p.keyboard.press('Escape')
  expect(await ids()).toHaveLength(5)
})

test('orphans, export isolation, Prototype hotspots and the existing tools', async ({ page: p }) => {
  const hot = {
    id: 'hot',
    type: 'rect',
    name: 'Hotspot',
    x: 100,
    y: 0,
    w: 200,
    h: 120,
    hotspot: true,
    link: 's2',
    fill: 'none',
    stroke: 'none',
  }
  await upload(p, await sketch(p, [hot]))
  await mark(p, 'img')
  await connect(p, 'REF-001', 's1', 0.5, 0.05)
  await chip(p, 'colors').click()
  await p.keyboard.press('Enter')
  // PNG export is the same with references shown or hidden.
  const shown = await exportPng(p)
  await btn(p, 'Sketch menu').click()
  await p.getByRole('switch', { name: 'Show annotations' }).click()
  await expect(p.locator('[data-ref-mark]')).toHaveCount(0)
  const hidden = await exportPng(p)
  expect(shown).toEqual(hidden)
  await btn(p, 'Sketch menu').click()
  await p.getByRole('switch', { name: 'Show annotations' }).click()
  // In Prototype the overlay is inert: the hotspot under the connector still selects.
  await p.getByRole('radio', { name: 'Prototype' }).click()
  const inert = await p
    .locator('.refs *')
    .evaluateAll((els) => els.every((e) => getComputedStyle(e).pointerEvents === 'none'))
  expect(inert).toBe(true)
  const f = await frameBox(p, 's1')
  await p.mouse.click(f.x + f.width * 0.45, f.y + f.height * 0.02)
  await expect(p.locator('.panel.prototype h4')).toHaveText('Hotspot')
  await p.getByRole('radio', { name: 'Design' }).click()

  // Delete the reference layer: the reference is orphaned, not lost.
  await selectLayer(p, 'img')
  await p.keyboard.press('Delete')
  let data = await download(p)
  expect(data.intent.references[0].orphaned).toBe(true)
  expect(data.intent.links).toHaveLength(1)
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'References' }).click()
  await expect(p.locator('.refs-panel li')).toContainText('Orphaned')
  await p.locator('.refs-panel').getByRole('button', { name: 'Delete REF-001' }).click()
  data = await download(p)
  expect([data.intent.references.length, data.intent.links.length]).toEqual([0, 0])
  await btn(p, 'Undo').click()
  await btn(p, 'Undo').click()
  data = await download(p)
  expect(data.intent.references[0].orphaned).toBeUndefined()
  expect(data.intent.links).toHaveLength(1)
  await expect(p.locator('[data-link]')).toHaveCount(1)

  // Ink, eraser and lasso still work next to references.
  await btn(p, 'Close panel').click()
  await btn(p, 'Pen').click()
  const g = await frameBox(p, 's2')
  await p.mouse.move(g.x + 40, g.y + 200)
  await p.mouse.down()
  await p.mouse.move(g.x + 200, g.y + 220, { steps: 6 })
  await p.mouse.up()
  expect((await download(p)).items.filter((o) => o.type === 'ink')).toHaveLength(1)
  await btn(p, 'Eraser').click()
  await p.mouse.move(g.x + 120, g.y + 180)
  await p.mouse.down()
  await p.mouse.move(g.x + 120, g.y + 240, { steps: 6 })
  await p.mouse.up()
  data = await download(p)
  expect(data.items.filter((o) => o.type === 'ink')).toHaveLength(0)
  expect(data.intent.links).toHaveLength(1)
  // Annotations still work, and an annotation can be a link target.
  await p.keyboard.press('n')
  await p.mouse.move(g.x + 40, g.y + 400)
  await p.mouse.down()
  await p.mouse.move(g.x + 300, g.y + 600, { steps: 5 })
  await p.mouse.up()
  await p.keyboard.press('Enter')
  await p.keyboard.press('v')
  await connect(p, 'REF-001', 's2', 170 / g.width, 500 / g.height)
  await expect(linkBar(p)).toContainText('ANN-001 on SCR-002')
  await p.keyboard.press('Enter')
  expect((await download(p)).intent.links.map((l) => l.target.kind).sort()).toEqual(['annotation', 'screen'])
  await expect(note(p, 'ANN-001')).toBeVisible()
})
