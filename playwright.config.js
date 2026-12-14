import { defineConfig } from '@playwright/test'
// Set PORT to run beside another checkout's dev server. Every spec inherits
// this baseURL. STRESS_URL points the suite at a deployment instead.
const port = process.env.PORT || 5173
const local = 'http://localhost:' + port
const url = process.env.STRESS_URL || local
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js/,
  // Playwright empties its output folder on each run. Keep it to a subfolder
  // so measurements and screenshots written to test-results/ survive.
  outputDir: 'test-results/playwright',
  webServer: {
    command: 'npm run dev -- --strictPort --port ' + port,
    url: local,
    reuseExistingServer: true,
  },
  use: { baseURL: url, viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
