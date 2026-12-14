// The pad at iPad sizes: pairing from a Home Screen start without the QR
// fragment, no selectable chrome, a harmless host badge and full screen.
import { test, expect, webkit } from '@playwright/test'
test.use({ viewport: { width: 1340, height: 900 }, serviceWorkers: 'block' })
const btn = (p, name) => p.getByRole('button', { name, exact: true })

// Stand-in for the badge Netlify injects on free-tier sites, with its styles.
const badge = () => {
  const s = document.createElement('script')
  s.type = 'text/plain'
  s.dataset.nfVariant = 'public'
  document.body.append(s)
  const f = document.createElement('iframe')
  f.id = 'nl-badge-frame'
  f.style.cssText =
    'position:fixed;bottom:0;right:0;border:0;margin:0;padding:0;width:202px;height:64px;z-index:2147483645;background:#132832'
  document.body.append(f)
}
const pen = (p, kind, x, y) =>
  p.locator('.board').evaluate(
    (el, [kind, x, y]) => {
      const r = el.getBoundingClientRect()
      el.dispatchEvent(
        new PointerEvent('pointer' + kind, {
          pointerType: 'pen',
          pointerId: 4,
          button: 0,
          buttons: kind === 'up' ? 0 : 1,
          clientX: r.left + x,
          clientY: r.top + y,
          pressure: 0.5,
          bubbles: true,
        }),
      )
    },
    [kind, x, y],
  )

test('the pad pairs from a pasted link, keeps chrome inert and offers full screen at iPad sizes', async ({
  page: mac,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chrome hosts a WebKit pad')
  test.setTimeout(120000)
  const errors = []
  mac.on('pageerror', (e) => errors.push(e.message))
  await mac.goto('/')
  await btn(mac, 'Projects').click()
  await btn(mac, 'New sketch').click()
  await btn(mac, 'Pair iPad').click()
  await btn(mac, 'Create pairing code').click()
  const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
  const browser = await webkit.launch({ channel: '' })
  try {
    const pad = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1024, height: 1366 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    })
    pad.on('pageerror', (e) => errors.push(e.message))
    // A Home Screen launch opens the start address without the secret.
    await pad.goto(new URL('/?pad', link).href)
    await expect(pad.locator('link[rel=manifest]')).toHaveAttribute('href', '/pad.webmanifest')
    const field = pad.getByLabel('Pairing link')
    await expect(field).toBeVisible()
    await pad.screenshot({ path: 'test-results/pad-entry-1024x1366.png' })
    await field.fill('not a link')
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.getByRole('alert')).toContainText('Paste the whole pairing link')
    await field.fill(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
    await pad.evaluate(badge)
    // Chrome never selects, calls out or zooms on a double tap.
    const head = await pad.locator('.pad-head').evaluate((el) => {
      const s = getComputedStyle(el.querySelector('button'))
      return [s.webkitUserSelect || s.userSelect, getComputedStyle(el).touchAction]
    })
    // Desktop WebKit does not compute -webkit-touch-callout, which is iOS only.
    expect(head).toEqual(['none', 'manipulation'])
    for (const [width, height] of [
      [1024, 1366],
      [1366, 1024],
    ]) {
      await pad.setViewportSize({ width, height })
      await pad.waitForTimeout(300)
      const layout = await pad.evaluate(() => {
        const stage = document.querySelector('.pad-studio .stage').getBoundingClientRect()
        const hit = document.elementFromPoint(innerWidth - 40, innerHeight - 30)
        return {
          scroll: [
            document.documentElement.scrollWidth <= innerWidth,
            document.documentElement.scrollHeight <= innerHeight,
          ],
          // The touch gutter is drawn inside the stage, which spans the width.
          gutter: getComputedStyle(document.querySelector('.pad-studio .stage'), '::after').left,
          badgeHit: hit?.id === 'nl-badge-frame',
        }
      })
      expect(layout.scroll).toEqual([true, true])
      expect(layout.gutter).toBe('12px')
      // Outside a stroke the badge stays visible and usable.
      expect(layout.badgeHit).toBe(true)
      for (const name of ['Full screen', 'Studio', 'Disconnect', 'Eraser', 'Finger drawing'])
        await expect(btn(pad, name)).toBeInViewport({ ratio: 0.98 })
      await pad.screenshot({ path: `test-results/pad-${width}x${height}.png` })
    }
    // The badge ignores input only while the pen is down.
    const shown = () => pad.locator('#nl-badge-frame').evaluate((el) => getComputedStyle(el).pointerEvents)
    await pen(pad, 'down', 300, 300)
    await pen(pad, 'move', 360, 330)
    expect(await shown()).toBe('none')
    await pen(pad, 'up', 420, 340)
    expect(await shown()).toBe('auto')
    await expect(mac.locator('.board [data-id]')).toHaveCount(1)
    // Full screen covers the app root, which leaves body-level overlays out.
    await btn(pad, 'Full screen').tap()
    const full = await pad
      .waitForFunction(
        () => (document.fullscreenElement || document.webkitFullscreenElement)?.id === 'root',
        null,
        { timeout: 3000 },
      )
      .then(
        () => true,
        () => false,
      )
    if (full) {
      await expect(btn(pad, 'Exit full screen')).toBeVisible()
      await pad.screenshot({ path: 'test-results/pad-fullscreen-1366x1024.png' })
      await btn(pad, 'Exit full screen').tap()
    } else await expect(pad.locator('.toast')).toContainText('Add to Home Screen')
    console.log('WebKit element full screen in this build:', full)
    await btn(pad, 'Disconnect').tap()
    await expect(pad.getByLabel('Pairing link')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

test('the Mac editor enters and leaves full screen from the sketch menu', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'headless Chrome supports element full screen')
  await page.goto('/')
  await btn(page, 'Projects').click()
  await btn(page, 'New sketch').click()
  await btn(page, 'Sketch menu').click()
  await btn(page, 'Full screen').click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('root')
  await btn(page, 'Sketch menu').click()
  await btn(page, 'Exit full screen').click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
})
