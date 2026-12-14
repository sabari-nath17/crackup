// M9: components, states and motion, end to end in a real browser. The sandbox
// proofs run inside the real sandboxed iframe, not a stand-in page.
import { test, expect } from '@playwright/test'
import { btn, upload, download, pickFrame } from './annotate.helpers.js'
import { compile } from '../src/compiler.ts'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const sketch = () => ({
  id: 'm9',
  name: 'Components',
  updated: 1,
  items: [
    { id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'detail', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Hover look', src: png, x: 1000, y: 0, w: 200, h: 120 },
  ],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001' }, detail: { code: 'SCR-002' } },
    references: [{ id: 'r1', code: 'REF-001', item: 'shot', kind: 'image', title: 'Hover look' }],
  },
})
test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})
const panel = (p) => p.locator('aside.panel')
async function openComponents(p) {
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Components' }).click()
  await expect(p.locator('section.cmp')).toBeVisible()
}
const sandboxFrame = (p) => p.frames().find((f) => f.url().includes('/sandbox/runtime.html'))
const live = (p) => p.locator('.sandbox-host[data-sandbox="isolated"]')
const intentOf = async (p) => (await download(p)).intent

test('the sandbox is isolated: no parent DOM, storage, cookies, network or top navigation, and spoofed messages are ignored', async ({ page: p }) => {
  const requests = [],
    answered = [],
    refused = []
  p.on('request', (r) => requests.push(r.url()))
  p.on('response', (r) => answered.push(r.url()))
  p.on('requestfailed', (r) => refused.push([r.url(), r.failure()?.errorText]))
  await upload(p, sketch())
  // Something worth stealing in the parent.
  await p.evaluate(() => {
    localStorage.setItem('secret', 'parent-secret')
    document.cookie = 'session=parent-cookie'
    window.__parentSecret = 'p'
  })
  await openComponents(p)
  await expect(p.locator('.sandbox-host iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  // The frame proves itself, and the host agrees.
  await expect(live(p)).toBeVisible()
  const f = sandboxFrame(p)
  expect(f).toBeTruthy()
  const reach = await f.evaluate(async () => {
    const out = {}
    const probe = async (k, fn) => {
      try {
        out[k] = await fn()
      } catch (e) {
        out[k] = 'blocked:' + e.name
      }
    }
    await probe('parentDoc', () => window.parent.document.title)
    await probe('parentSecret', () => window.parent.__parentSecret)
    await probe('topLocation', () => window.top.location.href)
    await probe('topNavigate', () => {
      window.top.location.href = 'about:blank'
      return 'navigated'
    })
    await probe('localStorage', () => localStorage.getItem('secret'))
    await probe('sessionStorage', () => sessionStorage.length)
    await probe('indexedDB', () => indexedDB.open('x') && 'opened')
    await probe('cookie', () => document.cookie)
    await probe('fetch', async () => (await fetch('/')).status)
    await probe('fetchExternal', async () => (await fetch('https://example.invalid/x')).status)
    await probe('xhr', () => new Promise((res, rej) => { const x = new XMLHttpRequest(); x.onload = () => res(x.status); x.onerror = () => rej(new Error('x')); x.open('GET', '/'); x.send() }))
    await probe('form', () => { const fm = document.createElement('form'); fm.action = '/x'; document.body.append(fm); fm.submit(); return 'submitted' })
    new Image().src = 'https://example.invalid/pixel.png'
    out.origin = window.origin
    out.docCookieSetter = (() => { try { document.cookie = 'a=b'; return 'set' } catch { return 'blocked' } })()
    return out
  })
  expect(reach.origin).toBe('null')
  for (const k of ['parentDoc', 'parentSecret', 'topLocation', 'topNavigate', 'localStorage', 'sessionStorage', 'indexedDB', 'cookie', 'fetch', 'fetchExternal', 'xhr'])
    expect(String(reach[k]), k).toMatch(/^blocked:/)
  expect(reach.docCookieSetter).toBe('blocked')
  expect(await p.evaluate(() => localStorage.getItem('secret'))).toBe('parent-secret')
  // The app is still where it was, and nothing left for the network.
  await expect(btn(p, 'Preview')).toBeVisible()
  await p.waitForTimeout(300)
  // The CSP refuses every attempt before it leaves the browser: nothing was answered.
  expect(answered.filter((u) => u.includes('example.invalid') || /\/x$/.test(u))).toEqual([])
  for (const [, why] of refused.filter(([u]) => u.includes('example.invalid'))) expect(why).toMatch(/csp/i)

  // Spoofed messages in both directions change nothing.
  const before = await f.evaluate(() => document.getElementById('root').innerHTML)
  await p.evaluate(() => {
    const w = document.querySelector('.sandbox-host iframe').contentWindow
    w.postMessage({ v: 1, token: 'wrong', type: 'RENDER', registryId: 'display-badge-01', props: { text: 'PWNED' }, state: 'default' }, '*')
    w.postMessage({ type: 'RENDER', registryId: 'display-badge-01', props: { text: 'PWNED' } }, '*')
    w.postMessage('RENDER', '*')
    w.postMessage({ v: 1, type: 'HELLO', token: 'ABCDEFGHIJKLMNOPQRST' }, '*')
  })
  await p.waitForTimeout(200)
  expect(await f.evaluate(() => document.getElementById('root').innerHTML)).toBe(before)
  expect(before).not.toContain('PWNED')
  await f.evaluate(() => {
    window.parent.postMessage({ v: 1, token: 'wrong', type: 'ERROR', message: 'SPOOFED' }, '*')
    window.parent.postMessage({ v: 1, type: 'PROOF', reached: { fetch: true } }, '*')
    window.parent.postMessage('PROOF', '*')
  })
  await p.waitForTimeout(200)
  await expect(p.locator('.sandbox-note.bad')).toHaveCount(0)
  await expect(live(p)).toBeVisible()
})

test('add a component, edit its properties with a delta, states and motion; undo, reload and round trip', async ({ page: p }) => {
  await upload(p, sketch())
  await pickFrame(p, 'home')
  await openComponents(p)
  // Library: a category, a live preview, then add it onto the selected screen.
  await p.locator('section.cmp').getByLabel('Category').selectOption('navigation')
  await p.locator('[data-registry="nav-tabs-01"]').click()
  await expect(live(p)).toBeVisible()
  await p.getByRole('button', { name: /Add to sketch and the selected screen/ }).click()
  const card = p.locator('[data-component-card]')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('CMP-001')
  await expect(p.locator('[data-component-open]')).toBeVisible()
  let i = await intentOf(p)
  expect(i.components.map((c) => [c.code, c.source, c.instances.length, c.instances[0].screen])).toEqual([['CMP-001', 'nav-tabs-01', 1, 'home']])
  expect(i.components[0].overrides).toEqual({})

  // Properties: a change shows its delta; the original is kept; undo and redo follow.
  const row = p.locator('[data-prop-row="active"]')
  await row.getByRole('spinbutton').fill('2')
  await row.getByRole('spinbutton').press('Enter')
  await expect(p.locator('[data-delta] li')).toHaveText(/active: 0 → 2/)
  i = await intentOf(p)
  expect(i.components[0].overrides).toEqual({ active: 2 })
  expect(i.components[0].props.active).toBe(0)
  await btn(p, 'Undo').click()
  await expect(p.locator('[data-delta] li')).toHaveCount(0)
  expect((await intentOf(p)).components[0].overrides).toEqual({})
  await btn(p, 'Redo').click()
  await expect(p.locator('[data-delta] li')).toHaveText(/active: 0 → 2/)
  // The live preview reflects it: the third tab is the active one.
  await expect.poll(() => sandboxFrame(p).evaluate(() => document.querySelectorAll('button')[2]?.style.fontWeight)).toBe('600')

  // An instance with its own value keeps it when the component changes; others follow.
  await p.getByRole('tab', { name: 'Instances' }).click()
  await p.getByRole('button', { name: 'Place on this screen' }).click()
  await expect(p.locator('fieldset.cmp-instance')).toHaveCount(2)
  await p.getByRole('tab', { name: 'Properties' }).click()
  await p.getByLabel('Edit for').selectOption({ index: 1 })
  await row.getByRole('spinbutton').fill('1')
  await row.getByRole('spinbutton').press('Enter')
  await expect(row).toContainText('Own to this instance')
  await p.getByLabel('Edit for').selectOption('')
  await row.getByRole('spinbutton').fill('0')
  await row.getByRole('spinbutton').press('Enter')
  i = await intentOf(p)
  expect(i.components[0].overrides).toEqual({})
  expect(Object.values(i.components[0].instanceOverrides)).toEqual([{ active: 1 }])

  // States: all thirty, a per-state instruction and a per-state reference link.
  await p.getByRole('tab', { name: 'States' }).click()
  await expect(p.locator('[data-matrix] [data-state]')).toHaveCount(30)
  await p.locator('[data-matrix] [data-state="error"]').click()
  await expect(p.locator('[data-matrix] [data-state="error"]')).toHaveAttribute('aria-pressed', 'true')
  await p.locator('[data-state-instruction]').fill('Shake once and show the message in red.')
  await p.locator('[data-state-instruction]').blur()
  await p.locator('[data-links="state"]').getByRole('button', { name: 'Link' }).click()
  await expect(p.locator('[data-links="state"] li')).toContainText('REF-001')
  i = await intentOf(p)
  expect(i.components[0].states.error.instruction).toBe('Shake once and show the message in red.')
  const cid = i.components[0].id
  expect(i.links.map((l) => [l.ref, l.target])).toEqual([['r1', { kind: 'state', id: cid + '.error' }]])

  // Motion: a transition, duration, easing, keyboard, reduced motion and the plain-English spec.
  await p.getByRole('tab', { name: 'Motion' }).click()
  await p.getByRole('button', { name: 'Add a transition' }).click()
  await expect(p.locator('[data-storyboard]')).toBeVisible()
  await p.locator('[data-storyboard]').getByLabel('Easing').selectOption('ease-out')
  await p.locator('[data-storyboard]').getByLabel('Keyboard trigger').fill('Enter')
  await p.locator('[data-storyboard]').getByLabel('Keyboard trigger').press('Enter')
  await p.locator('[data-duration]').focus()
  await p.keyboard.press('End')
  await p.keyboard.press('Tab')
  await p.locator('[data-storyboard]').getByLabel('Navigates to').selectOption('detail')
  await expect(p.locator('[data-motion-spec]')).toContainText('2 s')
  await expect(p.locator('[data-motion-spec]')).toContainText('ease-out easing')
  await expect(p.locator('[data-motion-spec]')).toContainText('Keyboard: Enter')
  await expect(p.locator('[data-motion-spec]')).toContainText('navigates to SCR-002')
  // The micro-preview replays on change in the sandbox.
  const done = await p.locator('.sandbox-host[data-motion-done]').last().getAttribute('data-motion-done')
  await p.locator('[data-storyboard]').getByLabel('Easing').selectOption('spring')
  await expect(p.locator('.sandbox-host[data-motion-done]').last()).not.toHaveAttribute('data-motion-done', done)
  i = await intentOf(p)
  expect(i.components[0].motion).toMatchObject([{ from: 'default', to: 'hover', trigger: 'hover', durationMs: 2000, easing: 'spring', keyboard: 'Enter', reducedMotion: true, navigatesTo: 'detail' }])

  // Compile: component mode carries components/CMP-001.spec.json, equal to the compiler's own output.
  await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Compile' }).click()
  await p.locator('.compile-panel').getByLabel('Mode').selectOption('component')
  const tab = p.locator('.compile-panel').getByRole('tab', { name: 'components/CMP-001.spec.json' })
  await expect(tab).toBeVisible()
  await tab.click()
  const saved = await download(p)
  const want = compile(saved, { mode: 'component' })
  await expect.poll(() => p.locator('.compile-preview pre').textContent()).toBe(want.files['components/CMP-001.spec.json'])
  const spec = JSON.parse(want.files['components/CMP-001.spec.json'])
  expect(spec.changes).toEqual([])
  expect(spec.instances.map((x) => [x.screen, Object.keys(x.overrides)])).toEqual([['SCR-001', ['active']], ['SCR-001', []]])
  expect(spec.states[0]).toMatchObject({ state: 'error', instruction: 'Shake once and show the message in red.', references: [{ code: 'REF-001' }] })

  // Reload keeps everything; the .crackup round trip is identical.
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  expect((await intentOf(p)).components).toEqual(saved.intent.components)
  await upload(p, { ...saved, id: 'again' })
  expect((await intentOf(p)).components).toEqual(saved.intent.components)
  await expect(p.locator('[data-component-card]')).toHaveCount(2)
  // Deleting the component takes its links with it, and is one undo step.
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Components' }).click()
  await p.locator('[data-component]').first().click()
  await p.getByRole('button', { name: 'Delete component' }).click()
  i = await intentOf(p)
  expect([i.components.length, i.links.length]).toEqual([0, 0])
  await btn(p, 'Undo').click()
  i = await intentOf(p)
  expect([i.components.length, i.links.length]).toEqual([1, 1])
})

test('hostile text in props and names stays inert in the live frame, the canvas and the compile output', async ({ page: p }) => {
  await upload(p, sketch())
  await pickFrame(p, 'home')
  await openComponents(p)
  await p.locator('[data-registry="nav-tabs-01"]').click()
  await p.getByRole('button', { name: /Add to sketch and the selected screen/ }).click()
  const evil = '<img src=x onerror="window.parent.__pwned=1">'
  await p.getByLabel('Tab Labels (one per line)').fill(evil + '\n"><script>parent.__pwned=1</script>')
  await p.getByLabel('Tab Labels (one per line)').blur()
  const f = sandboxFrame(p)
  await expect.poll(() => f.evaluate(() => document.querySelectorAll('button').length)).toBe(2)
  expect(await f.evaluate(() => [document.querySelectorAll('img').length, document.querySelectorAll('script').length - 1, document.querySelector('button').textContent.trim()])).toEqual([0, 0, evil])
  await p.getByLabel('Name').fill('<b onmouseover=alert(1)>Name</b>')
  await p.getByLabel('Name').press('Enter')
  await expect(p.locator('[data-component-card] text')).toContainText('<b onmouseover=alert(1)>Name</b>')
  expect(await p.locator('[data-component-card] b').count()).toBe(0)
  expect(await p.evaluate(() => window.__pwned)).toBeUndefined()
  // The compile output carries the text as data, and the Markdown does not turn it into markup.
  await btn(p, 'Close panel').click()
  await btn(p, 'Sketch menu').click()
  await panel(p).getByRole('button', { name: 'Compile' }).click()
  await p.locator('.compile-panel').getByLabel('Mode').selectOption('component')
  await expect.poll(() => p.locator('.compile-preview pre').textContent()).toContain('CMP-001')
  const md = await p.locator('.compile-preview pre').textContent()
  expect(md).not.toContain('<b ')
  expect(await p.evaluate(() => window.__pwned)).toBeUndefined()
})

// UI audit: three viewports, a screenshot of each stage under test-results/m9-audit/, and layout checks that always run.
const audits = [
  ['desktop-1280x800', { viewport: { width: 1280, height: 800 } }],
  ['touch-1024x1366', { viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true }],
  ['phone-390x844', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
]
for (const [name, opts] of audits)
  test('audit: the Components panel and canvas cards fit at ' + name, async ({ browser }) => {
    const ctx = await browser.newContext({ ...opts, acceptDownloads: true })
    const p = await ctx.newPage()
    p.on('pageerror', (err) => {
      throw err
    })
    const shot = (n) => p.screenshot({ path: `test-results/m9-audit/${name}-${n}.png` })
    await p.goto('/')
    await expect(btn(p, 'Preview')).toBeVisible()
    await upload(p, sketch())
    await pickFrame(p, 'home')
    await openComponents(p)
    const fits = async (label) => {
      await shot('check-' + label.toLowerCase())
      const r = await p.evaluate(() => {
        const a = document.querySelector('aside.panel').getBoundingClientRect()
        const body = document.querySelector('aside.panel .body')
        const wide = [...document.querySelectorAll('aside.panel section.cmp *')].filter((e) => e.getBoundingClientRect().right > a.right + 1 && !e.closest('iframe')).length
        const small = [...document.querySelectorAll('aside.panel section.cmp button, aside.panel section.cmp select, aside.panel section.cmp input:not([type=range]):not([aria-hidden=true])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 24).map((e) => e.outerHTML.slice(0, 120))
        return { inside: a.left >= -1 && a.right <= innerWidth + 1 && a.top >= -1 && a.bottom <= innerHeight + 1, wide, small, scrolls: body.scrollHeight >= body.clientHeight, page: document.documentElement.scrollWidth <= innerWidth + 1 }
      })
      expect(r.inside, label + ' panel inside the viewport').toBe(true)
      expect(r.wide, label + ' nothing wider than the panel').toBe(0)
      expect(r.small, label + ' controls at least 24px tall').toEqual([])
      expect(r.page, label + ' no page overflow').toBe(true)
    }
    await expect(live(p)).toBeVisible()
    await fits('library')
    await shot('1-library')
    await p.getByRole('button', { name: /Add to sketch and the selected screen/ }).click()
    await expect(p.locator('[data-component-card]')).toHaveCount(1)
    await expect(live(p)).toBeVisible()
    await fits('properties')
    await shot('2-properties')
    for (const [i, tab] of ['States', 'Motion', 'Instances'].entries()) {
      await p.getByRole('tab', { name: tab }).click()
      if (tab === 'Motion') await p.getByRole('button', { name: 'Add a transition' }).click()
      await fits(tab)
      await shot(`${3 + i}-${tab.toLowerCase()}`)
    }
    // Tapping a card on the canvas opens its component.
    await btn(p, 'Close panel').click()
    await p.locator('[data-component-card]').click({ force: true })
    await expect(p.locator('[data-component-open]')).toBeVisible()
    await ctx.close()
  })
