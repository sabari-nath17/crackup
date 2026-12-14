import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyIntent,
  normalizeIntent,
  migrateIntent,
  validIntent,
  ensureScreens,
  canonicalProject,
  addAnnotation,
  setAnnotation,
  removeAnnotation,
  cleanAnnotation,
  clampRegion,
  pickScreen,
  regionIn,
  annotationRect,
  alignmentWarning,
  setAlignment,
  cropOf,
  raiseSeq,
  edges,
  targets,
  protects,
  actions,
  scopes,
  limits,
  schemaVersion,
  entries,
} from '../src/intent.ts'
import { validateProject } from '../src/io.js'
import { applyDelta, editDelta } from '../src/padEdits.js'

const frame = (id, x = 0, extra = {}) => ({ id, type: 'frame', name: id, x, y: 0, w: 400, h: 800, ...extra })
const base = (items, intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })
const coded = (items) => ensureScreens(base(items))

test('a new annotation has every default, a code and a clamped region', () => {
  const items = [frame('a')]
  const [a, intent] = addAnnotation(coded(items), { screen: 'a', region: [0.1, 0.2, 0.3, 0.4] }, 5)
  assert.deepEqual(a, {
    id: a.id,
    code: 'ANN-001',
    screen: 'a',
    region: [0.1, 0.2, 0.3, 0.4],
    action: 'Change',
    text: '',
    strict: false,
    priority: 'normal',
    status: 'open',
    affects: [],
    protects: [],
    ink: [],
    created: 5,
    updated: 5,
  })
  assert.equal(intent.seq.ANN, 1)
  assert.equal(intent.annotations[0], a)
  assert.equal(actions.length, 12)
  // The canonical result validates, survives JSON and keeps identity at the boundary.
  const p = base(items, intent)
  assert.equal(validateProject(JSON.parse(JSON.stringify(p))).intent.annotations[0].code, 'ANN-001')
  assert.equal(canonicalProject(p), p)
  // Preserve starts by protecting every scope.
  const [kept] = addAnnotation(intent, { screen: 'a', action: 'Preserve' })
  assert.deepEqual(kept.protects, [...scopes])
})

test('regions clamp to the unit square and pins have zero size', () => {
  assert.deepEqual(clampRegion([-1, 2, 5, 5]), [0, 1, 1, 0])
  assert.deepEqual(clampRegion([0.5, 0.5, 0.9, -3]), [0.5, 0.5, 0.5, 0])
  assert.deepEqual(clampRegion([NaN, Infinity, 'x', null]), [0, 0, 0, 0])
  assert.deepEqual(clampRegion('nope'), [0, 0, 1, 1])
  assert.deepEqual(clampRegion([1e308, -1e308, 1, 1]), [1, 0, 0, 1])
  const f = { x: 100, y: 50, w: 400, h: 800 }
  assert.deepEqual(regionIn({ x: 0, y: 0, w: 300, h: 450 }, f), [0, 0, 0.5, 0.5])
  assert.deepEqual(regionIn({ x: 300, y: 450, w: 0, h: 0 }, f), [0.5, 0.5, 0, 0])
  // Positions derive from the frame, so moving or resizing it moves the region.
  const a = cleanAnnotation({ screen: 'a', region: [0.25, 0.5, 0.5, 0.25] })
  assert.deepEqual(annotationRect(a, f), { x: 200, y: 450, w: 200, h: 200 })
  assert.deepEqual(annotationRect(a, { x: -50, y: 0, w: 800, h: 400 }), { x: 150, y: 200, w: 400, h: 100 })
  // Edits clamp too.
  const [n, i] = addAnnotation(coded([frame('a')]), { screen: 'a' })
  assert.deepEqual(
    setAnnotation(i, n.id, { region: [0.9, 0.9, 0.5, 0.5] }).annotations[0].region,
    [0.9, 0.9, 0.1, 0.1],
  )
})

