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
  replaceShot,
  dismissAlignment,
  canonicalCode,
  intentCost,
  cloneAnnotations,
  localBounds,
  worldBounds,
  toWorld,
  visibleBox,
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
    protectedProperties: [],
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
  assert.deepEqual(all[2].data, { scopes: ['layout'], properties: [], region: [0, 0, 1, 1] })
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
  assert.equal(p.intent.schemaVersion, 4)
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
  // The baseline is the ratio the annotations were placed on. Drift adds up.
  const items = [frame('a'), frame('n', 0, { w: 100, h: 200 })]
  const [, annotated] = addAnnotation(coded(items), { screen: 'a' })
  let i = replaceShot(annotated, 'a', 400 / 800, 416 / 800)
  assert.deepEqual([i.screens.a.aspect, i.screens.a.alignment], [0.5, undefined])
  i = replaceShot(i, 'a', 416 / 800, 432 / 800)
  assert.deepEqual(i.screens.a.alignment, { previous: 0.5, next: 0.54 })
  i = replaceShot(i, 'a', 432 / 800, 600 / 800)
  assert.deepEqual(i.screens.a.alignment, { previous: 0.5, next: 0.75 })
  // Dismissing hides it and keeps the baseline. A new drift shows it again.
  i = dismissAlignment(i, 'a')
  assert.deepEqual([i.screens.a.aspect, i.screens.a.alignment.dismissed], [0.5, true])
  assert.equal(dismissAlignment(i, 'a'), i)
  i = replaceShot(i, 'a', 600 / 800, 620 / 800)
  assert.deepEqual(i.screens.a.alignment, { previous: 0.5, next: 0.775 })
  // Returning to the baseline clears the warning.
  i = replaceShot(i, 'a', 620 / 800, 400 / 800)
  assert.deepEqual([i.screens.a.aspect, i.screens.a.alignment], [0.5, undefined])
  // A screen without annotations adopts the new shape.
  const bare = replaceShot(annotated, 'n', 0.5, 1)
  assert.deepEqual([bare.screens.n.aspect, bare.screens.n.alignment], [1, undefined])
  // The warning lands on the screen named, not the first frame holding the image.
  const [, nested] = addAnnotation(annotated, { screen: 'n' })
  const both = replaceShot(nested, 'n', 0.5, 1)
  assert.deepEqual(
    [both.screens.n.alignment, both.screens.a.alignment],
    [{ previous: 0.5, next: 1 }, undefined],
  )
  const saved = replaceShot(dismissAlignment(both, 'n'), 'a', 0.5, 0.5)
  assert.deepEqual(
    canonicalProject(validateProject(JSON.parse(JSON.stringify(base(items, saved))))).intent.screens.n,
    saved.screens.n,
  )
  assert.equal(
    validIntent(
      { ...i, screens: { ...i.screens, a: { ...i.screens.a, alignment: { previous: -1, next: 1 } } } },
      items,
    ),
    false,
  )
  assert.equal(
    validIntent({ ...i, screens: { ...i.screens, a: { ...i.screens.a, aspect: 0 } } }, items),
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
  // M11: a pad delta carries intent only as record operations. A whole intent
  // smuggled in its place is refused, and never reaches the host.
  assert.throws(() => applyDelta(host, { name: 'x', intent: { annotations: [] } }), /Invalid drawing pad edit/)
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

test('budgets cover the canonical project, and near capacity frames still delete and restore', async () => {
  const { readProject } = await import('../src/io.js')
  const { createCode, exchange } = await import('../src/cloud.js')
  const items = [frame('f'), { id: 'r', type: 'rect', x: 1, y: 1, w: 20, h: 20 }]
  // Sparse records expand when defaults are filled: refused, not accepted then broken.
  const sparse = {
    schemaVersion: 2,
    annotations: Array.from({ length: 20000 }, (_, i) => ({ id: 'a' + i, screen: 'f' })),
    redactions: Array.from({ length: 16000 }, () => ({ data: Array(19).fill(0) })),
  }
  assert.ok(entries(sparse, 1e6) < limits.total)
  // An older file that cannot be upgraded within budget stays readable as it
  // is, read-only. The same records in the current schema are refused.
  const { isOpaqueIntent } = await import('../src/intent.ts')
  assert.equal(validIntent(sparse, items), true)
  assert.equal(isOpaqueIntent(sparse), true)
  const kept = await readProject(new Blob([JSON.stringify(base(items, sparse))]))
  assert.deepEqual(kept.intent, sparse)
  assert.equal(validIntent({ ...sparse, schemaVersion: 4 }, items), false)
  await assert.rejects(
    readProject(new Blob([JSON.stringify(base(items, { ...sparse, schemaVersion: 4 }))])),
    /Invalid/,
  )
  // A fixture just under the canonical budget survives every boundary.
  const [one] = addAnnotation(coded(items), { screen: 'f' })
  const per = entries({ x: [one] }) - 1
  const room = limits.total - intentCost(coded(items)) - 2
  const count = Math.min(limits.list - 1, Math.floor(room / (per + 1)))
  let near = coded(items)
  near = {
    ...near,
    seq: { ...near.seq, ANN: count },
    annotations: Array.from({ length: count }, (_, n) => ({
      ...one,
      id: 'n' + n,
      code: 'ANN-' + String(n + 1).padStart(3, '0'),
    })),
  }
  near.redactions = [{ fill: new Array(Math.max(0, limits.total - intentCost(near) - 5)).fill(0) }]
  assert.ok(intentCost(near) <= limits.total && intentCost(near) > limits.total - 10)
  const file = base(items, near)
  const first = await readProject(new Blob([JSON.stringify(file)]))
  const again = await readProject(new Blob([JSON.stringify(first)]))
  assert.deepEqual(again.intent, first.intent)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [again])
  const [unsealed] = (await exchange({ code }, 'GET')).projects
  assert.deepEqual(unsealed.intent, again.intent)
  // Deleting the frame orphans every annotation and restoring revives them, within budget.
  const gone = ensureScreens({ ...again, items: [items[1]] })
  assert.equal(intentCost(gone), intentCost(again.intent))
  validateProject(JSON.parse(JSON.stringify({ ...again, items: [items[1]], intent: gone })))
  const back = ensureScreens({ ...again, intent: gone })
  assert.equal(intentCost(back), intentCost(again.intent))
  // Growth is refused with a clear error instead of an unsaveable project.
  assert.throws(() => addAnnotation(again.intent, { screen: 'f' }), /as much intent/)
  assert.throws(() => ensureScreens({ ...again, items: [...items, frame('g', 500)] }), /as much intent/)
})

