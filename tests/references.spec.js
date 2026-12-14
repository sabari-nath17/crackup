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
  // The earlier selection comes back after Focus. Clear it, then focus a plain frame.
  await p.keyboard.press('Escape')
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

// M3 review fixes.
test('1 and 6: popover links round trip, history closes drafts, Cancel and Escape cancel', async ({
  page: p,
}) => {
  await upload(p, await sketch(p))
  await mark(p, 'img')
  // An annotation target made through the popover survives export and re-import.
  await p.keyboard.press('n')
  const f = await frameBox(p, 's2')
  await p.mouse.move(f.x + 40, f.y + 100)
  await p.mouse.down()
  await p.mouse.move(f.x + 200, f.y + 250, { steps: 5 })
  await p.mouse.up()
  await p.keyboard.press('Enter')
  await p.keyboard.press('v')
  await connect(p, 'REF-001', 's2', 120 / f.width, 175 / f.height)
  await expect(linkBar(p)).toContainText('ANN-001 on SCR-002')
  // Variant scope is offered for screens only.
  await expect(linkBar(p).getByLabel('Apply to')).toHaveCount(0)
  await chip(p, 'radius').click()
  await p.keyboard.press('Enter')
  await connect(p, 'REF-001', 's1')
  await expect(linkBar(p).getByLabel('Apply to')).toBeVisible()
  await chip(p, 'colors').click()
  await p.keyboard.press('Enter')
  // Undo while a draft is open closes the draft, so it cannot save a dead link.
  await connect(p, 'REF-001', 's2', 0.9, 0.9)
  await p.keyboard.press('Control+z')
  await expect(linkBar(p)).toHaveCount(0)
  await p.keyboard.press('Control+Shift+z')
  expect((await download(p)).intent.links).toHaveLength(2)
  const data = await download(p)
  expect(data.intent.links.map((l) => l.target.kind).sort()).toEqual(['annotation', 'screen'])
  await upload(p, { ...data, name: 'Again' })
  expect((await download(p)).intent.links).toEqual(data.intent.links)

  // Enter on Cancel cancels.
  await connect(p, 'REF-001', 's2', 0.9, 0.9)
  await chip(p, 'layout').click()
  await linkBar(p).getByRole('button', { name: 'Cancel link' }).focus()
  await p.keyboard.press('Enter')
  await expect(linkBar(p)).toHaveCount(0)
  expect((await download(p)).intent.links).toHaveLength(2)
  // Escape from outside the popover cancels a new link, and focus returns to its opener.
  await selectLayer(p, 'img')
  await btn(p, 'Style').click()
  await p.locator('.ref-meta summary', { hasText: 'Link to' }).click()
  const opener = p.locator('.link-to .row', { hasText: 'SCR-002 Detail' }).first()
  await opener.focus()
  await p.keyboard.press('Enter')
  await expect(linkBar(p)).toBeVisible()
  await btn(p, 'Zoom in').focus()
  await p.keyboard.press('Escape')
  await expect(linkBar(p)).toHaveCount(0)
  expect((await download(p)).intent.links).toHaveLength(2)
  await opener.click()
  await linkBar(p).getByRole('button', { name: 'Cancel link' }).click()
  await expect(opener).toBeFocused()
})

test('3: Focus never edits artwork the user cannot see', async ({ page: p }) => {
  const loose = {
    id: 'loose',
    type: 'rect',
    name: 'Loose layer',
    x: 2000,
    y: 1200,
    w: 80,
    h: 80,
    fill: '#111111',
  }
  await upload(p, await sketch(p, [loose]))
  // Select the loose layer through Layers, close the panel, focus, then try every edit.
  await btn(p, 'Layers').click()
  await p.getByRole('searchbox', { name: 'Search layers' }).fill('Loose')
  await p.locator('.layer-entry .row').first().click()
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  await expect(btn(p, 'Exit focus')).toBeVisible()
  await expect(p.locator('.board g[data-id="loose"]')).toHaveCount(0)
  for (const k of ['Delete', 'Backspace', 'ArrowRight', 'Shift+ArrowDown', 'Control+d', 'Control+g']) {
    await p.keyboard.press(k)
  }
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Delete')
  await btn(p, 'Exit focus').click()
  const data = await download(p)
  expect(data.items.find((o) => o.id === 'loose')).toMatchObject({ x: 2000, y: 1200 })
  expect(data.items).toHaveLength(5)
  // The earlier selection comes back when Focus ends.
  await expect(btn(p, 'Style')).toBeVisible()
})