test('a region straddling two frames goes to the larger overlap, a pin to the frame under it', () => {
  const a = frame('a', 0),
    b = frame('b', 400)
  // 100 px over a, 200 px over b.
  assert.equal(pickScreen([a, b], { x: 300, y: 10 }, { x: 300, y: 10, w: 300, h: 100 }), b)
  assert.equal(pickScreen([a, b], { x: 600, y: 10 }, { x: 200, y: 10, w: 300, h: 100 }), a)
  // Equal overlap: the frame under the start point.
  assert.equal(pickScreen([a, b], { x: 300, y: 10 }, { x: 300, y: 10, w: 200, h: 100 }), a)
  assert.equal(pickScreen([a, b], { x: 500, y: 10 }, { x: 300, y: 10, w: 200, h: 100 }), b)
  assert.equal(pickScreen([a, b], { x: 450, y: 400 }, { x: 450, y: 400, w: 0, h: 0 }), b)
  // Overlapping frames: the topmost one under a pin.
  const c = frame('c', 50)
  assert.equal(pickScreen([a, c], { x: 100, y: 100 }, { x: 100, y: 100, w: 0, h: 0 }), c)
  // Outside every frame nothing is picked.
  assert.equal(pickScreen([a, b], { x: 900, y: 10 }, { x: 900, y: 10, w: 0, h: 0 }), null)
  assert.equal(pickScreen([a, b], { x: 900, y: 10 }, { x: 900, y: 10, w: 50, h: 50 }), null)
  assert.equal(pickScreen([], { x: 0, y: 0 }, { x: 0, y: 0, w: 10, h: 10 }), null)
})

test('targets and protects edges are typed, filtered and deterministic', () => {
  const items = [frame('a'), frame('b', 500)]
  let intent = coded(items)
  let x, y, z
  ;[x, intent] = addAnnotation(intent, { id: 'n1', screen: 'b', region: [0, 0, 0.5, 0.5] })
  ;[y, intent] = addAnnotation(intent, { id: 'n2', screen: 'a', action: 'Preserve', protects: ['layout'] })
  ;[z, intent] = addAnnotation(intent, { id: 'n3', screen: 'gone' })
  const p = base(items, intent)
  const all = edges(p).filter((e) => e.type === 'targets' || e.type === 'protects')
  assert.deepEqual(
    all.map((e) => [e.type, e.from, e.fromKind, e.fromCode, e.to, e.toKind, e.toCode]),
    [
      ['targets', 'n1', 'annotation', 'ANN-001', 'b', 'screen', 'SCR-002'],
      ['targets', 'n2', 'annotation', 'ANN-002', 'a', 'screen', 'SCR-001'],
      ['protects', 'n2', 'annotation', 'ANN-002', 'a', 'screen', 'SCR-001'],
    ],
  )
  assert.deepEqual(all[0].data, { action: 'Change', region: [0, 0, 0.5, 0.5], strict: false })
  assert.deepEqual(all[2].data, { scopes: ['layout'], region: [0, 0, 1, 1] })
  assert.deepEqual(edges(p, { type: 'protects', to: 'b' }), [])
  assert.deepEqual(edges(p, { type: 'targets', from: 'n1', fromKind: 'annotation' }).length, 1)
  assert.deepEqual(edges(p, { type: 'targets', from: 'n1', fromKind: 'screen' }), [])
  // Same graph whatever the order of annotations or items.
  const shuffled = base([...items].reverse(), { ...intent, annotations: [...intent.annotations].reverse() })
  assert.deepEqual(edges(shuffled), edges(p))
  assert.equal(JSON.stringify(edges(p)), JSON.stringify(edges(structuredClone(p))))
  // The orphan has no edges. The query helpers still find annotations by screen.
  assert.equal(z.code, 'ANN-003')
  assert.deepEqual(
    targets(p, 'a').map((a) => a.code),
    ['ANN-002'],
  )
  assert.deepEqual(
    protects(p, 'a').map((a) => a.code),
    ['ANN-002'],
  )
  // An empty scope list on a Preserve means every scope.
  const bare = setAnnotation(intent, 'n2', { protects: [] })
  assert.deepEqual(edges(base(items, bare), { type: 'protects' })[0].data.scopes, [...scopes])
  void x
  void y
})

