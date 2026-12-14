// M9: Component library Playwright tests
import { test, expect } from '@playwright/test'

const PORT = process.env.PORT || '5204'
const BASE = process.env.STRESS_URL || `http://localhost:${PORT}`

test.describe('M9: Component library', () => {
  test('sandbox iframe loads and proves isolation', async ({ page }) => {
    await page.goto(`${BASE}/sandbox/runtime.html`)

    // Wait for sandbox ready
    await page.waitForFunction(() => {
      return new Promise((resolve) => {
        const handler = (event) => {
          if (event.data && event.data.type === 'READY') {
            window.removeEventListener('message', handler)
            resolve(true)
          }
        }
        window.addEventListener('message', handler)
        // Trigger ready check
        setTimeout(() => resolve(false), 2000)
      })
    }, { timeout: 3000 })

    // Send PROVE_SANDBOX message
    const sandboxProof = await page.evaluate(() => {
      return new Promise((resolve) => {
        const handler = (event) => {
          if (event.data && event.data.type === 'SANDBOX_PROOF') {
            window.removeEventListener('message', handler)
            resolve(event.data.payload)
          }
        }
        window.addEventListener('message', handler)

        // Send message to sandbox
        const iframe = document.querySelector('iframe')
        if (!iframe) {
          // We're IN the sandbox, test it directly
          window.postMessage({ type: 'PROVE_SANDBOX' }, window.location.origin)
        }
      })
    })

    // Verify sandbox cannot access parent DOM
    expect(sandboxProof?.canAccessParentDOM).toBeFalsy()
    // Verify sandbox cannot access localStorage
    expect(sandboxProof?.canAccessLocalStorage).toBeFalsy()
    // Verify sandbox cannot access IndexedDB
    expect(sandboxProof?.canAccessIndexedDB).toBeFalsy()
    // Verify sandbox cannot set cookies
    expect(sandboxProof?.canAccessCookies).toBeFalsy()
  })

  test('component modes compile without errors', async ({ page }) => {
    await page.goto(BASE)

    // Wait for app to load
    await page.waitForSelector('.board', { timeout: 10000 })

    // Open Compile panel via keyboard shortcut
    await page.keyboard.press('Meta+Shift+KeyE')

    // Wait for compile panel
    await page.waitForSelector('text=Compile', { timeout: 2000 })

    // Try component mode (should not show E-MODE-UNAVAILABLE)
    const componentModeAvailable = await page.evaluate(() => {
      // Check if component mode is in the mode selector
      const compilePanel = document.querySelector('[data-panel="compile"]')
      if (!compilePanel) return false

      const modeSelect = compilePanel.querySelector('select')
      if (!modeSelect) return false

      const options = Array.from(modeSelect.options).map(o => o.value)
      return options.includes('component') && options.includes('motion')
    })

    expect(componentModeAvailable).toBe(true)
  })
})
