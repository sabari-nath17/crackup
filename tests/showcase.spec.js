// A judge's cold visit: a fresh profile lands on the Visual direction demo with
// the feature tour open, and every "Show me" works live, with no console errors.
// Run it against `npm run preview` too (STRESS_URL), which serves the
// production headers from netlify.toml.
import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import { unzipSync } from 'fflate'

test.use({ storageState: { cookies: [], origins: [] } })
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const panel = (p, name) => p.getByRole('complementary', { name, exact: true })

function watch(p) {
  const errors = []
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.on('pageerror', (e) => errors.push(String(e)))
  return errors
}
async function show(p, name) {
  if (!(await p.locator('section.tour').isVisible())) await btn(p, 'All features').click()
  await btn(p, 'Show me: ' + name).click()
}
// The colour at a normalized point of a PNG, read in the page.
const pixel = (p, bytes, x, y) =>
  p.evaluate(
    async ({ b64, x, y }) => {
      // An image element, not fetch: the production policy allows data: images but no data: fetches.
      const el = new Image()
      el.src = 'data:image/png;base64,' + b64
      await el.decode()
      const img = await createImageBitmap(el)
      const c = new OffscreenCanvas(img.width, img.height)
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      return [...g.getImageData(Math.floor(x * img.width), Math.floor(y * img.height), 1, 1).data]
    },
    { b64: Buffer.from(bytes).toString('base64'), x, y },
  )

