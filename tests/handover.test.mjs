// Unit tests for redaction and the handover package (Milestone 6).
import assert from 'node:assert/strict'
import test, { describe } from 'node:test'
import { unzipSync, strFromU8 } from 'fflate'
import {
  normalizeRedactionRegion,
  addRedaction,
  redactionBasis,
  staleRedactions,
  confirmRedactions,
  setRedaction,
  removeRedaction,
  redactionsForScreen,
  redactRGBA,
  maskBox,
  blurBlock,
} from '../src/redact.ts'
import {
  emptyIntent,
  cleanRedaction,
  normalizeIntent,
  applyIntent,
  isOpaqueIntent,
  canonicalIntent,
  cloneAnnotations,
  validIntent,
  ensureScreens,
} from '../src/intent.ts'
import { compile } from '../src/compiler.ts'
import { planPackage, buildPackage, safeCode } from '../src/handover.ts'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const frame = (id, x, extra = {}) => ({ id, type: 'frame', name: id, x, y: 0, w: 400, h: 800, fill: '#fff', ...extra })
const image = (id, x, y, extra = {}) => ({ id, type: 'image', name: id, src: png, x, y, w: 100, h: 80, ...extra })

function project(extra = {}) {
  const base = {
    id: 'p',
    name: 'Shop',
    updated: 1,
    items: [frame('home', 0), frame('cart', 500), image('shot', 10, 10), image('refimg', 1200, 0)],
    intent: {
      ...emptyIntent(),
      seq: { ...emptyIntent().seq, SCR: 2, ANN: 1, REF: 1 },
      screens: { home: { code: 'SCR-001' }, cart: { code: 'SCR-002' } },
      annotations: [
        { id: 'a1', code: 'ANN-001', screen: 'home', region: [0.1, 0.1, 0.3, 0.2], action: 'Change', text: 'Bigger title' },
      ],
      references: [{ id: 'r1', code: 'REF-001', item: 'refimg', kind: 'image', title: 'Ref' }],
      links: [{ id: 'l1', ref: 'r1', target: { kind: 'screen', id: 'home' }, adopt: ['colors'], scope: 'target' }],
    },
  }
  return { ...base, ...extra }
}
// Compile, then acknowledge whatever warns, as a user would; errors stay errors.
const ready = (p, o = { mode: 'project' }) => {
  const first = compile(p, o)
  return compile({ ...p, intent: { ...p.intent, acks: first.warnings.map((w) => w.key) } }, o)
}

