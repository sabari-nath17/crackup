import { test, expect, chromium, webkit } from '@playwright/test'
test.use({
  baseURL: process.env.STRESS_URL || 'http://localhost:5173',
  viewport: { width: 1340, height: 900 },
  serviceWorkers: 'block',
})
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const count = (p) => p.locator('.board [data-id]')
async function pen(p, events) {
  await p.locator('.board').evaluate((el, list) => {
    const r = el.getBoundingClientRect()
    for (const [kind, x, y, pressure = 0.55] of list) {
      el.dispatchEvent(
        new PointerEvent('pointer' + kind, {
          pointerType: 'pen',
          pointerId: 7,
          button: 0,
          buttons: kind === 'up' ? 0 : 1,
          clientX: r.left + x,
          clientY: r.top + y,
          pressure,
          tiltX: 55,
          tiltY: 20,
          twist: 39,
          bubbles: true,
          cancelable: true,
        }),
      )
    }
  }, events)
}
async function openLink(p) {
  await btn(p, 'iPad drawing pad').click()
  await btn(p, 'Create pairing code').click()
  const link = p.getByLabel('Pairing link')
  await expect(link).toBeVisible({ timeout: 17000 })
  await expect(p.locator('.pair-qr')).toBeVisible()
  return await link.inputValue()
}

test('draw from a second browser, mirror history, reject reuse and keep the Mac copy', async ({
  page: p,
  browserName,
}, info) => {
  test.setTimeout(145000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  await btn(p, 'Projects').click()
  await btn(p, 'New sketch').click()
  const link = await openLink(p)
  const partner =
    process.env.PAD_SAFARI || browserName === 'chromium'
      ? await webkit.launch({ channel: '' })
      : await chromium.launch({ channel: 'chrome' })
  try {
    const pad = await partner.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1024, height: 768 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    pad.on('pageerror', (e) => errors.push(e.message))
    await pad.goto(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
    await expect(p.locator('.remote-ink')).toHaveCount(1)
    await pad.getByLabel('Ink tool').selectOption('pencil')
    await pen(pad, [
      ['down', 350, 240, 0.1],
      ['move', 414, 256, 0.4],
      ['move', 490, 270, 0.9],
    ])
    const preview = (page) =>
      page
        .locator('canvas.live')
        .last()
        .evaluate((el) => {
          const ctx = el.getContext('2d')
          return el.width > 310 && ctx.getImageData(0, 0, el.width, el.height).data.some((v) => v)
        })
    await expect.poll(() => preview(pad)).toBe(true)
    await expect.poll(() => preview(p)).toBe(true)
    await expect(count(p)).toHaveCount(0)
    await pen(pad, [['up', 510, 280, 0]])
    await expect(count(p)).toHaveCount(1)
    await expect(count(pad)).toHaveCount(1)
    await expect.poll(() => preview(p)).toBe(false)
    await btn(pad, 'Eraser').tap()
    await pen(pad, [
      ['down', 412, 182],
      ['move', 412, 330],
      ['up', 412, 330],
    ])
    await expect(count(p)).toHaveCount(0)
    await btn(pad, 'Undo').tap()
    await expect(count(p)).toHaveCount(1)
    await expect(count(pad)).toHaveCount(1)
    await btn(p, 'Undo').click()
    await expect(count(pad)).toHaveCount(0)
    await btn(pad, 'Redo').tap()
    await expect(count(p)).toHaveCount(1)
    const before = await p.locator('.board>g').first().getAttribute('transform')
    await btn(pad, 'Pan').tap()
    await pen(pad, [
      ['down', 180, 280],
      ['move', 240, 300],
      ['up', 260, 345],
    ])
    await expect(p.locator('.board>g').first()).not.toHaveAttribute('transform', before)
    await btn(pad, 'Draw').tap()
    await pen(
      pad,
      Array.from({ length: 32 }, (_, i) => [
        ['down', 200, 94 + i * 7],
        ['move', 445, 100 + i * 7],
        ['up', 712, 105 + i * 7],
      ]).flat(),
    )
    await expect(count(p)).toHaveCount(33, { timeout: 12000 })
    await expect(count(pad)).toHaveCount(33)
    const again = await partner.newPage()
    await again.goto(link)
    await btn(again, 'Connect to Mac').click()
    await expect(again.getByText(/expired or was already used/)).toBeVisible({ timeout: 12000 })
    await again.close()
    await pad.setViewportSize({ width: 768, height: 1024 })
    await expect.poll(() => pad.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await btn(pad, 'Disconnect').tap()
    await expect(p.locator('.remote-ink')).toHaveCount(0, { timeout: 12000 })
    await p.reload()
    await expect(count(p)).toHaveCount(33)
    const next = await openLink(p)
    expect(next).not.toBe(link)
    await pad.goto(next)
    await btn(pad, 'Connect to Mac').tap()
    await expect(count(pad)).toHaveCount(33, { timeout: 35000 })
    await btn(p, 'iPad drawing pad').click()
    await btn(p, 'Disconnect iPad').click()
    await expect(pad.getByText('Pad disconnected')).toBeVisible({ timeout: 12000 })
    expect(errors).toEqual([])
  } finally {
    await partner.close()
  }
})
