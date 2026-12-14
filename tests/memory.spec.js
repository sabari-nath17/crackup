import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import { btn, upload, download, png, pickFrame as pickFrameRaw } from './annotate.helpers.js'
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
    spacing: { gap: { $value: { value: 8, unit: 'px' }, $type: 'dimension' } },
    geometry: { radius: { card: { $value: { value: 12, unit: 'px' }, $type: 'dimension' } } },
    motion: { fast: { $value: { value: 120, unit: 'ms' }, $type: 'duration' } },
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

const rule = (id, code, extra) => ({
  id,
  code,
  scope: { level: 'project', target: '' },
  category: 'colors',
  status: 'approved',
  version: 1,
  created: 1,
  updated: 1,
  ...extra,
})
const ruled = (rules) =>
  sketch({ intent: { schemaVersion: 4, annotations: sketch().intent.annotations, rules } })

test('review 3, 4, 5: export matches resolution, explicit overrides light, proposed rules never shadow', async ({
  page: p,
}) => {
  await upload(
    p,
    ruled({
      a: rule('a', 'RUL-001', { key: 'brand', value: '#111111' }),
      b: rule('b', 'RUL-002', { key: 'brand', value: '#222222', overrides: true }),
      // A proposed screen rule on s1 neither wins nor records an override.
      c: rule('c', 'RUL-003', {
        key: 'brand',
        value: '#333333',
        status: 'proposed',
        scope: { level: 'screen', target: 's1' },
      }),
      g1: rule('g1', 'RUL-004', { category: 'spacing', key: 'gap', value: '8px' }),
      g2: rule('g2', 'RUL-005', { category: 'spacing', key: 'gap', value: '12px' }),
    }),
  )
  await openMemory(p)
  // The explicit single override at the same level lights every screen as overriding RUL-001.
  await panel(p).locator('.direction-card [data-rule="a"]').hover()
  await expect(p.locator('.screen-halos [data-hl-screen="s1"]')).toHaveClass(/hl-override/)
  await expect(p.locator('.screen-halos [data-hl-screen="s2"]')).toHaveClass(/hl-override/)
  await panel(p).locator('.direction-card [data-rule="b"]').hover()
  await expect(p.locator('.screen-halos [data-hl-screen="s1"]')).toHaveClass(/\bhl\b/)
  await expect(p.locator('.screen-halos [data-hl-screen="s2"]')).toHaveClass(/\bhl\b/)
  await p.mouse.move(5, 790)
  // The Screen inspector resolves the same values the export will carry.
  await pickFrame(p, 's1')
  const sec = panel(p).locator('.rule-section')
  await expect(sec).toContainText('brand = #222222')
  await expect(sec).toContainText('overrides RUL-001')
  // RUL-003 is only offered as a proposal; the screen never resolves to it.
  await expect(sec).not.toContainText('Screen brand')
  await expect(sec).toContainText('gap = 8px')
  await openMemory(p)
  let pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'JSON' }).click()
  const json = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
  await expect(p.locator('.toast')).toContainText('1 unsettled conflict was exported by rule order')
  expect(json.colors.brand.$value).toBe('#222222')
  expect(json.spacing.gap.$value).toEqual({ value: 8, unit: 'px' })
  const listed = json.$extensions['app.crackup'].conflicts
  expect(listed).toHaveLength(1)
  expect(JSON.stringify(listed[0])).toContain('RUL-005')
  pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'CSS' }).click()
  const css = await fs.readFile(await (await pending).path(), 'utf8')
  expect(css).toMatch(/^\/\* Conflict:.*RUL-005/)
  expect(css).toContain('--colors-brand: #222222;')
  expect(css).toContain('--spacing-gap: 8px;')
  expect(css).not.toContain('#111111')
  expect(css).not.toContain('12px;')
})

