// Paired-session edge cases from the December 2026 review: a silent channel,
// an ICE blip, overlapping erasers, a busy Mac, camera echoes, mixed builds,
// the touch gutter, the host badge and diagnostics from the address.
import { test, expect, webkit } from '@playwright/test'
import { execFileSync } from 'node:child_process'
test.use({ viewport: { width: 1340, height: 900 }, serviceWorkers: 'block' })
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const ids = (p) => p.locator('.board [data-id]').evaluateAll((els) => els.map((e) => e.dataset.id))
const count = (p) => p.locator('.board [data-id]')

// Record peers and let a test withhold every incoming message on the Mac.
function instrument() {
  window.peers = []
  const desc = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage')
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
    ...desc,
    set(handler) {
      desc.set.call(this, (e) => {
        if (!window.blackhole) handler(e)
      })
    },
  })
  const Original = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Original {
    constructor(...args) {
      super(...args)
      peers.push(this)
    }
  }
}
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
            width: pointerType === 'touch' ? 8 : 1,
            height: pointerType === 'touch' ? 8 : 1,
            bubbles: true,
            cancelable: true,
          }),
        )
    },
    { list, id, pointerType },
  )
}
async function world(p, samples, id) {
  const m = await p.locator('.board').evaluate((el) => {
    const b = el.getBoundingClientRect(),
      c = el.querySelector('g[transform]').getScreenCTM()
    return { x: c.e - b.left, y: c.f - b.top, z: c.a }
  })
  await pen(
    p,
    samples.map(([kind, x, y]) => [kind, m.x + x * m.z, m.y + y * m.z]),
    id,
  )
}
async function session(context, { project, oldMac, oldPad, padOptions = {} } = {}) {
  const mac = await context.newPage()
  await mac.addInitScript(instrument)
  if (oldMac) await old(mac)
  await mac.goto('/')
  await btn(mac, 'Projects').click()
  if (project)
    await mac.locator('input[type=file]').setInputFiles({
      name: 'case.crackup',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(project)),
    })
  else await btn(mac, 'New sketch').click()
  return { mac, padOptions, oldPad }
}
async function pair(ctx, safari, { expectLive = true, url } = {}) {
  const { mac } = ctx
  await btn(mac, 'Pair iPad').click()
  await btn(mac, 'Create pairing code').click()
  const link = await mac.getByLabel('Pairing link').inputValue({ timeout: 17000 })
  const pad = await safari.newPage({
    viewport: { width: 1340, height: 900 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    ...ctx.padOptions,
  })
  if (ctx.oldPad) await old(pad)
  if (url) {
    await pad.goto(new URL(url, link).href)
    await pad.getByLabel('Pairing link').fill(link)
  } else await pad.goto(link)
  await btn(pad, 'Connect to Mac').tap()
  if (expectLive) await expect(pad.locator('.board')).toBeVisible({ timeout: 35000 })
  ctx.pad = pad
  return pad
}
// The v1 transport as shipped on the Crackup line, under the current UI.
let v1
async function old(page) {
  v1 ??=
    execFileSync('git', ['show', 'Crackup:src/padLink.js'], { encoding: 'utf8' }) +
    "\nexport const mismatch = 'v1'\nexport function pairingCode(t) { const m = String(t).match(/#pad=([a-f0-9]{48})/); return m && m[1] }\n"
  await page.route('**/src/padLink.js*', (route) =>
    route.fulfill({ body: v1, contentType: 'text/javascript' }),
  )
}
let safari
test.beforeAll(async ({ browserName }) => {
  if (browserName === 'chromium') safari = await webkit.launch({ channel: '' })
})
test.afterAll(async () => safari?.close())
test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'Chrome hosts a WebKit pad'))

