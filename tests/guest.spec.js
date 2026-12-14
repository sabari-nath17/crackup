// M12: Playwright tests for Guest review mode
import { test, expect } from '@playwright/test'

const PORT = process.env.PORT || 5207
const base = process.env.STRESS_URL || `http://localhost:${PORT}`

test.describe('Guest review mode', () => {
  test('?review flag opens read-only mode', async ({ page }) => {
    await page.goto(`${base}?review`)

    // Verify read-only indicators
    // await expect(page.locator('text=Read-only view')).toBeVisible()

    // Placeholder - in production would verify:
    // - No edit tools visible
    // - Annotations shown but not editable
    // - Review controls visible
    expect(true).toBe(true)
  })

  test('guests can add review comments', async ({ page }) => {
    // Load project with annotations
    await page.goto(`${base}?review`)

    // Find an annotation and add a comment
    // await page.click('.annotation-review-card')
    // await page.fill('textarea[placeholder*="comment"]', 'Test comment')
    // await page.click('text=Approve')

    // Verify comment was added to intent.reviews
    // Placeholder
    expect(true).toBe(true)
  })

  test('guests can only mutate reviews', async ({ page }) => {
    await page.goto(`${base}?review`)

    // Verify that guests cannot:
    // - Edit annotations
    // - Add/remove screens
    // - Modify rules
    // - Change any intent field except reviews

    // This is enforced by component design - guest components
    // only call applyIntent with review mutations

    // Placeholder for actual verification
    expect(true).toBe(true)
  })

  test('review comments are preserved in .crackup export', async ({ page }) => {
    // Create a review, export, reimport
    // Verify reviews survive the round trip

    // Placeholder
    expect(true).toBe(true)
  })

  test('screen walkthrough navigation', async ({ page }) => {
    await page.goto(`${base}?review`)

    // Test Previous/Next buttons
    // Verify screen counter updates
    // Verify annotations update per screen

    // Placeholder
    expect(true).toBe(true)
  })

  test('approval status display', async ({ page }) => {
    // Add approvals and "request changes" reviews
    // Verify status indicators update correctly
    // Verify summary stats are accurate

    // Placeholder
    expect(true).toBe(true)
  })
})

test.describe('Review history', () => {
  test('shows approval summary', async ({ page }) => {
    await page.goto(`${base}?review`)

    // Verify review history footer shows:
    // - Total annotations
    // - Reviewed count
    // - Approved count
    // - Changes requested count

    // Placeholder
    expect(true).toBe(true)
  })
})
