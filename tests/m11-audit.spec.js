// M11 UI audit: the promotion pill, the voice section and the pad mode bar at
// 1280x800, 1024x1366 touch and 390x844. Screenshots go to test-results/m11-audit/.
import { test, expect, webkit } from '@playwright/test'
import { btn, upload, frameBox, project, png, note } from './annotate.helpers.js'
test.use({ serviceWorkers: 'block' })

const sizes = [
  ['1280x800', { width: 1280, height: 800 }, false],
  ['1024x1366', { width: 1024, height: 1366 }, true],
  ['390x844', { width: 390, height: 844 }, true],
]
const out = (name) => 'test-results/m11-audit/' + name + '.png'
const inside = (box, vp) => box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

for (const [name, viewport, touch] of sizes) {
  test('Mac editor ' + name + ': pill, action bar and voice section fit and stay tappable', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch && viewport.width < 600 })
    const p = await ctx.newPage()
    await p.addInitScript(() => {
      class S {
        start() {}
        stop() {
          this.onend?.()
        }
        abort() {}
      }
      window.SpeechRecognition = S
      window.MediaRecorder = class {
        static isTypeSupported() {
          return true
        }
      }
    })
    await p.goto('/')
    await expect(btn(p, 'Preview')).toBeVisible()
    await upload(p, project(await png(p, 40, 80)))
    // Fit and draw a ring on screen A with the pen.
    await p.keyboard.press('0')
    await btn(p, 'Pen').click()
    const f = await frameBox(p, 'a')
    const cx = f.x + f.width * 0.5,
      cy = f.y + f.height * 0.4,
      r = Math.max(14, Math.min(f.width, f.height) * 0.12)
    await p.mouse.move(cx + r, cy)
    await p.mouse.down()
    for (let i = 1; i <= 36; i++) await p.mouse.move(cx + r * Math.cos((i / 36) * 2 * Math.PI), cy + r * Math.sin((i / 36) * 2 * Math.PI))
    await p.mouse.up()
    const pill = p.getByRole('group', { name: 'Suggestion for the stroke you drew' })
    await expect(pill).toBeVisible()
    await p.screenshot({ path: out('pill-' + name) })
    const box = await pill.boundingBox()
    expect(inside(box, viewport)).toBe(true)
    for (const b of await pill.getByRole('button').all()) {
      const t = await b.boundingBox()
      expect(t.height).toBeGreaterThanOrEqual(40)
    }
    await p.screenshot({ path: out('pill-' + name) })
    await pill.getByRole('button', { name: 'Make annotation' }).click()
    const bar = p.getByRole('dialog', { name: 'New annotation' })
    await expect(bar).toBeVisible()
    expect(inside(await bar.boundingBox(), viewport)).toBe(true)
    await bar.getByLabel('Instruction').fill('Bigger tap target')
    await bar.getByLabel('Instruction').press('Enter')
    await p.screenshot({ path: out('annotation-' + name) })
    await p.keyboard.press('v')
    await note(p, 'ANN-001').locator('.note-badge').click()
    const voice = p.locator('.voice-note')
    await expect(voice).toBeVisible()
    await voice.scrollIntoViewIfNeeded()
    const v = await voice.boundingBox()
    expect(v.width).toBeLessThanOrEqual(viewport.width)
    await expect(p.getByText('that transcription is yours to edit')).toBeVisible()
    await p.screenshot({ path: out('voice-' + name) })
    await ctx.close()
  })
}

let safari
test.beforeAll(async () => {
  safari = await webkit.launch({ channel: '' })
})
test.afterAll(async () => safari?.close())

for (const [name, viewport] of sizes.slice(1)) {
  test('pad ' + name + ': the mode bar clears the tools and every target is tappable', async ({ browser, browserName }) => {
    // The pad is always Playwright WebKit. In the WebKit project the Mac would be
    // WebKit too, and two Playwright WebKit instances do not pair (pad.spec pairs
    // across engines for the same reason). The Chrome project runs this audit.
    test.skip(browserName === 'webkit', 'needs a Chrome Mac beside the WebKit pad')
    test.setTimeout(120000)
    const ctx = await browser.newContext({ viewport: { width: 1340, height: 900 } })
    const mac = await ctx.newPage()
    await mac.goto('/')
    await btn(mac, 'Projects').click()
    await btn(mac, 'New sketch').click()
    await btn(mac, 'Pair iPad').click()
    await btn(mac, 'Create pairing code').click()
    const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
    const pad = await safari.newPage({ viewport, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
    await pad.goto(link)
    await btn(pad, 'Connect to Mac').tap()
    await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
    const bar = pad.getByRole('toolbar', { name: 'Pad mode' })
    await expect(bar).toBeVisible()
    const check = async (label) => {
      await pad.screenshot({ path: out('pad-' + label + '-' + name) })
      const b = await bar.boundingBox()
      expect(inside(b, viewport)).toBe(true)
      for (const radio of await bar.getByRole('radio').all()) expect((await radio.boundingBox()).height).toBeGreaterThanOrEqual(36)
      const tools = pad.getByLabel('Drawing tools')
      if (await tools.isVisible().catch(() => false)) expect(overlap(b, await tools.boundingBox())).toBe(false)
    }
    await check('companion')
    await bar.getByRole('radio', { name: /^Mirrored/ }).click()
    await expect(bar.getByRole('radio', { name: /^Mirrored/ })).toHaveAttribute('aria-checked', 'true')
    await check('mirrored')
    await bar.getByRole('radio', { name: /^Independent/ }).click()
    await check('independent')
    await ctx.close()
  })
}
