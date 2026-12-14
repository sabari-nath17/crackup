import { test, expect } from '@playwright/test'

// Local fixtures run against the central PORT server. STRESS_URL targets another origin.
const target = process.env.STRESS_URL ? { baseURL: process.env.STRESS_URL } : {}
test.use({ ...target, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
const button = (p, name) => p.getByRole('button', { name, exact: true })
const panel = (p) => p.locator('aside.layers')
const rows = (p) => panel(p).locator('.layer-list [data-index]')
const search = (p) => p.getByRole('searchbox', { name: 'Search layers' })
const open = (p) => button(p, 'Layers').tap()

test('Layers and iPad pairing are visible without scrolling in both modes', async ({ page: p }) => {
  test.setTimeout(65000)
  await p.goto('/')
  await button(p, 'Sketch menu').tap()
  await p
    .getByLabel('Title', { exact: true })
    .fill('International checkout and account recovery — final review')
  await button(p, 'Close panel').tap()
  for (const [width, height] of [
    [320, 540],
    [360, 740],
    [390, 844],
    [568, 320],
    [761, 820],
    [820, 1180],
    [1024, 768],
    [1110, 840],
    [1280, 800],
    [2560, 1280],
  ]) {
    await p.setViewportSize({ width, height })
    const blocked = await p.locator('.bar button').evaluateAll((nodes) =>
      nodes
        .filter((el) => {
          const r = el.getBoundingClientRect()
          if (!r.width) return false
          return (
            r.left < 0 ||
            r.right > innerWidth + 0.5 ||
            r.width < 24 ||
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        })
        .map((el) => el.outerHTML.slice(0, 136)),
    )
    expect(blocked, String(width)).toEqual([])
    await expect(button(p, 'Layers').locator('svg')).toBeVisible()
    await expect(button(p, 'Pair iPad').getByText('Pair iPad')).toBeInViewport({
      ratio: 1,
    })
    await open(p)
    await expect(rows(p).first()).toBeInViewport()
    await button(p, 'Pair iPad').tap()
    await expect(button(p, 'Create pairing code')).toBeInViewport({
      ratio: 0.98,
    })
    await button(p, 'Close panel').tap()
  }
  await p.getByRole('radio', { name: 'Prototype' }).tap()
  await open(p)
  await expect(rows(p).first()).toBeInViewport()
})

test('Search, hide, restore and reopen at the selected layer', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/')
  await open(p)
  await search(p).fill('nothing matches this')
  await expect(p.getByText('No matching layers')).toBeVisible()
  await button(p, 'Clear search').tap()
  await search(p).fill('Explore')
  const onBoard = p.locator('.board [data-id] tspan').filter({ hasText: /^Explore$/ })
  await expect(onBoard).toHaveCount(1)
  const entry = panel(p)
    .locator('.layer-entry')
    .filter({ has: p.locator('.lucide-type') })
    .first()
  await entry.locator('.layer-visibility').tap()
  await expect(onBoard).toHaveCount(0)
  await entry.locator('.layer-visibility').tap()
  await expect(onBoard).toHaveCount(1)
  await entry.locator('.row').tap()
  await expect(p.locator('.style .layer-caption')).toHaveText('Explore')
  await open(p)
  await expect(panel(p).locator('.row[aria-pressed=true]')).toBeInViewport()
  await button(p, 'Close panel').tap()
  await button(p, 'Projects').tap()
  await button(p, 'New sketch').tap()
  await open(p)
  await expect(p.getByText('No layers yet')).toBeVisible()
})

test('Layer fixture handles long names, missing labels and the project import limit', async ({ page: p }) => {
  test.skip(!!process.env.STRESS_URL, 'Development-only fixture')
  await p.setViewportSize({ width: 320, height: 660 })
  await p.goto('/?layers-test=worst')
  await expect(rows(p)).toHaveCount(11)
  await expect(rows(p).nth(1)).toHaveText('Untitled text')
  const name = await rows(p).first().getAttribute('title')
  expect(name).toContain('@northwind-industries-holdings.example.com')
  await rows(p).first().tap()
  await expect(p.locator('.layer-caption')).toHaveText(name)
  await button(p, 'Empty').tap()
  await expect(p.getByText('No layers yet')).toBeVisible()
  await button(p, 'One').tap()
  await expect(rows(p)).toHaveCount(1)
  await button(p, '20,000 rows').tap()
  await p.reload()
  await expect(rows(p).first()).toHaveText('Cell 1')
  await rows(p).first().press('End')
  await expect(panel(p).locator('[data-index="19999"]')).toBeFocused()
  await expect(rows(p).last()).toBeInViewport()
  expect(await rows(p).count()).toBeLessThan(25)
  await search(p).fill('Cell 18263')
  await expect(rows(p)).toHaveCount(1)
  await expect(rows(p)).toHaveText('Cell 18263')
})

test('tab and touch icons load as raster files', async ({ page: p }) => {
  await p.goto('/')
  const sizes = await p.evaluate(async () => {
    const manifest = await (await fetch('/app.webmanifest')).json()
    const images = [
      ...Array.from(
        document.querySelectorAll('link[rel="apple-touch-icon"], link[rel="icon"][type="image/png"]'),
        (el) => el.href,
      ),
      ...manifest.icons.filter((i) => i.type === 'image/png').map((i) => i.src),
    ]
    return Promise.all(
      images.map(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth
      }),
    )
  })
  expect(sizes).toEqual([32, 180, 192, 512])
  expect((await p.request.get('/favicon.ico')).ok()).toBeTruthy()
})

test('Pair iPad from Projects and direct link open the host without sharing automatically', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('/pair')
  await expect(button(p, 'Create pairing code')).toBeInViewport()
  await expect(p.getByLabel('Pairing link')).toHaveCount(0)
  await button(p, 'Projects').tap()
  for (const width of [320, 390, 768, 820, 1280]) {
    await p.setViewportSize({ width, height: 800 })
    await expect(button(p, 'Pair iPad')).toBeInViewport({ ratio: 1 })
    expect(await p.locator('.projects main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  }
  await button(p, 'Pair iPad').tap()
  await expect(p.getByText('Open or create a sketch to pair your iPad.')).toBeVisible()
  await button(p, 'New sketch').tap()
  await expect(button(p, 'Create pairing code')).toBeInViewport()
  await button(p, 'Create pairing code').tap()
  await expect(p.locator('.pair-qr')).toBeVisible({ timeout: 25000 })
  await button(p, 'Cancel pairing').tap()
  await button(p, 'Projects').tap()
  await button(p, 'New sketch').tap()
  await expect(button(p, 'Create pairing code')).toHaveCount(0)
})