test('deleting a frame orphans its annotations, undo and reattach clear the flag', () => {
  const items = [frame('a'), frame('b', 500)]
  const [a, intent] = addAnnotation(coded(items), { screen: 'a' })
  const p = base(items, intent)
  const deleted = ensureScreens({ ...p, items: [frame('b', 500)] })
  assert.equal(deleted.annotations.length, 1)
  assert.equal(deleted.annotations[0].orphaned, true)
  assert.equal(deleted.annotations[0].code, a.code)
  assert.deepEqual(edges(base([frame('b', 500)], deleted), { type: 'targets' }), [])
  // Undo restores the frame: the restored state is reconciled the same way.
  const restored = ensureScreens({ ...p, items, intent: deleted })
  assert.equal(restored.annotations[0].orphaned, undefined)
  assert.equal(ensureScreens({ ...p, intent: restored }), restored)
  // Reattach to another screen keeps the code and region.
  const moved = ensureScreens({
    items: [frame('b', 500)],
    intent: setAnnotation(deleted, a.id, { screen: 'b' }),
  })
  assert.equal(moved.annotations[0].screen, 'b')
  assert.equal(moved.annotations[0].orphaned, undefined)
  assert.equal(moved.annotations[0].code, 'ANN-001')
  assert.deepEqual(removeAnnotation(moved, a.id).annotations, [])
  // Validation keeps an orphan instead of refusing the file.
  const file = validateProject(JSON.parse(JSON.stringify(base([frame('b', 500)], deleted))))
  assert.equal(canonicalProject(file).intent.annotations[0].orphaned, true)
  // An annotation that names a missing frame at the boundary becomes an orphan.
  const stale = canonicalProject(base(items, { ...intent, annotations: [{ ...a, screen: 'zz' }] }))
  assert.equal(stale.intent.annotations[0].orphaned, true)
})

test('annotation codes are never reused across undo, redo, branches and reload', () => {
  const items = [frame('a')]
  const start = coded(items)
  const [one, after] = addAnnotation(start, { screen: 'a' })
  assert.equal(one.code, 'ANN-001')
  // Undo restores `start`. The editor raises its counter to the current mark.
  const undone = raiseSeq(ensureScreens(base(items, start)), after.seq)
  const [two, branch] = addAnnotation(undone, { screen: 'a' })
  assert.equal(two.code, 'ANN-002')
  // Reload after the branch keeps the high-water mark.
  const reloaded = canonicalProject(JSON.parse(JSON.stringify(base(items, removeAnnotation(branch, two.id)))))
  assert.equal(addAnnotation(reloaded.intent, { screen: 'a' })[0].code, 'ANN-003')
  // Damaged counters rise above codes in use.
  const low = normalizeIntent({ ...after, seq: { ...after.seq, ANN: 0 } }, items)
  assert.equal(low.seq.ANN, 1)
  assert.equal(addAnnotation(low, { screen: 'a' })[0].code, 'ANN-002')
  // Capacity is explicit.
  assert.throws(
    () => addAnnotation({ ...start, seq: { ...start.seq, ANN: limits.seq } }, { screen: 'a' }),
    /ANN/,
  )
})

