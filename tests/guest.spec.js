// M12: review mode in a real browser. A guest can step through screens, read annotations, comment and
// approve or request changes, and can change nothing else. The owner sees an approval history, and
// reviews survive undo, reload and a .crackup round trip.
import { test, expect } from '@playwright/test'
import { btn, upload, download } from './annotate.helpers.js'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const frame = (id, x, name) => ({ id, type: 'frame', name, x, y: 0, w: 400, h: 800, fill: '#ffffff' })
const note = (id, n, screen, text, action = 'Change') => ({
  id,
  code: 'ANN-00' + n,
  screen,
  region: [0.1, 0.1 * n, 0.4, 0.2],
  action,
  text,
  strict: false,
  priority: 'normal',
  status: 'open',
  affects: [],
  protects: [],
  protectedProperties: [],
  ink: [],
  created: 1,
  updated: 1,
})
const sketch = () => ({
  id: 'm12-review',
  name: 'Client review',
  updated: 1,
  items: [
    frame('home', 0, 'Home'),
    { id: 'box', type: 'rect', name: 'Hero', x: 40, y: 80, w: 320, h: 120, fill: '#8c42fa', radius: 12 },
    { id: 'cap', type: 'text', name: 'Caption', text: 'Faint caption', x: 40, y: 240, w: 200, h: 24, fill: '#bbbbbb', fontSize: 16 },
    frame('detail', 500, 'Detail'),
  ],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001' }, detail: { code: 'SCR-002' } },
    annotations: [
      note('a1', 1, 'home', 'Make the hero taller'),
      note('a2', 2, 'home', 'Keep the caption', 'Preserve'),
      note('a3', 3, 'detail', 'Add a back button'),
    ],
  },
})
// What a guest may never change: everything except the review list.
const strip = (d) => JSON.parse(JSON.stringify({ items: d.items, intent: { ...d.intent, reviews: undefined } }))
const review = (p) => p.getByRole('dialog', { name: 'Review' })
const card = (p, code) => p.locator(`.review-card[data-annotation="${code}"]`)
async function present(p) {
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Present for review' }).click()
  await expect(review(p)).toBeVisible()
}
async function openCard(p, code) {
  const c = card(p, code)
  if ((await c.locator('.review-card-head').getAttribute('aria-expanded')) !== 'true') await c.locator('.review-card-head').click()
  return c
}
async function decide(p, code, button, text) {
  const c = await openCard(p, code)
  if (text) await c.getByLabel('Comment on ' + code).fill(text)
  await c.getByRole('button', { name: button, exact: true }).click()
}