test('annotation IDs are unique and code spellings cannot alias', () => {
  const items = [frame('f')]
  const dup = {
    schemaVersion: 2,
    annotations: [
      { id: 'same', code: 'ANN-001', screen: 'f' },
      { id: 'same', code: 'ANN-002', screen: 'f' },
    ],
  }
  // A repeated ID nothing points at is an identity question, not a refusal.
  assert.equal(validIntent(dup, items), true)
  assert.ok(validateProject(base(items, dup)))
  // Repaired at storage boundaries: codes kept, the repeat gets a new ID.
  const fixed = canonicalProject(base(items, dup)).intent.annotations
  assert.deepEqual(
    fixed.map((a) => a.code),
    ['ANN-001', 'ANN-002'],
  )
  assert.equal(fixed[0].id, 'same')
  assert.notEqual(fixed[1].id, 'same')
  const p = base(items, canonicalProject(base(items, dup)).intent)
  assert.equal(new Set(edges(p, { type: 'targets' }).map((e) => e.from)).size, 2)
  assert.equal(removeAnnotation(p.intent, 'same').annotations.length, 1)
  // One spelling per number: at least three digits, no extra leading zeros.
  assert.equal(canonicalCode('ANN-0001', 'ANN'), 'ANN-001')
  assert.equal(canonicalCode('ANN-1234', 'ANN'), 'ANN-1234')
  assert.equal(canonicalCode('ANN-000', 'ANN'), '')
  const alias = {
    schemaVersion: 2,
    annotations: [
      { id: 'a', code: 'ANN-001', screen: 'f' },
      { id: 'b', code: 'ANN-0001', screen: 'f' },
    ],
  }
  assert.equal(validIntent(alias, items), false)
  // A unique legacy spelling imports and is re-spelled at the file boundary.
  const legacy = { schemaVersion: 2, annotations: [{ id: 'b', code: 'ANN-0007', screen: 'f' }] }
  assert.equal(validIntent(legacy, items), true)
  assert.equal(validIntent({ schemaVersion: 2, screens: { f: { code: 'SCR-0001' } } }, items), true)
  assert.equal(
    validIntent(
      { schemaVersion: 2, screens: { f: { code: 'SCR-0001' }, g: { code: 'SCR-001', deleted: true } } },
      items,
    ),
    false,
  )
  const repaired = canonicalProject(base(items, alias)).intent
  assert.deepEqual(
    repaired.annotations.map((a) => a.code),
    ['ANN-001', 'ANN-002'],
  )
  const respelled = canonicalProject(
    base(items, { schemaVersion: 2, annotations: [{ id: 'b', code: 'ANN-0007', screen: 'f' }] }),
  ).intent
  assert.deepEqual([respelled.annotations[0].code, respelled.seq.ANN], ['ANN-007', 7])
})

