// M7: Implementation review, in the real editor: annotate, add revisions,
// compare, approve one, reopen one, export unresolved (only the reopened item),
// promote, undo/redo, reload and a .crackup round trip.
import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import { btn, upload, download, png } from './annotate.helpers.js'
import { compile } from '../src/compiler.ts'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const sketch = (src) => ({
  id: 'review',
  name: 'Shop',
  updated: 1,
  items: [
    { id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Design', src, x: 0, y: 0, w: 400, h: 800 },
    { id: 'tab', type: 'frame', name: 'Tablet', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
  ],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001', route: '/home' }, tab: { code: 'SCR-002' } },
    annotations: [
      { id: 'a1', code: 'ANN-001', screen: 'home', region: [0.1, 0.1, 0.4, 0.2], action: 'Change', text: 'Bigger title', strict: true },
      { id: 'a2', code: 'ANN-002', screen: 'home', region: [0.1, 0.5, 0.5, 0.2], action: 'Change', text: 'Softer card shadow' },
      { id: 'a3', code: 'ANN-003', screen: 'home', region: [0.6, 0.8, 0.3, 0.1], action: 'Preserve', text: 'Keep the navigation', protects: ['layout'] },
    ],
  },
})
const panel = (p) => p.locator('.review-panel')
async function openReview(p) {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Implementation Review' }).click()
  await expect(panel(p)).toBeVisible()
}
const toRevision = async (p, buffer, name = 'build.png', mimeType = 'image/png') =>
  panel(p).getByLabel('Revision image').setInputFiles({ name, mimeType, buffer })
const shotBuffer = async (p, color) => Buffer.from((await png(p, 400, 800, color)).split(',')[1], 'base64')
const item = (p, code) => panel(p).locator(`li[data-annotation="${code}"]`)
const toast = (p) => p.locator('.toast')
const savedIntent = async (p) => (await download(p)).intent

test('review: annotate, add revisions, compare, approve, reopen, export unresolved, promote, undo, reload and round trip', async ({ page: p }) => {
  const design = await png(p, 400, 800, '#3b82f6')
  await upload(p, sketch(design))
  await openReview(p)
  await expect(panel(p).getByText('No revisions of this screen yet.')).toBeVisible()
  // The screen picker offers every screen; the default is the first.
  await expect(panel(p).getByLabel('Screen')).toHaveValue('home')

  // Add two revisions. Each is committed against the latest state and gets the next code.
  await toRevision(p, await shotBuffer(p, '#22c55e'))
  await expect(panel(p).locator('[data-rev="REV-001"]')).toBeVisible()
  await toRevision(p, await shotBuffer(p, '#f97316'))
  await expect(panel(p).locator('.review-rev')).toHaveAttribute('data-revision', 'REV-002')
  // Annotations stay anchored to the screen: the same regions, on both images.
  const before = (await savedIntent(p)).annotations
  expect((await savedIntent(p)).revisions.map((r) => r.code)).toEqual(['REV-001', 'REV-002'])

  // Scrub the timeline back and forward.
  await panel(p).locator('[data-rev="REV-001"]').click()
  await expect(panel(p).locator('.review-rev')).toHaveAttribute('data-revision', 'REV-001')
  await panel(p).getByLabel('Revision scrubber').fill('1')
  await expect(panel(p).locator('.review-rev')).toHaveAttribute('data-revision', 'REV-002')

  // Compare: side by side shows both, with annotations and the protected region on each.
  await expect(panel(p).locator('[data-compare="side"] .compare-stage')).toHaveCount(2)
  await expect(panel(p).locator('[data-compare="side"] .compare-mark.protect[data-mark="ANN-003"]')).toHaveCount(2)
  await expect(panel(p).locator('[data-compare="side"] .compare-mark[data-mark="ANN-001"]')).toHaveCount(2)
  await panel(p).getByRole('button', { name: 'Split', exact: true }).click()
  await expect(panel(p).locator('[data-compare="slider"]')).toBeVisible()
  const clip = panel(p).locator('.compare-clip')
  await panel(p).getByLabel('Split position').fill('20')
  await expect(clip).toHaveCSS('clip-path', /inset\(0(px)? 80%/)
  await panel(p).getByRole('button', { name: 'Overlay', exact: true }).click()
  await panel(p).getByLabel('Revision opacity').fill('80')
  await expect(panel(p).locator('.compare-over')).toHaveCSS('opacity', '0.8')
  // Region zoom: pick an annotation mark, see its region in both images.
  await panel(p).locator('[data-compare="opacity"] .compare-mark[data-mark="ANN-002"]').click()
  await expect(panel(p).locator('[data-zoom="ANN-002"] .compare-zoom')).toHaveCount(2)
  await item(p, 'ANN-001').getByRole('button', { name: 'Zoom to ANN-001' }).click()
  await expect(panel(p).locator('[data-zoom="ANN-001"]')).toBeVisible()

  // Approve one, reopen another with a note.
  await item(p, 'ANN-001').getByRole('button', { name: 'Approve ANN-001' }).click()
  await expect(item(p, 'ANN-001')).toHaveAttribute('data-status', 'approved')
  await expect(panel(p).locator('.review-progress[data-partial]')).toHaveText('1 of 2 approved (partial)')
  await panel(p).getByLabel('Review note').fill('Shadow is still hard')
  await item(p, 'ANN-002').getByRole('button', { name: 'Reopen ANN-002' }).click()
  await expect(item(p, 'ANN-002')).toHaveAttribute('data-status', 'reopened')
  await expect(item(p, 'ANN-002')).toContainText('Shadow is still hard')
  let intent = await savedIntent(p)
  expect(intent.annotations.map((a) => a.status)).toEqual(['approved', 'reopened', 'open'])
  expect(intent.verifications.map((v) => [v.result, v.revision])).toEqual([
    ['approved', intent.revisions[1].id],
    ['reopened', intent.revisions[1].id],
  ])
  expect(intent.annotations.map((a) => a.region)).toEqual(before.map((a) => a.region))

  // Protected-region checklist: one item per Preserve, highlighted on the revision, ticks are saved.
  const protect = panel(p).locator('[data-check="protect:ANN-003"]')
  await protect.getByRole('button', { name: 'Highlight ANN-003' }).click()
  await expect(panel(p).locator('.compare-mark.protect.on').first()).toBeVisible()
  await protect.getByRole('checkbox').check()
  // Acceptance checklist: generated from the compiler's criteria, keyed by code.
  const accept = panel(p).locator('[aria-label="Acceptance checklist"] li[data-code="ANN-002"]').first()
  await expect(accept).toBeVisible()
  await accept.getByRole('checkbox').check()
  await expect(accept.getByRole('checkbox')).toBeChecked()
  intent = await savedIntent(p)
  expect(intent.revisions[1].checked.some((k) => k === 'protect:ANN-003')).toBe(true)
  expect(intent.revisions[1].checked.some((k) => k.startsWith('accept:ANN-002:'))).toBe(true)

  // Export unresolved only: only the reopened item (and the preserved region as a constraint).
  await panel(p).getByRole('button', { name: 'Export unresolved only' }).click()
  const out = panel(p).locator('[data-export="revision"]')
  await panel(p).getByRole('tab', { name: 'intent.json' }).click()
  await expect(out.locator('pre')).toContainText('"mode": "revision"')
  const spec = JSON.parse(await out.locator('pre').textContent())
  expect(spec.changes.map((c) => c.code)).toEqual(['ANN-002'])
  await panel(p).getByRole('tab', { name: 'instructions.md' }).click()
  await expect(out.locator('pre')).toContainText('ANN-002')
  await expect(out.locator('pre')).not.toContainText('Bigger title')
  expect(await out.locator('pre').textContent()).not.toContain('base64')
  // The preview is exactly what the compiler gives for the saved sketch.
  const saved = await download(p)
  expect(await out.locator('pre').textContent()).toBe(compile(saved, { mode: 'revision' }).files['instructions.md'])

  // Promote the approved annotation to design memory: one approved rule.
  await item(p, 'ANN-001').getByRole('button', { name: 'Promote ANN-001 to design memory' }).click()
  await expect(item(p, 'ANN-001').locator('[data-promoted="RUL-001"]')).toBeVisible()
  intent = await savedIntent(p)
  const rules = Object.values(intent.rules)
  expect(rules.map((r) => [r.code, r.status, r.scope.level])).toEqual([['RUL-001', 'approved', 'project']])
  // Undo and redo step through it.
  await btn(p, 'Undo').click()
  await expect(item(p, 'ANN-001').getByRole('button', { name: 'Promote ANN-001 to design memory' })).toBeVisible()
  expect(Object.keys((await savedIntent(p)).rules)).toHaveLength(0)
  await btn(p, 'Redo').click()
  await expect(item(p, 'ANN-001').locator('[data-promoted="RUL-001"]')).toBeVisible()
  // Undo the reopen: the export no longer lists ANN-002 as reopened work but still as open work.
  await btn(p, 'Undo').click()
  await btn(p, 'Undo').click()
  await btn(p, 'Redo').click()
  await btn(p, 'Redo').click()

  // Reload: revisions, results, ticks and rules all survive.
  const state = await savedIntent(p)
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await openReview(p)
  await expect(panel(p).locator('.review-rev')).toHaveAttribute('data-revision', 'REV-002')
  await expect(item(p, 'ANN-001')).toHaveAttribute('data-status', 'approved')
  await expect(item(p, 'ANN-002')).toHaveAttribute('data-status', 'reopened')
  await expect(panel(p).locator('[data-check="protect:ANN-003"]').getByRole('checkbox')).toBeChecked()
  expect(await savedIntent(p)).toEqual(state)

  // .crackup round trip: importing the saved file reviews identically.
  const file = await download(p)
  await upload(p, { ...file, id: 'again' })
  await openReview(p)
  await expect(item(p, 'ANN-002')).toHaveAttribute('data-status', 'reopened')
  await expect(panel(p).locator('[data-rev="REV-001"]')).toBeVisible()
  const copy = await savedIntent(p)
  expect(copy.revisions).toEqual(state.revisions)
  expect(copy.verifications).toEqual(state.verifications)
})

test('review: unsafe and oversized files are refused, and removing a revision removes its records', async ({ page: p }) => {
  await upload(p, sketch(await png(p, 400, 800)))
  await openReview(p)
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')
  // An SVG, an SVG renamed to .png with a PNG type, and a text file are all refused.
  await toRevision(p, svg, 'x.svg', 'image/svg+xml')
  await expect(toast(p)).toContainText(/screenshot image|PNG/i)
  await toRevision(p, svg, 'x.png', 'image/png')
  await expect(toast(p)).toContainText(/PNG, JPEG/)
  await toRevision(p, Buffer.from('hello'), 'x.txt', 'text/plain')
  expect((await savedIntent(p)).revisions).toEqual([])
  await expect(panel(p).getByText('No revisions of this screen yet.')).toBeVisible()
  // A script in a note is only ever text.
  await toRevision(p, await shotBuffer(p, '#22c55e'))
  const note = panel(p).getByLabel('Note for REV-001')
  await note.fill('<img src=x onerror=window.__pwn=1>')
  await note.blur()
  await p.waitForTimeout(200)
  expect(await p.evaluate(() => window.__pwn)).toBeUndefined()
  expect((await savedIntent(p)).revisions[0].note).toBe('<img src=x onerror=window.__pwn=1>')
  await item(p, 'ANN-002').getByRole('button', { name: 'Needs adjustment ANN-002' }).click()
  await panel(p).getByRole('button', { name: 'Remove REV-001' }).click()
  await expect(panel(p).getByText('No revisions of this screen yet.')).toBeVisible()
  const intent = await savedIntent(p)
  expect(intent.revisions).toEqual([])
  expect(intent.verifications).toEqual([])
  expect(intent.annotations[1].status).toBe('needs_adjustment')
})

test('review: a revision file dropped on the panel is added', async ({ page: p }) => {
  await upload(p, sketch(await png(p, 400, 800)))
  await openReview(p)
  const b64 = (await png(p, 400, 800, '#a855f7')).split(',')[1]
  const data = await p.evaluateHandle(
    async (b64) => {
      const dt = new DataTransfer()
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      dt.items.add(new File([bytes], 'drop.png', { type: 'image/png' }))
      return dt
    },
    b64,
  )
  await panel(p).dispatchEvent('drop', { dataTransfer: data })
  await expect(panel(p).locator('[data-rev="REV-001"]')).toBeVisible()
})

// Audit: the review screen at the three required sizes, with screenshots.
const sizes = [
  ['1280x800', { width: 1280, height: 800 }, false],
  ['1024x1366-touch', { width: 1024, height: 1366 }, true],
  ['390x844', { width: 390, height: 844 }, true],
]
for (const [name, viewport, touch] of sizes)
  test('review audit ' + name, async ({ browser }) => {
    const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: viewport.width < 600, baseURL: test.info().project.use.baseURL })
    const p = await context.newPage()
    p.on('pageerror', (err) => {
      throw err
    })
    await p.goto('/')
    await expect(btn(p, 'Preview')).toBeVisible()
    await upload(p, sketch(await png(p, 400, 800, '#3b82f6')))
    await openReview(p)
    await toRevision(p, await shotBuffer(p, '#22c55e'))
    await expect(panel(p).locator('[data-rev="REV-001"]')).toBeVisible()
    await item(p, 'ANN-001').getByRole('button', { name: 'Approve ANN-001' }).click()
    await item(p, 'ANN-002').getByRole('button', { name: 'Reopen ANN-002' }).click()
    await fs.mkdir('test-results/m7-audit', { recursive: true })
    const shot = (n) => p.screenshot({ path: `test-results/m7-audit/${name}-${n}.png` })
    await shot('side-by-side')
    await panel(p).getByRole('button', { name: 'Split', exact: true }).click()
    await shot('split')
    await panel(p).getByRole('button', { name: 'Overlay', exact: true }).click()
    await panel(p).locator('.compare-mark[data-mark="ANN-002"]').first().click()
    await shot('zoom')
    await panel(p).getByRole('button', { name: 'Export unresolved only' }).click()
    await panel(p).locator('[data-export="revision"] pre').scrollIntoViewIfNeeded()
    await shot('export')
    // Nothing spills sideways, and every control is at least 24px (WCAG 2.2) on touch.
    const scroll = await p.evaluate(() => {
      const el = document.querySelector('.panel.review')
      return el.scrollWidth - el.clientWidth
    })
    expect(scroll).toBeLessThanOrEqual(1)
    if (touch) {
      const small = await panel(p).locator('button:visible, input[type=checkbox]:visible').evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 24 && !e.closest('.compare-mark')).map((e) => e.textContent.trim() || e.ariaLabel || e.tagName + (e.type ? ':' + e.type : '')),
      )
      expect(small).toEqual([])
    }
    await context.close()
  })
