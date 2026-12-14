import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyIntent,
  ensureScreens,
  canonicalProject,
  normalizeIntent,
  migrateIntent,
  validIntent,
  edges,
  addAnnotation,
  removeAnnotation,
  markReference,
  setReference,
  removeReference,
  addLink,
  setLink,
  removeLink,
  replaceShot,
  dismissAlignment,
  cloneAnnotations,
  setAnnotation,
  setScreen,
  applyIntent,
  intentCost,
  sourceProblem,
  traits,
  traitGroups,
  limits,
  schemaVersion,
  references,
  referenceFor,
} from '../src/intent.ts'
import { describeLink, linkConflicts, focusSet } from '../src/references.ts'
import { validateProject, readProject } from '../src/io.js'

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
const img = (id, x = 1000, extra = {}) => ({
  id,
  type: 'image',
  name: 'Shot ' + id,
  x,
  y: 0,
  w: 300,
  h: 200,
  src: 'x',
  ...extra,
})
const base = (items, intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })
const json = (v) => JSON.parse(JSON.stringify(v))
// A valid PNG so validateProject accepts image layers.
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const items = () => [
  frame('s1'),
  frame('s2', 500),
  img('i1', 1000, { src: png }),
  img('i2', 1400, { src: png }),
]
function setup() {
  const list = items()
  let intent = ensureScreens(base(list))
  let r1, r2, a
  ;[r1, intent] = markReference(
    intent,
    'i1',
    { kind: 'website', title: 'Stripe', source: 'https://stripe.com/pricing' },
    1,
  )
  ;[r2, intent] = markReference(intent, 'i2', {}, 1)
  ;[a, intent] = addAnnotation(intent, { screen: 's1', region: [0.1, 0.1, 0.2, 0.2] }, 1)
  return { list, intent, r1, r2, a }
}

test('the shared guard canonicalizes, and refuses past budget or invalid results', () => {
  const { list, intent } = setup()
  const p = base(list, intent)
  const ok = applyIntent(p, (i) => i)
  assert.equal(ok.ok, true)
  // A function result over budget is refused with a typed reason.
  const fat = applyIntent(p, (i) => ({ ...i, redactions: [{ fill: new Array(limits.total).fill(0) }] }))
  assert.deepEqual([fat.ok, fat.reason], [false, 'budget'])
  // An unreadable result is refused too.
  const bad = applyIntent(p, (i) => ({
    ...i,
    screens: { ...i.screens, s1: { ...i.screens.s1, theme: 'sepia' } },
  }))
  assert.deepEqual([bad.ok, bad.reason], [false, 'invalid'])
  // Helper errors become refusals, never exceptions.
  const thrown = applyIntent(p, () => {
    throw Object.assign(new Error('full'), { name: 'IntentCapacity' })
  })
  assert.deepEqual([thrown.ok, thrown.reason], [false, 'budget'])
})

test('every persisting helper refuses growth past budget when called directly', () => {
  const { list, intent, r1, a } = setup()
  const [l, linked] = addLink(intent, { ref: r1.id, target: { kind: 'screen', id: 's1' } })
  const pad = (i) => ({ ...i, redactions: [{ fill: new Array(limits.total - intentCost(i) - 2).fill(0) }] })
  const full = pad(ensureScreens(base(list, replaceShot(linked, 's1', 0.5, 0.75))))
  assert.equal(intentCost(full), limits.total)
  const cap = (e) => e.name === 'IntentCapacity'
  for (const [name, f] of Object.entries({
    replaceShot: () => replaceShot(full, 's2', 0.5, 0.9),
    dismissAlignment: () => dismissAlignment(full, 's1'),
    cloneAnnotations: () => cloneAnnotations(full, new Map([['s1', 's3']]), new Map()),
    addAnnotation: () => addAnnotation(full, { screen: 's1' }),
    setAnnotation: () => setAnnotation(full, a.id, { affects: ['color', 'size'] }),
    setScreen: () => setScreen(full, 's1', { name: 'Longer name' }),
    markReference: () => markReference(full, 's2'),
    setReference: () => setReference(full, r1.id, { crop: [0, 0, 0.5, 0.5] }),
    addLink: () => addLink(full, { ref: r1.id, target: { kind: 'screen', id: 's2' } }),
    setLink: () => setLink(full, l.id, { adopt: ['layout', 'motion'] }),
  }))
    assert.throws(f, cap, name)
  // Shrinking edits still work at capacity.
  assert.ok(removeLink(full, l.id).links.length === 0)
  assert.ok(removeReference(full, r1.id).references.length === 1)
})