test('review 6: Enter on a token focuses the inspector and All rules returns focus to it', async ({ page: p }) => {
  await upload(p, ruled({ a: rule('a', 'RUL-001', { key: 'brand', value: '#111111' }) }))
  await openMemory(p)
  const token = panel(p).locator('.rule-row[data-rule="a"]')
  await token.focus()
  await p.keyboard.press('Enter')
  await expect(panel(p).locator('.rule-inspector h4')).toBeFocused()
  await p.keyboard.press('Tab')
  await expect(panel(p).getByLabel('Category')).toBeFocused()
  await panel(p).getByRole('button', { name: 'All rules' }).focus()
  await p.keyboard.press('Enter')
  await expect(panel(p).locator('.rule-row[data-rule="a"]')).toBeFocused()
})

test('review 7: a 5,050-token import reports what it left out and keeps the page responsive', async ({
  page: p,
}) => {
  await upload(p, sketch())
  await openMemory(p)
  await p.evaluate(() => {
    window.__longest = 0
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__longest = Math.max(window.__longest, e.duration)
    }).observe({ type: 'longtask', buffered: false })
  })
  const doc = { spacing: { $type: 'dimension' } }
  for (let i = 0; i < 5050; i++) doc.spacing['s' + i] = { $value: { value: i, unit: 'px' } }
  const chooser = p.waitForEvent('filechooser')
  await panel(p).getByRole('button', { name: 'Import tokens' }).click()
  const started = Date.now()
  await (
    await chooser
  ).setFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) })
  await expect(p.locator('.toast')).toContainText('Imported 5000 tokens, left out 50 over the 5000-token')
  const elapsed = Date.now() - started
  const longest = await p.evaluate(() => window.__longest)
  console.log('5,050-token import', elapsed + 'ms total, longest main-thread task', Math.round(longest) + 'ms')
  expect(longest).toBeLessThan(1000)
  expect(await rules(p)).toHaveLength(5000)
})

async function importDoc(p, doc, name = 'fixture.tokens.json') {
  const chooser = p.waitForEvent('filechooser')
  await panel(p).getByRole('button', { name: 'Import tokens' }).click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) })
}
// Hold the token file read open until the test lets it finish.
const holdRead = (p) =>
  p.evaluate(() => {
    const original = File.prototype.text
    File.prototype.text = async function () {
      const text = await original.call(this)
      if (this.name === 'fixture.tokens.json') await new Promise((resolve) => (window.finishTokenRead = resolve))
      return text
    }
  })

test('review C: an alias exports and re-imports to the same tokens, with one value everywhere', async ({
  page: p,
}) => {
  await upload(p, sketch({ id: 'alias-source' }))
  await openMemory(p)
  await importDoc(p, {
    color: { $type: 'color', brand: { $value: { colorSpace: 'srgb', components: [1, 0, 0] } }, also: { $value: '{color.brand}' } },
  })
  await expect(p.locator('.toast')).toContainText('Imported 2 tokens')
  let pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'JSON' }).click()
  const json = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
  expect(json.color).toBeUndefined()
  expect(json.colors.also.$value).toEqual(json.colors.brand.$value)
  expect(json.colors.also.$extensions['app.crackup'].alias).toBe('{colors.brand}')
  await upload(p, sketch({ id: 'alias-destination', name: 'Again' }))
  await openMemory(p)
  await importDoc(p, json)
  await expect(p.locator('.toast')).toContainText('Imported 2 tokens.')
  await expect(panel(p).locator('.rule-row')).toHaveCount(2)
  // Edit the target: the alias keeps its value on the screen, in CSS and in JSON.
  await panel(p).locator('.rule-row', { hasText: 'brand' }).click()
  const value = panel(p).getByLabel('Rule value', { exact: true })
  await value.fill('#333333')
  await value.press('Enter')
  await panel(p).getByRole('button', { name: 'All rules' }).click()
  pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'CSS' }).click()
  const css = await fs.readFile(await (await pending).path(), 'utf8')
  pending = p.waitForEvent('download')
  await panel(p).getByRole('button', { name: 'JSON' }).click()
  const again = JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
  expect(css).toContain('--colors-also: rgb(255, 0, 0);')
  expect(css).toContain('--colors-brand: #333333;')
  expect(again.colors.also.$value).toEqual(json.colors.also.$value)
  await pickFrame(p, 's1')
  await expect(panel(p).locator('.rule-section')).toContainText('also = {"colorSpace":"srgb","components":[1,0,0]}')
})

