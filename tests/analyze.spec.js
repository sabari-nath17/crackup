// M12: the Suggestions panel in a real browser: analyzers run in a worker on real screenshot
// pixels, nothing commits without Accept, Accept is undoable and survives reload and .crackup
// round trips, and Dismiss is remembered.
import { test, expect } from '@playwright/test'
import { btn, upload, download } from './annotate.helpers.js'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

// A screenshot drawn in the page: vertical stripes of two colours, so it has real pixels to read.
const shot = (p, a, b, w = 200, h = 400) =>
  p.evaluate(
    ([a, b, w, h]) => {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const g = c.getContext('2d')
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? a : b
        g.fillRect((i * w) / 8, 0, w / 8, h)
      }
      return c.toDataURL('image/png')
    },
    [a, b, w, h],
  )
const frame = (id, x, name) => ({ id, type: 'frame', name, x, y: 0, w: 200, h: 400, fill: '#ffffff' })
const rule = (id, n, key, value, status = 'approved', category = 'colors') => ({
  id,
  code: 'RUL-00' + n,
  scope: { level: 'project', target: '' },
  category,
  key,
  value,
  status,
  version: 1,
  created: 1,
  updated: 1,
})
async function sketch(p) {
  const brand = await shot(p, '#8c42fa', '#ffffff')
  const orange = await shot(p, '#e67814', '#fafafa')
  return {
    id: 'm12-analyze',
    name: 'Shop',
    updated: 1,
    items: [
      frame('home', 0, 'Home'),
      { id: 'img-home', type: 'image', name: 'Home shot', src: brand, x: 0, y: 0, w: 200, h: 400 },
      frame('copy', 300, 'Home copy'),
      { id: 'img-copy', type: 'image', name: 'Copy shot', src: brand, x: 300, y: 0, w: 200, h: 400 },
      frame('promo', 600, 'Promo'),
      { id: 'img-promo', type: 'image', name: 'Promo shot', src: orange, x: 600, y: 0, w: 200, h: 400 },
      frame('plain', 900, 'Plain'),
      { id: 't1', type: 'text', name: 'Faint', text: 'Faint caption', x: 920, y: 40, w: 150, h: 24, fill: '#bbbbbb', fontSize: 16 },
    ],
    intent: {
      schemaVersion: 4,
      screens: {
        home: { code: 'SCR-001' },
        copy: { code: 'SCR-002' },
        promo: { code: 'SCR-003' },
        plain: { code: 'SCR-004' },
      },
      rules: {
        u1: rule('u1', 1, 'brand.primary', '#8c42fa'),
        u2: rule('u2', 2, 'text.body', '#cccccc'),
        u3: rule('u3', 3, 'background.page', '#ffffff'),
        u4: rule('u4', 4, 'button.radius', '8px', 'approved', 'geometry'),
        u5: rule('u5', 5, 'button.radius', '12px', 'approved', 'geometry'),
      },
    },
  }
}
const panel = (p) => p.getByRole('region', { name: 'Suggestions' })
const card = (p, kind) => panel(p).locator(`[data-kind="${kind}"]`)
async function openSuggestions(p) {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Suggestions' }).click()
  await expect(panel(p)).toBeVisible()
  await expect(panel(p)).toHaveAttribute('aria-busy', 'false')
  await expect(panel(p).locator('.suggest-via')).toBeVisible()
}
const rules = (data) => Object.values(data.intent.rules).map((r) => r.key + '=' + r.value + ':' + r.status)

test('analyzers read real pixels in a worker and propose; nothing commits without Accept', async ({ page: p }) => {
  const data = await sketch(p)
  await upload(p, data)
  await openSuggestions(p)
  await expect(panel(p).locator('.suggest-via')).toHaveAttribute('data-via', 'worker')
  for (const kind of ['palette', 'contrast', 'duplicate', 'drift', 'conflict'])
    await expect(card(p, kind).first(), kind).toBeVisible()
  // The duplicate pair is the two identical screenshots, and drift names the orange promo screen.
  await expect(card(p, 'duplicate')).toContainText('SCR-001')
  await expect(card(p, 'duplicate')).toContainText('SCR-002')
  await expect(card(p, 'drift')).toContainText('SCR-003')
  await expect(card(p, 'contrast').filter({ hasText: 'text.body' })).toContainText('1.6')
  await expect(card(p, 'contrast').filter({ hasText: 'SCR-004' })).toContainText('Faint')
  await expect(card(p, 'palette').first().locator('.suggest-swatch')).toBeVisible()
  // Looking at suggestions, editing their fields and dismissing change nothing in the project.
  await card(p, 'palette').first().getByLabel('Rule key').fill('brand.edited')
  await card(p, 'drift').getByRole('button', { name: 'Dismiss' }).click()
  const saved = await download(p)
  expect(rules(saved).sort()).toEqual(rules(data).sort())
  expect(saved.intent.groups ?? []).toEqual([])
  expect(saved.items.length).toBe(data.items.length)
})