test('Present for review: read-only walkthrough, comments and decisions, approval history for the owner', async ({ page: p }) => {
  await upload(p, sketch())
  const data = await download(p)
  await present(p)
  // Walkthrough, in reading order, with annotations visible on the canvas and in the list.
  await expect(p.getByTestId('review-position')).toHaveText(/Home · 1 of 2/)
  await expect(p.locator('[data-review-note]')).toHaveCount(2)
  await expect(p.locator('.review-card')).toHaveCount(2)
  await expect(card(p, 'ANN-001')).toContainText('Make the hero taller')
  await p.keyboard.press('ArrowRight')
  await expect(p.getByTestId('review-position')).toHaveText(/Detail · 2 of 2/)
  await expect(p.locator('.review-card')).toHaveCount(1)
  await btn(p, 'Previous screen').click()
  // No editing chrome is offered: no tools, no layers, no annotation editing.
  await expect(review(p).getByRole('button', { name: /^(Select|Pen|Text|Annotate|Delete|Layers)$/ })).toHaveCount(0)
  // A name comes first.
  const c = await openCard(p, 'ANN-001')
  await expect(c.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
  await p.getByLabel('Your name').fill('Dana Client')
  await decide(p, 'ANN-001', 'Request changes', 'Needs to be 200px tall')
  await expect(card(p, 'ANN-001')).toHaveAttribute('data-decision', 'changes')
  await expect(card(p, 'ANN-001').locator('.review-thread')).toContainText('Dana Client')
  await expect(card(p, 'ANN-001').locator('.review-thread')).toContainText('Needs to be 200px tall')
  // A thread reply, then approval once the owner has fixed it.
  await decide(p, 'ANN-001', 'Comment', 'Thanks, checking again')
  await p.getByLabel('Your name').fill('Dana Client')
  await decide(p, 'ANN-001', 'Approve')
  await expect(card(p, 'ANN-001')).toHaveAttribute('data-decision', 'approved')
  await expect(card(p, 'ANN-001').locator('.review-thread li')).toHaveCount(3)
  // Typing and keys inside the overlay never reach the editor behind it.
  await p.keyboard.press('Delete')
  await p.keyboard.press('ControlOrMeta+a')
  await p.keyboard.press('Delete')
  // The owner's history lists who decided what, newest first.
  await p.getByRole('button', { name: 'Approval history' }).click()
  const rows = p.locator('.review-history tbody tr')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Dana Client')
  await expect(rows.first()).toContainText('ANN-001')
  await expect(rows.first()).toContainText('approved')
  await expect(rows.last()).toContainText('requested changes')
  await expect(rows.last()).toContainText('Needs to be 200px tall')
  await p.getByRole('button', { name: 'Exit review' }).click()
  await expect(review(p)).toHaveCount(0)
  // Nothing but the reviews changed, and they are saved, reload-safe and round-trip.
  const saved = await download(p)
  expect(strip(saved)).toEqual(strip(data))
  expect(saved.intent.reviews).toHaveLength(3)
  expect(saved.intent.reviews.map((r) => r.status)).toEqual(['request_changes', undefined, 'approved'])
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  expect((await download(p)).intent.reviews).toHaveLength(3)
  await upload(p, saved)
  expect((await download(p)).intent.reviews).toEqual(saved.intent.reviews)
})

test('reviews are saved outside undo: an owner edit and its undo leave the guest record alone', async ({ page: p }) => {
  const data = sketch()
  await upload(p, data)
  await present(p)
  await p.getByLabel('Your name').fill('Dana Client')
  await decide(p, 'ANN-002', 'Approve')
  await p.getByRole('button', { name: 'Exit review' }).click()
  // An owner edit after the review: accept a suggestion, then undo it.
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Suggestions' }).click()
  const suggestions = p.getByRole('region', { name: 'Suggestions' })
  await expect(suggestions.locator('.suggest-via')).toBeVisible()
  await suggestions.locator('[data-kind="contrast"]').first().getByRole('button', { name: /^Accept/ }).click()
  expect(Object.keys((await download(p)).intent.rules)).toHaveLength(1)
  await p.keyboard.press('ControlOrMeta+z')
  const after = await download(p)
  expect(Object.keys(after.intent.rules)).toHaveLength(0)
  expect(after.intent.reviews).toHaveLength(1)
  expect(after.intent.reviews[0]).toMatchObject({ annotation: 'a2', guest: 'Dana Client', status: 'approved' })
})

test('?review opens the project for a guest with no editor, and only reviews change', async ({ page: p }) => {
  await upload(p, sketch())
  const data = await download(p)
  await p.waitForTimeout(400)
  await p.goto('/?review')
  await expect(review(p)).toBeVisible()
  // No editor exists behind the review: no canvas, toolbar, header or menu in the page at all.
  await expect(p.locator('main.studio, svg[aria-label="Wireframe canvas"], .dock')).toHaveCount(0)
  await expect(p.getByRole('button', { name: 'Approval history' })).toHaveCount(0)
  await expect(p.getByRole('button', { name: 'Exit review' })).toHaveCount(0)
  // Editing shortcuts do nothing.
  for (const k of ['Delete', 'ControlOrMeta+a', 'ControlOrMeta+z', 'p', 'r', 't', 'Backspace']) await p.keyboard.press(k)
  await p.getByLabel('Your name').fill('Sam <b>Guest</b>')
  const hostile = '<img src=x onerror="window.__pwned=1"> {{x}} ${y}'
  await decide(p, 'ANN-001', 'Comment', hostile)
  await decide(p, 'ANN-001', 'Request changes')
  // Free text is shown as text, never run or parsed as markup.
  await expect(card(p, 'ANN-001').locator('.review-thread')).toContainText(hostile)
  // Each entry's own <b> holds the name as text; none was parsed out of it.
  await expect(card(p, 'ANN-001').locator('.review-thread b b')).toHaveCount(0)
  await expect(card(p, 'ANN-001').locator('.review-thread b').first()).toHaveText('Sam <b>Guest</b>')
  await expect(card(p, 'ANN-001').locator('.review-thread img')).toHaveCount(0)
  expect(await p.evaluate(() => window.__pwned)).toBeUndefined()
  // Back in the editor: items and all other intent are exactly what was uploaded.
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
  const saved = await download(p)
  expect(strip(saved)).toEqual(strip(data))
  expect(saved.intent.reviews).toHaveLength(2)
  expect(saved.intent.reviews.map((r) => r.guest)).toEqual(['Sam <b>Guest</b>', 'Sam <b>Guest</b>'])
  expect(saved.intent.reviews[0].comment).toBe(hostile)
})

test('review mode on a project that cannot be reviewed says so', async ({ page: p }) => {
  await upload(p, { id: 'newer', name: 'Newer', updated: 1, items: [frame('home', 0, 'Home')], intent: { schemaVersion: 99, screens: {} } })
  await p.waitForTimeout(300)
  await p.goto('/?review')
  await expect(review(p)).toContainText('cannot be reviewed')
  await expect(p.getByRole('button', { name: /Approve|Request changes/ })).toHaveCount(0)
})

// Integrator (M6 × M12): a guest is outside the team, so masks are baked into
// the review stage exactly as in exports, whatever the canvas overlay shows.
test('review mode draws redactions over the screen for the guest', async ({ page: p }) => {
  const s = sketch()
  s.intent.redactions = [{ id: 'm1', code: 'RED-001', screen: 'home', region: [0.1, 0.1, 0.8, 0.15], style: 'solid', created: 1, updated: 1 }]
  await upload(p, s)
  await present(p)
  const mask = review(p).locator('.review-stage [data-redactions] rect[fill="#000"]')
  await expect(mask).toHaveCount(1)
  // 0.8 × 400 by 0.15 × 800 in screen units, whatever the stage's letterboxing.
  const box = await mask.boundingBox()
  expect(box.width / box.height).toBeCloseTo(320 / 120, 1)
})
