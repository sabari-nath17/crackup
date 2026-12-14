import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyIntent,
  normalizeIntent,
  allocate,
  ensureScreens,
  screenInfo,
  setScreen,
  toNormalized,
  fromNormalized,
  toNormalizedPoint,
  fromNormalizedPoint,
  contains,
  navigatesTo,
  targets,
  references,
  protects,
  migrateIntent,
  validIntent,
  edges,
  RELATIONS,
  variantChoices,
  schemaVersion,
} from '../src/intent.ts'
import { validateProject } from '../src/io.js'

const frame = (id, x = 0, extra = {}) => ({
  id,
  type: 'frame',
  name: 'Frame ' + id,
  x,
  y: 0,
  w: 400,
  h: 800,
  ...extra,
})
const base = (items, intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })

test('allocates zero-padded immutable codes and never reuses them', () => {
  let i = emptyIntent()
  const [a, i1] = allocate(i, 'SCR')
  const [b, i2] = allocate(i1, 'SCR')
  const [c] = allocate(i2, 'ANN')
  assert.deepEqual([a, b, c], ['SCR-001', 'SCR-002', 'ANN-001'])
  assert.equal(i.seq.SCR, 0)
  assert.throws(() => allocate(i, 'XYZ'))
  assert.equal(allocate({ ...i, seq: { ...i.seq, REV: 1233 } }, 'REV')[0], 'REV-1234')
  assert.throws(() => allocate({ ...i, seq: { ...i.seq, RUL: 999999 } }, 'RUL'))
})

test('ensureScreens assigns codes, keeps identity when unchanged, orphans and revives', () => {
  const p = base([frame('a'), { id: 'r', type: 'rect', x: 1, y: 1, w: 2, h: 2 }, frame('b', 500)])
  const intent = ensureScreens(p)
  assert.equal(intent.screens.a.code, 'SCR-001')
  assert.equal(intent.screens.b.code, 'SCR-002')
  assert.equal(intent.seq.SCR, 2)
  assert.ok(intent.screens.a.id)
  const same = { ...p, intent }
  assert.equal(ensureScreens(same), intent)
  // Deleting a frame marks its record instead of dropping it.
  const removed = ensureScreens({ ...same, items: [frame('b', 500)] })
  assert.equal(removed.screens.a.deleted, true)
  assert.equal(removed.screens.a.code, 'SCR-001')
  // A new frame never reuses a deleted frame's code.
  const added = ensureScreens({ ...same, intent: removed, items: [frame('b', 500), frame('c', 900)] })
  assert.equal(added.screens.c.code, 'SCR-003')
  const revived = ensureScreens({ ...same, intent: added, items: [frame('a'), frame('b', 500)] })
  assert.equal(revived.screens.a.deleted, undefined)
  assert.equal(revived.screens.c.deleted, true)
  // Numeric frame IDs are keyed as strings.
  assert.equal(ensureScreens(base([frame(7)])).screens['7'].code, 'SCR-001')
})

test('normalizes missing, legacy, partial and duplicate data', () => {
  assert.deepEqual(normalizeIntent(undefined), emptyIntent())
  assert.deepEqual(normalizeIntent('junk'), emptyIntent())
  assert.deepEqual(normalizeIntent([]), emptyIntent())
  const n = normalizeIntent({
    seq: { SCR: 1, ANN: -4, REF: 'x' },
    screens: {
      a: {
        code: 'SCR-009',
        route: '/home',
        platform: 'beos',
        theme: 'dark',
        notes: 'x'.repeat(5000),
        extra: 1,
      },
      b: { code: 'SCR-009' },
      c: { code: 'bad' },
      d: 'nope',
      'bad key!': { code: 'SCR-010' },
    },
    annotations: [{ code: 'ANN-004', target: 'a' }, null, { code: 'REF-001' }],
    rules: { r: { code: 'RUL-002' } },
  })
  assert.equal(n.schemaVersion, 1)
  assert.equal(n.version, undefined)
  assert.equal(n.seq.SCR, 9)
  assert.equal(n.seq.ANN, 4)
  assert.equal(n.seq.REF, 0)
  assert.equal(n.seq.RUL, 2)
  assert.deepEqual(Object.keys(n.screens), ['a', 'b', 'c'])
  assert.equal(n.screens.a.platform, undefined)
  assert.equal(n.screens.a.theme, 'dark')
  assert.equal(n.screens.a.notes.length, 4000)
  assert.equal(n.screens.a.extra, undefined)
  assert.equal(n.screens.b.code, undefined)
  assert.equal(n.screens.c.code, undefined)
  assert.equal(n.annotations.length, 2)
  assert.equal(n.annotations[1].code, undefined)
  assert.deepEqual(n.references, [])
  // Records that lost a code get a fresh one above the highest code in use.
  const fixed = ensureScreens(base([frame('a'), frame('b'), frame('c')], n))
  assert.deepEqual(
    ['a', 'b', 'c'].map((k) => fixed.screens[k].code),
    ['SCR-009', 'SCR-010', 'SCR-011'],
  )
})