test('Accept commits one proposed rule through the guard: undo, redo, reload and .crackup round trip', async ({ page: p }) => {
  const data = await sketch(p)
  await upload(p, data)
  await openSuggestions(p)
  const first = card(p, 'palette').first()
  await first.getByLabel('Rule key').fill('brand.accent')
  await first.getByRole('button', { name: /^Accept/ }).click()
  await expect(card(p, 'palette').filter({ has: p.locator('input[value="brand.accent"]') })).toHaveCount(0)
  let saved = await download(p)
  const added = rules(saved).filter((r) => !rules(data).includes(r))
  expect(added).toHaveLength(1)
  expect(added[0]).toMatch(/^brand\.accent=#[0-9a-f]{6}:proposed$/)
  // One undo step takes it back; redo restores it.
  await p.keyboard.press('ControlOrMeta+z')
  expect(rules(await download(p)).sort()).toEqual(rules(data).sort())
  await p.keyboard.press('ControlOrMeta+Shift+z')
  expect(rules(await download(p))).toContain(added[0])
  // Reload keeps it; the file round-trips it.
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  saved = await download(p)
  expect(rules(saved)).toContain(added[0])
  await upload(p, saved)
  expect(rules(await download(p))).toContain(added[0])
  // The accepted colour is not suggested again.
  await openSuggestions(p)
  await expect(panel(p).locator('[data-suggestion^="palette:' + added[0].split('=')[1].slice(0, 7) + '"]')).toHaveCount(0)
})

test('an invalid edit is refused with a reason and commits nothing; accepting a duplicate groups the screens', async ({ page: p }) => {
  const data = await sketch(p)
  await upload(p, data)
  await openSuggestions(p)
  const first = card(p, 'palette').first()
  await first.getByLabel('Rule key').fill('Not A Key!')
  await first.getByRole('button', { name: /^Accept/ }).click()
  await expect(first.getByRole('alert')).toContainText('dotted lowercase key')
  await first.getByLabel('Rule key').fill('brand.ok')
  await first.getByLabel('Rule value').fill('not a colour')
  await first.getByRole('button', { name: /^Accept/ }).click()
  await expect(first.getByRole('alert')).toContainText('does not fit')
  expect(rules(await download(p)).sort()).toEqual(rules(data).sort())
  await card(p, 'duplicate').getByRole('button', { name: /^Accept/ }).click()
  await expect(card(p, 'duplicate')).toHaveCount(0)
  const saved = await download(p)
  expect(saved.intent.groups).toHaveLength(1)
  expect([...saved.intent.groups[0].screens].sort()).toEqual(['copy', 'home'])
})

test('Dismiss is remembered across reload and can be restored', async ({ page: p }) => {
  await upload(p, await sketch(p))
  await openSuggestions(p)
  const total = await panel(p).locator('.suggest-card').count()
  await card(p, 'drift').getByRole('button', { name: 'Dismiss' }).click()
  await expect(card(p, 'drift')).toHaveCount(0)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await openSuggestions(p)
  await expect(panel(p).locator('.suggest-card')).toHaveCount(total - 1)
  await expect(card(p, 'drift')).toHaveCount(0)
  await panel(p).getByRole('button', { name: /Show 1 dismissed/ }).click()
  await expect(card(p, 'drift')).toHaveCount(1)
})

test('a conflict suggestion opens Design memory and an unsuggestable project says why', async ({ page: p }) => {
  await upload(p, await sketch(p))
  await openSuggestions(p)
  await card(p, 'conflict').getByRole('button', { name: 'Open' }).click()
  await expect(p.getByRole('complementary', { name: 'Design memory' })).toBeVisible()
  // A project with no screenshots has nothing to read colours from, and says so.
  await upload(p, { id: 'bare', name: 'Bare', updated: 1, items: [frame('home', 0, 'Home')] })
  await openSuggestions(p)
  await expect(panel(p)).toContainText('No screen screenshots')
  await expect(panel(p)).toContainText('No open suggestions')
})
