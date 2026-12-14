import { test, expect } from '@playwright/test'
test.use({ baseURL: process.env.STRESS_URL || `http://localhost:${process.env.PW_PORT || 5173}`, hasTouch: true, isMobile: true })
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const files = ['public/icon-192.png', 'src/trails.webp', 'public/icon-512.png', 'public/apple-touch-icon.png']
test('thumbnail preview rearranges mixed images, uses a consistent grid, undoes once and survives reload', async ({
  page: p,
  browserName,
}) => {
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  await btn(p, 'Projects').click()
  await btn(p, 'New sketch').click()
  const chooser = p.waitForEvent('filechooser')
  await btn(p, 'Insert image').click()
  const input = await chooser
  expect(input.isMultiple()).toBe(true)
  await input.setFiles(files)
  const dialog = p.getByRole('dialog')
  await expect(dialog.locator('img')).toHaveCount(4)
  await dialog.getByLabel('Frame template').selectOption('2')
  await dialog.getByLabel('Spacing').selectOption('100')
  await btn(p, 'Move image later').tap()
  await expect(dialog.locator('.image-preview button').first()).toHaveText('1. trails.webp')
  for (const width of [320, 820]) {
    await p.setViewportSize({ width, height: 820 })
    await expect(btn(p, 'Place 4 images')).toBeInViewport({ ratio: 0.98 })
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
    if (process.env.PAD_SHOTS)
      await p.screenshot({ path: process.env.PAD_SHOTS + '/' + browserName + '-grid' + width + '.png' })
  }
  await btn(p, 'Place 4 images').tap()
  const images = p.locator('.board image')
  await expect(images).toHaveCount(4)
  if (process.env.PAD_SHOTS)
    await p.screenshot({ path: process.env.PAD_SHOTS + '/' + browserName + '-placed.png' })
  const download = p.waitForEvent('download')
  await p.keyboard.press('Control+s')
  const { readFile } = await import('node:fs/promises')
  const { items } = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  const frames = items.filter((o) => o.type === 'frame')
  expect(frames.map((o) => [o.x - frames[0].x, o.y - frames[0].y, o.w, o.h])).toEqual([
    [0, 0, 390, 844],
    [490, 0, 390, 844],
    [0, 944, 390, 844],
    [490, 944, 390, 844],
  ])
  expect(frames[0].name).toBe('trails')
  await btn(p, 'Undo').tap()
  await expect(images).toHaveCount(0)
  await btn(p, 'Redo').tap()
  await expect(images).toHaveCount(4)
  await p.reload()
  await btn(p, 'Sketch menu').tap()
  await btn(p, 'Image thumbnails').tap()
  await expect(p.locator('.image-navigator img')).toHaveCount(4)
  await p.locator('.image-navigator button').first().tap()
  await expect(btn(p, 'Style')).toBeVisible()
  await p.locator('input[type=file]').setInputFiles(files)
  await btn(p, 'Cancel import').tap()
  await expect(images).toHaveCount(4)
  expect(errors).toEqual([])
})
test('drop and paste batches show all images without stacking or losing prior work', async ({ page: p }) => {
  await p.goto('/')
  await p.locator('.board').waitFor()
  for (const type of ['drop', 'paste']) {
    await p.evaluate(async (type) => {
      const transfer = new DataTransfer()
      const blob = await (await fetch('/icon-192.png')).blob()
      for (let i = 0; i < 3; i++) transfer.items.add(new File([blob], i + '.png', { type: 'image/png' }))
      const evt = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperties(evt, {
        clipboardData: { value: transfer },
        dataTransfer: { value: transfer },
        clientX: { value: 370 },
        clientY: { value: 240 },
      })
      document.querySelector('.board').dispatchEvent(evt)
    }, type)
    await btn(p, 'Place 3 images').click()
    await expect(p.locator('.board image')).toHaveCount(type === 'drop' ? 3 : 6)
  }
})