test('screen metadata falls back to frame values and edits clear with empty strings', () => {
  const f = frame('a', 0, { device: 'iPhone 17', kind: 'phone', unit: 'pt', w: 402, h: 874 })
  let intent = ensureScreens(base([f]))
  assert.deepEqual(screenInfo(intent, f), {
    code: 'SCR-001',
    name: 'Frame a',
    route: '',
    platform: 'ios',
    viewport: '402×874 pt',
    device: 'iPhone 17',
    theme: 'light',
    breakpoint: 'mobile',
    variantOf: '',
    notes: '',
    deleted: false,
  })
  intent = setScreen(intent, 'a', { route: '/trails', name: 'Explore', platform: 'android', code: 'SCR-999' })
  assert.equal(intent.screens.a.code, 'SCR-001')
  assert.equal(screenInfo(intent, f).route, '/trails')
  assert.equal(screenInfo(intent, f).platform, 'android')
  intent = setScreen(intent, 'a', { name: '' })
  assert.equal(screenInfo(intent, f).name, 'Frame a')
  assert.equal(screenInfo(intent, frame('w', 0, { kind: 'web', w: 1440, h: 900 })).platform, 'web')
  assert.equal(screenInfo(intent, frame('w', 0, { kind: 'web', w: 1440, h: 900 })).viewport, '1440×900 px')
})

test('normalized coordinates round trip and clamp to the frame', () => {
  const f = { x: 100, y: 200, w: 400, h: 800 }
  const r = { x: 200, y: 400, w: 100, h: 200 }
  const n = toNormalized(r, f)
  assert.deepEqual(n, [0.25, 0.25, 0.25, 0.25])
  assert.deepEqual(fromNormalized(n, f), r)
  // Moving or resizing the frame keeps the region aligned.
  assert.deepEqual(fromNormalized(n, { x: 0, y: 0, w: 800, h: 1600 }), { x: 200, y: 400, w: 200, h: 400 })
  assert.deepEqual(toNormalized({ x: 0, y: 0, w: 1000, h: 50 }, f), [0, 0, 1, 0])
  assert.deepEqual(toNormalized({ x: 600, y: 300, w: -200, h: 100 }, f), [0.75, 0.125, 0.25, 0.125])
  assert.deepEqual(
    Object.values(fromNormalized([0.9, -1, 0.5, NaN], f)).map((v) => +v.toFixed(9)),
    [460, 200, 40, 0],
  )
  assert.deepEqual(toNormalized(r, { x: 0, y: 0, w: 0, h: 0 }), [1, 1, 0, 0])
  assert.deepEqual(toNormalizedPoint({ x: 300, y: 1200 }, f), [0.5, 1])
  assert.deepEqual(fromNormalizedPoint([0.5, 2], f), { x: 300, y: 1000 })
  assert.deepEqual(
    toNormalizedPoint(fromNormalizedPoint([0.3, 0.7], f), f).map((v) => +v.toFixed(9)),
    [0.3, 0.7],
  )
})

