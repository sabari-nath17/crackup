import { defineConfig } from '@playwright/test'
// Set PORT to run beside another checkout's dev server.
const port = process.env.PORT || 5173
const url = 'http://localhost:' + port
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js/,
  webServer: {
    command: 'npm run dev -- --strictPort --port ' + port,
    url,
    reuseExistingServer: true,
  },
  use: { baseURL: url, viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