test('a cold visit opens the demo and the tour, and every Show me works', async ({ page: p }) => {
  test.setTimeout(120_000)
  const errors = watch(p)
  await p.goto('/')
  const tour = p.getByRole('dialog', { name: 'Feature tour' })
  await expect(tour).toBeVisible()
  await expect(btn(p, 'Sketch menu')).toContainText('Visual direction demo')
  // Opening the demo is not an edit.
  await expect(btn(p, 'Undo')).toBeDisabled()
  await expect(tour.locator('li')).toHaveCount(15)

  await show(p, 'Annotate a screen')
  await expect(panel(p, 'Annotation')).toContainText('ANN-001')
  await expect(p.getByRole('region', { name: 'Feature tour' })).toContainText('1/15')

  await show(p, 'Protected regions')
  await expect(panel(p, 'Annotation')).toContainText('ANN-004')
  await expect(panel(p, 'Annotation').getByLabel('Action')).toHaveValue('Preserve')

  await show(p, 'References and traits')
  await expect(panel(p, 'Style')).toContainText('REF-001')
  await expect(panel(p, 'Style')).toContainText('1 conflict')
  await expect(panel(p, 'Style')).toContainText('Adopt spacing, typography, colors and radius from REF-001')

  await show(p, 'Design memory and tokens')
  await expect(panel(p, 'Design memory')).toContainText('color.primary')

  await show(p, 'Focus Mode')
  await expect(btn(p, 'Exit focus')).toBeVisible()
  await expect(btn(p, 'Sketch menu')).toBeHidden()

  // Next runs the next step directly, and leaves Focus first.
  await btn(p, 'Next: Compile').click()
  await expect(btn(p, 'Exit focus')).toBeHidden()
  await expect(panel(p, 'Compile')).toContainText('Ready to hand over')
  await expect(panel(p, 'Compile').locator('select').first()).toHaveValue('project')

  await show(p, 'Handover ZIP')
  const zipButton = panel(p, 'Compile').getByRole('button', { name: 'Download ZIP' })
  await expect(zipButton).toBeEnabled()
  await expect(zipButton).toBeInViewport()
  const [download] = await Promise.all([p.waitForEvent('download'), zipButton.click()])
  const files = unzipSync(new Uint8Array(await fs.readFile(await download.path())))
  for (const f of ['intent.json', 'instructions.md', 'acceptance-criteria.md', 'screens/SCR-001-original.png', 'screens/SCR-001-annotated.png', 'components/CMP-001.spec.json'])
    expect(Object.keys(files)).toContain(f)
  // RED-001 covers the fake people: x 404..960, y 438..724 of the 1280 × 800 screen.
  for (const f of ['screens/SCR-001-original.png', 'screens/SCR-001-annotated.png']) {
    const [r, g, b] = await pixel(p, files[f], 520 / 1280, 470 / 800)
    expect(r + g + b, f + ' is masked').toBe(0)
  }
  const outside = await pixel(p, files['screens/SCR-001-original.png'], 1100 / 1280, 760 / 800)
  expect(outside[0] + outside[1] + outside[2]).toBeGreaterThan(600)
  const intent = JSON.parse(new TextDecoder().decode(files['intent.json']))
  expect(intent.issues.map((i) => i.code).sort()).toEqual(['W-LINK-CONFLICT', 'W-OPEN-QUESTION'])

  await show(p, 'Redaction')
  await expect(panel(p, 'Redactions')).toContainText('RED-001')

  await show(p, 'Implementation review')
  const review = panel(p, 'Implementation Review')
  await expect(review.getByRole('combobox').first()).toHaveValue('demo-billing')
  await expect(review).toContainText('REV-001')
  await expect(review).toContainText('1 of 4 approved')

  await show(p, 'Components, states and motion')
  const host = panel(p, 'Components').locator('.sandbox-host')
  await expect(host).toHaveAttribute('data-sandbox', 'isolated', { timeout: 15_000 })
  await expect(p.frameLocator('.sandbox-host iframe').getByText('$24')).toBeVisible()

  await show(p, 'Suggestions')
  // The analyzers read the screenshots under the production policy too.
  await expect(panel(p, 'Suggestions')).toContainText(/Ran in a worker|Ran here/, { timeout: 15_000 })
  await expect(panel(p, 'Suggestions').getByRole('button', { name: /^Accept/ }).first()).toBeVisible()

  await show(p, 'Present for review')
  const guest = p.getByRole('dialog', { name: 'Review' })
  await expect(guest).toBeVisible()
  await expect(guest).toContainText('Sample client')
  await expect(p.locator('.tour-bar')).toBeHidden()
  await guest.getByRole('button', { name: 'Exit review' }).click()
  await expect(p.locator('.tour-bar')).toBeVisible()

  await show(p, 'Pair iPad')
  await expect(panel(p, 'iPad drawing pad')).toBeVisible()

  await show(p, 'Agent skill and MCP')
  await expect(tour.getByRole('link', { name: /mcp\// })).toHaveAttribute('href', /\/tree\/main\/mcp$/)
  await expect(tour.getByRole('link', { name: /agent-skill\// })).toBeVisible()
  await expect(tour).toContainText('node cli.mjs demo.crackup')
  await show(p, 'Browser extension')
  const zip = tour.getByRole('link', { name: /crackup-extension\.zip/ })
  await expect(zip).toHaveAttribute('href', '/crackup-extension.zip')
  const ext = await p.request.get('/crackup-extension.zip')
  expect(ext.ok()).toBe(true)
  expect(Object.keys(unzipSync(new Uint8Array(await ext.body())))).toContain('crackup-extension/manifest.json')

  // Esc closes the tour, focus returns to the Tour button, which reopens it.
  await tour.getByRole('button', { name: 'Show me: Pair iPad' }).focus()
  await p.keyboard.press('Escape')
  await expect(tour).toBeHidden()
  await expect(btn(p, 'Feature tour')).toBeFocused()
  await btn(p, 'Feature tour').click()
  await expect(tour).toBeVisible()
  // Nothing in the tour edited the demo except what a judge did: undo stays empty.
  await expect(btn(p, 'Undo')).toBeDisabled()
  expect(errors).toEqual([])
})

test('the library is kept: reload, Trail Finder and New example sketch', async ({ page: p }) => {
  const errors = watch(p)
  await p.goto('/')
  await expect(p.getByRole('dialog', { name: 'Feature tour' })).toBeVisible()
  await btn(p, 'Close tour').first().click()
  await p.waitForTimeout(400)
  await p.reload()
  // A returning visitor keeps their library, and the tour stays closed.
  await expect(btn(p, 'Sketch menu')).toContainText('Visual direction demo')
  await expect(p.getByRole('dialog', { name: 'Feature tour' })).toBeHidden()
  await btn(p, 'Projects').click()
  await expect(p.getByText('Trail Finder', { exact: true })).toBeVisible()
  await btn(p, 'New example sketch').click()
  const menu = p.getByRole('dialog', { name: 'New example sketch' })
  await expect(menu.getByRole('button', { name: /Trail Finder/ })).toBeVisible()
  await menu.getByRole('button', { name: /Visual direction demo/ }).click()
  await expect(btn(p, 'Sketch menu')).toContainText('Visual direction demo 2')
  await expect(btn(p, 'Undo')).toBeDisabled()
  // The Tour button on Projects opens the demo with the tour.
  await btn(p, 'Projects').click()
  await btn(p, 'Feature tour').click()
  await expect(p.getByRole('dialog', { name: 'Feature tour' })).toBeVisible()
  expect(errors).toEqual([])
})

test('an existing library from before the demo is not changed', async ({ page: p }) => {
  // The first load is an older visitor's: a library of Trail Finder alone.
  await p.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('first-run', '"classic"')
  })
  await p.goto('/')
  await expect(btn(p, 'Sketch menu')).toContainText('Trail Finder')
  await p.evaluate(() => localStorage.removeItem('first-run'))
  await p.waitForTimeout(400)
  await p.reload()
  // Still only Trail Finder: the demo is added only when the tour asks for it.
  await expect(btn(p, 'Sketch menu')).toContainText('Trail Finder')
  await expect(p.getByRole('dialog', { name: 'Feature tour' })).toBeHidden()
  await btn(p, 'Feature tour').click()
  await btn(p, 'Show me: Design memory and tokens').click()
  await expect(btn(p, 'Sketch menu')).toContainText('Visual direction demo')
  await expect(panel(p, 'Design memory')).toContainText('color.primary')
  await btn(p, 'Projects').click()
  await expect(p.getByText('Trail Finder', { exact: true })).toBeVisible()
})

for (const [name, size, touch] of [
  ['desktop', { width: 1280, height: 800 }, false],
  ['ipad', { width: 1024, height: 1366 }, true],
  ['phone', { width: 390, height: 844 }, true],
]) {
  test.describe(name, () => {
    test.use({ viewport: size, hasTouch: touch })
    test('screenshots of the demo and the tour at ' + name, async ({ page: p }, info) => {
      const errors = watch(p)
      await p.goto('/')
      const tour = p.getByRole('dialog', { name: 'Feature tour' })
      await expect(tour).toBeVisible()
      // The tour fits the viewport and scrolls inside itself.
      const box = await tour.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(size.width)
      expect(box.y + box.height).toBeLessThanOrEqual(size.height)
      await expect(btn(p, 'Feature tour')).toBeVisible()
      const dir = 'test-results/showcase/' + info.project.name.toLowerCase() + '-'
      await p.waitForTimeout(500)
      await p.screenshot({ path: dir + name + '-tour.png' })
      await btn(p, 'Show me: Annotate a screen').click()
      await expect(p.locator('.tour-bar')).toBeInViewport()
      await p.waitForTimeout(500)
      await p.screenshot({ path: dir + name + '-annotate.png' })
      await btn(p, 'Next: Protected regions').click()
      await btn(p, 'Close tour').click()
      await btn(p, 'Close panel').click()
      await p.waitForTimeout(400)
      await p.screenshot({ path: dir + name + '-demo.png' })
      expect(errors).toEqual([])
    })
  })
}