test('references and links have a canonical, validated shape', () => {
  const { list, intent, r1, r2, a } = setup()
  assert.deepEqual(r1, {
    id: r1.id,
    code: 'REF-001',
    item: 'i1',
    kind: 'website',
    title: 'Stripe',
    created: 1,
    updated: 1,
    source: 'https://stripe.com/pricing',
  })
  assert.equal(r2.code, 'REF-002')
  assert.equal(markReference(intent, 'i1')[0], intent.references[0])
  assert.equal(referenceFor(intent, 'i2').id, r2.id)
  let [l, i] = addLink(intent, {
    ref: r1.id,
    target: { kind: 'screen', id: 's1' },
    adopt: ['motion', 'layout', 'bogus'],
  })
  assert.deepEqual(l.adopt, ['layout', 'motion'])
  assert.deepEqual(Object.keys(l), ['id', 'ref', 'target', 'adopt', 'scope'])
  // The same pair returns the existing link. Multiple references per target are fine.
  assert.equal(addLink(i, { ref: r1.id, target: { kind: 'screen', id: 's1' } })[0], l)
  ;[, i] = addLink(i, { ref: r2.id, target: { kind: 'screen', id: 's1' }, adopt: ['layout'] })
  ;[, i] = addLink(i, { ref: r1.id, target: { kind: 'annotation', id: a.id } })
  assert.equal(i.links.length, 3)
  assert.deepEqual(
    references(base(list, i), 's1')
      .map((r) => r.code)
      .sort(),
    ['REF-001', 'REF-002'],
  )
  const p = base(list, i)
  assert.equal(canonicalProject(json(validateProject(json(p)))).intent.links.length, 3)
  assert.equal(canonicalProject(p), p)
  // Removing an annotation removes links into it. Removing a reference removes its links.
  assert.equal(removeAnnotation(i, a.id).links.length, 2)
  assert.equal(removeReference(i, r1.id).links.length, 1)
  // A deleted item orphans the reference, and undo revives it.
  const gone = ensureScreens(
    base(
      list.filter((o) => o.id !== 'i1'),
      i,
    ),
  )
  assert.equal(gone.references[0].orphaned, true)
  assert.equal(
    edges(
      base(
        list.filter((o) => o.id !== 'i1'),
        gone,
      ),
      { type: 'references' },
    ).every((e) => e.from !== r1.id),
    true,
  )
  assert.equal(ensureScreens(base(list, gone)).references[0].orphaned, undefined)
  // Edits keep code, item and id. Crop clamps. Bad sources are ignored.
  const s = setReference(
    i,
    r1.id,
    { code: 'REF-999', item: 'x', crop: [0.5, 0.5, 2, 2], source: 'javascript:alert(1)' },
    5,
  )
  assert.deepEqual(
    [s.references[0].code, s.references[0].item, s.references[0].crop, s.references[0].source],
    ['REF-001', 'i1', [0.5, 0.5, 0.5, 0.5], 'https://stripe.com/pricing'],
  )
  assert.equal(setReference(s, r1.id, { crop: null }).references[0].crop, undefined)
})

test('schema 3 migrates loose v2 references into references and links', () => {
  assert.equal(schemaVersion, 4)
  const v2 = {
    schemaVersion: 2,
    screens: { s1: { code: 'SCR-001' } },
    references: [{ code: 'REF-004', targets: ['s1'], id: 'old' }],
  }
  const m = migrateIntent(v2)
  assert.equal(m.schemaVersion, 4)
  assert.deepEqual(m.links, [{ id: 'link-1', ref: 'old', target: { kind: 'screen', id: 's1' } }])
  const list = items()
  assert.ok(validIntent(v2, list))
  const p = canonicalProject(validateProject(base(list, v2)))
  assert.deepEqual([p.intent.references[0].code, p.intent.references[0].orphaned], ['REF-004', true])
  assert.equal(p.intent.links.length, 1)
  assert.deepEqual(emptyIntent().links, [])
  // A v2 project without references gains empty lists.
  assert.deepEqual(normalizeIntent({ schemaVersion: 2 }).links, [])
})

test('source URLs: http and https only, and compatible with the data check', () => {
  for (const ok of ['https://stripe.com/pricing', 'http://localhost:3000/a?b=c#d', 'https://例え.jp/'])
    assert.equal(sourceProblem(ok), '', ok)
  for (const bad of [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>',
    'file:///etc/passwd',
    'ftp://x.com',
    'vbscript:x',
    'https://x.com/url(evil)',
    'https://user:pass@x.com',
    'https://x.com/a b',
    'stripe.com',
    '',
    'https://x.com/' + 'a'.repeat(limits.source),
    7,
  ])
    assert.notEqual(sourceProblem(bad), '', String(bad))
  // Whatever the inspector saves re-imports.
  const { list, intent, r1 } = setup()
  validateProject(json(base(list, setReference(intent, r1.id, { source: 'https://a.com/x?q=1' }))))
})