describe('Redaction records', () => {
  test('normalizeRedactionRegion clamps hostile values', () => {
    assert.deepEqual(normalizeRedactionRegion([0.5, 0.5, 0.3, 0.3]), [0.5, 0.5, 0.3, 0.3])
    assert.deepEqual(normalizeRedactionRegion([-0.1, 1.1, 0.5, 0.5]), [0, 1, 0.5, 0])
    assert.deepEqual(normalizeRedactionRegion([0.5, 0.5, 0.6, 0.6]), [0.5, 0.5, 0.5, 0.5])
    assert.deepEqual(normalizeRedactionRegion([NaN, Infinity, -Infinity, 'x']), [0, 0, 0, 0])
    assert.deepEqual(normalizeRedactionRegion(null), [0, 0, 0, 0])
  })

  test('addRedaction allocates unique ids and never reuses a code', () => {
    let i = emptyIntent()
    i = addRedaction(i, 'f', [0.1, 0.1, 0.2, 0.2], 'blur', 1000)
    i = addRedaction(i, 'f', [0.4, 0.4, 0.2, 0.2], 'solid', 1000)
    assert.deepEqual(i.redactions.map((r) => r.code), ['RED-001', 'RED-002'])
    assert.notEqual(i.redactions[0].id, i.redactions[1].id)
    i = removeRedaction(i, i.redactions[0].id)
    i = addRedaction(i, 'f', [0.6, 0.6, 0.1, 0.1], 'blur')
    // RED-001 was removed, but the next code is past every code held.
    assert.deepEqual(i.redactions.map((r) => r.code), ['RED-002', 'RED-003'])
    assert.equal(new Set(i.redactions.map((r) => r.id)).size, 2)
  })

  test('addRedaction ignores a region too small to hide anything', () => {
    const i = emptyIntent()
    assert.equal(addRedaction(i, 'f', [0.5, 0.5, 0, 0], 'blur'), i)
    assert.equal(addRedaction(i, 'f', [2, 2, 1, 1], 'blur'), i)
  })

  test('setRedaction changes region and style, and returns the same intent when unchanged', () => {
    let i = addRedaction(emptyIntent(), 'f', [0.2, 0.3, 0.4, 0.5], 'blur', 1)
    const id = i.redactions[0].id
    assert.equal(setRedaction(i, id, { style: 'blur' }), i)
    const j = setRedaction(i, id, { region: [0.1, 0.1, 2, 2], style: 'solid' }, 5)
    assert.deepEqual(j.redactions[0].region, [0.1, 0.1, 0.9, 0.9])
    assert.equal(j.redactions[0].style, 'solid')
    assert.equal(j.redactions[0].created, 1)
    assert.equal(j.redactions[0].updated, 5)
    assert.equal(setRedaction(i, 'missing', { style: 'solid' }), i)
    // Shrinking to nothing is refused, not stored.
    assert.equal(setRedaction(i, id, { region: [0.1, 0.1, 0, 0] }), i)
  })

  test('redactionsForScreen filters by screen', () => {
    let i = addRedaction(emptyIntent(), 'a', [0, 0, 0.5, 0.5], 'blur')
    i = addRedaction(i, 'b', [0, 0, 0.5, 0.5], 'blur')
    assert.equal(redactionsForScreen(i, 'a').length, 1)
    assert.equal(redactionsForScreen(undefined, 'a').length, 0)
  })

  test('cleanRedaction fills defaults and clamps region', () => {
    const c = cleanRedaction({ id: 'red-1', code: 'RED-001', screen: 'frame-1', region: [1.5, -0.5, 0.3, 0.8], style: 'blur', created: 1000, updated: 2000 })
    assert.deepEqual(c.region, [1, 0, 0, 0.8])
    assert.equal(c.style, 'blur')
    assert.equal(cleanRedaction({ style: 'pwn', region: 'x', screen: { a: 1 } }).style, 'solid')
    assert.deepEqual(cleanRedaction({ region: 'x' }).region, [0, 0, 1, 1])
  })
})

