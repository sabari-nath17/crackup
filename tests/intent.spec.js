import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const screen = (p) => p.locator('.screen-meta')
async function pick(p, id) {
  await p.locator(`.board g[data-id="${id}"][cursor]`).first().click()
  // Clicking the label of a selected frame opens its inspector directly.
  await expect(btn(p, 'Style').or(screen(p))).toBeVisible()
  if (await btn(p, 'Style').isVisible()) await btn(p, 'Style').click()
  await expect(screen(p)).toBeVisible()
}
test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

test('describe a screen, undo and redo, reload, duplicate and export intent', async ({ page: p }) => {
  // The seeded sample has no intent yet. Codes are derived in frame order.
  await pick(p, 'details')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-002')
  await expect(p.getByLabel('Screen name')).toHaveValue('Trail details')
  await expect(screen(p)).toContainText('Viewport 390×844')
  await p.getByLabel('Route').fill('/trails/:id')
  await p.getByLabel('Route').press('Enter')
  await p.getByLabel('Screen name').fill('Trail detail')
  await p.getByLabel('Screen name').press('Enter')
  await p.getByLabel('Platform').selectOption('ios')
  await p.getByLabel('Theme').selectOption('dark')
  await p.getByLabel('Variant of').selectOption({ label: 'SCR-001 · Explore' })
  await p.getByLabel('Notes').fill('Hero map must stay above the fold')
  await p.getByLabel('Route').focus()
  await expect(p.getByLabel('Theme')).toHaveValue('dark')

  // One undo entry per field: undo the notes, then the variant link.
  await btn(p, 'Undo').click()
  await btn(p, 'Undo').click()
  await pick(p, 'details')
  await expect(p.getByLabel('Notes')).toHaveValue('')
  await expect(p.getByLabel('Variant of')).toHaveValue('')
  await expect(p.getByLabel('Route')).toHaveValue('/trails/:id')
  await btn(p, 'Redo').click()
  await btn(p, 'Redo').click()
  await pick(p, 'details')
  await expect(p.getByLabel('Notes')).toHaveValue('Hero map must stay above the fold')
  await expect(p.getByLabel('Variant of')).toHaveValue('explore')

  // Clearing the name falls back to the frame name.
  await p.getByLabel('Screen name').fill('')
  await p.getByLabel('Screen name').press('Enter')
  await expect(p.getByLabel('Screen name')).toHaveValue('Trail details')

  // Escape discards a field edit and keeps the inspector open.
  await p.getByLabel('Route').fill('/discarded')
  await p.getByLabel('Route').press('Escape')
  await expect(p.getByLabel('Route')).toHaveValue('/trails/:id')
  await expect(screen(p)).toBeVisible()

  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await pick(p, 'details')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-002')
  await expect(p.getByLabel('Route')).toHaveValue('/trails/:id')
  await expect(p.getByLabel('Theme')).toHaveValue('dark')

  // A duplicated frame gets the next code, and its own empty metadata.
  await p.locator('.panel').getByRole('button', { name: 'Duplicate', exact: true }).click()
  await btn(p, 'Style').click()
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-004')
  await expect(p.getByLabel('Route')).toHaveValue('')

  // Prototype mode shows codes in frame labels.
  await btn(p, 'Close panel').click()
  await p.getByRole('radio', { name: 'Prototype' }).click()
  await expect(p.locator('.board .screen-code')).toHaveText(['SCR-001', 'SCR-002', 'SCR-003', 'SCR-004'])
  await p.getByRole('radio', { name: 'Design' }).click()
  await expect(p.locator('.board .screen-code')).toHaveCount(0)

  await btn(p, 'Export').click()
  await p.locator('.panel select').first().selectOption({ label: 'Crackup file' })
  const pending = p.waitForEvent('download')
  await btn(p, 'Export Crackup file').click()
  const data = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
  expect(data.intent.schemaVersion).toBe(3)
  expect(data.intent.seq.SCR).toBe(4)
  expect(data.intent.screens.details).toMatchObject({
    code: 'SCR-002',
    route: '/trails/:id',
    platform: 'ios',
    theme: 'dark',
    variantOf: 'explore',
  })
  expect(data.intent.screens.details.name).toBeUndefined()
  for (const key of ['annotations', 'references', 'revisions', 'groups', 'redactions'])
    expect(data.intent[key]).toEqual([])

  // Round trip: import the file as a new sketch and read the same metadata back.
  await btn(p, 'Projects').click()
  await p.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'trail.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await pick(p, 'details')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-002')
  await expect(p.getByLabel('Route')).toHaveValue('/trails/:id')
  await expect(p.getByLabel('Variant of')).toHaveValue('explore')
})

