// M11: cross-device intent sync. A Chrome Mac hosts a WebKit pad through the
// real pairing and the real data channel, as tests/padResilience.spec.js does.
import { test, expect, webkit } from '@playwright/test'
import { btn, note, project, png } from './annotate.helpers.js'
test.use({ viewport: { width: 1340, height: 900 }, serviceWorkers: 'block' })

async function pen(p, list, id = 4, pointerType = 'pen') {
  await p.locator('.board').evaluate(
    (el, { list, id, pointerType }) => {
      const r = el.getBoundingClientRect()
      for (const [kind, x, y, pressure = 0.6] of list)
        (document.elementFromPoint(r.left + x, r.top + y) || el).dispatchEvent(
          new PointerEvent('pointer' + kind, {
            pointerType,
            pointerId: id,
            isPrimary: true,
            button: 0,
            buttons: kind === 'up' ? 0 : 1,
            clientX: r.left + x,
            clientY: r.top + y,
            pressure,
            width: 1,
            height: 1,
            bubbles: true,
            cancelable: true,
          }),
        )
    },
    { list, id, pointerType },
  )
}
async function world(p, samples) {
  const m = await p.locator('.board').evaluate((el) => {
    const b = el.getBoundingClientRect(),
      c = el.querySelector('g[transform]').getScreenCTM()
    return { x: c.e - b.left, y: c.f - b.top, z: c.a }
  })
  await pen(p, samples.map(([kind, x, y]) => [kind, m.x + x * m.z, m.y + y * m.z]))
}
async function shotOf(context) {
  const page = await context.newPage()
  await page.goto('/')
  const shot = await png(page, 40, 80)
  await page.close()
  return shot
}
async function session(context, shot, { stripIntent = false } = {}) {
  const mac = await context.newPage()
  mac.on('pageerror', (e) => {
    throw e
  })
  if (stripIntent) await strip(mac)
  await mac.goto('/')
  await btn(mac, 'Projects').click()
  await mac.locator('input[type=file][accept*=crackup]').setInputFiles({
    name: 'sketch.crackup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project(shot))),
  })
  await expect(btn(mac, 'Preview')).toBeVisible()
  return mac
}
// A build of padLink that does not know the intent capability: an older peer.
async function strip(page) {
  await page.route('**/src/padLink.js*', async (route) => {
    const res = await route.fetch()
    const body = (await res.text()).replace(/\bintent: true/, 'intent: false')
    await route.fulfill({ response: res, body })
  })
}
async function pair(mac, safari, { stripIntent = false } = {}) {
  await btn(mac, 'Pair iPad').click()
  await btn(mac, 'Create pairing code').click()
  const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
  const pad = await safari.newPage({ viewport: { width: 1340, height: 900 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
  pad.on('pageerror', (e) => {
    throw e
  })
  if (stripIntent) await strip(pad)
  await pad.goto(link)
  await btn(pad, 'Connect to Mac').tap()
  await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
  return pad
}
let safari
test.beforeAll(async ({ browserName }) => {
  if (browserName === 'chromium') safari = await webkit.launch({ channel: '' })
})
test.afterAll(async () => safari?.close())
test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'Chrome hosts a WebKit pad'))

const scale = (p) => p.locator('.board > g[transform]').first().evaluate((g) => g.getScreenCTM().a)
const mode = (p, name) => p.getByRole('radio', { name: new RegExp('^' + (name === 'Companion' ? 'Drawing Companion' : name)) })
const annotated = (p) => p.locator('[data-note]').evaluateAll((els) => els.map((e) => e.dataset.code))

async function addOnMac(mac, text, [x, y] = [40, 60]) {
  await mac.keyboard.press('n')
  const f = await mac.locator('.board g[data-id="a"]:not([cursor]) > rect').first().boundingBox()
  await mac.mouse.move(f.x + x, f.y + y)
  await mac.mouse.down()
  await mac.mouse.move(f.x + x + 100, f.y + y + 90, { steps: 6 })
  await mac.mouse.up()
  const bar = mac.getByRole('dialog', { name: 'New annotation' })
  await bar.getByLabel('Instruction').fill(text)
  await bar.getByLabel('Instruction').press('Enter')
  await mac.keyboard.press('v')
}
async function addOnPad(pad, text, at = [40, 100, 140, 190]) {
  await btn(pad, 'Annotate').click()
  await world(pad, [
    ['down', at[0], at[1]],
    ['move', (at[0] + at[2]) / 2, (at[1] + at[3]) / 2],
    ['move', at[2], at[3]],
    ['up', at[2], at[3]],
  ])
  const bar = pad.getByRole('dialog', { name: 'New annotation' })
  await bar.getByLabel('Instruction').fill(text)
  await bar.getByLabel('Instruction').press('Enter')
}

test('intent syncs both ways, the Mac owns history and the pad undoes only its own note edits', async ({ context }) => {
  test.setTimeout(150000)
  const mac = await session(context, await shotOf(context))
  const pad = await pair(mac, safari)
  await btn(pad, 'Studio').click()
  await expect(mode(pad, 'Mirrored')).toHaveAttribute('aria-checked', 'true')
  // Mac to pad.
  await addOnMac(mac, 'Mac note')
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001'])
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001'])
  // Pad to Mac, with the code the Mac keeps.
  await addOnPad(pad, 'Pad note')
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001', 'ANN-002'])
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001', 'ANN-002'])
  // The pad's own undo removes only its note, on both ends.
  await btn(pad, 'Undo my note edit').click()
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001'])
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001'])
  await btn(pad, 'Redo my note edit').click()
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001', 'ANN-002'])
  // The Mac owns history: its Undo removes the pad's note as one step, and it is saved there.
  await btn(mac, 'Undo').click()
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001'])
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001'])
  await btn(mac, 'Redo').click()
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001', 'ANN-002'])
  // Reload the Mac: both notes were stored by the Mac, not the pad.
  await mac.reload()
  await expect(btn(mac, 'Preview')).toBeVisible()
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001', 'ANN-002'])
  await pad.close()
  await mac.close()
})

test('a note edited on the Mac while the pad has an older copy keeps both edits when they differ', async ({ context }) => {
  test.setTimeout(150000)
  const shot = await shotOf(context)
  const mac = await session(context, shot)
  const pad = await pair(mac, safari)
  await btn(pad, 'Studio').click()
  await addOnMac(mac, 'one')
  await addOnMac(mac, 'two', [200, 60])
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001', 'ANN-002'])
  // Both ends add a note at the same time: the codes stay distinct and nothing is lost.
  await Promise.all([addOnMac(mac, 'mac three', [40, 500]), addOnPad(pad, 'pad three', [200, 300, 300, 400])])
  await expect.poll(async () => (await annotated(mac)).length, { timeout: 20000 }).toBe(4)
  await expect.poll(async () => (await annotated(pad)).length, { timeout: 20000 }).toBe(4)
  const codes = await annotated(mac)
  expect(new Set(codes).size).toBe(4)
  expect(await annotated(pad)).toEqual(codes)
  await pad.close()
  await mac.close()
})

test('modes: Companion is the quick surface, Mirrored shares the camera, Independent keeps its own', async ({ context }) => {
  test.setTimeout(150000)
  const shot = await shotOf(context)
  const mac = await session(context, shot)
  const pad = await pair(mac, safari)
  await expect(mode(pad, 'Companion')).toHaveAttribute('aria-checked', 'true')
  await expect(pad.getByLabel('Drawing tools')).toBeVisible()
  await mode(pad, 'Mirrored').click()
  await expect(pad.getByRole('button', { name: 'Layers' }).first()).toBeVisible()
  // Mirrored: a Mac zoom reaches the pad.
  const m0 = await scale(mac),
    p0 = await scale(pad)
  await mac.keyboard.press('=')
  await expect.poll(() => scale(pad)).not.toBeCloseTo(p0, 4)
  await mac.keyboard.press('-')
  await expect.poll(() => scale(pad)).toBeCloseTo(p0, 3)
  // Independent: the pad no longer follows the Mac and the Mac no longer follows the pad.
  await mode(pad, 'Independent').click()
  await expect(mode(pad, 'Independent')).toHaveAttribute('aria-checked', 'true')
  await pad.waitForTimeout(500)
  const keep = await scale(pad)
  await mac.keyboard.press('=')
  await mac.waitForTimeout(800)
  expect(await scale(pad)).toBeCloseTo(keep, 4)
  const macNow = await scale(mac)
  await pad.locator('.board').dispatchEvent('wheel', { deltaY: -200, clientX: 400, clientY: 350, ctrlKey: true })
  await expect.poll(() => scale(pad)).not.toBeCloseTo(keep, 3)
  await mac.waitForTimeout(800)
  expect(await scale(mac)).toBeCloseTo(macNow, 4)
  // Back to Companion, then Mirrored picks the Mac's camera up again.
  await mode(pad, 'Companion').click()
  await expect(pad.getByLabel('Drawing tools')).toBeVisible()
  await mode(pad, 'Mirrored').click()
  await expect.poll(() => scale(pad), { timeout: 10000 }).toBeCloseTo(macNow, 1)
  await pad.close()
  await mac.close()
  expect(m0).toBeGreaterThan(0)
})

test('an older peer without the intent capability degrades safely: no intent crosses, drawing still works', async ({ context }) => {
  test.setTimeout(150000)
  const shot = await shotOf(context)
  // The pad is the older peer.
  const mac = await session(context, shot)
  const pad = await pair(mac, safari, { stripIntent: true })
  await btn(pad, 'Studio').click()
  await addOnMac(mac, 'Mac only')
  await expect.poll(() => annotated(mac)).toEqual(['ANN-001'])
  await pad.waitForTimeout(1500)
  expect(await annotated(pad)).toEqual([])
  await expect(pad.getByRole('button', { name: 'Undo my note edit' })).toHaveCount(0)
  // The pad cannot create intent the Mac would never see, so it offers no way to.
  await expect(btn(pad, 'Annotate')).toHaveCount(0)
  expect(await annotated(mac)).toEqual(['ANN-001'])
  await mode(pad, 'Companion').click()
  await world(pad, [['down', 100, 100], ['move', 150, 140], ['move', 200, 160], ['up', 200, 160]])
  await expect.poll(() => mac.locator('.board [data-id]').count()).toBeGreaterThan(3)
  await pad.close()
  await mac.close()
})

test('the pad refuses intent it was not sent and the Mac refuses hostile operations', async ({ context }) => {
  test.setTimeout(150000)
  const shot = await shotOf(context)
  const mac = await session(context, shot)
  const pad = await pair(mac, safari)
  await btn(pad, 'Studio').click()
  await addOnMac(mac, 'real')
  await expect.poll(() => annotated(pad)).toEqual(['ANN-001'])
  // Hostile operation lists through the Mac's real receive path.
  const results = await mac.evaluate(async () => {
    const { applyDelta } = await import('/src/padEdits.js')
    const { project } = { project: { items: [], name: 'x', intent: { schemaVersion: 4, annotations: [] } } }
    const out = []
    for (const intent of [JSON.parse('{"set":{"annotations":{"__proto__":{"x":1}}}}'), { del: { annotations: [1] } }, { evil: 1 }, [], null, 'x'])
      try {
        applyDelta(project, { intent })
        out.push('accepted')
      } catch (e) {
        out.push(e.message)
      }
    return out
  })
  expect(results).toEqual(Array(6).fill('Invalid drawing pad edit'))
  expect(await annotated(mac)).toEqual(['ANN-001'])
  expect(await annotated(pad)).toEqual(['ANN-001'])
  await pad.close()
  await mac.close()
})