test('hostile and malformed references and links are refused or repaired', async () => {
  const { list, intent, r1, a } = setup()
  const [l, linked] = addLink(intent, { ref: r1.id, target: { kind: 'annotation', id: a.id } })
  const ref = linked.references[0]
  const bad = [
    { references: [{ ...ref, kind: 'poster' }] },
    { references: [{ ...ref, title: 'x'.repeat(201) }] },
    { references: [{ ...ref, crop: [0, 0, 0, 1] }] },
    { references: [{ ...ref, item: '__proto__' }] },
    { references: [{ ...ref, code: 'ANN-001' }] },
    { references: [ref, { ...ref, id: 'other', code: 'REF-0001' }] },
    { links: [{ ...l, adopt: ['layout', 'vibes'] }] },
    { links: [{ ...l, target: { kind: 'page', id: 's1' } }] },
    { links: [{ ...l, target: { kind: 'screen' } }] },
    { links: [{ ...l, scope: 'everything' }] },
    { links: [{ ...l, note: { html: '<b>' } }] },
    { links: new Array(limits.list + 1).fill(l) },
  ]
  for (const b of bad) {
    const i = { ...linked, ...b }
    assert.throws(() => validateProject(base(list, i)), /Invalid/, JSON.stringify(b).slice(0, 90))
  }
  // Identity and relationship questions follow the survival policy instead:
  // a repeated reference ID that links name, or two links merged into one,
  // open opaque; a repeated link ID nothing names is repaired.
  const { opaqueReason } = await import('../src/intent.ts')
  for (const [b, reason] of [
    [{ references: [ref, { ...ref, code: 'REF-009' }] }, 'lossy'],
    [{ links: [l, { ...l, id: 'other' }] }, 'lossy'],
    [{ links: [l, { ...l, target: { kind: 'screen', id: 's2' } }] }, ''],
  ]) {
    const i = { ...linked, ...b }
    assert.ok(validateProject(base(list, i)), JSON.stringify(b).slice(0, 90))
    assert.equal(opaqueReason(i, list), reason, JSON.stringify(b).slice(0, 90))
  }
  // Plain-text title and note accept CSS-like words. Unknown fields go.
  const words = {
    ...linked,
    references: [{ ...ref, title: 'Uses url(x) fonts', extra: 1 }],
    links: [{ ...l, note: 'javascript: nothing' }],
  }
  const back = canonicalProject(validateProject(json(base(list, words))))
  assert.equal(back.intent.references[0].title, 'Uses url(x) fonts')
  assert.equal(back.intent.references[0].extra, undefined)
  assert.equal(back.intent.links[0].note, 'javascript: nothing')
  // Storage repair: links to unknown references or annotations go, duplicates merge.
  const repaired = normalizeIntent(
    {
      ...linked,
      links: [
        { ...l, adopt: ['layout'] },
        { ...l, id: 'dup', adopt: ['motion'] },
        { ...l, id: 'x', ref: 'nope' },
        { ...l, id: 'y', target: { kind: 'annotation', id: 'gone' } },
      ],
    },
    list,
  )
  assert.equal(repaired.links.length, 1)
  assert.deepEqual(repaired.links[0].adopt, ['layout', 'motion'])
  // Newer schemas stay opaque, legacy loose records get generic checks.
  assert.ok(validateProject(base(list, { schemaVersion: 5, links: [{ any: { shape: 1 } }] })))
  assert.throws(() => validateProject(base(list, { schemaVersion: 5, links: [{ n: Infinity }] })), /Invalid/)
  assert.throws(
    () =>
      validateProject(base(list, { schemaVersion: 2, references: [{ code: 'REF-001', title: 'url(x)' }] })),
    /Invalid/,
  )
})

test('the references edge is typed, carries traits and is deterministic', () => {
  const { list, intent, r1, r2, a } = setup()
  let i = intent
  ;[, i] = addLink(i, { ref: r2.id, target: { kind: 'screen', id: 's1' }, adopt: ['colors'] })
  ;[, i] = addLink(i, {
    ref: r1.id,
    target: { kind: 'annotation', id: a.id },
    adopt: ['motion', 'spacing'],
    scope: 'variants',
  })
  i = setReference(i, r1.id, { crop: [0, 0, 0.5, 1] })
  const p = base(list, i)
  const e = edges(p, { type: 'references' })
  assert.deepEqual(
    e.map((x) => [x.from, x.fromCode, x.toKind, x.toCode, x.data.adopt, x.data.scope]),
    [
      [r1.id, 'REF-001', 'annotation', 'ANN-001', ['spacing', 'motion'], 'target'],
      [r2.id, 'REF-002', 'screen', 'SCR-001', ['colors'], 'target'],
    ].sort((x, y) => (x[0] < y[0] ? -1 : 1)),
  )
  assert.deepEqual(e.find((x) => x.from === r1.id).data.crop, [0, 0, 0.5, 1])
  const shuffled = base([...list].reverse(), {
    ...i,
    links: [...i.links].reverse(),
    references: [...i.references].reverse(),
  })
  assert.deepEqual(edges(shuffled, { type: 'references' }), e)
  // Orphaned references and deleted targets give no edges.
  assert.deepEqual(
    edges(
      base(
        list.filter((o) => o.id !== 's1'),
        i,
      ),
      { type: 'references', toKind: 'screen' },
    ),
    [],
  )
})

