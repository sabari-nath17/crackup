// M10: the unpacked extension in Chromium, capturing a local fixture page into the
// app. Chromium only: branded Chrome ignores --load-extension, and WebKit has no
// extensions. Run with PORT=<n> so the app under test is this worktree's.
import { test, expect, chromium } from '@playwright/test'
import http from 'node:http'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { btn, download, upload } from './annotate.helpers.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const extension = path.join(root, 'extension')
const audit = path.join(root, 'test-results', 'm10-audit')
const APP = `http://localhost:${process.env.PORT || 5173}/`

const fixtureHtml = (tall = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Settings fixture</title>
<style>body{margin:0;font:16px system-ui;background:#fff;color:#111}header{padding:16px;background:#eef;display:flex;gap:12px}
main{padding:24px;max-width:640px}button{padding:10px 18px;border-radius:8px;background:#6366f1;color:#fff;border:0;font-size:16px}
input{display:block;margin:8px 0;padding:8px;width:280px}#pad{height:${tall ? 2400 : 0}px;background:linear-gradient(#fff,#fcd)}</style></head>
<body><header data-testid="top"><a href="/" id="home">Home</a><nav aria-label="Main"><a href="/x">Billing</a></nav></header>
<main><h1>Account settings</h1>
<form onsubmit="return false"><label>Name <input name="display" id="name" placeholder="Display name"></label>
<input type="password" id="pw" aria-label="Password"><input type="email" id="em" aria-label="Email address">
<textarea id="notes" aria-label="Notes"></textarea>
<button type="button" data-testid="save-button" aria-label="Save settings" style="background:#6366f1">Save changes</button></form>
<p id="javascript-note">url(javascript:alert(1)) stays text</p><div id="pad"></div></main></body></html>`

// Playwright's own Chromium supports extensions; branded Chrome does not. When the
// pinned build is not installed, use the newest one in the browser cache.
async function chromiumPath() {
  const pinned = chromium.executablePath()
  if (await fs.access(pinned).then(() => true, () => false)) return pinned
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright')
  const builds = (await fs.readdir(base).catch(() => [])).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => b.slice(9) - a.slice(9))
  for (const b of builds) {
    const find = pinned.split(/chromium-\d+/)[1]
    const candidate = path.join(base, b, find)
    if (await fs.access(candidate).then(() => true, () => false)) return candidate
  }
  return undefined
}

let unpacked, server, fixture, context, sw, extId, app, tabId

test.describe.configure({ mode: 'serial', timeout: 120000 })
test.skip(({ browserName }) => browserName !== 'chromium', 'The extension runs in Chromium only')

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(fixtureHtml(req.url.startsWith('/tall')))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  fixture = `http://127.0.0.1:${server.address().port}`
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'crackup-ext-'))
  // Chrome grants activeTab only on a toolbar click, which automation cannot make,
  // and captureVisibleTab refuses host permissions alone. The code under test is
  // the package as shipped; only this copy's manifest also holds <all_urls>.
  unpacked = path.join(dir, 'extension')
  await fs.cp(extension, unpacked, { recursive: true })
  const copy = JSON.parse(await fs.readFile(path.join(unpacked, 'manifest.json'), 'utf8'))
  copy.host_permissions.push('<all_urls>')
  await fs.writeFile(path.join(unpacked, 'manifest.json'), JSON.stringify(copy))
  context = await chromium.launchPersistentContext(dir, {
    headless: false,
    executablePath: await chromiumPath(),
    viewport: { width: 1280, height: 800 },
    args: ['--headless=new', `--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`],
  })
  // A fresh profile starts on Trail Finder without the feature tour, like every spec.
  await context.addInitScript(() => localStorage.getItem('first-run') || localStorage.setItem('first-run', '"classic"'))
  sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
  extId = new URL(sw.url()).host
  await fs.mkdir(audit, { recursive: true })
})
test.afterAll(async () => {
  await context?.close()
  server?.close()
})

