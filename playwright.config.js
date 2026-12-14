import { defineConfig } from '@playwright/test'
// Worktrees share a machine. PW_PORT keeps a run on this checkout's own server.
const port = Number(process.env.PW_PORT || 5173)
const baseURL = `http://localhost:${port}`
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js/,
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: true,
  },
  use: { baseURL, viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'WebKit', use: { browserName: 'webkit' } },
  ],
})