test('describeLink covers every class of sentence', () => {
  const { list, intent, r1, a } = setup()
  const p = (i) => base(list, i)
  const say = (fields, i = intent) => {
    const [l, next] = addLink(i, { ref: r1.id, target: { kind: 'screen', id: 's1' }, ...fields })
    return describeLink(p(next), l)
  }
  assert.equal(say({}), 'Use REF-001 Stripe as context for SCR-001 Frame s1. Adopt no properties from it.')
  assert.equal(
    say({ adopt: ['spacing'] }),
    'Adopt spacing from REF-001 Stripe. Preserve all other properties of SCR-001 Frame s1.',
  )
  assert.equal(
    say({ adopt: ['motion', 'layout'] }),
    'Adopt layout and motion from REF-001 Stripe. Preserve all other properties of SCR-001 Frame s1.',
  )
  assert.equal(
    say({ adopt: ['motion', 'spacing', 'layout'] }),
    'Adopt layout, spacing and motion from REF-001 Stripe. Preserve all other properties of SCR-001 Frame s1.',
  )
  assert.equal(
    say({ adopt: [...traits] }),
    'Adopt every listed property from REF-001 Stripe for SCR-001 Frame s1.',
  )
  assert.equal(
    say({ adopt: ['colors'], scope: 'variants', note: 'Ignore the logo.' }),
    'Adopt colors from REF-001 Stripe. Preserve all other properties of SCR-001 Frame s1. This will also apply to its variants, which it has none of yet. Note: Ignore the logo.',
  )
  // Annotation targets, cropped references, untitled and missing references.
  const cropped = setReference(intent, r1.id, { crop: [0, 0, 0.5, 0.5], title: '' })
  const [l, next] = addLink(cropped, {
    ref: r1.id,
    target: { kind: 'annotation', id: a.id },
    adopt: ['radius'],
  })
  assert.equal(
    describeLink(p(next), l),
    'Adopt radius from the cropped part of REF-001 Shot i1. Preserve all other properties of ANN-001 on SCR-001 Frame s1.',
  )
  const orphan = base(
    list.filter((o) => o.id !== 'i1'),
    next,
  )
  assert.match(describeLink(orphan, l), /REF-001 Shot i1 \(missing\)|REF-001 \(missing\)/)
  assert.match(describeLink(base(list, removeAnnotation(next, a.id)), l), /a deleted annotation/)
  assert.equal(
    describeLink(p(next), { ...l, target: { kind: 'component', id: 'btn' }, adopt: [] }),
    'Use the cropped part of REF-001 Shot i1 as context for component btn. Adopt no properties from it.',
  )
  // Deterministic: same input, same words.
  assert.equal(describeLink(p(next), l), describeLink(json(p(next)), l))
  assert.deepEqual(
    traitGroups.map((g) => g.traits.length),
    [4, 6, 2],
  )
})

test('linkConflicts finds shared traits on a target and across containment', () => {
  const { list, intent, r1, r2, a } = setup()
  let i = intent
  ;[, i] = addLink(i, { ref: r1.id, target: { kind: 'screen', id: 's1' }, adopt: ['layout', 'motion'] })
  ;[, i] = addLink(i, { ref: r2.id, target: { kind: 'screen', id: 's1' }, adopt: ['layout', 'colors'] })
  assert.deepEqual(
    linkConflicts(base(list, i)).map((c) => [c.target.id, c.trait, c.kind]),
    [['s1', 'layout', 'same']],
  )
  // An annotation-level link on s1 adopting motion from another reference is more specific.
  let inner
  ;[inner, i] = addLink(i, { ref: r2.id, target: { kind: 'annotation', id: a.id }, adopt: ['motion'] })
  const c = linkConflicts(base(list, i))
  assert.deepEqual(
    c.map((x) => [x.target.kind, x.trait, x.kind, x.specific]),
    [
      ['annotation', 'motion', 'contained', [inner.id]],
      ['screen', 'layout', 'same', undefined],
    ],
  )
  // The same reference on both levels is not a conflict, nor is an orphaned reference.
  const [, same] = addLink(intent, { ref: r1.id, target: { kind: 'screen', id: 's1' }, adopt: ['motion'] })
  const [, same2] = addLink(same, { ref: r1.id, target: { kind: 'annotation', id: a.id }, adopt: ['motion'] })
  assert.deepEqual(linkConflicts(base(list, same2)), [])
  assert.deepEqual(
    linkConflicts(
      base(
        list.filter((o) => o.id !== 'i2'),
        i,
      ),
    ),
    [],
  )
  assert.deepEqual(linkConflicts(base(list, i)), linkConflicts(json(base(list, i))))
})

test('focusSet keeps a screen, its contents, annotations and linked references', () => {
  const { list, intent, r1, r2, a } = setup()
  const inside = { id: 'txt', type: 'text', x: 10, y: 10, w: 50, h: 20, text: 'Hi' }
  const refFrame = frame('rf', 2000)
  const inRef = { id: 'in-rf', type: 'rect', x: 2010, y: 10, w: 20, h: 20 }
  const all = [...list, inside, refFrame, inRef]
  let i = ensureScreens(base(all, intent))
  let r3
  ;[r3, i] = markReference(i, 'rf')
  ;[, i] = addLink(i, { ref: r1.id, target: { kind: 'screen', id: 's1' } })
  ;[, i] = addLink(i, { ref: r3.id, target: { kind: 'annotation', id: a.id } })
  ;[, i] = addLink(i, { ref: r2.id, target: { kind: 'screen', id: 's2' } })
  const f = focusSet(base(all, i), 's1')
  assert.deepEqual([...f.items].sort(), ['i1', 'in-rf', 'rf', 's1', 'txt'])
  assert.deepEqual([...f.annotations], [a.id])
  assert.deepEqual([...f.references].sort(), [r1.id, r3.id].sort())
  // Plain frames with no intent.
  const plain = focusSet(base([frame('s1'), inside, frame('s2', 500)]), 's1')
  assert.deepEqual([...plain.items].sort(), ['s1', 'txt'])
  assert.equal(focusSet(base(all), 'missing').items.size, 0)
})

