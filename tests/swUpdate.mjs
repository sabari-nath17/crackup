// One reload moves an installed copy to a new release. Serves OLD_DIST (an
// earlier `npm run build`) with its service worker, swaps in ./dist, reloads
// once and checks the page runs the new bundle on the editor and pad routes.
//   OLD_DIST=/path/to/old/dist node tests/swUpdate.mjs
import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const dirs = { old: process.env.OLD_DIST, next: path.resolve('dist') }
assert.ok(dirs.old && fs.existsSync(dirs.old), 'Set OLD_DIST to a previous build')
let root = dirs.old
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
}
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html')
  res.writeHead(200, {
    'content-type': types[path.extname(file)] || 'application/octet-stream',
    'cache-control': 'no-cache',
  })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(4181, r))
const bundle = (dir) =>
  fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/assets\/index-[^"]+\.js/)[0]
try {
  for (const engine of [chromium, webkit]) {
    for (const route of ['/', '/?pad']) {
      root = dirs.old
      const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
      const page = await browser.newPage()
      const loaded = () =>
        page.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .map((e) => new URL(e.name).pathname)
            .find((p) => /\/assets\/index-.*\.js$/.test(p)),
        )
      await page.goto('http://localhost:4181' + route)
      // Builds since 14a3eaa do not register the worker on the pad route, so
      // that route always loads from the network.
      const controlled = await page
        .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 })
        .then(
          () => true,
          () => false,
        )
      assert.ok(controlled || route !== '/', 'the editor route must be controlled by the old worker')
      assert.equal(await loaded(), '/' + bundle(dirs.old))
      root = dirs.next
      await page.reload()
      await page.waitForLoadState('load')
      const after = await loaded()
      assert.equal(after, '/' + bundle(dirs.next), engine.name() + ' ' + route + ' still runs ' + after)
      if (route === '/?pad') await page.getByLabel('Pairing link').waitFor({ timeout: 8000 })
      console.log(
        engine.name(),
        route,
        controlled ? 'controlled by the old worker,' : 'no worker,',
        'one reload:',
        bundle(dirs.old),
        '->',
        after.slice(1),
      )
      await browser.close()
    }
  }
} finally {
  server.close()
}