test('review D: a slow token import commits to the latest state, as its own undo step', async ({ page: p }) => {
  await upload(p, sketch({ id: 'import-race' }))
  await openMemory(p)
  await holdRead(p)
  await importDoc(p, { colors: { $type: 'color', imported: { $value: '#123456' } } })
  await expect.poll(() => p.evaluate(() => typeof window.finishTokenRead)).toBe('function')
  await addRule(p, panel(p), { category: 'colors', key: 'typed.while.reading', value: '#abcdef' })
  await expect(panel(p).locator('.rule-inspector')).toBeVisible()
  await panel(p).getByRole('button', { name: 'All rules' }).click()
  await expect(panel(p).locator('.rule-row')).toContainText('typed.while.reading')
  await p.evaluate(() => window.finishTokenRead())
  await expect(p.locator('.toast')).toContainText('Imported 1 token.')
  await expect(panel(p).locator('.rule-row')).toHaveCount(2)
  // Undo takes back the import only; the edit made during the read stays.
  await btn(p, 'Undo').click()
  await expect(panel(p).locator('.rule-row')).toHaveCount(1)
  await expect(panel(p).locator('.rule-row')).toContainText('typed.while.reading')
  expect((await rules(p)).map((r) => r.key)).toEqual(['typed.while.reading'])
})

test('review D: an import whose sketch has closed stops with a message', async ({ page: p }) => {
  await upload(p, sketch({ id: 'import-gone' }))
  await openMemory(p)
  await holdRead(p)
  await importDoc(p, { colors: { $type: 'color', imported: { $value: '#123456' } } })
  await expect.poll(() => p.evaluate(() => typeof window.finishTokenRead)).toBe('function')
  await upload(p, sketch({ id: 'other', name: 'Other' }))
  await p.evaluate(() => window.finishTokenRead())
  await expect(p.locator('.toast')).toContainText('Token import stopped')
  expect((await download(p)).intent.rules).toEqual({})
  await btn(p, 'Projects').click()
  await p.getByRole('button', { name: /Memory/ }).first().click()
  await expect(btn(p, 'Preview')).toBeVisible()
  expect((await download(p)).intent.rules).toEqual({})
})

test('review E: a sketch whose rule cannot be coded opens read-only, with every rule kept', async ({ page: p }) => {
  const rule = { id: 'r1', code: 'RUL-typo', scope: { level: 'project', target: '' }, category: 'colors', key: 'brand', value: '#111111', status: 'approved', version: 1, created: 1, updated: 1 }
  const intent = { schemaVersion: 4, seq: { RUL: 999999 }, rules: { r1: rule } }
  await upload(p, sketch({ id: 'full', intent }))
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Design memory' }).click()
  await expect(panel(p)).toContainText('used every rule code')
  expect((await download(p)).intent).toEqual(intent)
})

// Round 3, D: commits reduce against the latest committed state.
const holdAll = (p) =>
  p.evaluate(() => {
    const original = File.prototype.text
    window.releaseReads = []
    File.prototype.text = async function () {
      const value = await original.call(this)
      if (this.name === 'fixture.tokens.json') await new Promise((resolve) => window.releaseReads.push(resolve))
      return value
    }
  })
const keys = async (p) =>
  Object.values((await download(p)).intent.rules)
    .map((r) => r.key)
    .sort()

test('review D: two imports finishing in one turn both apply, each with its own undo step', async ({ page: p }) => {
  await upload(p, sketch({ id: 'two-pending' }))
  await openMemory(p)
  await holdAll(p)
  await importDoc(p, { colors: { $type: 'color', first: { $value: '#123456' } } })
  await expect.poll(() => p.evaluate(() => window.releaseReads.length)).toBe(1)
  await importDoc(p, { colors: { $type: 'color', second: { $value: '#abcdef' } } })
  await expect.poll(() => p.evaluate(() => window.releaseReads.length)).toBe(2)
  await p.evaluate(() => window.releaseReads.forEach((resolve) => resolve()))
  await expect.poll(() => keys(p)).toEqual(['first', 'second'])
  await btn(p, 'Undo').click()
  expect(await keys(p)).toEqual(['first'])
  await btn(p, 'Undo').click()
  expect(await keys(p)).toEqual([])
  await btn(p, 'Redo').click()
  await btn(p, 'Redo').click()
  expect(await keys(p)).toEqual(['first', 'second'])
})