test('references round-trip through import and cloud', async () => {
  const { createCode, exchange } = await import('../src/cloud.js')
  const { list, intent, r1 } = setup()
  const [, i] = addLink(intent, { ref: r1.id, target: { kind: 'screen', id: 's1' }, adopt: ['spacing'] })
  const p = base(list, i)
  const read = await readProject(new Blob([JSON.stringify(p)]))
  assert.deepEqual(read.intent.links, i.links)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [read])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent.references, read.intent.references)
})

test('duplicating a screen copies links into it and its annotations', () => {
  const { intent, r1, a } = setup()
  let i = intent
  ;[, i] = addLink(i, { ref: r1.id, target: { kind: 'screen', id: 's1' }, adopt: ['layout'] })
  ;[, i] = addLink(i, { ref: r1.id, target: { kind: 'annotation', id: a.id }, adopt: ['motion'] })
  const next = cloneAnnotations(i, new Map([['s1', 's3']]), new Map())
  const copy = next.annotations.find((o) => o.screen === 's3')
  assert.equal(next.links.length, 4)
  assert.ok(next.links.some((l) => l.target.id === 's3' && l.adopt[0] === 'layout'))
  assert.ok(next.links.some((l) => l.target.id === copy.id && l.adopt[0] === 'motion'))
  assert.equal(new Set(next.links.map((l) => l.id)).size, 4)
})

// M3 review fixes.
const legacyLayer = () => [
  frame('base'),
  frame('variant', 450),
  frame('third', 900),
  img('shot', 1400, { src: png }),
  img('shot2', 1800, { src: png }),
]
function variantFixture() {
  const layer = legacyLayer()
  let i = ensureScreens(base(layer))
  i = setScreen(i, 'variant', { variantOf: 'base' })
  i = setScreen(i, 'third', { variantOf: 'variant' })
  let r1, r2, n, v
  ;[r1, i] = markReference(i, 'shot', { id: 'r1' })
  ;[r2, i] = markReference(i, 'shot2', { id: 'r2' })
  ;[n, i] = addAnnotation(i, { id: 'note', screen: 'variant' })
  ;[v, i] = addLink(i, {
    id: 'v',
    ref: 'r1',
    target: { kind: 'screen', id: 'base' },
    scope: 'variants',
    adopt: ['motion', 'layout'],
  })
  ;[, i] = addLink(i, { id: 'd', ref: 'r2', target: { kind: 'screen', id: 'variant' }, adopt: ['layout'] })
  ;[, i] = addLink(i, { id: 'n', ref: 'r2', target: { kind: 'annotation', id: n.id }, adopt: ['motion'] })
  return { layer, intent: i, v, n }
}

test('1: what the guard accepts survives export, import and cloud, for every target kind', async () => {
  const { createCode, exchange } = await import('../src/cloud.js')
  const { list, intent, r1, a } = setup()
  const p = base(list, intent)
  const step = (i, target) =>
    applyIntent(base(list, i), (x) => addLink(x, { ref: r1.id, target, adopt: ['layout'] })[1])
  let res = step(intent, { kind: 'screen', id: 's1' })
  assert.equal(res.ok, true)
  res = step(res.intent, { kind: 'annotation', id: a.id })
  assert.equal(res.ok, true)
  // A deleted screen keeps its tombstone link through the boundary.
  const gone = list.filter((o) => o.id !== 's2')
  const [, toS2] = addLink(res.intent, { ref: r1.id, target: { kind: 'screen', id: 's2' } })
  res = applyIntent(base(gone, toS2), (x) => x)
  assert.equal(res.ok, true)
  const saved = base(gone, res.intent)
  const back = await readProject(new Blob([JSON.stringify(saved)]))
  assert.deepEqual(back.intent, res.intent)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [back])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent, res.intent)
  assert.equal(res.intent.links.length, 3)
  // Reserved kinds and dead endpoints are refused, never accepted then dropped.
  assert.throws(
    () => addLink(intent, { ref: r1.id, target: { kind: 'component', id: 'btn' } }),
    /no longer exists/, // M9: component links are live; this sketch has no such component
  )
  assert.throws(
    () => addLink(intent, { ref: r1.id, target: { kind: 'annotation', id: 'gone' } }),
    /no longer exists/,
  )
  const stale = {
    ...intent,
    links: [
      { id: 'lost', ref: r1.id, target: { kind: 'annotation', id: 'gone' }, adopt: [], scope: 'target' },
    ],
  }
  assert.deepEqual([applyIntent(p, stale).ok, applyIntent(p, stale).reason], [false, 'invalid'])
  // The generic data rule is the import rule: a reserved key is refused here too.
  assert.equal(applyIntent(p, { ...intent, widget: { href: 'https://example.test' } }).ok, false)
  // Opaque newer intent is never mutated.
  const future = base(list, { schemaVersion: 5, references: [{ id: 'f', title: { plain: 'kept' } }] })
  assert.equal(applyIntent(future, (x) => x).ok, false)
})