test('a project without intent imports and the deleted frame keeps its code', async ({ page: p }) => {
  const legacy = await fs.readFile('study/examples/solar-network.crackup', 'utf8').catch(() => null)
  test.skip(!legacy, 'solar-network example is not present')
  await btn(p, 'Projects').click()
  await p.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'solar.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(legacy),
  })
  await expect(p.locator('.board')).toBeVisible({ timeout: 20000 })
  await pick(p, 'f0')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-001')
  const stored = () =>
    p.evaluate(async () => {
      const { loadLibrary } = await import('/src/io.js')
      await new Promise((r) => setTimeout(r, 300))
      return (await loadLibrary()).projects.find((x) => x.name === 'Solar network')
    })
  // Opening a sketch never writes to it, so sync sees no change.
  expect((await stored()).intent).toBeUndefined()
  await btn(p, 'Delete').click()
  const { items, intent } = await stored()
  expect(items.some((o) => o.id === 'f0')).toBe(false)
  expect(Object.keys(intent.screens)).toHaveLength(120)
  expect(intent.screens.f119.code).toBe('SCR-120')
  const after = intent.screens.f0
  expect(after).toMatchObject({ code: 'SCR-001', deleted: true })
})

const download = async (p) => {
  await p.evaluate(() => document.activeElement?.blur())
  const pending = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  return JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
}
const upload = async (p, data) => {
  await btn(p, 'Projects').click()
  await p.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'sketch.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(btn(p, 'Preview')).toBeVisible()
}
const frame = (id, x = 0, extra = {}) => ({ id, type: 'frame', name: id, x, y: 0, w: 300, h: 500, ...extra })
const sketch = (intent, items = [frame('a'), frame('b', 350)]) => ({
  id: 'probe',
  name: 'Probe',
  updated: 1,
  items,
  ...(intent ? { intent } : {}),
})
const field = (p, label) => p.getByLabel(label, { exact: label.length < 2 })
async function setField(p, label, value) {
  await field(p, label).fill(String(value))
  await field(p, label).press('Enter')
}

test('a created frame keeps its code through move, resize, undo, reload and re-import', async ({
  page: p,
}) => {
  await btn(p, 'Open Library').click()
  await p.getByPlaceholder('Search frames').fill('iPhone 18')
  await p.locator('.card').first().click()
  await btn(p, 'Style').click()
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-004')
  await setField(p, 'X', 2000)
  await setField(p, 'W', 500)
  await expect(screen(p)).toContainText('Viewport 500×')
  await btn(p, 'Undo').click()
  await btn(p, 'Redo').click()
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  const saved = await download(p)
  const made = saved.items.find((o) => o.type === 'frame' && saved.intent.screens[o.id]?.code === 'SCR-004')
  expect([made.x, made.w]).toEqual([2000, 500])
  await pick(p, made.id)
  await expect(field(p, 'X')).toHaveValue('2000')
  await expect(field(p, 'W')).toHaveValue('500')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-004')
  await upload(p, saved)
  await pick(p, made.id)
  await expect(field(p, 'X')).toHaveValue('2000')
  await expect(field(p, 'W')).toHaveValue('500')
  await expect(screen(p).locator('h4 code')).toHaveText('SCR-004')
  const again = await download(p)
  expect(again.intent.screens[made.id].code).toBe('SCR-004')
  expect(again.intent.seq.SCR).toBe(4)
})

