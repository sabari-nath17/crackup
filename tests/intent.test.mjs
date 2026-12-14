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
  canonicalProject,
  raiseSeq,
  isFutureIntent,
  routeProblem,
  limits,
  variantCycles,
  opaqueReason,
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
  assert.equal(n.schemaVersion, 5)
  assert.equal(n.version, undefined)
  assert.equal(n.seq.SCR, 9)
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
  // v1 `target` migrates to `screen`. A wrong-kind code is reissued above the highest.
  assert.equal(n.annotations[0].screen, 'a')
  assert.equal(n.annotations[1].code, 'ANN-005')
  assert.equal(n.seq.ANN, 5)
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
    references: [{ id: 'r1', code: 'REF-001', item: 't' }],
    links: [{ id: 'l1', ref: 'r1', target: { kind: 'screen', id: 'a' } }],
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
  assert.ok(
    validateProject(base(items, { ...good, screens: { a: { variantOf: 'b' }, b: { deleted: true } } })),
  )
  // Routes and notes are plain text, so CSS-like words are allowed there only.
  const words = { ...good, screens: { a: { route: '/find?q=url(example)', notes: 'javascript: url(x)' } } }
  assert.equal(validateProject(base(items, words)).intent, words)
  assert.ok(validateProject(base(items, { schemaVersion: 6, anything: { goes: [1, 2] } })))
  const bad = [
    'intent',
    [],
    { schemaVersion: 1001 },
    { schemaVersion: 6, big: new Array(500001).fill(0) },
    { ...good, extra: new Array(20001).fill(0) },
    { ...good, 'bad key': 1 },
    { ...good, screens: { missing: { code: 'SCR-009' } } },
    { ...good, screens: { a: { code: 'SCR-001' }, b: { code: 'SCR-001', deleted: true } } },
    { ...good, screens: { a: { route: '/a\tb' } } },
    { ...good, screens: { a: { code: 'SCR-000' } } },
    { ...good, components: [{ code: 'SCR-005' }] },
    { schemaVersion: '1' },
    { schemaVersion: -1 },
    { version: 3 },
    { ...good, groups: {} },
    { ...good, redactions: [7] },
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
    { ...good, rules: { r: 'x' } },
  ]
  // Caught by the project-wide data check rather than the intent schema.
  const hostile = [
    { ...good, screens: { a: { device: 'javascript:alert(1)' } } },
    { ...good, screens: { a: { viewport: 'url(https://x)' } } },
    { ...good, screens: { a: { route: { nested: 'x' } } } },
    { schemaVersion: 6, theme: 'url(evil)' },
    { ...good, screens: { a: { deep: JSON.parse('['.repeat(25) + ']'.repeat(25)) } } },
    { ...good, screens: { a: { n: Infinity } } },
    { ...good, annotations: [{ code: 'ANN-001', style: 'url(evil)' }] },
  ]
  for (const intent of bad)
    assert.equal(validIntent(intent, items), false, JSON.stringify(intent)?.slice(0, 80))
  // Relationship questions are not refusals: the survival invariant decides at
  // every boundary. A variant of nothing is repaired; a cycle stays opaque.
  for (const [intent, reason] of [
    [{ ...good, screens: { a: { variantOf: 'missing' } } }, ''],
    [{ ...good, screens: { a: { variantOf: 'a' } } }, 'lossy'],
    [{ ...good, screens: { a: { variantOf: 'b' }, b: { variantOf: 'a', deleted: true } } }, 'lossy'],
  ]) {
    assert.equal(validIntent(intent, items), true)
    assert.equal(opaqueReason(intent, items), reason, JSON.stringify(intent))
    const read = canonicalProject(base(items, intent))
    if (reason) assert.equal(read.intent, intent)
    else assert.equal(read.intent.screens.a.variantOf, undefined)
  }
  for (const intent of [...bad, ...hostile])
    assert.throws(() => validateProject(base(items, intent)), /Invalid/, JSON.stringify(intent)?.slice(0, 80))
})

