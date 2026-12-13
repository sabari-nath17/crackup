import { test, expect } from '@playwright/test'
import { handle } from '../netlify/functions/library.mjs'
import { memoryStore } from './store.js'
const target = process.env.CLOUD_TEST_URL
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
test('create an encrypted library, connect another browser, reconcile concurrent edits and remove the online copy', async ({
  browser,
}) => {
  test.setTimeout(target ? 180000 : 60000)
  const store = memoryStore()
  const open = async () => {
    const p = await browser.newPage()
    p.setDefaultTimeout(target ? 30000 : 12000)
    p.on('pageerror', (e) => {
      throw e
    })
    if (!target)
      await p.route('**/api/library', async (route) => {
        const r = route.request()
        if (!(await p.evaluate(() => navigator.onLine))) return route.abort()
        const body = r.postDataBuffer()
        if (body) expect(body.includes(Buffer.from('Trail Finder'))).toBe(false)
        const res = await handle(
          new Request(r.url(), { method: r.method(), headers: r.headers(), body }),
          store,
        )
        await route.fulfill({
          status: res.status,
          headers: Object.fromEntries(res.headers),
          body: Buffer.from(await res.arrayBuffer()),
        })
      })
    await p.goto(target || '/')
    await click(p, 'Projects')
    await click(p, 'Cloud sync')
    return p
  }
  const a = await open()
  await click(a, 'Create cloud library')
  const key = a.getByLabel('Sync key', { exact: true })
  await expect(key).toBeVisible({ timeout: 20000 })
  const code = await key.inputValue()
  await click(a, 'Done')
  const b = await open()
  await b.getByPlaceholder('Paste sync key').fill(code)
  await click(b, 'Connect and merge')
  await expect(b.getByLabel('Sync key', { exact: true })).toBeVisible({ timeout: 20000 })
  await click(b, 'Done')
  await expect(b.locator('article')).toHaveCount(1)
  await expect(b.locator('.pr-sync')).toHaveText('Connected')
  const rename = async (p, name) => {
    await click(p, 'Options for Trail Finder')
    await click(p, 'Rename')
    await p.getByLabel('Name', { exact: true }).fill(name)
    await click(p, 'Save')
  }
  await b.context().setOffline(true)
  await rename(b, 'Tablet version')
  const written = a.waitForResponse(
    (r) => r.url().endsWith('/api/library') && r.request().method() === 'PUT' && r.status() === 204,
  )
  await rename(a, 'Laptop version')
  await written
  await b.context().setOffline(false)
  await click(b, 'Cloud sync')
  await expect(b.getByText('Keep both versions', { exact: true })).toBeVisible({ timeout: 15000 })
  await click(b, 'Keep both versions')
  await expect(b.locator('article')).toHaveCount(2, { timeout: 20000 })
  await click(b, 'Done')
  await a.reload()
  await expect(a.locator('article')).toHaveCount(2, { timeout: 15000 })
  await expect(a.getByTitle('Tablet version (local copy)', { exact: true })).toBeVisible()
  await expect(a.getByTitle('Laptop version', { exact: true })).toBeVisible()
  await click(a, 'Cloud sync')
  await click(a, 'Remove cloud data')
  await click(a, 'Confirm removal')
  await expect(a.getByText(/Cloud data removed/)).toBeVisible({ timeout: 15000 })
  await click(a, 'Done')
  await expect(a.locator('article')).toHaveCount(2)
  await a.close()
  await b.close()
})
