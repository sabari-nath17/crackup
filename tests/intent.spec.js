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
  expect(data.intent.schemaVersion).toBe(1)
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