test('legacy and newer annotation payloads get the generic data checks', async () => {
  const items = [frame('f')]
  const legacy = {
    schemaVersion: 1,
    annotations: [{ id: 'old', code: 'ANN-019', target: 'f', text: { value: 'old' } }],
  }
  const future = {
    schemaVersion: 5,
    annotations: [{ id: 'x', code: 'ANN-022', screen: 'f', text: { plain: 'Rich' } }],
  }
  assert.ok(validateProject(base(items, legacy)))
  assert.ok(validateProject(base(items, future)))
  assert.equal(canonicalProject(base(items, legacy)).intent.annotations[0].code, 'ANN-019')
  assert.equal(canonicalProject(base(items, future)).intent, future)
  for (const bad of [
    { schemaVersion: 5, annotations: [{ id: 'x', text: Infinity }] },
    { schemaVersion: 1, annotations: [{ code: 'ANN-001', text: NaN }] },
    { schemaVersion: 5, annotations: [{ id: 'x', text: { css: 'url(evil)' } }] },
    { schemaVersion: 1, annotations: [{ code: 'ANN-001', style: 'url(evil)' }] },
  ])
    assert.throws(() => validateProject(base(items, bad)), /Invalid/, JSON.stringify(bad))
  // Supported v2 text stays plain text and must be a string.
  assert.throws(
    () =>
      validateProject(
        base(items, { schemaVersion: 2, annotations: [{ id: 'x', screen: 'f', text: { a: 1 } }] }),
      ),
    /Invalid/,
  )
  // Both survive the encrypted cloud exchange.
  const { createCode, exchange } = await import('../src/cloud.js')
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [
    { ...base(items, legacy), id: 'l' },
    { ...base(items, future), id: 'n' },
  ])
  const [l, n] = (await exchange({ code }, 'GET')).projects
  assert.equal(l.intent.schemaVersion, 4)
  assert.deepEqual(n.intent, future)
})

test('Preserve records protected properties, and empty lists mean everything', () => {
  const items = [frame('f')]
  let [a, i] = addAnnotation(coded(items), {
    screen: 'f',
    action: 'Preserve',
    protectedProperties: ['color', 'copy', 'bad(x)'],
  })
  assert.deepEqual(a.protectedProperties, ['color', 'copy'])
  const edge = edges(base(items, i), { type: 'protects' })[0]
  assert.deepEqual(edge.data, { scopes: [...scopes], properties: ['color', 'copy'], region: [0, 0, 1, 1] })
  i = setAnnotation(i, a.id, { protects: [], protectedProperties: [] })
  assert.deepEqual(edges(base(items, i), { type: 'protects' })[0].data.properties, [])
  assert.deepEqual(edges(base(items, i), { type: 'protects' })[0].data.scopes, [...scopes])
  assert.equal(
    validIntent({ ...i, annotations: [{ ...i.annotations[0], protectedProperties: ['url(x)'] }] }, items),
    false,
  )
})

