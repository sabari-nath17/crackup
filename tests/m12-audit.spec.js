// M12 UI audit: the Suggestions panel and review mode at desktop, tablet touch and phone sizes.
// Writes screenshots to test-results/m12-audit/ and fails on clipped controls or sideways scrolling.
import { test, expect } from '@playwright/test'
import { btn, upload } from './annotate.helpers.js'

const sizes = [
  ['1280x800', { viewport: { width: 1280, height: 800 } }],
  ['1024x1366-touch', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: false }],
  ['390x844', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
]
const frame = (id, x, name) => ({ id, type: 'frame', name, x, y: 0, w: 400, h: 800, fill: '#ffffff' })
const note = (id, n, text) => ({ id, code: 'ANN-00' + n, screen: 'home', region: [0.1, 0.12 * n, 0.5, 0.15], action: n === 2 ? 'Preserve' : 'Change', text, strict: false, priority: 'normal', status: 'open', affects: [], protects: [], protectedProperties: [], ink: [], created: 1, updated: 1 })
const sketch = {
  id: 'audit',
  name: 'Audit',
  updated: 1,
  items: [
    frame('home', 0, 'Home'),
    { id: 'hero', type: 'rect', x: 40, y: 80, w: 320, h: 140, fill: '#8c42fa', radius: 12 },
    { id: 'cap', type: 'text', text: 'Faint caption that is quite long to wrap around', x: 40, y: 300, w: 300, h: 24, fill: '#bbbbbb', fontSize: 16 },
    { id: 'c1', type: 'rect', x: 40, y: 400, w: 150, h: 100, fill: '#eeeeee', radius: 12 },
    { id: 'c2', type: 'rect', x: 210, y: 400, w: 150, h: 100, fill: '#eeeeee', radius: 12 },
    frame('detail', 500, 'Detail'),
  ],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001' }, detail: { code: 'SCR-002' } },
    annotations: [note('a1', 1, 'Make the hero taller and put a much longer sentence here to test wrapping'), note('a2', 2, 'Keep the caption'), note('a3', 3, 'Another')],
    rules: {
      u1: { id: 'u1', code: 'RUL-001', scope: { level: 'project', target: '' }, category: 'colors', key: 'text.body', value: '#cccccc', status: 'approved', version: 1, created: 1, updated: 1 },
      u2: { id: 'u2', code: 'RUL-002', scope: { level: 'project', target: '' }, category: 'colors', key: 'background.page', value: '#ffffff', status: 'approved', version: 1, created: 1, updated: 1 },
    },
  },
}
for (const [name, opts] of sizes)
  test.describe(name, () => {
    test.use(opts)
    test('suggestions panel and review mode fit the screen', async ({ page: p }) => {
      p.on('pageerror', (err) => {
        throw err
      })
      await p.goto('/')
      await expect(btn(p, 'Preview')).toBeVisible()
      await upload(p, sketch)
      await btn(p, 'Sketch menu').click()
      await p.locator('.panel').getByRole('button', { name: 'Suggestions' }).click()
      const panel = p.getByRole('region', { name: 'Suggestions' })
      await expect(panel.locator('.suggest-via')).toBeVisible()
      await expect(panel.locator('.suggest-card').first()).toBeVisible()
      await p.screenshot({ path: `test-results/m12-audit/${name}-suggestions.png` })
      const small = await p.evaluate(() => {
        const w = innerWidth
        return [...document.querySelectorAll('.suggest-panel button, .suggest-panel input')]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.right > w + 1 || r.left < -1))
          .length
      })
      expect(small, 'controls clipped by the viewport').toBe(0)
      if (opts.hasTouch) {
        const tiny = await p.evaluate(() =>
          [...document.querySelectorAll('.suggest-panel button')].map((e) => e.getBoundingClientRect().height).filter((h) => h > 0 && h < 36).length,
        )
        expect(tiny, 'touch targets under 36px').toBe(0)
      }
      await btn(p, 'Close panel').click()
      await btn(p, 'Sketch menu').click()
      await p.locator('.panel').getByRole('button', { name: 'Present for review' }).click()
      const review = p.getByRole('dialog', { name: 'Review' })
      await expect(review).toBeVisible()
      await p.getByLabel('Your name').fill('Dana Client')
      await review.locator('.review-card-head').first().click()
      await review.getByLabel('Comment on ANN-001').fill('Looks right to me, just a touch taller please.')
      await review.getByRole('button', { name: 'Request changes' }).click()
      await p.screenshot({ path: `test-results/m12-audit/${name}-review.png` })
      const sideways = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || document.querySelector('.review-mode').scrollWidth > innerWidth + 1)
      expect(sideways, 'review mode scrolls sideways').toBe(false)
      const stage = await review.locator('.review-stage svg').boundingBox()
      expect(stage.width).toBeGreaterThan(120)
      expect(stage.height).toBeGreaterThan(120)
      if (opts.hasTouch) {
        const tiny = await p.evaluate(() =>
          [...document.querySelectorAll('.review-mode button')].filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 36 }).map((e) => e.className + ':' + (e.getAttribute('aria-label') || e.textContent)),
        )
        expect(tiny, 'touch targets under 36px').toEqual([])
      }
      await p.getByRole('button', { name: 'Approval history' }).click()
      await p.screenshot({ path: `test-results/m12-audit/${name}-history.png` })
    })
  })
