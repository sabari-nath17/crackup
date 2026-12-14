import { test, expect } from '@playwright/test'
import { btn, upload, download } from './annotate.helpers.js'
import { compile } from '../src/compiler.ts'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const frame = (id, x, extra = {}) => ({ id, type: 'frame', name: id === 'home' ? 'Home' : 'Tablet', x, y: 0, w: 400, h: 800, fill: '#ffffff', ...extra })
const sketch = () => ({
  id: 'compile',
  name: 'Shop',
  updated: 1,
  items: [frame('home', 0), frame('tab', 500, { w: 768, h: 1024 }), { id: 'shot', type: 'image', name: 'Stripe', src: png, x: 1400, y: 0, w: 200, h: 120 }],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001', route: '/home' }, tab: { code: 'SCR-002', variantOf: 'home', breakpoint: 'tablet' } },
    annotations: [
      { id: 'a1', code: 'ANN-001', screen: 'home', region: [0.1, 0.1, 0.4, 0.2], action: 'Change', text: 'Bigger title', strict: true },
      { id: 'a2', code: 'ANN-002', screen: 'home', region: [0.2, 0.15, 0.3, 0.2], action: 'Preserve', text: 'Keep the navigation', protects: ['layout'] },
      { id: 'a3', code: 'ANN-003', screen: 'home', region: [0.6, 0.6, 0, 0], action: 'Question', text: 'Collapse on tablet?' },
    ],
    references: [{ id: 'r1', code: 'REF-001', item: 'shot', kind: 'image', title: 'Stripe' }],
    links: [{ id: 'l1', ref: 'r1', target: { kind: 'annotation', id: 'a1' }, adopt: ['spacing'] }],
    rules: {
      u1: { id: 'u1', code: 'RUL-001', scope: { level: 'project', target: '' }, category: 'spacing', key: 'gap', value: '8px', status: 'approved', version: 1, created: 1, updated: 1 },
    },
  },
})
const panel = (p) => p.locator('.compile-panel')
async function openCompile(p, how = 'menu') {
  if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
  if (how === 'key') await p.keyboard.press('ControlOrMeta+Shift+E')
  else {
    await btn(p, 'Sketch menu').click()
    await p.locator('.panel').getByRole('button', { name: 'Compile' }).click()
  }
  await expect(panel(p)).toBeVisible()
  await expect(panel(p).locator('.compile-status')).not.toHaveText('Compiling…')
}
const issueCodes = (p) => panel(p).locator('.compile-issues li').evaluateAll((els) => els.map((e) => e.dataset.issue))
const preview = async (p, name) => {
  await panel(p).getByRole('tab', { name }).click()
  return panel(p).locator('.compile-preview pre').textContent()
}
// What the panel shows must be exactly what the compiler gives for the saved sketch.
async function sameAsSaved(p, options) {
  const saved = await download(p)
  const want = compile(saved, options)
  for (const n of ['intent.json', 'instructions.md', 'acceptance-criteria.md']) expect(await preview(p, n)).toBe(want.files[n])
  return want
}

