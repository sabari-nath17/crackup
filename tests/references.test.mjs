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
  const fat = applyIntent(p, (i) => ({ ...i, groups: [{ fill: new Array(limits.total).fill(0) }] }))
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
  const pad = (i) => ({ ...i, groups: [{ fill: new Array(limits.total - intentCost(i) - 2).fill(0) }] })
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
  assert.equal(schemaVersion, 3)
  const v2 = {
    schemaVersion: 2,
    screens: { s1: { code: 'SCR-001' } },
    references: [{ code: 'REF-004', targets: ['s1'], id: 'old' }],
  }
  const m = migrateIntent(v2)
  assert.equal(m.schemaVersion, 3)
  assert.deepEqual(m.links, [{ ref: 'old', target: { kind: 'screen', id: 's1' } }])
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

test('hostile and malformed references and links are refused or repaired', () => {
  const { list, intent, r1, a } = setup()
  const [l, linked] = addLink(intent, { ref: r1.id, target: { kind: 'annotation', id: a.id } })
  const ref = linked.references[0]
  const bad = [
    { references: [{ ...ref, kind: 'poster' }] },
    { references: [{ ...ref, source: 'javascript:alert(1)' }] },
    { references: [{ ...ref, source: 'data:image/png;base64,AAAA' }] },
    { references: [{ ...ref, title: 'x'.repeat(201) }] },
    { references: [{ ...ref, crop: [0, 0, 0, 1] }] },
    { references: [{ ...ref, item: '__proto__' }] },
    { references: [{ ...ref, code: 'ANN-001' }] },
    { references: [ref, { ...ref, code: 'REF-009' }] },
    { references: [ref, { ...ref, id: 'other', code: 'REF-0001' }] },
    { links: [{ ...l, adopt: ['layout', 'vibes'] }] },
    { links: [{ ...l, target: { kind: 'page', id: 's1' } }] },
    { links: [{ ...l, target: { kind: 'screen' } }] },
    { links: [{ ...l, scope: 'everything' }] },
    { links: [{ ...l, note: { html: '<b>' } }] },
    { links: [l, { ...l, id: 'other' }] },
    { links: [l, { ...l, target: { kind: 'screen', id: 's2' } }] },
    { links: new Array(limits.list + 1).fill(l) },
  ]
  for (const b of bad) {
    const i = { ...linked, ...b }
    assert.throws(() => validateProject(base(list, i)), /Invalid/, JSON.stringify(b).slice(0, 90))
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
  assert.ok(validateProject(base(list, { schemaVersion: 4, links: [{ any: { shape: 1 } }] })))
  assert.throws(() => validateProject(base(list, { schemaVersion: 4, links: [{ n: Infinity }] })), /Invalid/)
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
      [r1.id, 'REF-001', 'annotation', 'ANN-001', ['spacing', 'motion'], 'variants'],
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
    'Adopt colors from REF-001 Stripe. Preserve all other properties of SCR-001 Frame s1. Apply this to its variants too. Note: Ignore the logo.',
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
      ['annotation', 'motion', 'contained', inner.id],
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