test('rotated frames use one frame-local transform for hits, regions and promotion', () => {
  const f = frame('f', 0, { rotation: 90 })
  // Local [0.1, 0.1] of a 400x800 frame turned 90 degrees about (200, 400).
  const p = toWorld({ x: 40, y: 80 }, f)
  assert.deepEqual([Math.round(p.x), Math.round(p.y)], [520, 240])
  assert.equal(pickScreen([f], p, { ...p, w: 0, h: 0 }), f)
  assert.deepEqual(regionIn({ ...p, w: 0, h: 0 }, f), [0.1, 0.1, 0, 0])
  // An unrotated hit test would miss: (520, 240) lies outside the box 0..400.
  assert.equal(pickScreen([frame('g')], p, { ...p, w: 0, h: 0 }), null)
  // A 200x20 stroke turned 90 degrees is tall as drawn, and the region follows.
  const ink = { x: 80, y: 250, w: 200, h: 20, rotation: 90 }
  const b = worldBounds(ink)
  assert.deepEqual([Math.round(b.w), Math.round(b.h)], [20, 200])
  const plainFrame = frame('g')
  assert.deepEqual(regionIn(b, plainFrame), [0.425, 0.2, 0.05, 0.25])
  const local = localBounds(b, f)
  assert.deepEqual([Math.round(local.w), Math.round(local.h)], [200, 20])
})

test('a duplicated screen copies its annotations with new IDs, codes and ink', () => {
  const items = [frame('f'), frame('g', 500)]
  let [a, i] = addAnnotation(coded(items), { screen: 'f', text: 'Copy me', ink: ['s1'] })
  ;[, i] = addAnnotation(i, { screen: 'g' })
  const next = cloneAnnotations(
    i,
    new Map([['f', 'f2']]),
    new Map([
      ['f', 'f2'],
      ['s1', 's2'],
    ]),
    9,
  )
  assert.equal(next.annotations.length, 3)
  const copy = next.annotations[2]
  assert.deepEqual(
    [copy.screen, copy.code, copy.text, copy.ink, copy.created],
    ['f2', 'ANN-003', 'Copy me', ['s2'], 9],
  )
  assert.notEqual(copy.id, a.id)
  assert.equal(next.annotations[0], i.annotations[0])
})

test('the visible box of a cropped image', () => {
  const o = { type: 'image', x: 100, y: 0, w: 400, h: 800, crop: [0.5, 0, 0.5, 1] }
  assert.deepEqual(visibleBox(o), { x: 300, y: 0, w: 200, h: 800 })
  assert.equal(visibleBox({ ...o, crop: undefined }).x, 100)
  assert.equal(visibleBox({ ...o, type: 'rect' }).x, 100)
})

test('undo history holds a bounded amount of replaced screenshots', async () => {
  const { trimHistory, heldBytes, shareSource } = await import('../src/history.js')
  const shot = (src) => ({ items: [{ id: 'i', type: 'image', src }] })
  const history = { past: ['a', 'b', 'c', 'd'].map((c) => shot(c.repeat(100))), future: [] }
  const current = shot('e'.repeat(100)).items
  assert.equal(heldBytes(history.past, current), 400)
  // Identical sources count once, and the live one costs nothing.
  assert.equal(heldBytes([...history.past, shot('a'.repeat(100)), shot('e'.repeat(100))], current), 400)
  assert.equal(trimHistory(history, current, 250), 2)
  assert.equal(history.past.length, 2)
  assert.equal(heldBytes(history.past, current), 200)
  assert.equal(trimHistory(history, current, 250), 0)
  const big = 'x'.repeat(50)
  assert.equal(shareSource('x'.repeat(50), [shot(big)]), big)
  assert.equal(shareSource('y', [shot(big)]), 'y')
})