test('7 and 8: typed connectors, and sources shown exactly as they link', async ({ page: p }) => {
  // A frame and an annotation that share the ID `a`.
  const base = await sketch(p)
  base.items[0].id = 'a'
  await upload(p, {
    ...base,
    intent: {
      schemaVersion: 3,
      annotations: [{ id: 'a', code: 'ANN-001', screen: 's2', region: [0.1, 0.1, 0.4, 0.2] }],
      references: [{ id: 'r', code: 'REF-001', item: 'img', kind: 'website', title: '' }],
      links: [
        { id: 'to-screen', ref: 'r', target: { kind: 'screen', id: 'a' }, adopt: ['layout'] },
        { id: 'to-note', ref: 'r', target: { kind: 'annotation', id: 'a' }, adopt: ['motion'] },
      ],
    },
  })
  await expect(p.locator('[data-link]')).toHaveCount(2)
  const keys = await p
    .locator('[data-link]')
    .evaluateAll((els) => els.map((e) => [e.dataset.link, e.dataset.linkTo]).sort())
  expect(keys).toEqual([
    ['to-note', 'annotation:a'],
    ['to-screen', 'screen:a'],
  ])
  // http:example.test is refused inline. A valid source shows its exact host and links there.
  await selectLayer(p, 'img')
  await btn(p, 'Style').click()
  const source = p.locator('.panel').getByLabel('Source URL', { exact: true })
  await source.fill('http:example.test')
  await source.press('Enter')
  await expect(p.locator('.field-problem')).toContainText('full address')
  expect((await download(p)).intent.references[0].source).toBeUndefined()
  await source.fill('HTTPS://Example.TEST:8443/Pricing')
  await source.press('Enter')
  const a = p.locator('.ref-meta a.kit-reference')
  await expect(a).toHaveText('example.test:8443 ↗')
  await expect(a).toHaveAttribute('href', 'https://example.test:8443/Pricing')
  await expect(a).toHaveAttribute('rel', 'noopener noreferrer')
  expect((await download(p)).intent.references[0].source).toBe('https://example.test:8443/Pricing')
})

test('4: a variant-scoped link reaches the variant on the canvas and in its inspector', async ({
  page: p,
}) => {
  await upload(p, {
    ...(await sketch(p)),
    intent: {
      schemaVersion: 3,
      screens: { s1: { code: 'SCR-001' }, s2: { code: 'SCR-002', variantOf: 's1' } },
      references: [{ id: 'r', code: 'REF-001', item: 'img', kind: 'image', title: '' }],
      links: [
        { id: 'v', ref: 'r', target: { kind: 'screen', id: 's1' }, adopt: ['layout'], scope: 'variants' },
      ],
    },
  })
  await expect(p.locator('[data-link-to="screen:s2"][data-inherited]')).toHaveCount(1)
  await p.locator('[data-ref-mark] g[data-id="img"]').first().hover()
  await expect(p.locator('[data-hl-screen="s2"]')).toHaveClass(/hl/)
  await pickFrame(p, 's2')
  await expect(p.locator('.linked-refs')).toContainText('Inherited from SCR-001 Home')
  await expect(p.locator('.linked-refs')).toContainText('This also applies to its variant SCR-002 Detail.')
})

