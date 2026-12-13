import { test, expect } from '@playwright/test'

test('a large project browser keeps thumbnail scenes near the viewport', async ({ page }) => {
  // Seed before mounting the app so the initial sample autosave cannot
  // replace the fixture on pagehide while the database is being populated.
  await page.goto('/tests/mount.js')
  const count = 300
  await page.evaluate(async (count) => {
    const { saveProjects } = await import('/src/io.js')
    const { trails } = await import('/src/seed.js')
    const now = Date.now()
    await saveProjects(
      Array.from({ length: count }, (_, i) => ({
        ...trails(),
        name: 'Sketch ' + (i + 1),
        updated: now - i * 86400000,
      })),
    )
  }, count)
  await page.goto('/')
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const cards = page.locator('.pr-open')
  const previews = cards.locator('.pr-preview > svg')
  const first = cards.first().locator('.pr-preview > svg')
  const last = cards.last().locator('.pr-preview > svg')
  await expect(cards).toHaveCount(count)
  await expect(first).toBeVisible()
  await expect(last).toHaveCount(0)
  await expect.poll(() => previews.count()).toBeLessThan(25)
  const height = () => page.locator('.pr-scroll').evaluate((node) => node.scrollHeight)
  const before = await height()
  await cards.last().scrollIntoViewIfNeeded()
  await expect(last).toBeVisible()
  await expect(first).toHaveCount(0)
  expect(await height()).toEqual(before)
  await page.getByRole('button', { name: 'List view' }).click()
  await cards.first().scrollIntoViewIfNeeded()
  await expect(first).toBeVisible()
  await expect(last).toHaveCount(0)
  await expect.poll(() => previews.count()).toBeLessThan(25)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Grid view' }).click()
  await page.getByRole('searchbox').fill('Sketch 100')
  await expect(cards).toHaveCount(1)
  await expect(previews).toBeVisible()
  expect(await page.locator('.pr-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await cards.first().click()
  await expect(page.getByRole('button', { name: 'Sketch menu' })).toContainText('Sketch 100')
})
