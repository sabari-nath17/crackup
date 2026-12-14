import { test, expect } from '@playwright/test'
import { handle } from '../netlify/functions/library.mjs'
import { memoryStore } from './store.js'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const large = !!process.env.CLOUD_STRESS
const sample = fileURLToPath(new URL('../study/examples/solar-network.crackup', import.meta.url))
const target = process.env.CLOUD_TEST_URL
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
test('create an encrypted library, connect another browser, reconcile concurrent edits and remove the online copy', async ({
  browser,
}) => {
  test.setTimeout(target ? 180000 : 60000)
  const store = memoryStore()
  const open = async (seed = false) => {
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
    if (seed && large) {
      await p.locator('input[type=file]').setInputFiles(sample)
      await p.locator('.board [data-id=f119]').waitFor()
      await click(p, 'Projects')
    }
    await click(p, 'Cloud sync')
    return p
  }
  const a = await open(true)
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
  await expect(b.locator('article')).toHaveCount(large ? 2 : 1)
  if (large) {
    await b.getByTitle('Solar network', { exact: true }).click()
    await b.locator('.board [data-id=f119]').waitFor()
    const file = b.waitForEvent('download')
    await b.keyboard.press('Control+s')
    const result = JSON.parse(await readFile(await (await file).path(), 'utf8'))
    const input = JSON.parse(await readFile(sample, 'utf8'))
    expect(result.items.length).toBe(19200)
    expect(JSON.stringify(result.items) === JSON.stringify(input.items)).toBe(true)
    await click(b, 'Projects')
    await expect(b.locator('.pr-sync')).toHaveText('Connected', { timeout: 15000 })
  }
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
  await expect(b.locator('article')).toHaveCount(large ? 3 : 2, { timeout: 20000 })
  await click(b, 'Done')
  await a.reload()
  await expect(a.locator('article')).toHaveCount(large ? 3 : 2, { timeout: 15000 })
  await expect(a.getByTitle('Tablet version (local copy)', { exact: true })).toBeVisible()
  await expect(a.getByTitle('Laptop version', { exact: true })).toBeVisible()
  await click(a, 'Cloud sync')
  // Reloading starts a background sync, which briefly disables these buttons.
  // A click that lands as one turns disabled is lost, so wait for idle and
  // retry until the confirmation appears.
  const remove = a.getByRole('button', { name: 'Remove cloud data', exact: true })
  const confirmRemoval = a.getByRole('button', { name: 'Confirm removal', exact: true })
  await expect(async () => {
    if (!(await confirmRemoval.isVisible())) {
      await expect(remove).toBeEnabled({ timeout: 1000 })
      await remove.click()
    }
    await expect(confirmRemoval).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20000 })
  await click(a, 'Confirm removal')
  await expect(a.getByText(/Cloud data removed/)).toBeVisible({ timeout: 15000 })
  await click(a, 'Done')
  await expect(a.locator('article')).toHaveCount(large ? 3 : 2)
  await a.close()
  await b.close()
})