test('emptyIntent reserves every collection and migrations chain from legacy data', () => {
  assert.deepEqual(emptyIntent(), {
    schemaVersion: 5,
    seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    rules: {},
    revisions: [],
    components: [],
    groups: [],
    redactions: [],
    verifications: [], // M7
    reviews: [],
  })
  assert.equal(schemaVersion, 5)
  assert.deepEqual(migrateIntent({ version: 1, screens: { a: { code: 'SCR-001' } } }), {
    schemaVersion: 5,
    screens: { a: { code: 'SCR-001' } },
  })
  assert.equal(migrateIntent(null).schemaVersion, 5)
  const latest = { schemaVersion: 5, screens: {} }
  assert.equal(migrateIntent(latest), latest)
  assert.throws(() => migrateIntent({ schemaVersion: 6 }), /newer/)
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
  const S = (id, code) => ({ kind: 'screen', id, code })
  const edge = (type, a, b, data) => ({
    type,
    from: a.id,
    fromKind: a.kind || 'layer',
    ...(a.code ? { fromCode: a.code } : {}),
    to: b.id,
    toKind: b.kind || 'layer',
    ...(b.code ? { toCode: b.code } : {}),
    ...(data ? { data } : {}),
  })
  // Uncoded frames take codes in reading order, whatever the layer order.
  const A = S('a', 'SCR-001'),
    B = S('b', 'SCR-002')
  assert.deepEqual(all, [
    edge('contains', A, { id: 'dead' }),
    edge('contains', A, { id: 'y' }),
    edge('contains', A, { id: 'z' }),
    edge('contains', B, { id: 'x' }),
    edge('navigates_to', { id: 'loose' }, A, { items: ['loose'], transitions: [] }),
    edge('navigates_to', A, B, { items: ['y', 'z'], transitions: ['push'] }),
    edge('navigates_to', B, A, { items: ['x'], transitions: [] }),
    edge('variant_of', A, B),
  ])
  // Same input, shuffled item order: same output.
  const shuffled = base([...items].reverse(), intent)
  assert.deepEqual(edges(shuffled), all)
  assert.deepEqual(JSON.stringify(edges(p)), JSON.stringify(all))
  assert.deepEqual(edges(p, { type: 'variant_of' }), [edge('variant_of', A, B)])
  assert.deepEqual(
    edges(p, { type: 'navigates_to', from: 'a' }).map((e) => e.to),
    ['b'],
  )
  assert.deepEqual(
    edges(p, { type: 'navigates_to', to: 'a' }).map((e) => e.fromKind + ':' + e.from),
    ['layer:loose', 'screen:b'],
  )
  assert.deepEqual(
    edges(p, { type: 'navigates_to', to: 'a', fromKind: 'screen' }).map((e) => e.from),
    ['b'],
  )
  // Before codes are stored, order does not depend on canvas order either.
  assert.deepEqual(
    JSON.stringify(edges(base(items)).map(({ fromCode, toCode, ...e }) => e)),
    JSON.stringify(edges(base([...items].reverse())).map(({ fromCode, toCode, ...e }) => e)),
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

test('undo never lets another frame reuse an issued code, even across reload', () => {
  // Mirrors Editor.commit and Editor.travel: commits run ensureScreens, and
  // travel restores a state with raiseSeq(ensureScreens(state), current seq).
  const commit = (p, items) => ({ ...p, items, intent: ensureScreens({ ...p, items }) })
  const travel = (restored, current) => ({
    ...restored,
    intent: raiseSeq(ensureScreens(restored), current.intent.seq),
  })
  const s0 = base([frame('a'), frame('b', 500)])
  const s1 = commit(s0, [...s0.items, frame('x', 1000)])
  const s2 = { ...s1, intent: setScreen(s1.intent, 'x', { route: '/x' }) }
  assert.equal(s2.intent.screens.x.code, 'SCR-003')
  const undone = travel(s0, s2)
  assert.equal(undone.intent.seq.SCR, 3)
  // Redo restores the frame with its own code and metadata.
  const redone = travel(s2, undone)
  assert.deepEqual(redone.intent.screens.x, s2.intent.screens.x)
  // Branch after undo, with a reload in between.
  const reloaded = canonicalProject(validateProject(JSON.parse(JSON.stringify(travel(s0, redone)))))
  const branched = commit(reloaded, [...reloaded.items, frame('y', 1500)])
  assert.equal(branched.intent.screens.y.code, 'SCR-004')
  assert.equal(branched.intent.screens.x, undefined)
  assert.equal(raiseSeq(branched.intent, { SCR: 1 }), branched.intent)
})

test('boundaries canonicalize partial v1 and repair what storage may hold', () => {
  const items = [frame('a'), frame('b', 500)]
  const partial = validateProject(
    base(items, { schemaVersion: 1, seq: {}, screens: { a: { notes: 'Partial' } } }),
  )
  const p = canonicalProject(partial)
  assert.ok(p.intent.screens.a.id)
  assert.deepEqual(p.intent.seq, { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 })
  assert.deepEqual(p.intent.components, [])
  const coded = ensureScreens(p)
  assert.deepEqual([coded.screens.a.code, coded.screens.b.code], ['SCR-001', 'SCR-002'])
  assert.equal(coded.screens.a.notes, 'Partial')
  validateProject({ ...p, intent: coded })
  // Queries never throw on accepted partial input.
  for (const intent of [{}, { schemaVersion: 1 }, { schemaVersion: 1, screens: {} }, { schemaVersion: 6 }])
    for (const q of [targets, references, protects]) assert.deepEqual(q(base(items, intent), 'a'), [])
  // A low counter rises to the highest code in use before anything is issued.
  const low = canonicalProject(
    validateProject(base(items, { schemaVersion: 1, screens: { a: { code: 'SCR-001' } } })),
  )
  assert.equal(low.intent.seq.SCR, 1)
  assert.equal(ensureScreens(low).screens.b.code, 'SCR-002')
  // Damaged stored data (duplicate codes, dangling variants, stray keys) is repaired.
  const damaged = base(items, {
    schemaVersion: 1,
    seq: { SCR: 1 },
    screens: {
      a: { code: 'SCR-001', variantOf: 'b' },
      b: { code: 'SCR-001' },
      stray: { code: 'SCR-007', variantOf: 'gone' },
    },
  })
  assert.throws(() => validateProject(structuredClone(damaged)), /Invalid/)
  const fixed = canonicalProject(damaged)
  assert.equal(fixed.intent.seq.SCR, 7)
  assert.equal(fixed.intent.screens.b.code, undefined)
  assert.equal(fixed.intent.screens.stray.deleted, true)
  assert.equal(fixed.intent.screens.stray.variantOf, undefined)
  assert.equal(fixed.intent.screens.a.variantOf, 'b')
  // Breaking a variant cycle would move a relationship, so that data stays as it is, read-only.
  const cyclic = base(items, { schemaVersion: 1, screens: { a: { variantOf: 'b' }, b: { variantOf: 'a' } } })
  assert.equal(canonicalProject(cyclic), cyclic)
  assert.equal(opaqueReason(cyclic.intent, items), 'lossy')
  assert.equal(ensureScreens(fixed).screens.b.code, 'SCR-008')
  validateProject({ ...fixed, intent: ensureScreens(fixed) })
  // Canonical input keeps its identity, so loading does not rewrite storage.
  const clean = { ...fixed, intent: ensureScreens(fixed) }
  assert.equal(canonicalProject(clean), clean)
  assert.equal(canonicalProject(base(items)).intent, undefined)
})

test('newer schema intent passes through as opaque data and is never rewritten', () => {
  const items = [frame('a')]
  const future = {
    schemaVersion: 6,
    screens: { a: { code: 'SCR-011', future: 'retain me' } },
    future: ['retain'],
  }
  const p = base(items, future)
  assert.equal(isFutureIntent(future), true)
  assert.equal(validateProject(p), p)
  assert.equal(canonicalProject(p), p)
  assert.equal(p.intent, future)
  assert.deepEqual(edges(p, { type: 'contains' }), [])
  assert.deepEqual(targets(p, 'a'), [])
})

test('routes are validated by one rule at edit and import time', () => {
  assert.equal(routeProblem('/find?q=url(example)'), '')
  assert.equal(routeProblem('javascript:void(0)'), '')
  assert.match(routeProblem('/a\tb'), /control/)
  assert.match(routeProblem('x'.repeat(201)), /200/)
  let intent = ensureScreens(base([frame('a')]))
  intent = setScreen(intent, 'a', { route: '/ok' })
  assert.equal(setScreen(intent, 'a', { route: '/bad\nline' }).screens.a.route, '/ok')
  const edited = setScreen(intent, 'a', { route: '/find?q=url(example)' })
  // Whatever the inspector saves re-imports.
  validateProject(JSON.parse(JSON.stringify(base([frame('a')], edited))))
})

test('capacity: tombstones compact, the counter is kept and overflow is explicit', () => {
  const screens = {}
  for (let i = 1; i <= limits.list; i++)
    screens['old' + i] = { id: 'i' + i, code: 'SCR-' + String(i).padStart(3, '0'), deleted: true }
  const intent = { ...emptyIntent(), seq: { ...emptyIntent().seq, SCR: limits.list }, screens }
  intent.annotations = [{ code: 'ANN-001', screen: 'old1' }]
  const full = validateProject(base([], intent))
  const next = ensureScreens({ ...full, items: [frame('new')] })
  assert.equal(Object.keys(next.screens).length, limits.list)
  assert.equal(next.screens.new.code, 'SCR-' + (limits.list + 1))
  assert.equal(next.seq.SCR, limits.list + 1)
  assert.ok(next.screens.old1, 'a tombstone referenced by an annotation is kept')
  validateProject(base([frame('new')], next))
  const maxed = { ...emptyIntent(), seq: { ...emptyIntent().seq, SCR: limits.seq } }
  assert.throws(
    () => ensureScreens(base([frame('a')], maxed)),
    (e) => e.name === 'IntentCapacity',
  )
  assert.throws(
    () => allocate(maxed, 'SCR'),
    (e) => e.name === 'IntentCapacity',
  )
  assert.equal(ensureScreens(base([], maxed)), maxed)
})

test('extension fields are kept within budget and components keep their identity', () => {
  const items = [frame('a')]
  const intent = { ...ensureScreens(base(items)), plugin: { note: 'kept' } }
  intent.seq = { ...intent.seq, CMP: 2 }
  intent.components = [{ id: 'c', code: 'CMP-002', name: 'Button' }]
  const round = canonicalProject(validateProject(JSON.parse(JSON.stringify(base(items, intent)))))
  assert.deepEqual(round.intent.plugin, { note: 'kept' })
  // M9: a component is canonicalized to its full shape; id, code and name are kept.
  assert.deepEqual(round.intent.components.map((c) => [c.id, c.code, c.name]), [['c', 'CMP-002', 'Button']])
  assert.deepEqual(round.intent.components[0].states, {})
  assert.equal(round.intent.seq.CMP, 2)
  assert.equal(allocate(round.intent, 'CMP')[0], 'CMP-003')
  assert.equal(normalizeIntent({ schemaVersion: 1, extra: new Array(30000).fill(0) }).extra, undefined)
})

test('cycle checks and variant choices are linear on a 20,000-screen chain', () => {
  const n = limits.list
  const screens = {}
  for (let i = 0; i < n; i++) screens['s' + i] = i + 1 < n ? { variantOf: 's' + (i + 1) } : {}
  const intent = { ...emptyIntent(), screens }
  const frames = Object.keys(screens).map((k) => frame(k))
  let t = performance.now()
  assert.equal(validIntent(intent), true)
  assert.equal(variantCycles(screens).size, 0)
  assert.equal(variantChoices(intent, frames, 's0').length, n - 1)
  assert.equal(variantChoices(intent, frames, 's' + (n - 1)).length, 0)
  assert.equal(normalizeIntent(intent).screens.s0.variantOf, 's1')
  const ms = performance.now() - t
  assert.ok(ms < 1000, 'took ' + ms + ' ms')
  const looped = { ...screens, ['s' + (n - 1)]: { variantOf: 's0' } }
  t = performance.now()
  assert.equal(validIntent({ ...intent, screens: looped }), true)
  assert.equal(opaqueReason({ ...intent, screens: looped }), 'lossy')
  assert.equal(variantCycles(looped).size, n)
  assert.ok(performance.now() - t < 1000)
})

test('edges keep a layer whose ID equals a screen code apart from that screen', () => {
  const items = [
    frame('a'),
    frame('b', 500),
    { id: 'in-a', type: 'rect', x: 10, y: 10, w: 10, h: 10, link: 'b' },
    { id: 'SCR-001', type: 'rect', x: 1000, y: 10, w: 10, h: 10, link: 'b' },
  ]
  const p = base(items, ensureScreens(base(items)))
  const nav = edges(p, { type: 'navigates_to' })
  assert.deepEqual(
    nav.map((e) => [e.fromKind, e.from, e.fromCode, e.data.items]),
    [
      ['layer', 'SCR-001', undefined, ['SCR-001']],
      ['screen', 'a', 'SCR-001', ['in-a']],
    ],
  )
  assert.deepEqual(
    edges(p, { type: 'navigates_to', from: 'a' }).map((e) => e.data.items),
    [['in-a']],
  )
  const numeric = base([
    frame(1),
    frame(2, 500),
    { id: 'inside', type: 'rect', x: 10, y: 10, w: 5, h: 5, link: '2' },
  ])
  assert.deepEqual(
    edges(numeric, { type: 'navigates_to' }).map((e) => [e.from, e.to]),
    [['1', '2']],
  )
})
