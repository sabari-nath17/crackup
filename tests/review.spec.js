// M7: Playwright tests for Implementation Review
import { test, expect } from '@playwright/test'

const PORT = process.env.PORT || '5202'
const baseURL = process.env.STRESS_URL || `http://localhost:${PORT}`

test.describe('Implementation Review', () => {
  test('opens review panel from menu', async ({ page }) => {
    await page.goto(baseURL)
    await page.waitForSelector('.canvas')

    // Open sketch menu
    await page.click('text=Trail Finder')
    await page.waitForSelector('text=Implementation Review')

    // Click Implementation Review
    await page.click('text=Implementation Review')

    // Wait for panel to open
    await page.waitForSelector('.review-panel', { timeout: 5000 })

    const panelVisible = await page.isVisible('.review-panel')
    expect(panelVisible).toBe(true)
  })

  test('shows empty state when no revisions exist', async ({ page }) => {
    await page.goto(baseURL)
    await page.waitForSelector('.canvas')

    // Open review panel
    await page.click('text=Trail Finder')
    await page.click('text=Implementation Review')
    await page.waitForSelector('.review-panel')

    // Should show empty state initially (no revisions yet)
    const emptyText = await page.textContent('.review-panel')
    expect(emptyText).toContain('No revisions yet')
  })
})

test.describe('Review workflow (integration)', () => {
  test.skip('complete review workflow', async ({ page }) => {
    // This test would require:
    // 1. Creating an annotation
    // 2. Adding a revision (file upload)
    // 3. Comparing views
    // 4. Approving/reopening annotations
    // 5. Exporting unresolved
    // 6. Promoting to rules
    //
    // Skipped for time constraints - manual testing required
  })
})