test('relationship queries derive from items and intent', () => {
  const items = [
    frame('a'),
    frame('b', 500),
    { id: 't', type: 'text', x: 10, y: 10, w: 50, h: 20, link: 'b' },
    { id: 'u', type: 'rect', x: 20, y: 40, w: 50, h: 20, link: 'b' },
    { id: 'v', type: 'rect', x: 520, y: 40, w: 50, h: 20, link: 'a' },
    { id: 'w', type: 'rect', x: 30, y: 40, w: 50, h: 20, link: 'gone' },
  ]
  const p = base(items)
  assert.deepEqual(
    contains(p, 'a').map((o) => o.id),
    ['t', 'u', 'w'],
  )
  assert.deepEqual(contains(p, 'missing'), [])
  assert.deepEqual(navigatesTo(p, 'a'), ['b'])
  assert.deepEqual(navigatesTo(p, 'b'), ['a'])
  assert.deepEqual(targets(p, 'a'), [])
  const intent = {
    ...emptyIntent(),
    annotations: [
      { code: 'ANN-001', target: 'a', action: 'Change' },
      { code: 'ANN-002', target: 'a', action: 'Preserve' },
      { code: 'ANN-003', target: 'b', action: 'Preserve' },
    ],
    references: [{ code: 'REF-001', targets: ['a', 'ANN-001'] }],
  }
  const q = { ...p, intent }
  assert.deepEqual(
    targets(q, 'a').map((a) => a.code),
    ['ANN-001', 'ANN-002'],
  )
  assert.deepEqual(
    protects(q, 'a').map((a) => a.code),
    ['ANN-002'],
  )
  assert.deepEqual(
    references(q, 'a').map((r) => r.code),
    ['REF-001'],
  )
  assert.deepEqual(references(q, 'b'), [])
})

test('io validation accepts good intent and rejects hostile intent', () => {
  const items = [frame('a')]
  const good = { ...ensureScreens(base(items)) }
  good.screens.a = {
    ...good.screens.a,
    route: '/x',
    platform: 'ios',
    theme: 'dark',
    notes: 'Use url(var) or javascript: later',
  }
  assert.equal(validateProject(base(items, good)).intent, good)
  assert.ok(validateProject(base(items, emptyIntent())))
  assert.ok(validateProject(base(items, { version: 1 })))
  assert.ok(validateProject(base(items, {})))
  assert.ok(validateProject(base(items, { ...good, screens: { a: { variantOf: 'b' }, b: {} } })))
  const bad = [
    'intent',
    [],
    { schemaVersion: 2 },
    { schemaVersion: '1' },
    { schemaVersion: -1 },
    { version: 3 },
    { ...good, groups: {} },
    { ...good, redactions: [7] },
    { ...good, screens: { a: { variantOf: 'a' } } },
    { ...good, screens: { a: { variantOf: 'b' }, b: { variantOf: 'a' } } },
    { ...good, screens: { a: { breakpoint: 'watch' } } },
    { ...good, seq: { SCR: 1.5 } },
    { ...good, seq: { SCR: -1 } },
    { ...good, seq: { XYZ: 1 } },
    { ...good, seq: [] },
    { ...good, screens: [] },
    { ...good, screens: { a: { code: 'ANN-001' } } },
    { ...good, screens: { a: { code: 'SCR-1' } } },
    { ...good, screens: { a: { code: 'SCR-0000001' } } },
    { ...good, screens: { 'a b': {} } },
    { ...good, screens: { constructor: {} } },
    { ...good, screens: JSON.parse('{"__proto__":{"code":"SCR-001"}}') },
    { ...good, screens: { a: { platform: 'beos' } } },
    { ...good, screens: { a: { theme: 'sepia' } } },
    { ...good, screens: { a: { route: 'x'.repeat(201) } } },
    { ...good, screens: { a: { notes: 'x'.repeat(4001) } } },
    { ...good, screens: { a: { name: 7 } } },
    { ...good, screens: { a: null } },
    { ...good, annotations: {} },
    { ...good, annotations: [null] },
    { ...good, annotations: [{ code: 'REF-001' }] },
    { ...good, annotations: new Array(20001).fill({}) },
    { ...good, references: [{ code: 'ANN-001' }] },
    { ...good, revisions: [{ id: 5 }] },
    { ...good, rules: [] },
    { ...good, rules: { r: { code: 'SCR-001' } } },
    { ...good, rules: { r: 'x' } },
  ]
  // Caught by the project-wide data check rather than the intent schema.
  const hostile = [
    { ...good, screens: { a: { route: 'javascript:alert(1)' } } },
    { ...good, screens: { a: { name: 'url(x)', route: 'url(https://x)' } } },
    { ...good, screens: { a: { deep: JSON.parse('['.repeat(25) + ']'.repeat(25)) } } },
    { ...good, screens: { a: { n: Infinity } } },
    { ...good, annotations: [{ code: 'ANN-001', style: 'url(evil)' }] },
  ]
  for (const intent of bad) assert.equal(validIntent(intent), false, JSON.stringify(intent)?.slice(0, 80))
  for (const intent of [...bad, ...hostile])
    assert.throws(() => validateProject(base(items, intent)), /Invalid/, JSON.stringify(intent)?.slice(0, 80))
})

