// Cross-milestone integration: how the milestones' records meet in one intent.
// M8 agent reports are a typed intent field, and M8 review artifacts become M7
// revisions through the shared guard.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ensureScreens, normalizeIntent, validIntent, applyIntent, addAnnotation, emptyIntent, preserves, isOpaqueIntent } from '../src/intent.ts'
import { addArtifactRevisions } from '../src/review.ts'
import { applyReports } from '../src/agentReports.ts'
import { readProject } from '../src/io.js'

const pngData = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const items = [{ id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' }]
function sketch() {
  let intent = ensureScreens({ items, intent: emptyIntent() })
  ;[, intent] = addAnnotation(intent, { screen: 'home', region: [0.1, 0.1, 0.3, 0.2], action: 'Change', text: 'Bigger title' })
  ;[, intent] = addAnnotation(intent, { screen: 'home', region: [0.1, 0.5, 0.3, 0.2], action: 'Change', text: 'Softer shadow' })
  return { id: 'p', name: 'Shop', updated: 1, items, intent }
}
const report = (reports, artifacts = []) => ({ format: 'crackup.reports/1', project: 'p', reports, artifacts })

test('agent reports are a typed field: cleaned in code order, absent when empty, kept by the survival invariant', async () => {
  const p = sketch()
  assert.equal('agentReports' in p.intent, false)
  const raw = {
    ...p.intent,
    agentReports: {
      'ANN-010': { status: 'blocked', note: 'Needs copy', at: '2026-12-01' },
      'ANN-002': { status: 'completed', note: '', at: '' },
    },
  }
  assert.equal(validIntent(raw, items), true)
  const n = normalizeIntent(raw, items)
  assert.deepEqual(Object.keys(n.agentReports), ['ANN-002', 'ANN-010'])
  assert.equal(preserves(raw, n, items), '')
  const { agentReports: _drop, ...lost } = n
  assert.equal(preserves(raw, lost, items), 'lossy')
  assert.equal('agentReports' in normalizeIntent({ ...p.intent, agentReports: {} }, items), false)
  // Malformed entries are hostile structure, refused at the boundary.
  for (const agentReports of [
    [],
    { 'SCR-001': { status: 'completed', note: '', at: '' } },
    { 'ANN-001': { status: 'done', note: '', at: '' } },
    { 'ANN-001': { status: 'completed', note: 5, at: '' } },
    { 'ANN-001': { status: 'completed', note: 'x'.repeat(4001), at: '' } },
  ])
    assert.equal(validIntent({ ...p.intent, agentReports }, items), false, JSON.stringify(agentReports).slice(0, 60))
  // A file import keeps the reports and stays writable.
  const text = JSON.stringify({ ...p, intent: raw })
  const back = await readProject({ size: text.length, text: async () => text })
  assert.equal(isOpaqueIntent(back.intent, back.items), false)
  assert.deepEqual(back.intent.agentReports, n.agentReports)
})

test('applying a report through the guard records the status and moves completed work to review', () => {
  const p = sketch()
  const file = report({ 'ANN-001': { status: 'completed', note: 'Done', at: 't' }, 'ANN-002': { status: 'blocked', note: 'Why?', at: 't' } })
  const out = applyIntent(p, (i) => applyReports(i, file, 5).intent)
  assert.ok(out.ok, out.message)
  assert.deepEqual(Object.keys(out.intent.agentReports), ['ANN-001', 'ANN-002'])
  assert.deepEqual(
    out.intent.annotations.map((a) => a.status),
    ['in_review', 'open'],
  )
  // An empty report leaves no empty field behind.
  assert.equal('agentReports' in applyReports(p.intent, report({}), 5).intent, false)
})

test('review artifacts become revisions of their screen once, through the guard', () => {
  const p = sketch()
  const art = [
    { screen: 'SCR-001', mime: 'image/png', data: pngData, note: 'after', at: 't' },
    { screen: 'SCR-009', mime: 'image/png', data: pngData, note: '', at: 't' },
  ]
  let made
  const out = applyIntent(p, (i) => {
    made = addArtifactRevisions(i, art, 7)
    return made.intent
  })
  assert.ok(out.ok, out.message)
  assert.deepEqual(made.added, ['REV-001'])
  assert.deepEqual(made.skipped, ['SCR-009'])
  const [r] = out.intent.revisions
  assert.equal(r.screen, 'home')
  assert.equal(r.note, 'after')
  assert.equal(r.image, 'data:image/png;base64,' + pngData)
  // The same file again adds nothing.
  const again = addArtifactRevisions(out.intent, art, 8)
  assert.deepEqual(again.added, [])
  assert.equal(again.intent, out.intent)
  // A mislabelled payload is refused by M7's raster check and skipped.
  const bad = addArtifactRevisions(p.intent, [{ screen: 'SCR-001', mime: 'image/png', data: btoa('<svg/>'), note: '', at: '' }], 9)
  assert.deepEqual(bad.added, [])
})

test('a guest decision (M12) and an implementation verdict (M7) never write each other', async () => {
  const { addReview, decisionOf } = await import('../src/reviews.ts')
  const { addRevision, verify } = await import('../src/review.ts')
  const p = sketch()
  const a1 = p.intent.annotations[0]
  // A guest approval appends a review only: the annotation stays open, no verification appears.
  const g = addReview(p, { annotation: a1.id, guest: 'Client', status: 'approved' }, 3)
  assert.ok(g.ok, g.message)
  assert.equal(g.intent.annotations[0].status, 'open')
  assert.deepEqual(g.intent.verifications, [])
  assert.equal(decisionOf(g.intent, a1.id), 'approved')
  // An M7 verdict sets the annotation's status and leaves the guest thread alone.
  const q = { ...p, intent: g.intent }
  const png = 'data:image/png;base64,' + pngData
  const out = applyIntent(q, (i) => {
    const [r, next] = addRevision(i, { screen: 'home', image: png }, 4)
    return verify(next, { annotation: a1.id, revision: r.id, result: 'needs_adjustment' }, 5)[1]
  })
  assert.ok(out.ok, out.message)
  assert.equal(out.intent.annotations[0].status, 'needs_adjustment')
  assert.deepEqual(out.intent.reviews, g.intent.reviews)
  assert.equal(decisionOf(out.intent, a1.id), 'approved')
})