describe('Intent integration and the survival invariant', () => {
  const raw = (redactions, v = 4) => ({ ...emptyIntent(), schemaVersion: v, redactions })

  test('normalizeIntent keeps the canonical list (root cause of the old TODO)', () => {
    const n = normalizeIntent(raw([{ id: 'red-1', screen: 'frame-1', region: [0.2, 0.3, 0.4, 0.5], style: 'blur', created: 1000, updated: 1000 }]))
    assert.equal(n.redactions.length, 1)
    assert.equal(n.redactions[0].id, 'red-1')
    assert.equal(n.redactions[0].code, 'RED-001')
    assert.deepEqual(n.redactions[0].region, [0.2, 0.3, 0.4, 0.5])
  })

  test('duplicate ids and codes are reissued, never merged or dropped', () => {
    const n = normalizeIntent(
      raw([
        { id: 'x', code: 'RED-001', screen: 'f', region: [0, 0, 0.5, 0.5], style: 'solid' },
        { id: 'x', code: 'RED-001', screen: 'f', region: [0.5, 0.5, 0.5, 0.5], style: 'blur' },
        { screen: 'f', region: [0, 0, 1, 1] },
      ]),
    )
    assert.equal(n.redactions.length, 3)
    assert.equal(new Set(n.redactions.map((r) => r.id)).size, 3)
    assert.equal(new Set(n.redactions.map((r) => r.code)).size, 3)
  })

  test('hostile redaction records cannot widen or smuggle fields', () => {
    const n = normalizeIntent(raw([{ id: '__proto__', screen: '<script>', region: [-5, 9, 99, 99], style: '<img onerror=1>', evil: 1 }]))
    const r = n.redactions[0]
    // An unknown style falls back to solid, the safe default.
    assert.equal(r.style, 'solid')
    assert.ok(r.region.every((v) => v >= 0 && v <= 1))
    assert.equal(Object.hasOwn(r, 'evil'), false)
    assert.notEqual(r.id, '__proto__')
  })

  test('a current-version file round-trips and every record survives', () => {
    const p = project()
    p.intent = { ...p.intent, redactions: [{ id: 'm1', code: 'RED-001', screen: 'home', region: [0.1, 0.1, 0.2, 0.2], style: 'solid', created: 1, updated: 1 }] }
    assert.equal(isOpaqueIntent(p.intent, p.items), false)
    assert.equal(canonicalIntent(p).redactions[0].id, 'm1')
  })

  test('legacy reserved redaction records with unknown fields stay opaque (read-only), not silently trimmed', () => {
    const legacy = { ...emptyIntent(), schemaVersion: 3, redactions: [{ id: 'old', note: 'free-form from M3', screen: 'home', region: [0, 0, 1, 1] }] }
    assert.equal(isOpaqueIntent(legacy, []), true)
    const plain = { ...emptyIntent(), schemaVersion: 3, redactions: [{ id: 'old', screen: 'home', region: [0, 0, 0.5, 0.5], style: 'solid' }] }
    assert.equal(isOpaqueIntent(plain, []), false)
    assert.equal(normalizeIntent(plain).redactions[0].style, 'solid')
  })

  test('validIntent refuses a mistyped redaction list', () => {
    assert.equal(validIntent(raw('nope')), false)
    assert.equal(validIntent(raw([5])), false)
    assert.equal(validIntent(raw([{ id: 'a', style: 'rainbow' }])), false)
    assert.equal(validIntent(raw([{ id: 'a', region: [1, 2] }])), false)
  })

  test('applyIntent accepts an added mask and refuses one that would orphan a record', () => {
    const p = project()
    const base = canonicalIntent(p)
    const next = addRedaction(base, 'home', [0.1, 0.1, 0.3, 0.3], 'blur')
    const done = applyIntent(p, next)
    assert.equal(done.ok, true)
    assert.equal(done.intent.redactions.length, 1)
    const again = applyIntent({ ...p, intent: done.intent }, (i) => removeRedaction(i, i.redactions[0].id))
    assert.equal(again.ok, true)
    assert.equal(again.intent.redactions.length, 0)
  })

  test('a duplicated screen carries its masks, so the copy exports redacted', () => {
    let i = canonicalIntent(project())
    i = addRedaction(i, 'home', [0.1, 0.1, 0.3, 0.3], 'solid')
    const out = cloneAnnotations(i, new Map([['home', 'home2']]), new Map())
    const copy = out.redactions.filter((r) => r.screen === 'home2')
    assert.equal(copy.length, 1)
    assert.equal(copy[0].style, 'solid')
    assert.deepEqual(copy[0].region, i.redactions[0].region)
    assert.notEqual(copy[0].id, i.redactions[0].id)
    assert.equal(new Set(out.redactions.map((r) => r.code)).size, 2)
  })
})

