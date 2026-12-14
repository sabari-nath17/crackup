// Shared helpers for the annotation browser tests.
import { expect } from '@playwright/test'
import fs from 'node:fs/promises'
export const btn = (p, name) => p.getByRole('button', { name, exact: true })
export const bar = (p) => p.getByRole('dialog', { name: 'New annotation' })
export const note = (p, code) => p.locator(`[data-note][data-code="${code}"]`)

export const png = (p, w, h, color = '#3b82f6') =>
  p.evaluate(
    ([w, h, color]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const x = c.getContext('2d')
      x.fillStyle = color
      x.fillRect(0, 0, w, h)
      return c.toDataURL('image/png')
    },
    [w, h, color],
  )
export const project = (src) => ({
  id: 'm2',
  name: 'Annotate',
  updated: 1,
  items: [
    { id: 'a', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Shot', src, x: 0, y: 0, w: 400, h: 800 },
    { id: 'b', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
  ],
})
export async function upload(p, data) {
  await btn(p, 'Projects').click()
  await p.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'sketch.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(btn(p, 'Preview')).toBeVisible()
}
export async function download(p) {
  await p.evaluate(() => document.activeElement?.blur())
  const pending = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  return JSON.parse(await fs.readFile(await (await pending).path(), 'utf8'))
}
export const frameBox = (p, id) =>
  p.locator(`.board g[data-id="${id}"]:not([cursor]) > rect`).first().boundingBox()
// Drag in normalized frame coordinates. Equal start and end points tap.
export async function drag(p, id, [x0, y0], [x1, y1] = [x0, y0]) {
  const f = await frameBox(p, id)
  await p.mouse.move(f.x + x0 * f.width, f.y + y0 * f.height)
  await p.mouse.down()
  if (x1 !== x0 || y1 !== y0) await p.mouse.move(f.x + x1 * f.width, f.y + y1 * f.height, { steps: 6 })
  await p.mouse.up()
}
export async function pickFrame(p, id) {
  if (!(await btn(p, 'Select').getAttribute('aria-pressed'))?.includes('true')) await btn(p, 'Select').click()
  await p.locator(`.board g[data-id="${id}"][cursor]`).first().click()
  if (await btn(p, 'Style').isVisible()) await btn(p, 'Style').click()
  await expect(p.locator('.screen-meta')).toBeVisible()
}
export async function setField(p, label, value) {
  const f = p.locator('.panel').getByLabel(label, { exact: true })
  await f.fill(String(value))
  await f.press('Enter')
}
// The on-screen region, relative to its frame, in 0..1.
export async function relative(p, code, id) {
  const f = await frameBox(p, id)
  const r = await note(p, code).locator('rect[data-note-body]').boundingBox()
  return [(r.x - f.x) / f.width, (r.y - f.y) / f.height, r.width / f.width, r.height / f.height]
}
export const close = (a, b, d = 0.01) => a.every((v, i) => Math.abs(v - b[i]) <= d)
export async function pixels(p, file) {
  const data = await fs.readFile(file, 'base64')
  return p.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    let h = 0
    for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) >>> 0
    return [c.width, c.height, h]
  }, data)
}
export async function exportPng(p) {
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Area').selectOption('canvas')
  const pending = p.waitForEvent('download')
  await btn(p, 'Export PNG').click()
  return pixels(p, await (await pending).path())
}