// Round 2: every mutating input path respects Focus.
async function worldToScreen(p, x, y) {
  return p.evaluate(
    ([x, y]) => {
      const svg = document.querySelector('.board')
      const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(
        svg.querySelector(':scope > g').getAttribute('transform'),
      )
      const r = svg.getBoundingClientRect()
      return { x: r.left + +m[1] + x * +m[3], y: r.top + +m[2] + y * +m[3] }
    },
    [x, y],
  )
}
async function sweep(p, a, b) {
  const s = await worldToScreen(p, ...a),
    e = await worldToScreen(p, ...b)
  await p.mouse.move(s.x, s.y)
  await p.mouse.down()
  await p.mouse.move(e.x, e.y, { steps: 10 })
  await p.mouse.up()
}
async function focusSketch(p, before = async () => {}) {
  const shot = await png(p, 60, 60, '#16a34a')
  await upload(p, {
    id: 'fx',
    name: 'Focus paths',
    updated: 1,
    items: [
      { id: 's1', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
      {
        id: 'out',
        type: 'rect',
        name: 'Outside',
        x: 430,
        y: 200,
        w: 60,
        h: 60,
        fill: 'none',
        stroke: '#111111',
        strokeWidth: 3,
        drawn: true,
      },
      { id: 'img-out', type: 'image', name: 'Outside image', src: shot, x: 430, y: 500, w: 60, h: 60 },
      { id: 'g1', type: 'rect', name: 'Inside', x: 160, y: 360, w: 40, h: 40, fill: '#2563eb', group: 'G' },
      { id: 'g2', type: 'rect', name: 'Partner', x: 440, y: 360, w: 40, h: 40, fill: '#dc2626', group: 'G' },
    ],
  })
  // Toolbar and panels are hidden in Focus, so options are set first.
  await before()
  await pickFrame(p, 's1')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  await expect(btn(p, 'Exit focus')).toBeVisible()
  await expect(p.locator('.board g[data-id="out"]')).toHaveCount(0)
  await expect(p.locator('.board g[data-id="g2"]')).toHaveCount(0)
  await p.keyboard.press('Escape')
  await p.keyboard.press('f')
  await expect(btn(p, 'Exit focus')).toBeVisible()
}
const exitAndRead = async (p) => {
  await p.keyboard.press('Escape')
  if (await btn(p, 'Exit focus').isVisible()) await btn(p, 'Exit focus').click()
  return download(p)
}
const eraserSettings = async (p, names) => {
  await btn(p, 'Eraser').click()
  await btn(p, 'Eraser').click()
  for (const n of names) {
    const sw = p.getByRole('switch', { name: n })
    if (!(await sw.isChecked())) await sw.click()
  }
  await btn(p, 'Close panel').click()
}

test('Focus: whole, partial and object erasing never reach hidden artwork', async ({ page: p }) => {
  for (const [names, label] of [
    [[], 'whole'],
    [['Partial eraser'], 'partial'],
    [['Include objects'], 'objects'],
  ]) {
    await focusSketch(p, () => eraserSettings(p, names))
    await p.keyboard.press('e')
    await sweep(p, [400, 230], [520, 230])
    await sweep(p, [400, 530], [520, 530])
    const data = await exitAndRead(p)
    const out = data.items.find((o) => o.id === 'out')
    expect(out, label).toBeTruthy()
    expect(out.cuts, label).toBeUndefined()
    expect(
      data.items.find((o) => o.id === 'img-out'),
      label,
    ).toBeTruthy()
    await p.goto('/')
    await expect(btn(p, 'Preview')).toBeVisible()
  }
})

test('Focus: group drags, group expansion, box and lasso only move visible members', async ({ page: p }) => {
  await focusSketch(p)
  // Drag the visible group member.
  await p.keyboard.press('v')
  await sweep(p, [180, 380], [250, 420])
  let data = await exitAndRead(p)
  expect(data.items.find((o) => o.id === 'g2')).toMatchObject({ x: 440, y: 360 })
  expect(data.items.find((o) => o.id === 'g1').x).not.toBe(160)
  // Lasso and box around the visible member, then nudge: the hidden partner stays.
  await p.keyboard.press('Escape')
  await pickFrame(p, 's1')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  await p.keyboard.press('l')
  const pts = [
    [100, 300],
    [380, 300],
    [380, 480],
    [100, 480],
    [100, 301],
  ]
  const s0 = await worldToScreen(p, ...pts[0])
  await p.mouse.move(s0.x, s0.y)
  await p.mouse.down()
  for (const q of pts.slice(1)) {
    const s = await worldToScreen(p, ...q)
    await p.mouse.move(s.x, s.y, { steps: 3 })
  }
  await p.mouse.up()
  await p.keyboard.press('ArrowRight')
  // Box select from empty space inside the frame over the visible member.
  await p.keyboard.press('v')
  await sweep(p, [20, 20], [390, 790])
  await p.keyboard.press('ArrowDown')
  data = await exitAndRead(p)
  expect(data.items.find((o) => o.id === 'g2')).toMatchObject({ x: 440, y: 360 })
  expect(data.items.find((o) => o.id === 'out')).toMatchObject({ x: 430, y: 200 })
})

test('A stale source from an older sketch imports with a visible flag', async ({ page: p }) => {
  const shot = await png(p, 300, 200)
  await upload(p, {
    id: 'stale',
    name: 'Stale source',
    updated: 1,
    items: [
      { id: 's1', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
      { id: 'img', type: 'image', name: 'Old shot', src: shot, x: 1000, y: 100, w: 300, h: 200 },
      { id: 'img2', type: 'image', name: 'Older shot', src: shot, x: 1000, y: 400, w: 300, h: 200 },
    ],
    intent: {
      schemaVersion: 3,
      references: [
        { id: 'r', code: 'REF-001', item: 'img', kind: 'website', title: '', source: 'http:example.test' },
        { id: 'q', code: 'REF-002', item: 'img2', kind: 'website', title: '', source: 'javascript:alert(1)' },
      ],
    },
  })
  const data = await download(p)
  expect(data.intent.references.map((r) => [r.source, r.sourceRemoved])).toEqual([
    ['http://example.test/', undefined],
    [undefined, true],
  ])
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'References' }).click()
  await expect(p.locator('.refs-panel li').nth(1)).toContainText('Source removed')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('v')
  await p.locator('[data-ref-mark] g[data-id="img2"]').first().click()
  await btn(p, 'Style').click()
  await expect(p.locator('.ref-meta')).toContainText('Source removed')
})