test('emptyIntent reserves every collection and migrations chain from legacy data', () => {
  assert.deepEqual(emptyIntent(), {
    schemaVersion: 1,
    seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0 },
    screens: {},
    annotations: [],
    references: [],
    rules: {},
    revisions: [],
    groups: [],
    redactions: [],
  })
  assert.equal(schemaVersion, 1)
  assert.deepEqual(migrateIntent({ version: 1, screens: { a: { code: 'SCR-001' } } }), {
    schemaVersion: 1,
    screens: { a: { code: 'SCR-001' } },
  })
  assert.equal(migrateIntent(null).schemaVersion, 1)
  const latest = { schemaVersion: 1, screens: {} }
  assert.equal(migrateIntent(latest), latest)
  assert.throws(() => migrateIntent({ schemaVersion: 2 }), /newer/)
  // normalize never throws, even for a newer schema.
  assert.equal(normalizeIntent({ schemaVersion: 9, seq: { SCR: 3 } }).seq.SCR, 3)
})

test('projects without intent load, validate and gain codes', async () => {
  const { readFile } = await import('node:fs/promises')
  const legacy = base([frame('a'), frame('b', 500)])
  assert.equal(validateProject(structuredClone(legacy)).intent, undefined)
  assert.deepEqual(
    Object.values(ensureScreens(legacy).screens).map((s) => s.code),
    ['SCR-001', 'SCR-002'],
  )
  // The seeded sample is checked in tests/intent.spec.js, since seed.js needs Vite resolution.
  const solar = await readFile(new URL('../study/examples/solar-network.crackup', import.meta.url), 'utf8')
  {
    const p = JSON.parse(solar)
    assert.equal(p.intent, undefined)
    validateProject(p)
    const intent = ensureScreens(p)
    assert.equal(intent.seq.SCR, 120)
    const round = JSON.parse(JSON.stringify({ ...p, intent }))
    validateProject(round)
    assert.equal(ensureScreens(round), round.intent)
  }
})

test('normalized rects survive moving and resizing the frame', () => {
  const f = { x: 40, y: 60, w: 390, h: 844 }
  const region = { x: 80, y: 160, w: 200, h: 120 }
  const n = toNormalized(region, f)
  assert.ok(n.every((v) => v >= 0 && v <= 1))
  const moved = { ...f, x: 1040, y: -300 }
  const resized = { ...f, w: 780, h: 422 }
  for (const g of [moved, resized]) {
    // The stored anchor is unchanged, and it maps back to the same relative spot.
    assert.deepEqual(
      toNormalized(fromNormalized(n, g), g).map((v) => +v.toFixed(9)),
      n.map((v) => +v.toFixed(9)),
    )
  }
  const m = fromNormalized(n, moved)
  assert.deepEqual(
    [m.x - moved.x, m.y - moved.y, m.w, m.h].map((v) => +v.toFixed(6)),
    [40, 100, 200, 120],
  )
  const r = fromNormalized(n, resized)
  assert.deepEqual(
    [r.x - f.x, r.y - f.y, r.w, r.h].map((v) => +v.toFixed(6)),
    [80, 50, 400, 60],
  )
  // Out-of-range anchors and regions clamp into the frame.
  for (const bad of [
    [-2, 3, 9, -1],
    [0.5, 0.5, 2, 2],
    [NaN, Infinity, 1, 1],
  ]) {
    const out = fromNormalized(bad, f)
    assert.ok(
      out.x >= f.x && out.y >= f.y && out.x + out.w <= f.x + f.w + 1e-9 && out.y + out.h <= f.y + f.h + 1e-9,
    )
    assert.ok(toNormalized(out, f).every((v) => v >= 0 && v <= 1))
  }
})