async function openApp() {
  app = context.pages().find((p) => p.url().startsWith(APP)) || (await context.newPage())
  app.on('pageerror', (e) => {
    throw e
  })
  await app.goto(APP)
  await expect(btn(app, 'Preview')).toBeVisible()
  // The relay and the app pair on load: the worker learns this tab.
  await expect.poll(() => sw.evaluate(() => [...crackupTabs.values()].length)).toBeGreaterThan(0)
}
async function openFixture(url = fixture + '/app/settings?token=SECRET-QUERY#frag') {
  const page = await context.newPage()
  await page.goto(url)
  await page.fill('#pw', 'hunter2-PASSWORD')
  await page.fill('#em', 'ada@example.com')
  await page.fill('#notes', 'private diary entry')
  await page.fill('#name', 'Ada Lovelace')
  await page.bringToFront()
  tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: u })).find(Boolean).id, fixture + '/*')
  return page
}
// Modes that wait for the user: start them without waiting for the result.
const begin = (mode, options = {}) => void sw.evaluate(([tabId, mode, options]) => start({ tabId, mode, options }), [tabId, mode, options]).catch(() => {})
async function start(mode, options = {}) {
  const reviewed = context.waitForEvent('page', { predicate: (p) => p.url().includes('review.html'), timeout: 45000 })
  await sw.evaluate(([tabId, mode, options]) => start({ tabId, mode, options }), [tabId, mode, options])
  const review = await reviewed
  await review.waitForLoadState('domcontentloaded')
  await expect(review.locator('#body')).toBeVisible()
  return review
}
// Send from the review page. A known route makes the app ask what to do: answer it.
const send = async (review, answer = 'Add as a new screen') => {
  await review.getByRole('button', { name: 'Send to Crackup' }).click()
  const dialog = app.getByTestId('bridge-dialog')
  const sent = review.locator('#result[data-state=sent]')
  for (let i = 0; i < 60 && !(await sent.count()); i++) {
    if (await dialog.count()) await dialog.getByRole('button', { name: answer }).click()
    await review.waitForTimeout(250)
  }
  await expect(sent).toBeVisible({ timeout: 5000 })
}

test('the package loads with minimal permissions and one narrow content script', async () => {
  const m = JSON.parse(await fs.readFile(path.join(extension, 'manifest.json'), 'utf8'))
  expect(m.manifest_version).toBe(3)
  expect([...m.permissions].sort()).toEqual(['activeTab', 'scripting', 'storage'])
  expect(JSON.stringify(m)).not.toMatch(/<all_urls>|"tabs"|history|cookies|webRequest|debugger|"\*:\/\/\*/)
  expect(m.host_permissions).toEqual(['http://localhost/*', 'http://127.0.0.1/*'])
  expect(m.content_scripts).toHaveLength(1)
  expect(m.content_scripts[0].js).toEqual(['content/relay.js'])
  expect(m.content_scripts[0].matches.every((u) => /^https?:\/\/(localhost|127\.0\.0\.1|crackup-studio\.netlify\.app)\//.test(u))).toBe(true)
  expect(m.web_accessible_resources).toBeUndefined()
  expect(extId).toMatch(/^[a-p]{32}$/)
  const perms = await sw.evaluate(() => chrome.runtime.getManifest().permissions)
  expect(perms).toEqual(m.permissions)
  expect(await sw.evaluate(() => chrome.runtime.getManifest().host_permissions)).toEqual([...m.host_permissions, '<all_urls>'])
})

test('the popup shows the seven modes and always strips sensitive fields', async () => {
  const popup = await context.newPage()
  for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['touch', { width: 1024, height: 1366 }], ['phone', { width: 390, height: 844 }]]) {
    await popup.setViewportSize(size)
    await popup.goto(`chrome-extension://${extId}/popup/popup.html`)
    for (const mode of ['viewport', 'fullpage', 'element', 'region', 'delayed', 'responsive', 'sequential'])
      await expect(popup.locator(`[data-mode="${mode}"]`)).toBeVisible()
    await expect(popup.getByText('always removed')).toBeVisible()
    await expect(popup.locator('#stripSensitive')).toHaveCount(0)
    await popup.locator('[data-mode="responsive"]').click()
    await expect(popup.locator('#responsiveConfig')).toBeVisible()
    await popup.screenshot({ path: path.join(audit, `popup-${name}.png`) })
  }
  await popup.close()
})

test('a viewport capture is reviewed, sent, undoable and survives reload and a .crackup round trip', async () => {
  await openApp()
  const page = await openFixture()
  const review = await start('viewport')
  await expect(review.locator('figure img')).toBeVisible()
  await expect(review.locator('table')).toContainText('[data-testid="save-button"]')
  await expect(review.locator('dl')).toContainText('/app/settings')
  await expect(review.locator('.badge').first()).toBeVisible()
  const shown = await review.content()
  for (const secret of ['hunter2', 'ada@example.com', 'private diary', 'SECRET-QUERY', 'frag']) expect(shown).not.toContain(secret)
  for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['touch', { width: 1024, height: 1366 }], ['phone', { width: 390, height: 844 }]]) {
    await review.setViewportSize(size)
    await review.screenshot({ path: path.join(audit, `review-${name}.png`), fullPage: true })
  }
  await review.setViewportSize({ width: 1280, height: 800 })
  await send(review)
  await review.close()
  await page.close()

  await app.bringToFront()
  await expect(app.getByText(/Added 1 screen/)).toBeVisible()
  const saved = await download(app)
  const key = Object.keys(saved.intent.extensionCaptures)[0]
  const rec = saved.intent.extensionCaptures[key]
  expect(rec).toMatchObject({ source: 'extension', mode: 'viewport', route: '/app/settings', url: fixture + '/app/settings' })
  expect(saved.intent.screens[key]).toMatchObject({ route: '/app/settings', platform: 'web', viewport: '1280×800' })
  expect(saved.intent.screens[key].code).toMatch(/^SCR-\d{3}$/)
  const save = rec.elements.find((e) => e.testid === 'save-button')
  expect(save).toMatchObject({ sel: '[data-testid="save-button"]', tag: 'button', role: 'button', text: 'Save changes' })
  expect(save.styles.background).toMatch(/99, 102, 241/)
  expect(save.box.every((n) => n >= 0 && n <= 1)).toBe(true)
  expect(rec.elements.filter((e) => e.sensitive).length).toBeGreaterThanOrEqual(3)
  const flat = JSON.stringify(saved.intent)
  for (const secret of ['hunter2', 'ada@example.com', 'private diary', 'SECRET-QUERY', 'Ada Lovelace', 'javascript:']) expect(flat).not.toContain(secret)
  expect(saved.items.some((i) => i.type === 'frame' && String(i.id) === key)).toBe(true)

  // Undo removes the whole capture in one step, redo restores it.
  const frames = () => app.locator('.board g[data-id]').count()
  const before = await frames()
  await btn(app, 'Undo').click()
  await expect.poll(frames).toBeLessThan(before)
  await btn(app, 'Redo').click()
  await expect.poll(frames).toBe(before)

  // Reload keeps it, and the file round-trips with the context intact.
  await app.reload()
  await expect(btn(app, 'Preview')).toBeVisible()
  const reloaded = await download(app)
  expect(reloaded.intent.extensionCaptures[key].elements.length).toBe(rec.elements.length)
  await upload(app, reloaded)
  const again = await download(app)
  expect(again.intent.extensionCaptures[key]).toEqual(reloaded.intent.extensionCaptures[key])
  expect(again.intent.screens[key]).toEqual(reloaded.intent.screens[key])
  await app.screenshot({ path: path.join(audit, 'app-after-capture.png') })
})