// Round 2 of the review.
test('A: lifecycle edits at capacity are refused, ratios keep full precision and thin rasters are refused', async () => {
  const { intentProblem, usableAspect } = await import('../src/intent.ts')
  const { readProject } = await import('../src/io.js')
  const { createCode, exchange } = await import('../src/cloud.js')
  const items = [frame('f'), { id: 'r', type: 'rect', x: 1, y: 1, w: 20, h: 20 }]
  const [, bare] = addAnnotation(coded(items), { screen: 'f' })
  const full = { ...bare, redactions: [{ fill: new Array(limits.total - intentCost(bare) - 2).fill(0) }] }
  assert.equal(intentCost(full), limits.total)
  assert.equal(intentProblem(full, items), '')
  // Replacing the screenshot adds aspect and alignment, which would not re-import.
  // The pure helper refuses on its own, whoever calls it.
  assert.throws(() => replaceShot(full, 'f', 0.5, 500 / 800), (e) => e.name === 'IntentCapacity')
  // Room for the replacement but not its dismissal.
  const roomy = { ...bare, redactions: [{ fill: new Array(limits.total - intentCost(bare) - 2 - 4).fill(0) }] }
  const once = replaceShot(roomy, 'f', 0.5, 500 / 800)
  assert.equal(intentProblem(once, items), '')
  assert.throws(() => dismissAlignment(once, 'f'), /as much intent/)
  // Every accepted lifecycle result exports, re-imports and seals.
  const file = { ...base(items, once) }
  const back = await readProject(new Blob([JSON.stringify(file)]))
  assert.deepEqual(back.intent.screens.f, once.screens.f)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [back])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent, back.intent)
  // Extreme but usable ratios are stored exactly and round-trip.
  const [, small] = addAnnotation(coded(items), { screen: 'f' })
  // An unannotated screen adopts the exact ratio, not a rounded one.
  assert.equal(replaceShot(coded(items), 'f', 0.5, 401 / 799).screens.f.aspect, 401 / 799)
  for (const r of [1 / 999, 999]) {
    const i = replaceShot(small, 'f', 0.5, r)
    assert.equal(i.screens.f.alignment.next, r)
    assert.equal(intentProblem(i, items), '')
    const again = await readProject(new Blob([JSON.stringify(base(items, i))]))
    assert.equal(again.intent.screens.f.alignment.next, r)
  }
  // A 1 x 25,000 raster is refused before it can store a degenerate ratio.
  assert.equal(usableAspect(1 / 25000), false)
  assert.equal(usableAspect(0), false)
  assert.equal(usableAspect(1 / 1000), true)
  assert.equal(replaceShot(small, 'f', 0.5, 0), small)
  assert.equal(validIntent({ ...small, screens: { f: { ...small.screens.f, aspect: 4e-5 } } }, items), false)
})

test('B: the newest undo and redo steps survive the screenshot cap', async () => {
  const { trimHistory, heldBytes } = await import('../src/history.js')
  const shot = (c, n = 100) => ({ items: [{ id: 'i', type: 'image', src: c.repeat(n) }] })
  // A replacement whose outgoing source alone is over the cap stays undoable.
  const history = { past: [shot('a'), shot('b', 1000)], future: [] }
  assert.equal(trimHistory(history, shot('c').items, 500), 1)
  assert.equal(history.past.length, 1)
  assert.equal(history.past[0].items[0].src[0], 'b')
  // The cap counts redo too, and keeps the next redo step.
  const travel = { past: [shot('a'), shot('b')], future: [shot('x'), shot('y', 1000)] }
  assert.equal(heldBytes([...travel.past, ...travel.future], shot('c').items), 1300)
  trimHistory(travel, shot('c').items, 500)
  assert.deepEqual(
    [travel.past.map((p) => p.items[0].src[0]), travel.future.map((p) => p.items[0].src[0])],
    [['b'], ['y']],
  )
})

