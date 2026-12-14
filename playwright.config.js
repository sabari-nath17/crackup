import { defineConfig } from '@playwright/test'
// Another worktree may hold the default port. reuseExistingServer would then
// test that app, so pick a free port with PORT=<port>.
// STRESS_URL points the suite at a deployment instead.
const port = Number(process.env.PORT) || 5173
const local = 'http://localhost:' + port
const url = process.env.STRESS_URL || local
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js/,
  // Playwright empties its output directory on every run. Keep it to one
  // subdirectory so review and audit reports next to it survive.
  outputDir: 'test-results/playwright',
  webServer: {
    command: 'npm run dev -- --port ' + port + ' --strictPort',
    url: local,
    reuseExistingServer: true,
  },
  // A fresh profile starts on Trail Finder without the feature tour ('classic'),
  // as every spec expects. tests/showcase.spec.js clears this to test a cold visit.
  use: {
    baseURL: url,
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    storageState: { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [{ name: 'first-run', value: '"classic"' }] }] },
  },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