test('a known route offers a new revision; choosing it stores an M7 revision, not a screen or a layer', async () => {
  await openApp()
  const page = await openFixture()
  const review = await start('viewport')
  await review.getByRole('button', { name: 'Send to Crackup' }).click()
  await app.bringToFront()
  const dialog = app.getByTestId('bridge-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('already has a screen')
  await app.screenshot({ path: path.join(audit, 'app-revision-dialog.png') })
  await dialog.getByRole('button', { name: 'Send as new revision for review' }).click()
  await expect(app.getByText(/new revision for SCR-/)).toBeVisible()
  await expect(review.locator('#result[data-state=sent]')).toBeVisible()
  const saved = await download(app)
  expect(saved.intent.revisions).toHaveLength(1)
  expect(saved.intent.revisions[0]).toMatchObject({ code: 'REV-001', screen: expect.any(String) })
  expect(saved.intent.revisions[0].image).toMatch(/^data:image\/(png|jpeg|webp);base64,/)
  expect(saved.intent.revisions[0].note).toContain('Route: /app/settings')
  expect(saved.intent.verifications).toEqual([])
  expect(Object.keys(saved.intent.screens).filter((k) => saved.intent.screens[k].route === '/app/settings')).toHaveLength(1)
  // No hidden layer: nothing new in the artwork, Layers or exports.
  expect(saved.items.filter((i) => i.hidden || i.revisionOf)).toEqual([])
  await review.close().catch(() => {})
  await page.close()
})

test('a forged message cannot add anything: wrong nonce, no nonce, a frame, or another origin', async () => {
  await openApp()
  const count = () => app.locator('.board g[data-id]').count()
  const before = await count()
  const sent = await app.evaluate(async () => {
    const png = document.createElement('canvas')
    png.width = png.height = 4
    const image = png.toDataURL('image/png')
    const payload = { v: 1, mode: 'viewport', captures: [{ image, metadata: null }] }
    const got = []
    window.addEventListener('message', (e) => e.data?.type === 'bridge-result' && got.push(e.data))
    for (const nonce of ['0'.repeat(32), undefined, 7]) window.postMessage({ app: 'crackup', type: 'capture', source: 'crackup-extension', id: 'f', nonce, payload }, location.origin)
    const frame = document.createElement('iframe')
    frame.src = 'about:blank'
    document.body.append(frame)
    // A frame posting at its parent is a different source, even with the nonce.
    frame.contentWindow.parent.postMessage({ app: 'crackup', type: 'capture', source: 'crackup-extension', id: 'g', nonce: '1', payload }, '*')
    await new Promise((r) => setTimeout(r, 400))
    frame.remove()
    return got
  })
  expect(sent).toEqual([])
  expect(await count()).toBe(before)
  // A page on another origin cannot reach the app tab at all.
  const evil = await context.newPage()
  await evil.goto(fixture + '/')
  await evil.evaluate((app) => {
    const w = window.open(app)
    w?.postMessage({ app: 'crackup', type: 'capture', source: 'crackup-extension', id: 'e', nonce: '0'.repeat(32), payload: {} }, '*')
  }, APP)
  await evil.waitForTimeout(500)
  expect(await count()).toBe(before)
  await evil.close()
})

test('full page, element, region and delayed captures arrive with the right image and context', async () => {
  await openApp()
  const page = await openFixture(fixture + '/tall/settings')
  const saved = async (review) => {
    await send(review)
    await review.close()
    await app.bringToFront()
    await page.bringToFront()
  }
  // full page: taller than the viewport
  let review = await start('fullpage')
  const size = await review.locator('figcaption').first().innerText()
  const [w, h] = size.match(/(\d+)×(\d+)/).slice(1).map(Number)
  expect(h).toBeGreaterThan(w * 1.4)
  await saved(review)

  // element pick: click the save button
  const pickedReview = context.waitForEvent('page', { predicate: (p) => p.url().includes('review.html'), timeout: 45000 })
  begin('element')
  await expect(page.locator('[data-crackup-ui]').first()).toBeAttached()
  const b = await page.getByTestId('save-button').boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.move(b.x + b.width / 2 + 1, b.y + b.height / 2 + 1)
  await page.mouse.click(b.x + b.width / 2 + 1, b.y + b.height / 2 + 1)
  review = await pickedReview
  await expect(review.locator('#body')).toBeVisible()
  await expect(review.locator('table')).toContainText('save-button')
  expect(await review.locator('figcaption').first().innerText()).toMatch(/\d+×\d+ px/)
  await expect(page.locator('[data-crackup-ui]')).toHaveCount(0)
  await saved(review)

  // region drag
  const regionReview = context.waitForEvent('page', { predicate: (p) => p.url().includes('review.html'), timeout: 45000 })
  begin('region')
  await expect(page.locator('[data-crackup-ui]').first()).toBeAttached()
  await page.mouse.move(20, 20)
  await page.mouse.down()
  await page.mouse.move(420, 220, { steps: 5 })
  await page.mouse.up()
  review = await regionReview
  await expect(review.locator('#body')).toBeVisible()
  await saved(review)

  // delayed, one second
  review = await start('delayed', { delaySeconds: 1 })
  await saved(review)

  const doc = await download(app)
  const modes = Object.values(doc.intent.extensionCaptures).map((c) => c.mode)
  expect(modes).toEqual(expect.arrayContaining(['fullpage', 'element', 'region', 'delayed']))
  await page.close()
})

test('a sequential flow becomes a linked group of screens', async () => {
  await openApp()
  const page = await openFixture(fixture + '/flow/one')
  const reviewed = context.waitForEvent('page', { predicate: (p) => p.url().includes('review.html'), timeout: 45000 })
  begin('sequential', { stepCount: 3 })
  const step = page.locator('[data-crackup-action=capture]')
  await expect(step).toBeVisible()
  await step.click()
  await expect(page.getByText('Step 2 of 3')).toBeVisible()
  await page.locator('[data-crackup-action=capture]').click()
  await expect(page.getByText('Step 3 of 3')).toBeVisible()
  await page.locator('[data-crackup-action=finish]').click()
  const review = await reviewed
  await expect(review.locator('figure')).toHaveCount(2)
  await send(review)
  await app.bringToFront()
  const doc = await download(app)
  const group = doc.intent.groups.at(-1)
  expect(group.screens).toHaveLength(2)
  const [a, b] = group.screens.map((k) => doc.items.find((i) => String(i.id) === k))
  expect(a.link).toBe(b.id)
  await page.close()
})

test('responsive capture opens one window per viewport and groups the screens', async () => {
  await openApp()
  const page = await openFixture(fixture + '/responsive')
  const review = await start('responsive', { viewports: ['tablet', 'mobile'] })
  await expect(review.locator('figure')).toHaveCount(2)
  const sizes = await review.locator('figcaption').allInnerTexts()
  expect(sizes.join(' ')).toMatch(/tablet/)
  expect(sizes.join(' ')).toMatch(/mobile/)
  await review.getByRole('button', { name: 'Discard' }).click()
  await page.close()
})