test('undo, redo and a new branch never reissue a code, including after reload', async ({ page: p }) => {
  const dup = async () => {
    await pick(p, 'details')
    await p.locator('.panel').getByRole('button', { name: 'Duplicate', exact: true }).click()
    const data = await download(p)
    const id = Object.keys(data.intent.screens).find(
      (k) => !['explore', 'details', 'saved'].includes(k) && !data.intent.screens[k].deleted,
    )
    return { id, code: data.intent.screens[id].code, seq: data.intent.seq.SCR }
  }
  const first = await dup()
  expect(first.code).toBe('SCR-004')
  await btn(p, 'Undo').click()
  await btn(p, 'Redo').click()
  const redone = await download(p)
  expect(redone.intent.screens[first.id].code).toBe('SCR-004')
  await btn(p, 'Undo').click()
  const second = await dup()
  expect(second.id).not.toBe(first.id)
  expect(second.code).toBe('SCR-005')
  await btn(p, 'Undo').click()
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  const third = await dup()
  expect(third.code).toBe('SCR-006')
})

test('Escape commits nothing, routes are checked inline and hidden variant links stay visible', async ({
  page: p,
}) => {
  const intent = {
    schemaVersion: 1,
    seq: { SCR: 2 },
    screens: {
      a: { code: 'SCR-001', route: '  /original  ', notes: '  Imported notes  ', variantOf: 'b' },
      b: { code: 'SCR-002' },
    },
  }
  await upload(p, sketch(intent, [frame('a'), frame('b', 350, { hidden: true })]))
  await pick(p, 'a')
  await expect(field(p, 'Variant of')).toHaveValue('b')
  await expect(field(p, 'Variant of').locator('option:checked')).toHaveText('SCR-002 · b (hidden)')
  await field(p, 'Route').fill('/draft')
  await field(p, 'Route').press('Escape')
  await screen(p).locator('textarea').fill('Draft')
  await screen(p).locator('textarea').press('Escape')
  await field(p, 'Route').focus()
  await field(p, 'Route').blur()
  await expect(btn(p, 'Undo')).toBeDisabled()
  let data = await download(p)
  expect(data.intent.screens.a).toMatchObject({
    route: '  /original  ',
    notes: '  Imported notes  ',
    variantOf: 'b',
  })
  // The same rule as import refuses a route, with the reason shown inline.
  await field(p, 'Route').fill('/a\tb')
  await field(p, 'Route').press('Enter')
  await expect(screen(p).getByRole('alert')).toContainText('control characters')
  await expect(btn(p, 'Undo')).toBeDisabled()
  await setField(p, 'Route', '/find?q=url(example)')
  await expect(screen(p).getByRole('alert')).toHaveCount(0)
  await field(p, 'Variant of').selectOption('')
  data = await download(p)
  expect(data.intent.screens.a.route).toBe('/find?q=url(example)')
  expect(data.intent.screens.a.variantOf).toBeUndefined()
  // What the inspector saved imports again.
  await upload(p, { ...data, name: 'Again' })
  await pick(p, 'a')
  await expect(field(p, 'Route')).toHaveValue('/find?q=url(example)')
})

test('intent from a newer version is read-only and survives edits untouched', async ({ page: p }) => {
  const future = {
    schemaVersion: 4,
    screens: { a: { code: 'SCR-011', recordField: 'retain' } },
    nextField: ['retain'],
  }
  await upload(p, sketch(future))
  await pick(p, 'a')
  await expect(screen(p)).toContainText('newer version')
  await expect(field(p, 'Route')).toHaveCount(0)
  await setField(p, 'X', 40)
  const data = await download(p)
  expect(data.items.find((o) => o.id === 'a').x).toBe(40)
  expect(data.intent).toEqual(future)
})

test('a title-only first edit stores the derived codes', async ({ page: p }) => {
  await btn(p, 'Sketch menu').click()
  await setField(p, 'Title', 'Trail Finder renamed')
  const data = await download(p)
  expect(data.name).toBe('Trail Finder renamed')
  expect(Object.fromEntries(Object.entries(data.intent.screens).map(([k, s]) => [k, s.code]))).toEqual({
    explore: 'SCR-001',
    details: 'SCR-002',
    saved: 'SCR-003',
  })
})