// Round 3: a member the user hid stays out of reach in Focus.
async function hiddenGroup(p) {
  await upload(p, {
    id: 'hg',
    name: 'Hidden group',
    updated: 1,
    items: [
      { id: 's1', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
      { id: 'seen', type: 'rect', name: 'Seen', x: 60, y: 200, w: 60, h: 60, fill: '#2563eb', group: 'G' },
      {
        id: 'gone',
        type: 'rect',
        name: 'Gone',
        x: 220,
        y: 420,
        w: 60,
        h: 60,
        fill: '#dc2626',
        group: 'G',
        hidden: true,
      },
    ],
  })
  await pickFrame(p, 's1')
  await btn(p, 'Close panel').click()
  await p.keyboard.press('f')
  await expect(btn(p, 'Exit focus')).toBeVisible()
  await expect(p.locator('.board g[data-id="gone"]')).toHaveCount(0)
  const b = await p.locator('.board g[data-id="seen"]').first().boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}
const leave = async (p) => {
  if (await btn(p, 'Exit focus').isVisible()) await btn(p, 'Exit focus').click()
  return download(p)
}

test('Focus: Delete on a visible group member keeps the hidden member', async ({ page: p }) => {
  await hiddenGroup(p)
  await p.keyboard.press('Delete')
  const data = await leave(p)
  expect(data.items.some((o) => o.id === 'seen')).toBe(false)
  expect(data.items.find((o) => o.id === 'gone')).toMatchObject({ x: 220, y: 420, hidden: true })
})

test('Focus: nudge and align move only the visible group member', async ({ page: p }) => {
  await hiddenGroup(p)
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Shift+ArrowDown')
  let data = await download(p)
  expect(data.items.find((o) => o.id === 'seen')).toMatchObject({ x: 61, y: 210 })
  expect(data.items.find((o) => o.id === 'gone')).toMatchObject({ x: 220, y: 420, hidden: true })
  // Align has no route in Focus: the Style panel and floating actions are hidden.
  await expect(btn(p, 'Style')).toHaveCount(0)
  await expect(p.locator('.panel')).toHaveCount(0)
  data = await leave(p)
  expect(data.items.find((o) => o.id === 'gone')).toMatchObject({ x: 220, y: 420, hidden: true })
  // Outside Focus the normal group behaviour is unchanged: align moves the whole group.
  await p.keyboard.press('Escape')
  const b = await p.locator('.board g[data-id="seen"]').first().boundingBox()
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await btn(p, 'Style').click()
  await p.locator('.panel').getByRole('button', { name: 'Left', exact: true }).click()
  data = await download(p)
  const seen = data.items.find((o) => o.id === 'seen'),
    gone = data.items.find((o) => o.id === 'gone')
  expect(seen.x).toBe(0)
  expect(gone.x - seen.x).toBe(220 - 61)
  expect(gone.hidden).toBe(true)
})