test('a silent channel shows reconnecting, and an ICE blip followed by delivery 2.5 s later recovers', async ({
  context,
}) => {
  test.setTimeout(90000)
  const ctx = await session(context)
  const pad = await pair(ctx, safari)
  const { mac } = ctx
  // 9.35 s without any incoming message while ICE stays connected.
  await mac.evaluate(() => (window.blackhole = true))
  await mac.waitForTimeout(9350)
  const silent = await mac.evaluate(() => ({
    ice: peers[0].iceConnectionState,
    live: !!document.querySelector('.remote-ink'),
    stalled: document.querySelector('.pad-stalled')?.textContent,
  }))
  expect(silent).toEqual({
    ice: 'connected',
    live: true,
    stalled: 'The iPad is not responding. Reconnecting…',
  })
  // Then a transient ICE disconnect, with delivery resuming 2.5 s later.
  await mac.evaluate(() => {
    Object.defineProperty(peers[0], 'iceConnectionState', { value: 'disconnected', configurable: true })
    peers[0].dispatchEvent(new Event('iceconnectionstatechange'))
    setTimeout(() => (window.blackhole = false), 2500)
  })
  await mac.waitForTimeout(6000)
  await expect(mac.locator('.remote-ink')).toHaveCount(1)
  await expect(mac.locator('.pad-stalled')).toHaveCount(0)
  await expect(pad.locator('.board')).toBeVisible()
  await pen(pad, [
    ['down', 300, 300],
    ['move', 380, 320],
    ['up', 420, 330],
  ])
  await expect(count(mac)).toHaveCount(1)
  // A peer that stays silent beyond the grace period ends the session.
  await mac.evaluate(() => (window.blackhole = true))
  await expect(mac.locator('.remote-ink')).toHaveCount(0, { timeout: 20000 })
  await pad.close()
  await mac.close()
})

test('a Mac eraser sweep and a concurrent pad stroke both survive, with one undo entry', async ({
  context,
}) => {
  test.setTimeout(90000)
  const ctx = await session(context)
  const { mac } = ctx
  await btn(mac, 'Pen').click()
  await pen(mac, [
    ['down', 280, 250],
    ['move', 420, 250],
    ['up', 460, 250],
  ])
  await expect(count(mac)).toHaveCount(1)
  const [first] = await ids(mac)
  const pad = await pair(ctx, safari)
  await btn(mac, 'Eraser').click()
  await btn(mac, 'Eraser').click()
  const partial = mac.getByRole('switch', { name: 'Partial eraser' })
  if ((await partial.getAttribute('aria-checked')) === 'true') await partial.click()
  await btn(mac, 'Close panel').click()
  const [x, y] = await mac.locator('.board').evaluate((el) => {
    const b = el.getBoundingClientRect(),
      r = el.querySelector('[data-id]').getBoundingClientRect()
    return [r.x - b.x + r.width / 2, r.y - b.y + r.height / 2]
  })
  await pen(mac, [
    ['down', x, y],
    ['move', x + 25, y],
  ])
  await expect(count(mac)).toHaveCount(0)
  await pen(pad, [
    ['down', 300, 550],
    ['move', 340, 538],
    ['move', 380, 579],
    ['up', 420, 550],
  ])
  await expect(count(pad)).toHaveCount(2)
  await mac.waitForTimeout(300)
  await pen(mac, [['up', x + 50, y]])
  await expect(count(mac)).toHaveCount(1)
  const after = await ids(mac)
  expect(after).not.toContain(first)
  await expect.poll(() => ids(pad)).toEqual(after)
  await btn(mac, 'Undo').click()
  await expect.poll(() => ids(mac)).toEqual([first, ...after])
  await btn(mac, 'Redo').click()
  await expect.poll(() => ids(mac)).toEqual(after)
  await pad.close()
  await mac.close()
})