test('2: the v2 migration keeps every relationship, deterministically', async () => {
  const layer = legacyLayer()
  const legacy = {
    schemaVersion: 2,
    references: [
      { code: 'REF-001', target: 'base' },
      { id: 'ref-1', code: 'REF-002', target: 'variant' },
    ],
  }
  const once = await readProject(new Blob([JSON.stringify(base(layer, legacy))]))
  const twice = await readProject(new Blob([JSON.stringify(base(layer, legacy))]))
  const refs = once.intent.references
  assert.deepEqual(
    refs.map((r) => [r.code, r.id]),
    [
      ['REF-001', 'ref-2'],
      ['REF-002', 'ref-1'],
    ],
  )
  const owner = (l) => refs.find((r) => r.id === l.ref).code
  assert.deepEqual(once.intent.links.map((l) => [owner(l), l.target.id]).sort(), [
    ['REF-001', 'base'],
    ['REF-002', 'variant'],
  ])
  assert.deepEqual(twice.intent, once.intent)
  // Too many relationships to upgrade: the file stays readable and untouched.
  const many = Array.from({ length: 1000 }, (_, i) => ({
    id: 'legacy' + i,
    targets: Array.from({ length: 21 }, (_, k) => 's' + k),
  }))
  const frames = Array.from({ length: 21 }, (_, i) => frame('s' + i, i * 450))
  const big = base(frames, { schemaVersion: 2, references: many })
  const read = await readProject(new Blob([JSON.stringify(big)]))
  assert.deepEqual(read.intent, big.intent)
  const { isOpaqueIntent } = await import('../src/intent.ts')
  assert.equal(isOpaqueIntent(read.intent), true)
  assert.equal(applyIntent(read, (x) => x).ok, false)
  // A v2 extension named links is preserved under another name.
  const ext = await readProject(
    new Blob([JSON.stringify(base(layer, { schemaVersion: 2, links: { old: true }, references: [] }))]),
  )
  assert.deepEqual([ext.intent.v2links, ext.intent.links], [{ old: true }, []])
})

test('4: variant scope reaches every variant in edges, focus, conflicts and the sentence', () => {
  const { layer, intent, v, n } = variantFixture()
  const p = base(layer, intent)
  const e = edges(p, { type: 'references', from: 'r1' })
  assert.deepEqual(
    e.map((x) => [x.to, x.data.via]),
    [
      ['base', undefined],
      ['third', 'base'],
      ['variant', 'base'],
    ],
  )
  assert.ok(focusSet(p, 'variant').references.has('r1'))
  assert.ok(focusSet(p, 'third').references.has('r1'))
  const c = linkConflicts(p).map((x) => [x.target.kind, x.target.id, x.trait, x.kind])
  assert.deepEqual(c, [
    ['annotation', n.id, 'motion', 'contained'],
    ['screen', 'variant', 'layout', 'same'],
  ])
  assert.equal(
    describeLink(p, v),
    'Adopt layout and motion from REF-001 Shot shot. Preserve all other properties of SCR-001 Frame base. This also applies to its variants SCR-002 Frame variant and SCR-003 Frame third.',
  )
  // Without variant scope nothing propagates.
  const plain = setLink(intent, 'v', { scope: 'target' })
  assert.deepEqual(
    edges(base(layer, plain), { type: 'references', from: 'r1' }).map((x) => x.to),
    ['base'],
  )
  // Variant scope is for screens only.
  assert.equal(
    addLink(intent, { ref: 'r1', target: { kind: 'annotation', id: n.id }, scope: 'variants' })[0].scope,
    'target',
  )
})

test('5: focus and the graph use rotated ownership and the reference role', () => {
  const rect = (id, more) => ({
    id,
    type: 'rect',
    name: id,
    x: 20,
    y: 20,
    w: 20,
    h: 20,
    fill: '#222222',
    ...more,
  })
  const items = [
    frame('rot', 0, { rotation: 90 }),
    frame('nested', 50, { y: 100, w: 150, h: 450 }),
    rect('in-wing', { x: 490, y: 300 }),
    rect('outside', { x: 300, y: 90 }),
    rect('in-nested', { x: 100, y: 300 }),
  ]
  const f = focusSet(base(items), 'rot')
  assert.deepEqual([...f.items].sort(), ['in-nested', 'in-wing', 'nested', 'rot'])
  assert.deepEqual([...focusSet(base(items), 'nested').items].sort(), ['in-nested', 'nested'])
  // A screen marked as a reference: its annotations and inbound links go dormant.
  const { layer, intent } = variantFixture()
  const [, converted] = markReference(intent, 'variant', { id: 'new-ref' })
  const p = base(layer, converted)
  assert.deepEqual(
    edges(p, { type: 'references' }).filter((e) => e.to === 'variant' || e.to === 'note'),
    [],
  )
  assert.deepEqual(edges(p, { type: 'targets', to: 'variant' }), [])
  assert.equal(focusSet(p, 'variant').items.size, 0)
  // Records stay for undo and role restoration.
  assert.equal(converted.links.length, intent.links.length)
  const back = removeReference(converted, 'new-ref')
  assert.ok(edges(base(layer, back), { type: 'targets', to: 'variant' }).length > 0)
})