describe('redactRGBA: the one place pixels change', () => {
  const noise = (w, h) => {
    const d = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      const v = (i * 2654435761) % 251
      d[i * 4] = v
      d[i * 4 + 1] = 255 - v
      d[i * 4 + 2] = (v * 7) % 256
      d[i * 4 + 3] = 255
    }
    return d
  }
  const at = (d, w, x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 4)]

  test('solid is opaque black inside and untouched outside', () => {
    const w = 100,
      h = 80
    const d = noise(w, h)
    const before = d.slice()
    assert.equal(redactRGBA(d, w, h, [{ region: [0.2, 0.25, 0.5, 0.5], style: 'solid' }]), 1)
    const { x0, y0, x1, y1 } = maskBox([0.2, 0.25, 0.5, 0.5], w, h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const inside = x >= x0 && x < x1 && y >= y0 && y < y1
        if (inside) assert.deepEqual(at(d, w, x, y), [0, 0, 0, 255])
        else assert.deepEqual(at(d, w, x, y), [...before.slice((y * w + x) * 4, (y * w + x) * 4 + 4)])
      }
  })

  test('blur replaces noise with flat opaque blocks of at most the block size', () => {
    const w = 200,
      h = 160
    const d = noise(w, h)
    redactRGBA(d, w, h, [{ region: [0, 0, 1, 1], style: 'blur' }])
    const b = blurBlock(w, h, w, h)
    const distinct = new Set()
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = at(d, w, x, y)
        assert.equal(p[3], 255)
        distinct.add(p.join())
      }
    // One colour per block, not per pixel.
    assert.ok(distinct.size <= Math.ceil(w / b) * Math.ceil(h / b), distinct.size + ' colours')
    // A pixel and its block neighbour match.
    assert.deepEqual(at(d, w, 1, 1), at(d, w, 2, 2))
  })

  test('blur uses only pixels inside the mask (no bleed from outside)', () => {
    const w = 100,
      h = 100
    const d = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = 0; y < h; y++) for (let x = 0; x < 50; x++) d.set([255, 0, 0, 255], (y * w + x) * 4)
    redactRGBA(d, w, h, [{ region: [0.5, 0, 0.5, 1], style: 'blur' }])
    // The red half is outside the mask; the masked half stays white.
    assert.deepEqual(at(d, w, 75, 50), [255, 255, 255, 255])
    assert.deepEqual(at(d, w, 10, 50), [255, 0, 0, 255])
  })

  test('masks round outward so no sliver of the original shows at fractional edges', () => {
    const w = 77,
      h = 53
    const d = new Uint8ClampedArray(w * h * 4).fill(200)
    redactRGBA(d, w, h, [{ region: [0.123, 0.317, 0.481, 0.299], style: 'solid' }])
    const x0 = Math.floor(0.123 * w),
      x1 = Math.ceil((0.123 + 0.481) * w)
    const y0 = Math.floor(0.317 * h),
      y1 = Math.ceil((0.317 + 0.299) * h)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) assert.deepEqual(at(d, w, x, y), [0, 0, 0, 255], x + ',' + y)
  })

  test('transparent pixels count as white and the result is opaque', () => {
    const d = new Uint8ClampedArray(16 * 16 * 4) // fully transparent
    redactRGBA(d, 16, 16, [{ region: [0, 0, 1, 1], style: 'blur' }])
    assert.deepEqual(at(d, 16, 3, 3), [255, 255, 255, 255])
  })

  test('hostile and degenerate regions never throw or write out of bounds', () => {
    const d = noise(10, 10)
    const before = d.slice()
    const bad = [[NaN, 0, 1, 1], [0, 0, 0, 0], [5, 5, 5, 5], [-1, -1, -1, -1], null, 'x']
    for (const region of bad) redactRGBA(d, 10, 10, [{ region, style: 'solid' }])
    // Only regions that clamp to something were applied; the buffer size is unchanged.
    assert.equal(d.length, before.length)
    assert.equal(redactRGBA(d, 10, 10, []), 0)
  })

  test('overlapping masks compose (last wins) and 1×1 images work', () => {
    const d = new Uint8ClampedArray([9, 9, 9, 255])
    redactRGBA(d, 1, 1, [{ region: [0, 0, 1, 1], style: 'blur' }, { region: [0, 0, 1, 1], style: 'solid' }])
    assert.deepEqual([...d], [0, 0, 0, 255])
  })
})