const card = { id: 'card', type: 'rect', fill: '#336699', x: 80, y: 60, w: 90, h: 90, group: 'card' }
const frame = { id: 'screen', type: 'frame', kind: 'plain', x: 0, y: 0, w: 800, h: 500, fill: '#ffffff' }
test('a Studio erase made while the Mac is typing or exporting waits and then applies', async ({
  context,
}) => {
  test.setTimeout(120000)
  const project = {
    name: 'Busy',
    id: 'busy',
    updated: 1,
    items: [frame, card, { ...card, id: 'card2', x: 300 }],
  }
  const ctx = await session(context, { project })
  const { mac } = ctx
  await expect(mac.locator('.board [data-id="card"]')).toHaveCount(1)
  const pad = await pair(ctx, safari)
  await btn(pad, 'Studio').click()
  await btn(pad, 'Eraser').click()
  if (!(await pad.getByRole('switch', { name: 'Include objects' }).isVisible()))
    await btn(pad, 'Eraser').click()
  const objects = pad.getByRole('switch', { name: 'Include objects' })
  if ((await objects.getAttribute('aria-checked')) !== 'true') await objects.click()
  await btn(pad, 'Close panel').click()
  // The Mac is typing.
  await mac.keyboard.press('t')
  await world(mac, [
    ['down', 275, 350],
    ['up', 275, 350],
  ])
  const text = mac.getByRole('textbox', { name: 'Text content' })
  await text.fill('Keep this text')
  await world(pad, [
    ['down', 113, 107],
    ['up', 113, 107],
  ])
  await expect(pad.locator('.toast')).toContainText('Waiting for the Mac')
  await expect(pad.locator('.board [data-id="card"]')).toHaveCount(0)
  await mac.waitForTimeout(800)
  await expect(mac.locator('.board [data-id="card"]')).toHaveCount(1)
  await text.press('Enter')
  await expect(mac.locator('.board [data-id="card"]')).toHaveCount(0)
  await expect(mac.locator('.board').getByText('Keep this text')).toHaveCount(1)
  await expect(pad.locator('.board [data-id="card"]')).toHaveCount(0)
  await expect(pad.locator('.board').getByText('Keep this text')).toHaveCount(1)
  // One Mac undo restores the erased card and keeps the text.
  await btn(mac, 'Undo').click()
  await expect(mac.locator('.board [data-id="card"]')).toHaveCount(1)
  await expect(mac.locator('.board').getByText('Keep this text')).toHaveCount(1)
  await expect(pad.locator('.board [data-id="card"]')).toHaveCount(1)
  // The Mac is exporting a slow PNG.
  await mac.evaluate(() => {
    const Native = window.Image
    window.Image = class extends Native {
      set onload(handler) {
        super.onload = (...args) => setTimeout(() => handler.apply(this, args), 2200)
      }
    }
  })
  await btn(mac, 'Export').click()
  const download = mac.waitForEvent('download')
  await btn(mac, 'Export PNG').click()
  await expect(mac.locator('.exportArt')).toBeAttached()
  await world(pad, [
    ['down', 343, 107],
    ['up', 343, 107],
  ])
  await expect(pad.locator('.toast')).toContainText('Waiting for the Mac')
  await expect(mac.locator('.board [data-id="card2"]')).toHaveCount(1)
  await download
  await expect(mac.locator('.board [data-id="card2"]')).toHaveCount(0)
  await expect(pad.locator('.board [data-id="card2"]')).toHaveCount(0)
  await pad.close()
  await mac.close()
})

test('after a pad zoom the pad follows Mac zoom in and back out', async ({ context }) => {
  test.setTimeout(90000)
  const ctx = await session(context)
  const pad = await pair(ctx, safari)
  const { mac } = ctx
  const scale = (p) =>
    p
      .locator('.board > g[transform]')
      .first()
      .evaluate((g) => g.getScreenCTM().a)
  await pad
    .locator('.board')
    .dispatchEvent('wheel', { deltaY: -100, clientX: 400, clientY: 350, ctrlKey: true })
  await pad.waitForTimeout(600)
  const padBefore = await scale(pad)
  const macBefore = await scale(mac)
  await mac.keyboard.press('=')
  await expect.poll(() => scale(mac)).not.toBeCloseTo(macBefore, 4)
  await expect.poll(() => scale(pad)).not.toBeCloseTo(padBefore, 4)
  await mac.keyboard.press('-')
  await expect.poll(() => scale(mac)).toBeCloseTo(macBefore, 4)
  // The pad must follow back, even though this equals the view it last sent.
  await expect.poll(() => scale(pad)).toBeCloseTo(padBefore, 4)
  await pad.close()
  await mac.close()
})