test('C: rotated frames pick by the clipped drag polygon, with edge tolerance', () => {
  const d = { id: 'a', type: 'frame', x: 0, y: 0, w: 100, h: 100, rotation: 45 }
  // Entirely right of the turned frame, whose rightmost point is x = 120.71.
  const outside = { x: 122, y: 40, w: 20, h: 20 }
  assert.equal(pickScreen([d], outside, outside), null)
  // Every exact corner pin picks the frame despite floating-point drift.
  for (const [x, y] of [
    [0, 0],
    [100, 0],
    [0, 100],
    [100, 100],
  ]) {
    const p = toWorld({ x, y }, d)
    assert.equal(pickScreen([d], p, { ...p, w: 0, h: 0 }), d, JSON.stringify([x, y]))
  }
  // A drag over the right corner only keeps the part inside the frame.
  const over = { x: 100, y: 40, w: 30, h: 20 }
  assert.equal(pickScreen([d], over, over), d)
  const r = regionIn(over, d)
  assert.ok(r[0] + r[2] <= 1 && r[1] >= 0 && r[2] > 0 && r[3] > 0)
  // A rotated crop's visible box turns about the image centre.
  const img = { type: 'image', x: 0, y: 0, w: 600, h: 150, rotation: 90, crop: [0, 0, 0.5, 1] }
  const v = visibleBox(img)
  assert.deepEqual(
    [Math.round(v.x), Math.round(v.y), Math.round(v.w), Math.round(v.h)],
    [225, -225, 150, 300],
  )
})

test('D: rotated frames own the screenshots drawn inside them', async () => {
  const { inScreen } = await import('../src/intent.ts')
  const f = { id: 'a', type: 'frame', x: 0, y: 0, w: 400, h: 800, rotation: 90 }
  const shot = { id: 's', type: 'image', x: 325, y: 165, w: 350, h: 470 }
  // Centre (500, 400) lies outside the unrotated box but inside the frame as drawn.
  assert.equal(inScreen(shot, f), true)
  assert.equal(inScreen(shot, { ...f, rotation: 0 }), false)
  assert.equal(inScreen({ ...shot, type: 'frame' }, f), false)
})

test('E: a duplicated screen keeps its screenshot baseline and warning', () => {
  const items = [frame('f')]
  let [, i] = addAnnotation(coded(items), { screen: 'f' })
  i = dismissAlignment(replaceShot(i, 'f', 0.5, 0.75), 'f')
  const next = cloneAnnotations(i, new Map([['f', 'f2']]), new Map([['f', 'f2']]))
  assert.deepEqual(next.screens.f2, {
    aspect: 0.5,
    alignment: { previous: 0.5, next: 0.75, dismissed: true },
  })
  const coded2 = ensureScreens(base([frame('f'), frame('f2', 500)], next))
  assert.equal(coded2.screens.f2.code, 'SCR-002')
  assert.equal(coded2.screens.f2.aspect, 0.5)
  // Its next replacement measures from the original baseline.
  assert.deepEqual(replaceShot(coded2, 'f2', 0.75, 0.5).screens.f2.alignment, undefined)
})

test('F: unique legacy code spellings import and are re-spelled, collisions are refused', async () => {
  const { readProject } = await import('../src/io.js')
  const items = [frame('f')]
  const file = (annotations) =>
    new Blob([JSON.stringify(base(items, { schemaVersion: 2, seq: { ANN: 7 }, annotations }))])
  const p = await readProject(file([{ id: 'x', code: 'ANN-0007', screen: 'f' }]))
  assert.deepEqual([p.intent.annotations[0].code, p.intent.seq.ANN], ['ANN-007', 7])
  await assert.rejects(
    readProject(
      file([
        { id: 'x', code: 'ANN-0007', screen: 'f' },
        { id: 'y', code: 'ANN-007', screen: 'f' },
      ]),
    ),
    /Invalid/,
  )
})