test('M1 data migrates: v1 annotations keep their code and gain a screen and defaults', () => {
  const m1 = {
    schemaVersion: 1,
    seq: { SCR: 2, ANN: 4 },
    screens: { a: { code: 'SCR-001' }, b: { code: 'SCR-002' } },
    annotations: [
      { code: 'ANN-003', target: 'b', action: 'Preserve', note: 'old field' },
      { code: 'ANN-004', targets: ['a', 'b'] },
      { code: 'ANN-003' },
      { id: 'x' },
    ],
  }
  const items = [frame('a'), frame('b', 500)]
  // Duplicate codes are refused at import, and repaired when read from storage.
  assert.equal(validIntent(m1, items), false)
  const clean = { ...m1, annotations: m1.annotations.filter((_, i) => i !== 2) }
  assert.equal(validIntent(clean, items), true)
  assert.ok(validateProject(base(items, clean)))
  assert.equal(migrateIntent(m1).schemaVersion, schemaVersion)
  assert.equal(migrateIntent(m1).annotations[0].screen, 'b')
  const p = canonicalProject(base(items, m1))
  const [first, second, dup, bare] = p.intent.annotations
  assert.equal(p.intent.schemaVersion, 2)
  assert.deepEqual(
    [first.code, first.screen, first.action, first.note],
    ['ANN-003', 'b', 'Preserve', undefined],
  )
  assert.deepEqual(
    [second.code, second.screen, second.action, second.status],
    ['ANN-004', 'a', 'Change', 'open'],
  )
  // The duplicate and the uncoded record get fresh codes above the highest.
  assert.deepEqual([dup.code, bare.code, bare.id], ['ANN-005', 'ANN-006', 'x'])
  assert.equal(dup.orphaned, true)
  assert.equal(p.intent.seq.ANN, 6)
  // Projects without intent load unchanged, and an untouched v2 file is stable.
  assert.equal(canonicalProject(base(items)).intent, undefined)
  assert.equal(canonicalProject(p), p)
})

test('a replacement screenshot warns only past a 5% aspect change', () => {
  assert.equal(alignmentWarning(0.5, 0.52), null)
  assert.equal(alignmentWarning(0.5, 0.525), null)
  assert.deepEqual(alignmentWarning(0.5, 0.53), { previous: 0.5, next: 0.53 })
  assert.deepEqual(alignmentWarning(1, 0.94), { previous: 1, next: 0.94 })
  assert.equal(alignmentWarning(1, 0.96), null)
  assert.equal(alignmentWarning(0, 1), null)
  assert.equal(alignmentWarning(NaN, 1), null)
  assert.deepEqual(alignmentWarning(0.5, 1, 1.5), null)
  const items = [frame('a')]
  const i = setAlignment(coded(items), 'a', alignmentWarning(0.5, 1))
  assert.deepEqual(i.screens.a.alignment, { previous: 0.5, next: 1 })
  assert.equal(validateProject(JSON.parse(JSON.stringify(base(items, i)))).intent.screens.a.alignment.next, 1)
  assert.equal(setAlignment(i, 'a', null).screens.a.alignment, undefined)
  const plain = coded(items)
  assert.equal(setAlignment(plain, 'a', null), plain)
  assert.equal(
    validIntent({ ...i, screens: { a: { ...i.screens.a, alignment: { previous: -1, next: 1 } } } }, items),
    false,
  )
})

test('promoting ink keeps the strokes and covers their bounds', () => {
  const items = [
    frame('a'),
    { id: 's1', type: 'ink', x: 40, y: 80, w: 120, h: 40, d: 'M0 0L1 1', vw: 1, vh: 1 },
  ]
  const ink = [items[1]]
  const f = pickScreen([items[0]], { x: 100, y: 100 }, ink[0])
  assert.equal(f, items[0])
  const [a, intent] = addAnnotation(coded(items), { screen: 'a', region: regionIn(ink[0], f), ink: ['s1'] })
  assert.deepEqual(a.region, [0.1, 0.1, 0.3, 0.05])
  assert.deepEqual(a.ink, ['s1'])
  const p = canonicalProject(base(items, intent))
  assert.deepEqual(p.intent.annotations[0].ink, ['s1'])
  // At a boundary, ink IDs that no longer exist are dropped. The annotation stays.
  const gone = canonicalProject(base([frame('a')], intent))
  assert.deepEqual(gone.intent.annotations[0].ink, [])
  assert.equal(gone.intent.annotations.length, 1)
})

