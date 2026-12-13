import { test, expect } from '@playwright/test'
import { kits } from '../src/kits.js'
const button = (page, name) => page.getByRole('button', { name, exact: true })

test('Quick insert finds editable components by system, keyword and name, with safe source references', async ({
  page,
}) => {
  await page.goto('/')
  const layers = page.locator('.board [data-id]')
  await layers.first().waitFor()
  const count = await layers.count()
  const groups = [...new Set(kits.map((k) => k.category))]
  for (const group of groups) {
    await page.keyboard.press('/')
    const search = page.getByPlaceholder('Search elements')
    await expect(search).toBeFocused()
    const entry = kits.find((k) => k.category === group)
    await search.fill(group + ' ' + entry.name)
    await expect(page.locator('.library .card strong').first()).toHaveText(entry.name)
    await search.press('Enter')
    await expect(layers).toHaveCount(count + entry.items.length)
    await button(page, 'Style').click()
    await expect(page.locator('.kit-reference')).toHaveAttribute('href', entry.source)
    await button(page, 'Ungroup').click()
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+z')
    await expect(layers).toHaveCount(count)
  }
  await page.keyboard.press('Control+k')
  const input = page.getByPlaceholder('Search elements')
  await input.fill('wallet whop')
  await expect(page.locator('.library .card strong').first()).toHaveText('Virtual spending card')
  await input.press('ArrowDown')
  await expect(page.locator('.library .card').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.library')).toHaveCount(0)
})
test('A touch user can change design systems or search by viewport, generation and orientation', async ({
  browser,
}) => {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  await p.goto('/')
  await button(p, 'Open Library').tap()
  const input = p.getByPlaceholder('Search frames')
  await input.fill('iphone duo 951x669')
  await expect(p.locator('.card small')).toHaveText('951 × 669 pt')
  await p.getByRole('switch', { name: 'Rotate frames' }).tap()
  await expect(p.locator('.card small')).toHaveText('669 × 951 pt')
  await input.fill('M5 1210')
  await expect(p.locator('.card small')).toHaveText('1210 × 834 pt')
  await button(p, 'Elements').tap()
  for (const group of new Set(kits.map((k) => k.category))) {
    const filter = button(p, group)
    await filter.tap()
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(p.locator('.card small').first()).toHaveText(group)
    await expect(p.locator('.card').first()).toBeInViewport()
  }
  await p.locator('.card').first().tap()
  await expect(p.locator('.selection')).toBeVisible()
  await p.close()
})
