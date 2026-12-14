// M11 UI audit screenshots at required resolutions
import { test } from '@playwright/test'

test.use(process.env.STRESS_URL ? { baseURL: process.env.STRESS_URL } : {})

test('UI audit: desktop 1280×800', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.board', { timeout: 10000 })
  await page.screenshot({ path: 'test-results/m11-audit/desktop-1280x800.png', fullPage: false })
})

test('UI audit: tablet 1024×1366 (portrait)', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1366 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.board', { timeout: 10000 })
  await page.screenshot({ path: 'test-results/m11-audit/tablet-1024x1366.png', fullPage: false })
})

test('UI audit: mobile 390×844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForSelector('.board', { timeout: 10000 })
  await page.screenshot({ path: 'test-results/m11-audit/mobile-390x844.png', fullPage: false })
})