test('hostile and malformed annotation input is refused or repaired', () => {
  const items = [frame('a')]
  const good = addAnnotation(coded(items), { screen: 'a' })[1]
  const ann = good.annotations[0]
  const bad = [
    { ...ann, action: 'Delete everything' },
    { ...ann, status: 'done' },
    { ...ann, priority: 'urgent' },
    { ...ann, strict: 'yes' },
    { ...ann, region: [0, 0, 1] },
    { ...ann, region: ['0', 0, 1, 1] },
    { ...ann, region: { x: 0 } },
    { ...ann, text: 'x'.repeat(limits.notes + 1) },
    { ...ann, text: { html: '<b>' } },
    { ...ann, affects: ['url(evil)'] },
    { ...ann, affects: new Array(limits.affects + 1).fill('a') },
    { ...ann, protects: ['everything'] },
    { ...ann, ink: ['bad id!'] },
    { ...ann, ink: new Array(limits.ink + 1).fill('a') },
    { ...ann, screen: '__proto__' },
    { ...ann, screen: 7 },
    { ...ann, code: 'REF-001' },
    { ...ann, code: 'ANN-0' },
    { ...ann, orphaned: 'true' },
    { ...ann, created: -5 },
    { ...ann, id: 'bad id!' },
  ]
  for (const a of bad) {
    const intent = { ...good, annotations: [a] }
    assert.equal(validIntent(intent, items), false, JSON.stringify(a).slice(0, 90))
    assert.throws(() => validateProject(base(items, intent)), /Invalid/)
  }
  assert.equal(validIntent({ ...good, annotations: [ann, { ...ann, id: 'other' }] }, items), false)
  assert.equal(validIntent({ ...good, annotations: new Array(limits.list + 1).fill({}) }, items), false)
  // Caught by the project-wide guard, outside the plain-text field.
  assert.throws(
    () => validateProject(base(items, { ...good, annotations: [{ ...ann, style: 'url(x)' }] })),
    /Invalid/,
  )
  assert.throws(
    () =>
      validateProject(
        base(items, {
          ...good,
          annotations: [{ ...ann, deep: JSON.parse('['.repeat(25) + ']'.repeat(25)) }],
        }),
      ),
    /Invalid/,
  )
  // Instruction text is plain text, so CSS-like words and markup are allowed and kept verbatim.
  const words = { ...good, annotations: [{ ...ann, text: 'Use url(x) and javascript: <script>' }] }
  assert.equal(
    validateProject(base(items, words)).intent.annotations[0].text,
    'Use url(x) and javascript: <script>',
  )
  // Out-of-range regions validate and are clamped. Unknown fields are dropped.
  const loose = { ...good, annotations: [{ ...ann, region: [-4, 0.5, 9, 9], extra: 1 }] }
  const fixed = canonicalProject(validateProject(base(items, loose))).intent.annotations[0]
  assert.deepEqual(fixed.region, [0, 0.5, 1, 0.5])
  assert.equal(fixed.extra, undefined)
  // Gaps are filled at the boundary.
  const sparse = canonicalProject(base(items, { ...good, annotations: [{ code: 'ANN-001', screen: 'a' }] }))
  assert.deepEqual(Object.keys(sparse.intent.annotations[0]), Object.keys(ann))
  // setAnnotation never changes the code, id or creation time.
  const same = setAnnotation(good, ann.id, { code: 'ANN-999', id: 'x', created: 99, text: 'ok' }, 7)
    .annotations[0]
  assert.deepEqual(
    [same.code, same.id, same.created, same.text, same.updated],
    [ann.code, ann.id, ann.created, 'ok', 7],
  )
  assert.equal(setAnnotation(good, ann.id, { text: '' }), good)
  assert.equal(setAnnotation(good, 'missing', { text: 'x' }), good)
})

