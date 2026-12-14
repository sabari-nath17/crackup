import { test, expect, chromium, webkit } from '@playwright/test'
test.use({
  baseURL: process.env.STRESS_URL || `http://localhost:${process.env.PW_PORT || 5173}`,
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
  await btn(p, 'Pair iPad').click()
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
    const initialX = await p.locator('.board').evaluate((el) => el.firstElementChild.getScreenCTM().e)
    await pen(pad, [
      ['down', 180, 280],
      ['move', 240, 300],
    ])
    // Wait with the pointer still down so the final view can't hide a broken preview.
    await expect
      .poll(() => p.locator('.board').evaluate((el) => el.firstElementChild.getScreenCTM().e))
      .not.toBe(initialX)
    await pen(pad, [['up', 260, 345]])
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
    await btn(p, 'Connected iPad').click()
    await btn(p, 'Disconnect iPad').click()
    await expect(pad.getByText('Pad disconnected')).toBeVisible({ timeout: 12000 })
    expect(errors).toEqual([])
  } finally {
    await partner.close()
  }
})

test('paired Studio inserts frames, templates and symbols, edits layers and returns to Quick Draw', async ({
  page: host,
  browserName,
}, info) => {
  test.setTimeout(160000)
  const errors = []
  host.on('pageerror', (e) => errors.push(e.message))
  await host.goto('/')
  await btn(host, 'Projects').click()
  await btn(host, 'New sketch').click()
  const link = await openLink(host)
  const browser =
    browserName === 'chromium'
      ? await webkit.launch({ channel: '' })
      : await chromium.launch({ channel: 'chrome' })
  try {
    const pad = await browser.newPage({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 1024, height: 768 },
    })
    pad.on('pageerror', (e) => errors.push(e.message))
    await pad.goto(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(btn(pad, 'Open Library')).toBeVisible({ timeout: 35000 })
    const shot = async (name) => {
      if (process.env.PAD_SHOTS)
        await pad.screenshot({ path: process.env.PAD_SHOTS + '/' + browserName + '-' + name + '.png' })
    }
    const tap = async (name) => btn(pad, name).tap()
    const ids = (p) =>
      p.locator('.surface [data-id]:not([cursor])').evaluateAll((nodes) => nodes.map((n) => n.dataset.id))
    const synced = async () => {
      await expect(btn(pad, 'Disconnect')).toBeEnabled()
      const expected = await ids(pad)
      await expect.poll(() => ids(host)).toEqual(expected)
      return expected
    }
    await shot('draw')
    await tap('Open Library')
    await expect(pad.locator('.library')).toBeVisible()
    await shot('library')
    await pad.getByPlaceholder('Search frames').fill('iphone duo 951x669')
    await expect(pad.locator('.card small')).toHaveText('951 × 669 pt')
    await pad.getByRole('switch', { name: 'Rotate frames' }).tap()
    await pad.locator('.card').first().tap()
    await expect(host.locator('.surface [data-frame-piece] [data-id]').first()).toBeVisible()
    expect((await synced()).length).toBe(1)
    await tap('Open Library')
    await tap('Elements')
    await pad.getByPlaceholder('Search elements').fill('wallet whop')
    await expect(pad.locator('.library .card strong').first()).toHaveText('Virtual spending card')
    await pad.locator('.library .card').first().tap()
    await expect(host.locator('.surface').getByText('MIRA PATEL')).toBeVisible()
    const before = await synced()
    expect(before.length).toBeGreaterThan(3)
    await shot('template')
    await tap('Open Library')
    await tap('Symbols')
    await pad.getByPlaceholder('Search symbols').fill('home')
    await pad.locator('.symbols button').first().tap()
    const added = await synced()
    expect(added.length).toBe(before.length + 1)
    await tap('Layers')
    await pad.locator('.layer-entry').first().locator('.layer-step').last().tap()
    expect((await synced()).at(-2)).toBe(added.at(-1))
    await tap('Undo')
    await expect.poll(() => ids(host)).toEqual(added)
    await expect.poll(() => ids(pad)).toEqual(added)
    await tap('Redo')
    await expect.poll(async () => (await ids(host)).at(-2)).toBe(added.at(-1))
    await tap('Close panel')
    await tap('Text')
    await pad.locator('.board').tap({ position: { x: 720, y: 160 } })
    await pad.locator('textarea').fill('Made on iPad')
    await pad.locator('textarea').press('Enter')
    await expect(host.locator('.surface').getByText('Made on iPad')).toBeVisible()
    await tap('Pen')
    await pen(pad, [
      ['down', 520, 380],
      ['move', 598, 410],
      ['up', 641, 450, 0],
    ])
    const drawn = await synced()
    expect(drawn.length).toBe(added.length + 2)
    await pen(
      pad,
      Array.from({ length: 32 }, (_, i) => [
        ['down', 410, 185 + i * 6],
        ['move', 480, 200 + i * 6],
        ['up', 550, 210 + i * 6, 0],
      ]).flat(),
    )
    await expect.poll(async () => (await ids(host)).length, { timeout: 15000 }).toBe(drawn.length + 32)
    await synced()
    await pad
      .locator('input[type=file]')
      .setInputFiles(['public/icon-192.png', 'src/trails.webp', 'public/icon-512.png'])
    await tap('Place 3 images')
    await expect(host.locator('.surface image')).toHaveCount(3, { timeout: 15000 })
    const final = await synced()
    expect(final.length).toBe(drawn.length + 38)
    await tap('Sketch menu')
    await tap('Image thumbnails')
    await pad.locator('.image-navigator button').filter({ hasText: 'trails.webp' }).tap()
    const photo = (page) =>
      page.locator('.surface image').nth(1).evaluate((el) => {
        const transform = el.parentNode.transform.baseVal.getItem(0)
        return [transform.matrix.e, el.getAttribute('href').length]
      })
    const [x, bytes] = await photo(host)
    expect(bytes).toBeGreaterThan(100000)
    await pad.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => photo(host)).toEqual([x + 10, bytes])
    await btn(host, 'Undo').click()
    await expect.poll(() => photo(pad)).toEqual([x, bytes])
    await tap('Preview')
    await expect(pad.locator('.screen')).toBeVisible()
    await tap('Close preview')
    await pad.setViewportSize({ width: 768, height: 1024 })
    await shot('portrait')
    await tap('Quick Draw')
    await expect(btn(pad, 'Studio')).toBeVisible()
    await tap('Layers')
    await expect(pad.locator('.layer-entry').first()).toBeVisible()
    await tap('Quick Draw')
    for (const width of [320, 390, 768, 820, 1024]) {
      await pad.setViewportSize({ width, height: 790 })
      for (const name of ['Studio', 'Open Library', 'Disconnect'])
        await expect(btn(pad, name)).toBeInViewport({ ratio: 0.98 })
      await tap('Studio')
      for (const name of ['Quick Draw', 'Open Library', 'Disconnect', 'Layers'])
        await expect(btn(pad, name)).toBeInViewport({ ratio: 0.98 })
      await tap('Quick Draw')
    }
    await tap('Disconnect')
    await expect(host.locator('.remote-ink')).toHaveCount(0)
    await host.reload()
    await expect.poll(() => ids(host)).toEqual(final)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})