describe('Handover package', () => {
  const fakeRaster = () => {
    const calls = []
    return {
      calls,
      async screen(items, frame, o) {
        calls.push({ frame: String(frame.id), masks: o.masks.length, annotations: (o.annotations || []).map((a) => a.code) })
        return { png: new Uint8Array([137, 80, 78, 71, o.masks.length, o.annotations ? 1 : 0]), width: 1, height: 1, masked: o.masks.length }
      },
      async layer() {
        return new Uint8Array([137, 80, 78, 71, 9])
      },
    }
  }
  const withMask = () => {
    const p = project()
    const home = p.items.find((o) => o.id === 'home')
    const intent = addRedaction(canonicalIntent(p), 'home', [0.1, 0.1, 0.3, 0.3], 'solid', 1, redactionBasis(p.items, home))
    return { ...p, intent }
  }

  test('safeCode accepts only stable codes', () => {
    assert.equal(safeCode('SCR-001', 'SCR'), 'SCR-001')
    assert.equal(safeCode('../../etc/passwd', 'SCR'), '')
    assert.equal(safeCode('SCR-001/../x', 'SCR'), '')
    assert.equal(safeCode('REF-12', 'REF'), '')
    assert.equal(safeCode(null, 'REF'), '')
  })

  test('the plan lists the spec layout, with codes in every path', () => {
    const p = withMask()
    const r = ready(p)
    const plan = planPackage(p, r)
    const paths = plan.files.map((f) => f.path)
    for (const want of ['README.md', 'instructions.md', 'intent.json', 'design-tokens.json', 'acceptance-criteria.md', 'components/'])
      assert.ok(paths.includes(want), want)
    assert.deepEqual(plan.redacted.map((s) => s.code), ['SCR-001'])
    for (const f of plan.files) assert.match(f.path, /^(README\.md|instructions\.md|intent\.json|design-tokens\.json|acceptance-criteria\.md|components\/|screens\/SCR-\d+-(original|annotated)\.png|references\/REF-\d+\.png)$/)
  })

  test('buildPackage is gated on ready', async () => {
    const p = withMask()
    const r = { ...ready(p), ready: false }
    await assert.rejects(buildPackage(p, r, {}, fakeRaster()), /Not ready/)
    await assert.rejects(buildPackage(p, null, {}, fakeRaster()), /Not ready/)
  })

  test('an unacknowledged warning blocks, a persisted acknowledgement unblocks', async () => {
    const p = project()
    p.items.push(frame('orphan', 2000)) // a screen with no annotations
    const first = compile(p, { mode: 'screen', screens: ['orphan'] })
    // Whatever warns here, ready is exactly "no errors and all warnings acknowledged".
    assert.equal(first.ready, first.errors.length === 0 && first.warnings.every((w) => w.acknowledged))
    const acked = ready({ ...p, intent: { ...p.intent, acks: first.warnings.map((w) => w.key) } }, { mode: 'screen', screens: ['orphan'] })
    assert.equal(acked.warnings.every((w) => w.acknowledged), true)
    if (!first.errors.length) assert.equal(acked.ready, true)
  })

  test('the zip holds the layout; masks are baked into original AND annotated; files are named by code', async () => {
    const p = withMask()
    const r = ready(p)
    assert.equal(r.ready, true, JSON.stringify(r.errors))
    const raster = fakeRaster()
    const files = unzipSync(await buildPackage(p, r, {}, raster))
    assert.ok(files['README.md'] && files['instructions.md'] && files['intent.json'] && files['acceptance-criteria.md'])
    assert.ok('components/' in files)
    assert.ok(files['screens/SCR-001-original.png'] && files['screens/SCR-001-annotated.png'])
    assert.ok(files['references/REF-001.png'])
    // Both screen renders for the masked screen carried the mask; the annotated one the annotation too.
    const home = raster.calls.filter((c) => c.frame === 'home')
    assert.equal(home.length, 2)
    assert.ok(home.every((c) => c.masks === 1))
    assert.deepEqual(home[1].annotations, ['ANN-001'])
    assert.deepEqual(home[0].annotations, [])
    // Tokens are valid JSON.
    JSON.parse(strFromU8(files['design-tokens.json']))
    // The README says every image is redacted.
    assert.match(strFromU8(files['README.md']), /redactions baked in/)
  })

  test('only an explicit unredacted confirmation lifts masks, and only from originals', async () => {
    const p = withMask()
    const r = ready(p)
    const raster = fakeRaster()
    const zip = unzipSync(await buildPackage(p, r, { unredacted: true }, raster))
    const home = raster.calls.filter((c) => c.frame === 'home')
    assert.equal(home[0].masks, 0) // original: clean internal copy
    assert.equal(home[1].masks, 1) // annotated: always masked
    assert.match(strFromU8(zip['README.md']), /Internal copy/)
    // Default is off.
    const raster2 = fakeRaster()
    await buildPackage(p, r, {}, raster2)
    assert.ok(raster2.calls.filter((c) => c.frame === 'home').every((c) => c.masks === 1))
  })

  test('exclusions drop files and nothing from free text reaches a path', async () => {
    const p = withMask()
    p.name = '../../evil\n# <script>'
    p.items[0].name = '../../etc/passwd'
    p.intent.screens.home.name = '../x/y.png'
    const r = ready(p)
    const files = unzipSync(
      await buildPackage(p, r, { exclude: ['design-tokens.json', 'screens/SCR-002-original.png'], includeReferences: false }, fakeRaster()),
    )
    assert.equal('design-tokens.json' in files, false)
    assert.equal('references/REF-001.png' in files, false)
    for (const k of Object.keys(files)) assert.doesNotMatch(k, /evil|passwd|\.\.|<|\n/)
    const readme = strFromU8(files['README.md'])
    // The hostile name stays on the title line, escaped: it creates no heading or tag.
    assert.deepEqual(readme.split('\n').filter((l) => /^#/.test(l)), [readme.split('\n')[0], '## Contents', '## Redaction', '## Codes'])
    assert.doesNotMatch(readme, /<script>/)
  })

  test('the package is deterministic', async () => {
    const p = withMask()
    const r = ready(p)
    const a = await buildPackage(p, r, {}, fakeRaster())
    const b = await buildPackage(p, r, {}, fakeRaster())
    assert.deepEqual(a, b)
  })

  test('opaque (read-only) intent cannot be packaged', async () => {
    const p = withMask()
    const r = ready(p)
    const legacy = { ...p, intent: { ...emptyIntent(), schemaVersion: 3, redactions: [{ id: 'o', odd: 1, screen: 'home', region: [0, 0, 1, 1] }] } }
    await assert.rejects(buildPackage(legacy, r, {}, fakeRaster()), /read-only/)
  })
})

// Integrator (M6 privacy): masks are normalized to the frame, so a screenshot
// that moves, is cropped or replaced inside its frame can slide out from under
// one. Such a mask is stale, and every export waits until it is reviewed.
describe('Stale redactions', () => {
  const masked = () => {
    const p = project()
    const home = p.items.find((o) => o.id === 'home')
    return { ...p, intent: addRedaction(canonicalIntent(p), 'home', [0.1, 0.1, 0.3, 0.3], 'solid', 1, redactionBasis(p.items, home)) }
  }
  const withShot = (p, patch) => ({ ...p, items: p.items.map((o) => (o.id === 'shot' ? { ...o, ...patch } : o)) })
  const moveAll = (p, dx, dy) => ({ ...p, items: p.items.map((o) => (o.id === 'refimg' ? o : { ...o, x: o.x + dx, y: o.y + dy })) })

  test('moving the frame with its screenshot, or touching other screens, keeps masks current', () => {
    const p = masked()
    assert.deepEqual(staleRedactions(p.intent, p.items), [])
    assert.deepEqual(staleRedactions(p.intent, moveAll(p, 300, -40).items), [])
    assert.deepEqual(staleRedactions(p.intent, [...p.items, image('elsewhere', 600, 10)]), [])
  })

  test('moving, resizing, rotating, cropping or replacing the screenshot, or resizing the frame, makes them stale', () => {
    const p = masked()
    // A replacement of the same length differs in the sampled characters.
    const other = png.slice(0, -6) + (png.slice(-6, -5) === 'A' ? 'B' : 'A') + png.slice(-5)
    for (const [what, q] of [
      ['move', withShot(p, { x: 60 })],
      ['resize', withShot(p, { w: 140 })],
      ['rotate', withShot(p, { rotation: 15 })],
      ['crop', withShot(p, { crop: [0.2, 0, 0.8, 1] })],
      ['replace', withShot(p, { src: other })],
      ['hide', withShot(p, { hidden: true })],
      ['new layer', { ...p, items: [...p.items, image('late', 20, 20)] }],
      ['frame resize', { ...p, items: p.items.map((o) => (o.id === 'home' ? { ...o, w: 300 } : o)) }],
    ]) {
      assert.notEqual(other, png, 'the replacement differs')
      assert.deepEqual(staleRedactions(q.intent, q.items).map((r) => r.code), ['RED-001'], what)
    }
  })

  test('a mask without a basis is stale, and confirming or editing it records the current one', () => {
    const p = project()
    const bare = { ...p, intent: addRedaction(canonicalIntent(p), 'home', [0.1, 0.1, 0.3, 0.3], 'solid') }
    assert.equal(staleRedactions(bare.intent, bare.items).length, 1)
    const moved = withShot(masked(), { x: 60 })
    const ok = confirmRedactions(moved.intent, moved.items, 'home', 7)
    assert.deepEqual(staleRedactions(ok, moved.items), [])
    assert.equal(ok.redactions[0].updated, 7)
    // Confirming another screen changes nothing.
    assert.equal(confirmRedactions(moved.intent, moved.items, 'cart'), moved.intent)
    // The basis survives the storage boundary and the guard.
    assert.equal(canonicalIntent({ ...moved, intent: ok }).redactions[0].basis, ok.redactions[0].basis)
    assert.equal(validIntent({ ...ok, redactions: [{ ...ok.redactions[0], basis: 'x'.repeat(9) }] }, moved.items), false)
  })

  test('the compiler blocks handover while a mask in scope is stale', async () => {
    const p = masked()
    const fine = compile(p, { mode: 'project' })
    assert.equal(fine.errors.some((e) => e.code === 'E-REDACTION-REVIEW'), false)
    const moved = withShot(p, { x: 60 })
    const r = compile(moved, { mode: 'project' })
    const e = r.errors.find((x) => x.code === 'E-REDACTION-REVIEW')
    assert.deepEqual(e.refs, ['RED-001', 'SCR-001'])
    assert.equal(r.ready, false)
    await assert.rejects(buildPackage(moved, r, {}, { screen: async () => null, layer: async () => null }), /Not ready/)
    // A screen out of scope does not block a scope without it.
    assert.equal(compile(moved, { mode: 'screen', screens: ['cart'] }).errors.some((x) => x.code === 'E-REDACTION-REVIEW'), false)
    const confirmed = { ...moved, intent: confirmRedactions(moved.intent, moved.items, 'home') }
    assert.equal(compile(confirmed, { mode: 'project' }).errors.some((x) => x.code === 'E-REDACTION-REVIEW'), false)
  })
})

// Integrator (M6 × M9): the package carries the compiler's component
// specifications exactly as compiled, under their codes.
describe('Component specifications in the package', () => {
  test('each CMP spec file is planned and zipped byte for byte; without components the folder stays', async () => {
    const { addComponent } = await import('../src/intent.ts')
    const { registry } = await import('../src/components/registry.ts')
    const tabs = registry.find((r) => r.id === 'nav-tabs-01')
    const p = project()
    const [cmp, intent] = addComponent(canonicalIntent(p), { source: tabs.id, category: 'navigation', name: 'Tabs', props: tabs.defaultProps }, 1)
    const q = { ...p, intent }
    const r = ready(q)
    const path = 'components/' + cmp.code + '.spec.json'
    assert.ok(r.files[path], 'the compiler wrote the spec')
    const plan = planPackage(q, r)
    assert.deepEqual(plan.files.filter((f) => f.path.startsWith('components/')).map((f) => [f.path, f.kind, f.included]), [[path, 'data', true]])
    const raster = { screen: async () => null, layer: async () => null }
    const files = unzipSync(await buildPackage(q, r, {}, raster))
    assert.equal(strFromU8(files[path]), r.files[path])
    assert.equal('components/' in files, false)
    // Excluded on request.
    assert.equal(path in unzipSync(await buildPackage(q, r, { exclude: [path] }, raster)), false)
    // A sketch without components keeps the empty folder.
    assert.ok('components/' in unzipSync(await buildPackage(p, ready(p), {}, raster)))
  })
})