test('mixed builds tell each updated side to reload, and an old pad sees the instruction', async ({
  context,
}) => {
  test.setTimeout(120000)
  // Old Mac, new pad.
  let ctx = await session(context, { oldMac: true })
  let pad = await pair(ctx, safari, { expectLive: false })
  await expect(pad.locator('.pad-welcome')).toContainText('Update both devices: reload this page', {
    timeout: 35000,
  })
  await expect(btn(pad, 'Reload this page')).toBeVisible()
  await pad.close()
  await ctx.mac.close()
  // New Mac, old pad.
  ctx = await session(context, { oldPad: true })
  pad = await pair(ctx, safari, { expectLive: false })
  await expect(ctx.mac.locator('.pairing [role=alert]')).toContainText(
    'Update both devices: reload this page',
    {
      timeout: 35000,
    },
  )
  await expect(btn(ctx.mac, 'Reload this page')).toBeVisible()
  await expect(pad.locator('.pad-head strong')).toContainText('Update Crackup: reload this page')
  await pad.close()
  await ctx.mac.close()
})

test('the Pencil starts in the edge gutter, touch does not, and the badge is inert only mid-stroke', async ({
  context,
}) => {
  test.setTimeout(90000)
  const ctx = await session(context, { padOptions: { viewport: { width: 1024, height: 1366 } } })
  const pad = await pair(ctx, safari, { url: '/?pad&paddiag' })
  const { mac } = ctx
  // Diagnostics requested in the address survive the pairing cleanup.
  expect(await pad.evaluate(() => [location.search, !!globalThis.crackupPadStats])).toEqual(['', true])
  await pad.evaluate(() => {
    const f = Object.assign(document.createElement('iframe'), { id: 'nl-badge-frame' })
    f.style.cssText = 'position:fixed;bottom:0;right:0;border:0;width:202px;height:64px;z-index:2147483645'
    document.body.append(f)
  })
  const badge = () =>
    pad.evaluate(() => getComputedStyle(document.getElementById('nl-badge-frame')).pointerEvents)
  expect(await badge()).toBe('auto')
  const edge = await pad.locator('.board').evaluate((el) => el.getBoundingClientRect().width - 5)
  await pen(pad, [
    ['down', 5, 400],
    ['move', 80, 420],
  ])
  expect(await badge()).toBe('none')
  await pen(pad, [['up', 160, 430]])
  expect(await badge()).toBe('auto')
  await pen(pad, [
    ['down', edge, 500],
    ['move', edge - 80, 520],
    ['up', edge - 160, 530],
  ])
  await expect(count(mac)).toHaveCount(2)
  // Touch is suppressed for 250 ms after a pen lifts.
  await pad.waitForTimeout(500)
  await pen(
    pad,
    [
      ['down', 5, 600],
      ['move', 80, 620],
      ['up', 160, 630],
    ],
    6,
    'touch',
  )
  await pen(
    pad,
    [
      ['down', 300, 700],
      ['move', 380, 720],
      ['up', 460, 730],
    ],
    7,
    'touch',
  )
  await expect(count(mac)).toHaveCount(3)
  await mac.waitForTimeout(400)
  await expect(count(mac)).toHaveCount(3)
  // Diagnostics stop measuring once the session ends.
  await btn(pad, 'Disconnect').tap()
  expect(await pad.evaluate(() => globalThis.crackupPadStats.stopped)).toBe(true)
  expect(await badge()).toBe('auto')
  await pad.close()
  await mac.close()
})