test('image crops validate as a normalized rect and are reversible', () => {
  const img = (crop) => ({ id: 'i', type: 'image', x: 0, y: 0, w: 10, h: 10, src: 'x', crop })
  assert.deepEqual(cropOf(img([0.1, 0, 0.9, 0.75])), [0.1, 0, 0.9, 0.75])
  assert.equal(cropOf(img(undefined)), null)
  assert.equal(cropOf(img([0, 0, 0, 1])), null)
  const src =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const ok = base([{ ...img([0.1, 0, 0.9, 0.75]), src }])
  assert.ok(validateProject(ok))
  for (const crop of [[0, 0, 2, 1], [0.5, 0, 0.6, 1], [0, 0, 0, 1], [0, 0, 1], 'x', [-0.1, 0, 1, 1]])
    assert.throws(() => validateProject(base([{ ...img(crop), src }])), /Invalid/, JSON.stringify(crop))
  assert.throws(
    () => validateProject(base([{ id: 'r', type: 'rect', x: 0, y: 0, w: 1, h: 1, crop: [0, 0, 1, 1] }])),
    /Invalid/,
  )
})

test('pad edits never drop or corrupt annotations', () => {
  const items = [frame('a'), frame('b', 500), { id: 'r', type: 'rect', x: 10, y: 10, w: 20, h: 20 }]
  const [a, intent] = addAnnotation(coded(items), { screen: 'a', region: [0.1, 0.1, 0.2, 0.2], text: 'Keep' })
  const host = base(items, intent)
  // A pad move, a stroke and a frame delete. The delta never carries intent.
  for (const next of [
    items.map((o) => (o.id === 'r' ? { ...o, x: 50 } : o)),
    [...items, { id: 'ink', type: 'ink', x: 1, y: 1, w: 2, h: 2, d: 'M0 0L1 1', vw: 1, vh: 1 }],
    items.filter((o) => o.id !== 'a'),
  ]) {
    const delta = editDelta(host, { ...host, items: next })
    assert.equal(Object.hasOwn(delta, 'intent'), false)
    const changes = applyDelta(host, JSON.parse(JSON.stringify(delta)))
    assert.equal(Object.hasOwn(changes, 'intent'), false)
    // The host commit spreads the project, then reconciles intent.
    const committed = { ...host, ...changes }
    const after = ensureScreens(committed)
    assert.equal(after.annotations.length, 1)
    const { orphaned, ...rest } = after.annotations[0]
    assert.deepEqual(rest, a)
    assert.equal(orphaned, next.some((o) => o.id === 'a') ? undefined : true)
    validateProject(JSON.parse(JSON.stringify({ ...committed, intent: after })))
  }
  // A pad delta that tries to smuggle intent is ignored.
  const changes = applyDelta(host, { name: 'x', intent: { annotations: [] } })
  assert.equal(Object.hasOwn(changes, 'intent'), false)
})

test('edits respect the same budgets the importer enforces', () => {
  const items = [frame('a')]
  const good = coded(items)
  // Close to the entry budget, a new annotation is refused instead of saving a file import would reject.
  const heavy = { ...good, bulk: new Array(limits.extra - 1).fill(0) }
  const near = { ...heavy, groups: new Array(limits.list).fill(0).map(() => ({ n: new Array(21).fill(0) })) }
  assert.ok(entries(near) <= limits.total)
  assert.throws(() => {
    let i = near
    for (let n = 0; n < 2000; n++) i = addAnnotation(i, { screen: 'a' })[1]
  }, /as much intent/)
  // The annotation count limit holds too.
  const full = { ...good, annotations: new Array(limits.list).fill(0).map((_, n) => ({ id: 'n' + n })) }
  assert.throws(() => addAnnotation(full, { screen: 'a' }), /ANN/)
})