test('review D: a screenshot replace and a token import finishing together both apply', async ({ page: p }) => {
  const before = await png(p, 400, 800)
  const after = await png(p, 400, 800, '#f97316')
  const shot = { id: 'shot', type: 'image', name: 'Shot', src: before, x: 0, y: 0, w: 400, h: 800 }
  const base = sketch()
  await upload(p, { ...base, id: 'replace-race', items: [base.items[0], shot, base.items[1]] })
  await openMemory(p)
  await holdAll(p)
  // Hold the replacement's decode too, so both completions land in the same turn.
  await p.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    window.releaseDecode = []
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this)
      if (window.holdDecode) await new Promise((resolve) => window.releaseDecode.push(resolve))
    }
  })
  await importDoc(p, { colors: { $type: 'color', imported: { $value: '#123456' } } })
  await expect.poll(() => p.evaluate(() => window.releaseReads.length)).toBe(1)
  await pickFrame(p, 's1')
  await p.evaluate(() => (window.holdDecode = true))
  const chooser = p.waitForEvent('filechooser')
  await p.locator('.screen-meta').getByRole('button', { name: 'Replace screenshot' }).click()
  await (await chooser).setFiles({ name: 'r.png', mimeType: 'image/png', buffer: Buffer.from(after.split(',')[1], 'base64') })
  await expect.poll(() => p.evaluate(() => window.releaseDecode.length)).toBe(2)
  await p.evaluate(() => {
    window.holdDecode = false
    window.releaseDecode.forEach((resolve) => resolve())
    window.releaseReads.forEach((resolve) => resolve())
  })
  const srcOf = async () => (await download(p)).items.find((o) => o.id === 'shot').src
  await expect.poll(() => keys(p)).toEqual(['imported'])
  expect(await srcOf()).toBe(after)
  // Two steps, undone in reverse order of completion, whichever that was.
  await btn(p, 'Undo').click()
  const one = [await keys(p), await srcOf()]
  expect(one[0].length + (one[1] === after ? 1 : 0)).toBe(1)
  await btn(p, 'Undo').click()
  expect([await keys(p), await srcOf()]).toEqual([[], before])
})

// Round 4: an ordinary paste at the screen-record cap stays re-importable.
test('review round 4: paste at the screen-record cap keeps every variant and re-imports', async ({ page: p }) => {
  const { readProject } = await import('../src/io.js')
  const code = (n) => 'SCR-' + String(n).padStart(3, '0')
  const screens = {
    'old-base': { id: 's-base', code: code(1), deleted: true },
    'old-variant': { id: 's-variant', code: code(2), deleted: true, variantOf: 'old-base' },
    s1: { id: 's-home', code: code(3) },
  }
  for (let i = 3; i < 20000; i++) screens['old-' + i] = { id: 's-' + i, code: code(i + 1), deleted: true }
  const intent = {
    schemaVersion: 4,
    seq: { SCR: 20000, ANN: 1, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens,
    // The variant is held by an annotation, so its base must be held too.
    annotations: [{ id: 'n', code: 'ANN-001', screen: 'old-variant', region: [0, 0, 0.1, 0.1], orphaned: true }],
  }
  const base = sketch()
  await upload(p, { ...base, id: 'cap', items: [base.items[0]], intent })
  await pickFrame(p, 's1')
  await p.evaluate(() => {
    const clipboardData = new DataTransfer()
    document.body.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }))
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  await expect.poll(async () => (await download(p)).items.filter((o) => o.type === 'frame').length).toBe(2)
  const data = await download(p)
  expect(Object.keys(data.intent.screens)).toHaveLength(20000)
  expect(data.intent.screens['old-variant'].variantOf).toBe('old-base')
  expect(data.intent.screens['old-base']).toBeTruthy()
  // The editor's own download re-imports exactly, and survives a reload.
  expect((await readProject(new Blob([JSON.stringify(data)]))).intent).toEqual(data.intent)
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  expect((await download(p)).intent.screens['old-variant'].variantOf).toBe('old-base')
})