test('7: link lookups are keyed by kind and ID', async () => {
  const { linkIndex } = await import('../src/references.ts')
  const items = [frame('a'), img('i1', 1000, { src: png })]
  let i = ensureScreens(base(items))
  let r
  ;[r, i] = markReference(i, 'i1')
  ;[, i] = addAnnotation(i, { id: 'a', screen: 'a' })
  ;[, i] = addLink(i, { ref: r.id, target: { kind: 'screen', id: 'a' }, adopt: ['layout'] })
  ;[, i] = addLink(i, { ref: r.id, target: { kind: 'annotation', id: 'a' }, adopt: ['motion'] })
  const idx = linkIndex(base(items, i), i)
  assert.deepEqual([...idx.byTarget.keys()].sort(), ['annotation:a', 'screen:a'])
  assert.deepEqual(
    idx.byRef
      .get(r.id)
      .map((t) => t.kind)
      .sort(),
    ['annotation', 'screen'],
  )
})

test('8: sources are absolute http(s) URLs with a host, stored normalized', async () => {
  const { sourceHost, normalSource } = await import('../src/intent.ts')
  for (const bad of [
    'http:example.test',
    'https:example.test',
    'https:/example.test',
    'https://example.test/a b',
    'https://example.test/a\u0085b',
    'https://example.test/a​b',
    'https://example.test/a b',
    '//example.test',
  ])
    assert.notEqual(sourceProblem(bad), '', JSON.stringify(bad))
  assert.equal(normalSource('HTTPS://Example.TEST:443/a'), 'https://example.test/a')
  assert.equal(sourceHost('http://example.test:8080/x'), 'example.test:8080')
  assert.equal(sourceHost('https://bücher.example/'), 'xn--bcher-kva.example')
  const { list, intent, r1 } = setup()
  const s = setReference(intent, r1.id, { source: 'HTTPS://Stripe.com/Pricing' })
  assert.equal(s.references[0].source, 'https://stripe.com/Pricing')
  // Import normalizes older stored spellings too.
  const raw = {
    ...intent,
    references: [{ ...intent.references[0], source: 'HTTPS://STRIPE.COM' }, intent.references[1]],
  }
  assert.equal(canonicalProject(base(list, raw)).intent.references[0].source, 'https://stripe.com/')
})

test('9: conflicts ignore dead targets and stay linear on dense projects', () => {
  const { layer, intent } = variantFixture()
  const [, extra] = addLink(intent, {
    id: 'x',
    ref: 'r1',
    target: { kind: 'screen', id: 'variant' },
    adopt: ['layout'],
  })
  const gone = layer.filter((o) => o.id !== 'variant')
  assert.deepEqual(linkConflicts(base(gone, ensureScreens(base(gone, extra)))), [])
  // Codex's fixture: 36 references on a screen and two annotations, all traits.
  const refs = Array.from({ length: 36 }, (_, i) => ({
    id: 'd' + i,
    code: 'REF-' + String(i + 1).padStart(3, '0'),
    item: 'm' + i,
    kind: 'image',
    title: '',
    created: 0,
    updated: 0,
  }))
  const notes = [0, 1].map((i) => ({
    id: 'a' + i,
    code: 'ANN-00' + (i + 1),
    screen: 'base',
    region: [0, 0, 1, 1],
    action: 'Change',
    text: '',
    strict: false,
    priority: 'normal',
    status: 'open',
    affects: [],
    protects: [],
    protectedProperties: [],
    ink: [],
    created: 0,
    updated: 0,
  }))
  const targetsOf = [{ kind: 'screen', id: 'base' }, ...notes.map((n) => ({ kind: 'annotation', id: n.id }))]
  const links = refs.flatMap((r) =>
    targetsOf.map((target, i) => ({
      id: r.id + 'l' + i,
      ref: r.id,
      target,
      adopt: [...traits],
      scope: 'target',
    })),
  )
  const dense = base([frame('base'), ...refs.map((r) => img(r.item, 1000, { src: png }))], {
    ...emptyIntent(),
    references: refs,
    annotations: notes,
    links,
  })
  const c = linkConflicts(dense)
  assert.equal(c.length, 3 * 12 + 2 * 12)
  // 500 references and 2,000 links with every trait, in well under a second.
  const R = Array.from({ length: 500 }, (_, i) => ({
    id: 'q' + i,
    code: 'REF-' + String(i + 1).padStart(3, '0'),
    item: 'n' + i,
    kind: 'image',
    title: '',
    created: 0,
    updated: 0,
  }))
  const S = Array.from({ length: 50 }, (_, i) => frame('s' + i, i * 450))
  const L = Array.from({ length: 2000 }, (_, i) => ({
    id: 'L' + i,
    ref: 'q' + (i % 500),
    target: { kind: 'screen', id: 's' + ((Math.floor(i / 500) * 13 + i) % 50) },
    adopt: [...traits],
    scope: 'target',
  }))
  const big = base([...S, ...R.map((r) => img(r.item, 30000, { src: png }))], {
    ...emptyIntent(),
    references: R,
    links: L,
  })
  const t = performance.now()
  const out = linkConflicts(big)
  assert.ok(performance.now() - t < 1000, 'took ' + (performance.now() - t))
  assert.ok(out.length <= 50 * 12)
})

