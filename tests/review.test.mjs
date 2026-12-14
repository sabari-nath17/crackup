// M7: implementation review. Revisions, verifications, checklists, promotion,
// the survival invariant for the new data, and the compiler's revision mode.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ensureScreens,
  canonicalProject,
  normalizeIntent,
  validIntent,
  applyIntent,
  addAnnotation,
  edges,
  preserves,
  isOpaqueIntent,
  emptyIntent,
  limits,
  revisionImageLimit,
} from '../src/intent.ts'
import {
  addRevision,
  setRevision,
  setChecked,
  removeRevision,
  verify,
  verificationsOf,
  getRevisionTimeline,
  getLatestRevision,
  getUnresolvedAnnotations,
  getProtectedRegions,
  approvalProgress,
  promoteAnnotation,
  promotedRule,
  acceptKey,
  protectKey,
  screenshotOf,
} from '../src/review.ts'
import { compile } from '../src/compiler.ts'
import { validateProject, readProject } from '../src/io.js'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')
const fakePng = 'data:image/png;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')

const items = [
  { id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
  { id: 'shot', type: 'image', name: 'Shot', src: png, x: 0, y: 0, w: 400, h: 800 },
]
// A project with three annotations: two to change and one region to preserve.
function sketch() {
  let intent = ensureScreens({ items, intent: emptyIntent() })
  for (const [text, action] of [
    ['Bigger title', 'Change'],
    ['Softer shadow', 'Change'],
    ['Keep the nav', 'Preserve'],
  ])
    [, intent] = addAnnotation(intent, { screen: 'home', region: [0.1, 0.1, 0.3, 0.2], action, text })
  return { id: 'p', name: 'Shop', updated: 1, items, intent }
}
const apply = (p, fn) => {
  const out = applyIntent(p, fn)
  assert.ok(out.ok, out.message)
  return { ...p, intent: out.intent }
}
const rev = (p, image = png, id) => {
  let made
  const next = apply(p, (i) => {
    const [r, n] = addRevision(i, { screen: 'home', image, id })
    made = r
    return n
  })
  return [made, next]
}

test('addRevision allocates REV codes, keeps annotations where they are, and refuses unsafe images', () => {
  const p = sketch()
  const [r1, p1] = rev(p)
  const [r2, p2] = rev(p1)
  assert.deepEqual([r1.code, r2.code], ['REV-001', 'REV-002'])
  assert.equal(p2.intent.seq.REV, 2)
  // A revision never moves an annotation.
  assert.deepEqual(p2.intent.annotations, p.intent.annotations)
  for (const bad of [svg, fakePng, 'data:image/png;base64,AAAA', 'https://x.test/a.png', '', 5, null])
    assert.throws(() => addRevision(p.intent, { screen: 'home', image: bad }), /image|PNG/i, String(bad).slice(0, 30))
  assert.throws(() => addRevision(p.intent, { screen: 'nope', image: png }), /screen/)
  const huge = png + 'A'.repeat(revisionImageLimit)
  assert.throws(() => addRevision(p.intent, { screen: 'home', image: huge }), /too large|image/)
  // A deleted screen cannot take a revision.
  const gone = { ...p.intent, screens: { ...p.intent.screens, home: { ...p.intent.screens.home, deleted: true } } }
  assert.throws(() => addRevision(gone, { screen: 'home', image: png }), /screen/)
})

test('timeline is per screen, oldest first', () => {
  const p = sketch()
  let a, b
  let q = apply(p, (i) => {
    ;[a, i] = addRevision(i, { screen: 'home', image: png }, 20)
    ;[b, i] = addRevision(i, { screen: 'home', image: png }, 10)
    return i
  })
  assert.deepEqual(getRevisionTimeline(q.intent, 'home').map((r) => r.code), [b.code, a.code])
  assert.equal(getLatestRevision(q.intent, 'home').code, a.code)
  assert.equal(getLatestRevision(q.intent, 'other'), null)
})

test('verify writes annotation.status and a verification, and implements the verifies edge', () => {
  const [r, p] = rev(sketch())
  const [a1, a2] = p.intent.annotations
  const q = apply(p, (i) => verify(i, { annotation: a1.id, revision: r.id, result: 'approved', note: 'Looks right' }, 500)[1])
  assert.equal(q.intent.annotations[0].status, 'approved')
  assert.equal(q.intent.annotations[1].status, 'open')
  const [v] = verificationsOf(q.intent, a1.id)
  assert.deepEqual({ ...v, id: 0 }, { id: 0, annotation: a1.id, revision: r.id, result: 'approved', note: 'Looks right', created: 500 })
  const e = edges(q, { type: 'verifies' })
  assert.equal(e.length, 1)
  assert.equal(e[0].fromCode, r.code)
  assert.equal(e[0].toCode, a1.code)
  assert.equal(e[0].data.result, 'approved')
  // supersedes: revision to screen, with no image bytes in the edge.
  const s = edges(q, { type: 'supersedes' })
  assert.equal(s.length, 1)
  assert.equal(s[0].fromCode, r.code)
  assert.ok(!JSON.stringify(s).includes('base64'))
  // Reopening is a later verification; the status follows.
  const z = apply(q, (i) => verify(i, { annotation: a1.id, revision: r.id, result: 'reopened' }, 900)[1])
  assert.equal(z.intent.annotations[0].status, 'reopened')
  assert.equal(verificationsOf(z.intent, a1.id)[0].result, 'reopened')
  assert.deepEqual(getUnresolvedAnnotations(z.intent).map((a) => a.code).sort(), ['ANN-001', 'ANN-002'])
  assert.throws(() => verify(z.intent, { annotation: a1.id, revision: r.id, result: 'maybe' }), /result/)
  assert.throws(() => verify(z.intent, { annotation: 'x', revision: r.id, result: 'approved' }), /annotation/)
  assert.throws(() => verify(z.intent, { annotation: a1.id, revision: 'x', result: 'approved' }), /revision/)
})

test('verifications and revisions survive canonicalization, reload and the file boundary', async () => {
  const [r, p] = rev(sketch())
  const q = apply(p, (i) => verify(i, { annotation: p.intent.annotations[0].id, revision: r.id, result: 'needs_adjustment', note: 'x' })[1])
  assert.equal(validIntent(q.intent, q.items), true)
  const again = normalizeIntent(JSON.parse(JSON.stringify(q.intent)), q.items)
  assert.deepEqual(again.revisions, q.intent.revisions)
  assert.deepEqual(again.verifications, q.intent.verifications)
  assert.equal(preserves(JSON.parse(JSON.stringify(q.intent)), again, q.items), '')
  assert.equal(canonicalProject(q), q)
  const file = JSON.parse(JSON.stringify({ ...q, intent: q.intent }))
  assert.doesNotThrow(() => validateProject(file))
  const text = JSON.stringify(file)
  const read = await readProject({ size: text.length, text: async () => text })
  assert.deepEqual(read.intent.verifications, q.intent.verifications)
  assert.deepEqual(read.intent.revisions, q.intent.revisions)
  assert.equal(isOpaqueIntent(file.intent, q.items), false)
})

test('hostile and legacy intent: invalid images are refused, nothing is silently dropped', () => {
  const [, p] = rev(sketch())
  const hostile = (patch) => ({ ...JSON.parse(JSON.stringify(p.intent)), ...patch })
  const r0 = p.intent.revisions[0]
  for (const image of [svg, fakePng, 'javascript:alert(1)', '', 7])
    assert.equal(validIntent(hostile({ revisions: [{ ...r0, image }] }), p.items), false, String(image).slice(0, 20))
  assert.equal(validIntent(hostile({ revisions: [{ ...r0, screen: 4 }] }), p.items), false)
  assert.equal(validIntent(hostile({ revisions: [{ ...r0, checked: ['<b>', 5] }] }), p.items), false)
  assert.equal(validIntent(hostile({ revisions: 'x' }), p.items), false)
  assert.equal(validIntent(hostile({ verifications: [{ id: 'v', annotation: 'a', revision: 'r', result: 'great' }] }), p.items), false)
  assert.equal(validIntent(hostile({ verifications: {} }), p.items), false)
  // An intent saved before M7 has no verifications: it loads and gains an empty list.
  const legacy = JSON.parse(JSON.stringify(sketch().intent))
  delete legacy.verifications
  assert.equal(validIntent(legacy, items), true)
  assert.deepEqual(normalizeIntent(legacy, items).verifications, [])
  // Duplicate IDs and missing codes are repaired, never dropped.
  const dup = normalizeIntent({ ...legacy, revisions: [{ ...r0, code: undefined }, { ...r0, code: undefined }], seq: {} }, items)
  assert.equal(dup.revisions.length, 2)
  assert.equal(new Set(dup.revisions.map((r) => r.id)).size, 2)
  assert.deepEqual(dup.revisions.map((r) => r.code), ['REV-001', 'REV-002'])
  // A verification whose annotation or revision is gone is kept, and drawn as no edge.
  const dangling = normalizeIntent({ ...legacy, verifications: [{ id: 'v1', annotation: 'gone', revision: 'gone', result: 'approved', created: 1 }] }, items)
  assert.equal(dangling.verifications.length, 1)
  assert.deepEqual(edges({ items, intent: dangling }, { type: 'verifies' }), [])
  // The survival invariant rejects canonical output that lost a record or moved a relationship.
  const raw = JSON.parse(JSON.stringify(p.intent))
  const lost = { ...normalizeIntent(raw, p.items), revisions: [] }
  assert.notEqual(preserves(raw, lost, p.items), '')
  const moved = normalizeIntent(raw, p.items)
  moved.revisions = [{ ...moved.revisions[0], screen: 'other' }]
  assert.equal(preserves(raw, moved, p.items), 'lossy')
  // Free text stays text: notes are plain strings capped in length.
  const long = normalizeIntent({ ...legacy, revisions: [{ ...r0, note: '<img onerror=x>'.repeat(1000) }] }, items)
  assert.ok(long.revisions[0].note.length <= limits.notes)
  // The guard (applyIntent) refuses a raw proposal with a bad image.
  assert.equal(applyIntent(p, { ...p.intent, revisions: [{ ...r0, image: svg }] }).ok, false)
})

test('async producers commit against the latest state: a later edit is not overwritten', () => {
  const p = sketch()
  // Two adds computed from the same base through applyIntent on the latest intent.
  const first = apply(p, (i) => addRevision(i, { screen: 'home', image: png, id: 'one' })[1])
  const second = apply(first, (i) => addRevision(i, { screen: 'home', image: png, id: 'two' })[1])
  assert.deepEqual(second.intent.revisions.map((r) => r.code), ['REV-001', 'REV-002'])
  // A repeated id is never reused.
  const third = apply(second, (i) => addRevision(i, { screen: 'home', image: png, id: 'two' })[1])
  assert.equal(new Set(third.intent.revisions.map((r) => r.id)).size, 3)
})

test('checklists: ticks live on the revision, keyed by code, and removing a revision removes its records', () => {
  const [r, p] = rev(sketch())
  const note = p.intent.annotations[2]
  assert.deepEqual(getProtectedRegions(p.intent, 'home').map((a) => a.code), ['ANN-003'])
  const key = protectKey(note.code)
  const q = apply(p, (i) => setChecked(i, r.id, key, true))
  assert.deepEqual(q.intent.revisions[0].checked, [key])
  assert.equal(setChecked(q.intent, r.id, key, true), q.intent)
  const c = { source: 'ANN-001', kind: 'required', text: 'Must: Change in ANN-001' }
  assert.equal(acceptKey(c), acceptKey({ ...c }))
  assert.notEqual(acceptKey(c), acceptKey({ ...c, text: 'other' }))
  assert.match(acceptKey(c), /^accept:ANN-001:required:/)
  assert.equal(setRevision(q.intent, r.id, { note: 'n', checked: ['bad key!'] }).revisions[0].checked, undefined)
  const w = apply(q, (i) => verify(i, { annotation: p.intent.annotations[0].id, revision: r.id, result: 'approved' })[1])
  const gone = apply(w, (i) => removeRevision(i, r.id))
  assert.equal(gone.intent.revisions.length, 0)
  assert.equal(gone.intent.verifications.length, 0)
  assert.equal(gone.intent.annotations[0].status, 'approved')
})

test('partial approval progress counts reviewable annotations only', () => {
  const [r, p] = rev(sketch())
  assert.deepEqual(approvalProgress(p.intent, 'home'), { approved: 0, total: 2, partial: false })
  const q = apply(p, (i) => verify(i, { annotation: p.intent.annotations[0].id, revision: r.id, result: 'approved' })[1])
  assert.deepEqual(approvalProgress(q.intent, 'home'), { approved: 1, total: 2, partial: true })
})

test('promote to design memory creates one approved rule through the M4 helpers, and is idempotent', () => {
  const [r, p] = rev(sketch())
  const a = p.intent.annotations[0]
  assert.throws(() => promoteAnnotation(p.intent, a.id), /Approve/)
  const q = apply(p, (i) => verify(i, { annotation: a.id, revision: r.id, result: 'approved' })[1])
  let rule
  const w = apply(q, (i) => {
    let n
    ;[rule, n] = promoteAnnotation(i, a.id, 'project')
    return n
  })
  assert.equal(rule.status, 'approved')
  assert.equal(rule.code, 'RUL-001')
  assert.deepEqual(w.intent.rules[rule.id].scope, { level: 'project', target: '' })
  assert.equal(promotedRule(w.intent, w.intent.annotations[0]).id, rule.id)
  const again = promoteAnnotation(w.intent, a.id, 'project')[1]
  assert.equal(Object.keys(again.rules).length, 1)
  // A screen-level promotion lands on the screen.
  const s = promoteAnnotation(q.intent, a.id, 'screen')[1]
  assert.deepEqual(Object.values(s.rules)[0].scope, { level: 'screen', target: 'home' })
})

test('Export unresolved only: the compiler revision mode lists open, reopened and needs-adjustment work, never approved', () => {
  const [r, p] = rev(sketch())
  const [a1, a2] = p.intent.annotations
  const all = compile(p, { mode: 'revision' })
  assert.deepEqual(all.intent.changes.map((c) => c.code), ['ANN-001', 'ANN-002'])
  assert.ok(!all.warnings.some((w) => w.code === 'W-REVISION-PREVIEW'))
  let q = apply(p, (i) => verify(i, { annotation: a1.id, revision: r.id, result: 'approved' })[1])
  q = apply(q, (i) => verify(i, { annotation: a2.id, revision: r.id, result: 'reopened', note: 'Shadow is still hard' })[1])
  const out = compile(q, { mode: 'revision' })
  assert.deepEqual(out.intent.changes.map((c) => c.code), ['ANN-002'])
  assert.ok(out.files['instructions.md'].includes('ANN-002'))
  assert.ok(!out.files['instructions.md'].includes('Bigger title'))
  // Needs adjustment is also unresolved.
  const n = apply(q, (i) => verify(i, { annotation: a1.id, revision: r.id, result: 'needs_adjustment' })[1])
  assert.deepEqual(compile(n, { mode: 'revision' }).intent.changes.map((c) => c.code), ['ANN-001', 'ANN-002'])
  // The revision image never reaches the output files.
  for (const f of Object.values(out.files)) assert.ok(!f.includes('base64'))
  // Acceptance criteria come from project mode, each keyed by its source code.
  const crit = compile(p, { mode: 'project' }).intent.acceptanceCriteria
  assert.ok(crit.length >= 3 && crit.every((c) => /^(ANN|RUL|REF|SCR)-\d+$/.test(c.source)))
  assert.equal(new Set(crit.map(acceptKey)).size, crit.length)
})

test('screenshotOf picks the frame image and ignores hidden or tiny layers', () => {
  const f = items[0]
  assert.equal(screenshotOf(items, f), png)
  assert.equal(screenshotOf([{ ...items[1], hidden: true }], f), '')
  assert.equal(screenshotOf([{ ...items[1], w: 10, h: 10 }], f), '')
})