test('edges lists all relation types and returns sorted deterministic edges', () => {
  assert.deepEqual(RELATIONS, [
    'targets',
    'references',
    'contains',
    'inherits',
    'overrides',
    'protects',
    'navigates_to',
    'transitions_to',
    'variant_of',
    'instance_of',
    'supersedes',
    'verifies',
  ])
  const items = [
    frame('b', 500),
    frame('a'),
    { id: 'z', type: 'rect', x: 10, y: 10, w: 20, h: 20, hotspot: true, link: 'b', transition: 'push' },
    { id: 'y', type: 'text', x: 10, y: 50, w: 20, h: 20, link: 'b' },
    { id: 'x', type: 'rect', x: 510, y: 10, w: 20, h: 20, link: 'a' },
    { id: 'loose', type: 'rect', x: 5000, y: 10, w: 20, h: 20, link: 'a' },
    { id: 'dead', type: 'rect', x: 10, y: 90, w: 20, h: 20, link: 'missing' },
  ]
  let intent = ensureScreens(base(items))
  intent = setScreen(intent, 'a', { variantOf: 'b', breakpoint: 'mobile' })
  const p = base(items, intent)
  const all = edges(p)
  assert.deepEqual(all, [
    { type: 'contains', from: 'SCR-001', to: 'x' },
    { type: 'contains', from: 'SCR-002', to: 'dead' },
    { type: 'contains', from: 'SCR-002', to: 'y' },
    { type: 'contains', from: 'SCR-002', to: 'z' },
    { type: 'navigates_to', from: 'SCR-001', to: 'SCR-002', data: { items: ['x'], transitions: [] } },
    {
      type: 'navigates_to',
      from: 'SCR-002',
      to: 'SCR-001',
      data: { items: ['y', 'z'], transitions: ['push'] },
    },
    { type: 'navigates_to', from: 'loose', to: 'SCR-002', data: { items: ['loose'], transitions: [] } },
    { type: 'variant_of', from: 'SCR-002', to: 'SCR-001' },
  ])
  // Same input, shuffled item order: same output.
  const shuffled = base([...items].reverse(), intent)
  assert.deepEqual(edges(shuffled), all)
  assert.deepEqual(JSON.stringify(edges(p)), JSON.stringify(all))
  assert.deepEqual(edges(p, { type: 'variant_of' }), [{ type: 'variant_of', from: 'SCR-002', to: 'SCR-001' }])
  assert.deepEqual(
    edges(p, { type: 'navigates_to', from: 'a' }).map((e) => e.to),
    ['SCR-001'],
  )
  assert.deepEqual(
    edges(p, { type: 'navigates_to', to: 'SCR-002' }).map((e) => e.from),
    ['SCR-001', 'loose'],
  )
  for (const type of RELATIONS.filter((t) => !['contains', 'navigates_to', 'variant_of'].includes(t)))
    assert.deepEqual(edges(p, { type }), [], type)
})

test('variant links reject self links and cycles', () => {
  const items = [frame('a'), frame('b', 500), frame('c', 1000)]
  let intent = ensureScreens(base(items))
  assert.equal(setScreen(intent, 'a', { variantOf: 'a' }).screens.a.variantOf, undefined)
  intent = setScreen(intent, 'a', { variantOf: 'b' })
  intent = setScreen(intent, 'b', { variantOf: 'c' })
  assert.equal(setScreen(intent, 'c', { variantOf: 'a' }).screens.c.variantOf, undefined)
  assert.deepEqual(
    variantChoices(intent, items, 'c').map((f) => f.id),
    [],
  )
  assert.deepEqual(
    variantChoices(intent, items, 'a').map((f) => f.id),
    ['b', 'c'],
  )
  assert.equal(setScreen(intent, 'a', { variantOf: '' }).screens.a.variantOf, undefined)
  // normalize drops a cycle that arrives from storage.
  const looped = normalizeIntent({
    schemaVersion: 1,
    screens: { a: { variantOf: 'b' }, b: { variantOf: 'a' } },
  })
  assert.equal([looped.screens.a.variantOf, looped.screens.b.variantOf].filter(Boolean).length, 1)
})