test('3: stale reference sources are repaired or removed, never fatal, through import and cloud', async () => {
  const { createCode, exchange } = await import('../src/cloud.js')
  const { list, intent, r1, r2 } = setup()
  const refs = intent.references
  // Codex's fixture: a v3 file saved by db65d27 with http:example.test.
  const file = (source, other = refs[1]) =>
    base(list, { ...intent, references: [{ ...refs[0], source }, other] })
  const read = (p) => readProject(new Blob([JSON.stringify(p)]))
  const fixed = await read(file('http:example.test'))
  assert.equal(fixed.intent.references[0].source, 'http://example.test/')
  assert.equal(fixed.intent.references[0].sourceRemoved, undefined)
  assert.equal(
    (await read(file('  https://stripe.com/pricing  '))).intent.references[0].source,
    'https://stripe.com/pricing',
  )
  // Unusable sources go, the reference is flagged, and everything else is kept.
  for (const bad of [
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'https://example.test/a b',
    'ftp://x.test',
    'https://user:pw@x.test',
    'url(x)',
  ]) {
    const p = await read(file(bad))
    assert.equal(p.intent.references[0].source, undefined, bad)
    assert.equal(p.intent.references[0].sourceRemoved, true, bad)
    assert.equal(p.intent.references.length, 2)
    assert.deepEqual(p.intent.links, intent.links)
    // The repaired form is stable: saving again changes nothing.
    assert.deepEqual((await read(p)).intent, p.intent)
  }
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [
    { ...file('http:example.test'), id: 'a' },
    { ...file('javascript:alert(1)'), id: 'b' },
  ])
  const [a, b] = (await exchange({ code }, 'GET')).projects
  assert.equal(a.intent.references[0].source, 'http://example.test/')
  assert.deepEqual([b.intent.references[0].source, b.intent.references[0].sourceRemoved], [undefined, true])
  // The editor rule stays strict, and a valid new source clears the flag.
  const flagged = b.intent
  assert.equal(setReference(flagged, r1.id, { source: 'http:example.test' }), flagged)
  const set = setReference(flagged, r1.id, { source: 'https://ok.test/' })
  assert.deepEqual(
    [set.references[0].source, set.references[0].sourceRemoved],
    ['https://ok.test/', undefined],
  )
  void r2
})

test('1 (round 2): v2 links to annotations survive migration with their kind and id', async () => {
  const layer = [frame('base'), frame('other', 500), img('shot', 1000, { src: png })]
  // Codex's fixture: REF-001 aims at annotation m2-note on Base.
  const v2 = {
    schemaVersion: 2,
    annotations: [{ id: 'm2-note', code: 'ANN-001', screen: 'base' }],
    references: [
      { id: 'r', code: 'REF-001', item: 'shot', target: 'm2-note' },
      { code: 'REF-002', targets: ['base', 'm2-note'] },
    ],
  }
  const p = await readProject(new Blob([JSON.stringify(base(layer, v2))]))
  assert.equal(p.intent.schemaVersion, 4)
  const own = (l) => p.intent.references.find((r) => r.id === l.ref).code
  assert.deepEqual(p.intent.links.map((l) => [own(l), l.target.kind, l.target.id]).sort(), [
    ['REF-001', 'annotation', 'm2-note'],
    ['REF-002', 'annotation', 'm2-note'],
    ['REF-002', 'screen', 'base'],
  ])
  assert.deepEqual(
    references(p, 'm2-note')
      .map((r) => r.code)
      .sort(),
    ['REF-001', 'REF-002'],
  )
  // An ID that is both a screen and an annotation is ambiguous: the file stays read-only.
  const { isOpaqueIntent } = await import('../src/intent.ts')
  const both = {
    ...v2,
    annotations: [{ id: 'base', code: 'ANN-001', screen: 'other' }],
    references: [{ id: 'r', code: 'REF-001', target: 'base' }],
  }
  const kept = await readProject(new Blob([JSON.stringify(base(layer, both))]))
  assert.deepEqual(kept.intent, both)
  assert.equal(isOpaqueIntent(kept.intent, layer), true)
  // A target that resolves to nothing would be dropped, so that file stays read-only too.
  const lost = { ...v2, references: [{ id: 'r', code: 'REF-001', target: 'nowhere' }] }
  const kept2 = await readProject(new Blob([JSON.stringify(base(layer, lost))]))
  assert.deepEqual(kept2.intent, lost)
})