test('compile: issues, jump and fix, modes, copy, undo/redo, reload and round trip', async ({ page: p, context, browserName }) => {
  // WebKit cannot grant clipboard reads; there the Copy toast is checked instead.
  const readable = browserName === 'chromium'
  if (readable) await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await upload(p, sketch())
  // The shortcut opens it; the selected screen is the default.
  await openCompile(p, 'key')
  await expect(panel(p).getByLabel('Mode')).toHaveValue('screen')
  expect(await issueCodes(p)).toEqual(['W-OPEN-QUESTION', 'W-PROTECTED-OVERLAP'])
  await expect(panel(p).locator('.compile-status')).toHaveText('2 warnings to acknowledge.')
  // Codes are identical in all three files.
  for (const n of ['intent.json', 'instructions.md', 'acceptance-criteria.md'])
    for (const c of ['SCR-001', 'ANN-001', 'ANN-002', 'REF-001', 'RUL-001']) expect(await preview(p, n)).toContain(c)
  await sameAsSaved(p, { mode: 'screen', screens: ['home'] })

  // Jump to the open question, answer it, and the issue clears.
  await panel(p).locator('li[data-issue="W-OPEN-QUESTION"] .issue').click()
  await expect(p.locator('.panel').getByLabel('Status')).toBeVisible()
  await p.locator('.panel').getByLabel('Status').selectOption('approved')
  await openCompile(p)
  expect(await issueCodes(p)).toEqual(['W-PROTECTED-OVERLAP'])
  // Acknowledge the remaining warning: ready to hand over.
  await panel(p).locator('li[data-issue="W-PROTECTED-OVERLAP"]').getByLabel('Acknowledge').check()
  await expect(panel(p).locator('.compile-status')).toHaveText('Ready to hand over.')

  // The acknowledgement is stored in the sketch, so it is one undo step; the
  // answer before it is another. The output follows each.
  expect((await download(p)).intent.acks).toEqual(['W-PROTECTED-OVERLAP:ANN-001,ANN-002'])
  await btn(p, 'Undo').click()
  await expect(panel(p).locator('.compile-status')).toHaveText('1 warning to acknowledge.')
  await btn(p, 'Undo').click()
  await expect.poll(() => issueCodes(p)).toEqual(['W-OPEN-QUESTION', 'W-PROTECTED-OVERLAP'])
  await sameAsSaved(p, { mode: 'screen', screens: ['home'] })
  await btn(p, 'Redo').click()
  await btn(p, 'Redo').click()
  await expect(panel(p).locator('.compile-status')).toHaveText('Ready to hand over.')
  await sameAsSaved(p, { mode: 'screen', screens: ['home'] })

  // Modes: responsive covers the variant group; rules is design memory only; component needs a component (M9).
  await panel(p).getByLabel('Mode').selectOption('responsive')
  await expect.poll(() => preview(p, 'intent.json')).toContain('"base": "SCR-001"')
  expect(await preview(p, 'instructions.md')).toContain('SCR-002')
  await panel(p).getByLabel('Mode').selectOption('rules')
  await expect.poll(() => preview(p, 'intent.json')).toContain('"mode": "rules"')
  expect(JSON.parse(await preview(p, 'intent.json')).changes).toEqual([])
  await panel(p).getByLabel('Mode').selectOption('component')
  await expect.poll(() => issueCodes(p)).toEqual(['E-NO-SCOPE']) // M9: component mode is live; this sketch has no components
  await panel(p).getByLabel('Mode').selectOption('project')
  await expect.poll(() => preview(p, 'intent.json')).toContain('"mode": "project"')
  // Acknowledgements carry across modes, from the sketch itself.
  const project = await sameAsSaved(p, { mode: 'project' })

  // Copy puts exactly the previewed file on the clipboard.
  await panel(p).getByRole('tab', { name: 'acceptance-criteria.md' }).click()
  await panel(p).getByRole('button', { name: 'Copy acceptance-criteria.md' }).click()
  await expect(p.locator('.toast')).toContainText('Copied acceptance-criteria.md')
  if (readable) expect(await p.evaluate(() => navigator.clipboard.readText())).toBe(project.files['acceptance-criteria.md'])

  // Reload, then a .crackup round trip: the compile output is identical,
  // acknowledgements included, since they are saved with the sketch.
  const before = await preview(p, 'intent.json')
  expect(before).toContain('"acknowledged": true')
  await p.waitForTimeout(300)
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await openCompile(p)
  await panel(p).getByLabel('Mode').selectOption('project')
  await expect.poll(() => preview(p, 'intent.json')).toBe(before)
  // The imported copy is renamed beside the original; everything else is identical.
  const saved = await download(p)
  await upload(p, { ...saved, id: 'again' })
  await openCompile(p)
  await panel(p).getByLabel('Mode').selectOption('project')
  const unnamed = (s) => s.replaceAll(/Shop( 2)?/g, 'NAME')
  await expect.poll(async () => unnamed(await preview(p, 'intent.json'))).toBe(unnamed(before))
})

test('compile: a missing target is a blocking error that jumps to the annotation', async ({ page: p }) => {
  const s = sketch()
  // ANN-004 sits on a screen that was deleted.
  s.intent.screens.gone = { code: 'SCR-003', deleted: true }
  s.intent.annotations.push({ id: 'a4', code: 'ANN-004', screen: 'gone', region: [0.1, 0.1, 0.1, 0.1], action: 'Change', text: 'Orphan' })
  await upload(p, s)
  await openCompile(p)
  await panel(p).getByLabel('Mode').selectOption('project')
  await expect.poll(() => issueCodes(p)).toContain('E-MISSING-TARGET')
  await expect(panel(p).locator('li.error')).toContainText('ANN-004 has no target')
  await expect(panel(p).locator('.compile-status')).toContainText('1 error')
  expect(await preview(p, 'acceptance-criteria.md')).toContain('Blocking issues')
})

