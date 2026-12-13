import { expect, test } from '@playwright/test'
import { kits } from '../src/kits.js'

const button = (p, name) => p.getByRole('button', { name, exact: true })

test('scroll the full library without mounting offscreen cards and reset after filtering', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Open Library').click()
  const results = page.locator('.picker-results')
  for (const [tab, selector, total, max] of [
    ['Frames', '.card', 97, 24],
    ['Elements', '.card', 327 + kits.length, 24],
    ['Symbols', '.symbols button', 5579, 110],
  ]) {
    await button(page, tab).click()
    const cards = page.locator('.library ' + selector)
    await expect(cards.first()).toBeVisible()
    await results.evaluate((node) => {
      node.scrollTop = node.scrollHeight
    })
    await expect(cards.last()).toHaveAttribute('data-index', String(total - 1))
    expect(await cards.count()).toBeLessThan(max)
    await expect(page.getByPlaceholder('Search ' + tab.toLowerCase())).toBeInViewport()
    await expect(cards.last()).toBeInViewport()
  }
  await page.getByLabel('Symbol set').selectOption('thin')
  await expect(results).toHaveJSProperty('scrollTop', 0)
  await expect(page.locator('.symbols button').first()).toHaveAttribute('data-index', '0')
  await page.locator('.symbols button').first().press('End')
  await expect(page.locator('.symbols button').last()).toBeFocused()
  await page.getByPlaceholder('Search symbols').fill('heart')
  await expect(page.locator('.symbols button').first()).toHaveAttribute('title', 'heart')
  await expect(results).toHaveJSProperty('scrollTop', 0)
  await page.locator('.symbols button').first().click()
  await expect(page.locator('.selection')).toBeVisible()
})

test('landscape phone shows usable previews and can add a custom frame', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/')
  await button(page, 'Open Library').click()
  await expect(page.locator('.card').first()).toBeInViewport({ ratio: 0.9 })
  await button(page, 'Elements').click()
  await expect(page.locator('.card').first()).toBeInViewport({ ratio: 0.9 })
  await button(page, 'Frames').click()
  await page.locator('summary').click()
  await page.getByLabel('Width', { exact: true }).fill('440')
  await button(page, 'Add frame').click()
  await expect(page.locator('.board [data-id][cursor]')).toHaveCount(4)
})
