import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import { btn, upload, download, pickFrame as pickFrameRaw } from './annotate.helpers.js'
// The memory panel sits on the left, over frame labels, so close it first.
const pickFrame = async (p, id) => {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await pickFrameRaw(p, id)
}

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const panel = (p) => p.locator('.panel')
const sketch = (extra = {}) => ({
  id: 'mem',
  name: 'Memory',
  updated: 1,
  textStyles: [{ name: 'Heading', props: { font: 'Inter', fontSize: 28, bold: true } }],
  items: [
    { id: 's1', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 's2', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
  ],
  intent: {
    schemaVersion: 3,
    annotations: [{ id: 'n1', code: 'ANN-001', screen: 's1', region: [0.1, 0.1, 0.5, 0.2], text: 'Hero' }],
  },
  ...extra,
})
async function openMemory(p) {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Design memory' }).click()
  await expect(panel(p).locator('.memory-panel')).toBeVisible()
}
async function addRule(p, root, { category, key, value }) {
  const row = root.locator('.add-rule').first()
  await row.getByLabel('Category').selectOption(category)
  if (key != null) await row.getByLabel('Rule name').fill(key)
  await row.getByLabel(category === 'negative' ? 'What to avoid' : 'Rule value').fill(value)
  await row.getByLabel(category === 'negative' ? 'What to avoid' : 'Rule value').press('Enter')
}
const rules = async (p) => Object.values((await download(p)).intent.rules)
const pickNote = async (p) => {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await p.keyboard.press('v')
  await p.locator('[data-note][data-code="ANN-001"] .note-badge').click()
  await expect(panel(p).locator('.note-inspector')).toBeVisible()
}

test('rules at every level, effective rules, overrides, conflicts, hover and promotion', async ({
  page: p,
}) => {
  await upload(p, sketch())
  // Opening Design memory never writes: the text-style seeds are only offered.
  await openMemory(p)
  await expect(panel(p).locator('.seeds')).toContainText('3 typography rules')
  expect((await download(p)).intent.rules).toEqual({})
  await panel(p).getByRole('button', { name: 'Add them as project rules' }).click()
  expect((await rules(p)).map((r) => [r.key, r.status])).toEqual([
    ['heading.font', 'approved'],
    ['heading.size', 'approved'],
    ['heading.weight', 'approved'],
  ])

  // Project rule, from the card's add row.
  await addRule(p, panel(p), { category: 'colors', key: 'Brand Primary', value: '#7c3aed' })
  await expect(panel(p).locator('.rule-inspector')).toBeVisible()
  await expect(panel(p).locator('.rule-inspector h4')).toContainText('RUL-004 · Project')
  // A group with s1, and a group rule overriding the project colour.
  await pickFrame(p, 's1')
  await openMemory(p)
  await panel(p)
    .getByRole('button', { name: /New group from 1 selected screen/ })
    .click()
  await panel(p).getByLabel('Applies to').selectOption({ label: 'Group Group 1' })
  await addRule(p, panel(p), { category: 'colors', key: 'brand.primary', value: '#111111' })
  // A screen rule, then a second one with the same key: a conflict.
  await pickFrame(p, 's1')
  await openMemory(p)
  await panel(p).getByLabel('Applies to').selectOption({ label: 'Screen SCR-001' })
  await addRule(p, panel(p), { category: 'spacing', key: 'gap', value: '8px' })
  await openMemory(p)
  await panel(p).getByLabel('Applies to').selectOption({ label: 'Screen SCR-001' })
  await addRule(p, panel(p), { category: 'spacing', key: 'gap', value: '12px' })
  await expect(panel(p).locator('.rule-inspector .warn-chip').first()).toContainText('1 conflict')

  // The Screen inspector shows what is in effect, with levels and conflicts.
  await pickFrame(p, 's1')
  const sec = panel(p).locator('.rule-section')
  await expect(sec).toContainText('Group brand.primary = #111111')
  await expect(sec).toContainText('overrides RUL-004')
  await expect(sec.locator('.warn-chip')).toContainText('Conflicts with')
  await expect(panel(p).locator('.chips').filter({ hasText: 'Screen groups' })).toContainText('Group 1')

  // A region rule from the annotation, then promoted to the project.
  await pickNote(p)
  await panel(p).locator('.local-decision summary').click()
  await addRule(p, panel(p).locator('.local-decision'), { category: 'motion', key: 'fast', value: '120ms' })
  await expect(panel(p).locator('.rule-section')).toContainText('Region fast = 120ms')
  let all = await rules(p)
  const region = all.find((r) => r.key === 'fast')
  expect(region.scope).toEqual({ level: 'region', target: 'n1' })
  await panel(p)
    .getByRole('button', { name: `Promote ${region.code} to project rule` })
    .click()
  all = await rules(p)
  expect(all.find((r) => r.id === region.id).scope).toEqual({ level: 'project', target: '' })

  // Hover a project token: s2 inherits it, s1 overrides it.
  await openMemory(p)
  await panel(p).locator('.direction-card .swatch-token').first().hover()
  await expect(p.locator('.screen-halos [data-hl-screen="s2"]')).toHaveClass(/\bhl\b/)
  await expect(p.locator('.screen-halos [data-hl-screen="s1"]')).toHaveClass(/hl-override/)
  await p.mouse.move(5, 790)
  await expect(p.locator('.hl, .hl-override')).toHaveCount(0)

  // Editing an approved value bumps the version and keeps the prior value.
  await panel(p).locator('.direction-card .swatch-token').first().click()
  const value = panel(p).getByLabel('Rule value', { exact: true })
  await value.fill('#6d28d9')
  await value.press('Enter')
  await expect(panel(p).locator('.rule-inspector')).toContainText('Version 2')
  // A bad colour is refused inline, and Escape keeps the stored value.
  await value.fill('not a colour')
  await value.press('Enter')
  await expect(panel(p).locator('.field-problem')).toContainText('Not a colour')
  await value.press('Escape')
  expect((await rules(p)).find((r) => r.key === 'brand.primary' && r.scope.level === 'project').value).toBe(
    '#6d28d9',
  )

  // Undo and redo keep the newest step.
  const before = await rules(p)
  await btn(p, 'Undo').click()
  expect((await rules(p)).find((r) => r.code === 'RUL-004').value).toBe('#7c3aed')
  await btn(p, 'Redo').click()
  expect(await rules(p)).toEqual(before)

  // Reload, then a .crackup round trip through Projects.
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  const data = await download(p)
  expect(Object.values(data.intent.rules)).toEqual(before)
  await upload(p, { ...data, name: 'Again' })
  const again = await download(p)
  expect(again.intent.rules).toEqual(data.intent.rules)
  expect(again.intent.groups).toEqual(data.intent.groups)
})

test('tokens: import JSON and CSS, export both and diff, tolerantly', async ({ page: p }) => {
  await upload(p, sketch({ textStyles: [] }))
  await openMemory(p)
  const doc = {
    colors: {
      $type: 'color',
      brand: { $value: '#7c3aed' },
      ink: { $value: '#17151f' },
      bad: { $value: 'not a colour' },
    },
    spacing: { $type: 'dimension', gap: { $value: '8px' } },
    motion: { fast: { $value: '120ms', $type: 'duration' } },
  }
  let chooser = p.waitForEvent('filechooser')
  await panel(p).getByRole('button', { name: 'Import tokens' }).click()
  await (
    await chooser
  ).setFiles({ name: 'tokens.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) })
  await expect(p.locator('.toast')).toContainText('Imported 4 tokens, skipped 1')
  chooser = p.waitForEvent('filechooser')
  await panel(p).getByRole('button', { name: 'Import tokens' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'vars.css',
    mimeType: 'text/css',
    buffer: Buffer.from(':root { --colors-brand: #6d28d9; --radius-card: 12px; --evil: url(x); }'),
  })
  await expect(p.locator('.toast')).toContainText('Imported 2 tokens, skipped 1')
  const all = await rules(p)
  // The CSS updated the existing brand colour in place.
  expect(all.find((r) => r.key === 'brand')).toMatchObject({ value: '#6d28d9', version: 2 })
  expect(all.map((r) => r.key).sort()).toEqual(['brand', 'fast', 'gap', 'ink', 'radius.card'])
  // Export JSON and CSS and compare with what is stored.
  let pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'JSON' }).click()
  const json = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
  expect(json).toEqual({
    colors: { brand: { $value: '#6d28d9', $type: 'color' }, ink: { $value: '#17151f', $type: 'color' } },
    spacing: { gap: { $value: '8px', $type: 'dimension' } },
    geometry: { radius: { card: { $value: '12px', $type: 'dimension' } } },
    motion: { fast: { $value: '120ms', $type: 'duration' } },
  })
  pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'CSS' }).click()
  const css = await fs.readFile(await (await pending).path(), 'utf8')
  expect(css).toBe(
    ':root {\n  --colors-brand: #6d28d9;\n  --colors-ink: #17151f;\n  --spacing-gap: 8px;\n  --geometry-radius-card: 12px;\n  --motion-fast: 120ms;\n}\n',
  )
  // Re-importing the export changes nothing but versions of unchanged values.
  chooser = p.waitForEvent('filechooser')
  await panel(p).getByRole('button', { name: 'Import tokens' }).click()
  await (
    await chooser
  ).setFiles({ name: 'again.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) })
  await expect(p.locator('.toast')).toContainText('Imported 5 tokens')
  const after = await rules(p)
  expect(after.map((r) => [r.key, r.value]).sort()).toEqual(all.map((r) => [r.key, r.value]).sort())
})

test('negative preferences and Escape on the add row', async ({ page: p }) => {
  await upload(p, sketch({ textStyles: [] }))
  await openMemory(p)
  await addRule(p, panel(p), { category: 'negative', value: 'No drop shadows' })
  await openMemory(p)
  await expect(panel(p).locator('.avoid')).toContainText('Avoid: No drop shadows')
  // Escape clears the field without adding.
  const v = panel(p).locator('.add-rule').getByLabel('Rule value')
  await v.fill('#123456')
  await v.press('Escape')
  await expect(v).toHaveValue('')
  await expect(panel(p)).toBeVisible()
  expect(await rules(p)).toHaveLength(1)
})