test('compile: a large project compiles in a worker, off the main thread, with the same output', async ({ page: p }) => {
  await p.addInitScript(() => {
    window.__workers = 0
    const Real = window.Worker
    window.Worker = class extends Real {
      constructor(...args) {
        super(...args)
        window.__workers++
      }
    }
  })
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  const s = sketch()
  const frames = Array.from({ length: 20 }, (_, n) => frame('s' + n, 2000 + n * 450))
  s.items.push(...frames)
  for (let n = 0; n < 2000; n++)
    s.intent.annotations.push({ id: 'b' + n, code: 'ANN-' + String(n + 10).padStart(3, '0'), screen: 's' + (n % 20), region: [0.1, 0.1, 0.1, 0.1], action: 'Change', text: 'Bulk ' + n })
  for (let n = 0; n < 1500; n++)
    s.intent.rules['v' + n] = { ...s.intent.rules.u1, id: 'v' + n, code: 'RUL-' + String(n + 10).padStart(3, '0'), key: 'gap.' + n }
  await upload(p, s)
  await p.evaluate(() => {
    window.__longest = 0
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__longest = Math.max(window.__longest, e.duration)
    }).observe({ type: 'longtask' })
  })
  const t = Date.now()
  await openCompile(p)
  await panel(p).getByLabel('Mode').selectOption('project')
  await expect.poll(() => preview(p, 'intent.json'), { timeout: 15000 }).toContain('"mode": "project"')
  const ms = Date.now() - t
  expect(await p.evaluate(() => window.__workers)).toBeGreaterThan(0)
  console.log('worker compile', ms + ' ms to preview, longest task', Math.round(await p.evaluate(() => window.__longest)) + ' ms')
  const want = compile(await download(p), { mode: 'project' })
  expect(await preview(p, 'intent.json')).toBe(want.files['intent.json'])
})

test('compile: while a newer compile is pending, the old output is marked stale and cannot be copied', async ({ page: p }) => {
  await p.addInitScript(() => {
    window.__hold = false
    window.__queued = []
    const Real = window.Worker
    window.Worker = class extends Real {
      set onmessage(handler) {
        super.onmessage = (event) => (window.__hold ? window.__queued.push(() => handler(event)) : handler(event))
      }
    }
  })
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  const s = sketch()
  for (let n = 0; n < 3200; n++) s.items.push({ id: 'dot' + n, type: 'rect', name: 'Dot', x: 2000 + (n % 80) * 10, y: (n / 80) * 10, w: 4, h: 4, fill: '#ddd' })
  await upload(p, s)
  await openCompile(p)
  await panel(p).getByLabel('Mode').selectOption('screen')
  await expect.poll(() => preview(p, 'intent.json')).toContain('"mode": "screen"')
  await expect(panel(p).getByRole('button', { name: /^Copy .*\.(json|md)$/ })).toBeEnabled()
  // Hold the worker's next answer, then switch mode.
  await p.evaluate(() => (window.__hold = true))
  await panel(p).getByLabel('Mode').selectOption('rules')
  await expect(panel(p).locator('.compile-status')).toHaveText('Compiling…')
  await expect(panel(p).getByRole('button', { name: /^Copy .*\.(json|md)$/ })).toBeDisabled()
  await expect(panel(p).locator('.stale-note')).toBeVisible()
  await expect(panel(p).locator('.compile-issues input[type=checkbox]').first()).toBeDisabled()
  // The answer arrives: current again, for the mode on screen.
  await p.evaluate(() => {
    window.__hold = false
    for (const f of window.__queued.splice(0)) f()
  })
  await expect.poll(() => preview(p, 'intent.json')).toContain('"mode": "rules"')
  await expect(panel(p).getByRole('button', { name: /^Copy .*\.(json|md)$/ })).toBeEnabled()
  await expect(panel(p).locator('.stale-note')).toHaveCount(0)
})
