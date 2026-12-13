import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const ctx = await browser.newContext()
    const p = await ctx.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(process.env.STRESS_URL || 'http://localhost:4173/')
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      timeout: process.env.STRESS_URL ? 90000 : 12500,
    })
    await p.getByRole('button', { name: 'Text', exact: true }).click()
    await p.mouse.click(90, 230)
    await p.locator('textarea').fill('Offline sketch')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(280)
    await ctx.setOffline(true)
    await p.reload()
    await p.locator('.board').getByText('Offline sketch').waitFor({ timeout: 6000 })
    await p.getByRole('button', { name: 'Open Library' }).click()
    await p.getByRole('button', { name: 'Symbols', exact: true }).click()
    await p.locator('.symbols button').first().waitFor({ timeout: 4500 })
    await p.keyboard.press('/')
    const search = p.getByPlaceholder('Search elements')
    await search.fill('wallet whop')
    await search.press('Enter')
    await p.locator('.board').getByText('MIRA PATEL').waitFor({ timeout: 5000 })
    assert.deepEqual(errors, [])
    console.log(engine.name(), 'offline project, symbols and console checks passed')
  } finally {
    await browser.close()
  }
}
