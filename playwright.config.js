import { defineConfig } from '@playwright/test'
// Another worktree may hold the default port. reuseExistingServer would then
// test that app, so pick a free port with PORT=5192.
const port = Number(process.env.PORT) || 5173
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js/,
  webServer: {
    command: 'npm run dev -- --port ' + port + ' --strictPort',
    url: 'http://localhost:' + port,
    reuseExistingServer: true,
  },
  use: { baseURL: 'http://localhost:' + port, viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
