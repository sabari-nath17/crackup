import { defineConfig } from '@playwright/test'
// Another worktree may hold the default port. reuseExistingServer would then
// test that app, so pick a free port with PORT=5206 (M11 assigned port).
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
  use: { baseURL: url, viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
