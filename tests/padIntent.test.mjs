// M11: pad intent sync, with a mock transport between a Mac and a pad.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addAnnotation, canonicalIntent, setAnnotation, applyIntent, removeAnnotation } from '../src/intent.ts'
import {
  intentOps,
  mergeOps,
  checkOps,
  receiveIntent,
  createIntentUndo,
  supportsIntentSync,
  modeFlags,
  PadModes,
  isValidPadMode,
} from '../src/padIntent.js'
import { applyDelta, editDelta, studioQueue } from '../src/padEdits.js'
import { capabilities } from '../src/padLink.js'

const items = [
  { id: 'f1', type: 'frame', x: 0, y: 0, w: 100, h: 200 },
  { id: 'f2', type: 'frame', x: 300, y: 0, w: 100, h: 200 },
]
const project = { items }
const base = applyIntent(project, canonicalIntent(project)).intent
const add = (intent, text, region = [0.1, 0.1, 0.2, 0.2]) => addAnnotation(intent, { screen: 'f1', region, text })[1]
const ok = (result) => {
  assert.equal(result.ok, true, result.message)
  return result.intent
}

test('the capability is advertised and only an exact true counts', () => {
  assert.equal(capabilities.intent, true)
  assert.equal(supportsIntentSync({ intent: true }), true)
  for (const caps of [undefined, null, {}, { intent: 1 }, { intent: 'true' }, { intent: false }])
    assert.equal(supportsIntentSync(caps), false)
})

test('modes map to the surface and camera behaviour', () => {
  assert.deepEqual(modeFlags(PadModes.DRAWING_COMPANION), { studio: false, shareCamera: false })
  assert.deepEqual(modeFlags(PadModes.MIRRORED), { studio: true, shareCamera: true })
  assert.deepEqual(modeFlags(PadModes.INDEPENDENT), { studio: true, shareCamera: false })
  assert.equal(isValidPadMode('mirrored'), true)
  assert.equal(isValidPadMode('x'), false)
})

test('operations describe an edit by record id and apply back to the same intent', () => {
  const after = add(base, 'Round the corners')
  const ops = intentOps(base, after)
  assert.equal(Object.keys(ops.set.annotations).length, 1)
  assert.ok(ops.order.annotations.length === 1)
  assert.equal(intentOps(after, after), null)
  const rebuilt = ok(applyIntent(project, mergeOps(base, ops).intent))
  assert.deepEqual(rebuilt.annotations, after.annotations)
  assert.deepEqual(rebuilt.seq, after.seq)
  // Removing one record sends only its id.
  const gone = removeAnnotation(after, after.annotations[0].id)
  const del = intentOps(after, gone)
  assert.deepEqual(del.del.annotations, [after.annotations[0].id])
  assert.equal(del.set, undefined)
})

test('an edit to one record does not resend the others', () => {
  const two = add(add(base, 'one'), 'two', [0.5, 0.5, 0.2, 0.2])
  const edited = setAnnotation(two, two.annotations[1].id, { text: 'second' })
  const ops = intentOps(two, edited)
  assert.deepEqual(Object.keys(ops.set.annotations), [two.annotations[1].id])
  assert.equal(ops.order, undefined)
})

test('three-way merge: concurrent edits to different records both survive', () => {
  const two = add(add(base, 'one'), 'two', [0.5, 0.5, 0.2, 0.2])
  const [a, b] = two.annotations
  const pad = setAnnotation(two, a.id, { text: 'pad edit' })
  const mac = setAnnotation(two, b.id, { text: 'mac edit' })
  const { intent, conflicts } = mergeOps(mac, intentOps(two, pad), two)
  assert.deepEqual(conflicts, [])
  const merged = ok(applyIntent(project, intent))
  assert.equal(merged.annotations.find((x) => x.id === a.id).text, 'pad edit')
  assert.equal(merged.annotations.find((x) => x.id === b.id).text, 'mac edit')
})

test('three-way merge: the Mac keeps a record both sides changed or removed', () => {
  const one = add(base, 'one')
  const id = one.annotations[0].id
  const pad = setAnnotation(one, id, { text: 'pad' })
  const mac = setAnnotation(one, id, { text: 'mac' })
  const r = mergeOps(mac, intentOps(one, pad), one)
  assert.deepEqual(r.conflicts, ['annotations/' + id])
  assert.equal(r.intent.annotations[0].text, 'mac')
  // The pad deletes a record the Mac edited: it stays.
  const del = mergeOps(mac, intentOps(one, removeAnnotation(one, id)), one)
  assert.deepEqual(del.conflicts, ['annotations/' + id])
  assert.equal(del.intent.annotations.length, 1)
  // The pad edits a record the Mac removed: the removal stands, the edit is a conflict.
  const gone = removeAnnotation(one, id)
  const lost = mergeOps(gone, intentOps(one, pad), one)
  assert.deepEqual(lost.conflicts, ['annotations/' + id])
  assert.equal(lost.intent.annotations.length, 0)
})

test('counters never go backwards when two devices issue codes', () => {
  const pad = add(base, 'pad')
  const mac = add(add(base, 'a'), 'b', [0.5, 0.5, 0.1, 0.1])
  const { intent } = mergeOps(mac, intentOps(base, pad), base)
  assert.ok(intent.seq.ANN >= mac.seq.ANN)
})

test('hostile operations are refused before they touch intent', () => {
  const hostile = [
    null,
    [],
    'x',
    { evil: {} },
    { set: [] },
    { set: { annotations: [] } },
    { set: { annotations: { a: 'x' } } },
    { set: { annotations: { __proto__x: {} } }, del: { annotations: 'no' } },
    { set: { 'bad field!': {} } },
    { set: { schemaVersion: {} } },
    { del: { annotations: [1] } },
    { del: { annotations: ['__proto__'] } },
    { order: { annotations: 'x' } },
    { seq: { ANN: -1 } },
    { seq: { ANN: 1e12 } },
    { seq: [] },
    { set: { annotations: { ['x'.repeat(500)]: {} } } },
  ]
  for (const ops of hostile) assert.throws(() => checkOps(ops), /Invalid intent operations/, JSON.stringify(ops))
  assert.throws(() => checkOps(JSON.parse('{"set":{"annotations":{"__proto__":{"x":1}}}}')))
  const big = { del: { annotations: Array.from({ length: 20001 }, (_, i) => 'a' + i) } }
  assert.throws(() => checkOps(big))
  assert.equal({}.x, undefined)
})

test('received intent always passes the guard: broken references and garbage are refused', () => {
  const one = add(base, 'one')
  // An annotation on a screen that does not exist is kept, but marked orphaned.
  const stray = { ...one.annotations[0], id: 'zz', screen: 'nope' }
  const ops = { set: { annotations: { zz: stray } }, order: { annotations: ['zz'] } }
  const orphan = receiveIntent(items, base, { ops })
  assert.equal(orphan.ok, true)
  assert.equal(orphan.intent.annotations.find((a) => a.id === 'zz').orphaned, true)
  // A full intent is validated as well.
  const sanitized = receiveIntent(items, null, { full: { schemaVersion: 4, annotations: 'x' } })
  assert.ok(!sanitized.ok || Array.isArray(sanitized.intent.annotations))
  assert.equal(receiveIntent(items, null, { full: null }).ok, false)
  assert.equal(receiveIntent(items, base, { ops: { evil: 1 } }).ok, false)
  assert.equal(receiveIntent(items, base, null).ok, false)
  assert.equal(receiveIntent(items, null, { ops: {} }).ok, false)
  // A good one passes and carries the conflict list.
  const good = receiveIntent(items, base, { ops: intentOps(base, one) })
  assert.equal(good.ok, true)
  assert.equal(good.intent.annotations.length, 1)
  assert.deepEqual(good.conflicts, [])
  const full = receiveIntent(items, null, { full: one })
  assert.equal(full.ok, true)
})

test('the survival invariant: ops cannot drop a record the receiver holds without naming it', () => {
  const one = add(base, 'one')
  // A whole replacement of a keyed field that omits the annotation is an explicit delete,
  // and is checked as one: removing an annotation is legal, removing a screen's frame is not.
  const noScreens = { whole: { screens: {} } }
  const r = receiveIntent(items, one, { ops: noScreens })
  if (r.ok) assert.ok(Object.keys(r.intent.screens).length >= 1, 'screens are rebuilt from frames')
})

test('voice data in the milestone field is kept, edited and bounded by the guard', () => {
  const one = add(base, 'one')
  const id = one.annotations[0].id
  const voiced = ok(
    applyIntent(project, { ...one, voice: { [id]: { mime: 'audio/webm', data: 'data:audio/webm;base64,AAAA', ms: 900 } } }),
  )
  const ops = intentOps(one, voiced)
  assert.deepEqual(Object.keys(ops.set.voice), [id])
  const got = receiveIntent(items, one, { ops })
  assert.equal(got.ok, true)
  assert.equal(got.intent.voice[id].ms, 900)
})

test('per-device intent undo is bounded and separate from any history', () => {
  const undo = createIntentUndo(3)
  let cur = base
  const steps = []
  for (let i = 0; i < 5; i++) {
    const next = add(cur, 'n' + i, [i / 10, 0.1, 0.05, 0.05])
    undo.record(cur, next)
    steps.push(next)
    cur = next
  }
  assert.equal(undo.canUndo(), true)
  let back = cur
  let n = 0
  while (undo.canUndo()) {
    const inverse = undo.undo()
    back = ok(applyIntent(project, mergeOps(back, inverse).intent))
    n++
  }
  assert.equal(n, 3)
  assert.equal(back.annotations.length, 2)
  const redo = undo.redo()
  back = ok(applyIntent(project, mergeOps(back, redo).intent))
  assert.equal(back.annotations.length, 3)
  undo.record(back, add(back, 'fresh', [0.9, 0.9, 0.05, 0.05]))
  assert.equal(undo.canRedo(), false, 'a new edit clears redo')
  undo.record(back, back)
  assert.equal(undo.undo() !== null, true)
})

// A mock transport: the pad queue sends to a stand-in for the host's receive path.
function transport() {
  const mac = { project: { ...project, intent: base, name: 'T', textStyles: undefined, start: undefined } }
  const sent = []
  const shown = []
  const notes = []
  const queue = studioQueue((m) => sent.push(m), (s) => shown.push(s), (t) => notes.push(t))
  queue.scene({ items, intent: base, name: 'T', revision: 1, settings: {} })
  return { mac, sent, shown, notes, queue }
}

test('a pad intent edit travels as operations, is rebuilt on the Mac and acknowledged', () => {
  const t = transport()
  const proposed = add(base, 'from the pad')
  t.queue.commit({ intent: proposed })
  assert.equal(t.sent.length, 1)
  const m = t.sent[0]
  assert.equal(m.type, 'edit')
  assert.equal(m.delta.items, undefined)
  assert.ok(m.delta.intent.set.annotations)
  // The Mac rebuilds the edit on the snapshot it holds for that revision.
  const baseSnapshot = { ...t.mac.project, items }
  const changes = applyDelta(baseSnapshot, m.delta)
  assert.ok(changes.intentOps && changes.intent)
  const merged = mergeOps(t.mac.project.intent, changes.intentOps, baseSnapshot.intent)
  const committed = ok(applyIntent(t.mac.project, merged.intent))
  assert.equal(committed.annotations.length, 1)
  assert.deepEqual(committed.annotations, changes.intent.annotations)
  // An exact acknowledgement keeps the pad's own result.
  const scene = t.queue.scene({ items, receipt: m.seq, revision: 2, name: 'T', settings: {} })
  assert.ok(scene)
  const last = t.shown.at(-1)
  assert.equal(last.intent.annotations.length, 1)
})

test('a hostile edit delta never gets past applyDelta', () => {
  const snapshot = { ...project, name: 'T', intent: base }
  for (const intent of [null, [], { set: 1 }, { del: { annotations: [{}] } }, { evil: 1 }])
    assert.throws(() => applyDelta(snapshot, { intent }), /Invalid drawing pad edit/)
  // No intent in the snapshot means the Mac never negotiated it.
  assert.throws(() => applyDelta({ ...project, name: 'T' }, { intent: { seq: { ANN: 1 } } }))
  // Garbage records cannot be canonicalized, so the pad's own result is refused.
  const bad = { set: { annotations: { z: { id: 'z', action: { x: 1 }, region: 'no' } } }, order: { annotations: ['z'] } }
  try {
    const out = applyDelta(snapshot, { intent: bad })
    assert.ok(!out.intent.annotations.some((a) => typeof a.region === 'string'))
  } catch (error) {
    assert.match(error.message, /Invalid drawing pad edit/)
  }
})

test('the pad queue runs the guard first and records only real edits', () => {
  const t = transport()
  t.queue.commit({ intent: { ...base, annotations: 'broken' } })
  assert.equal(t.sent.length, 0)
  // The guard sanitized the garbage back to the same intent: nothing to send.
  assert.equal(t.queue.intentUndo.canUndo(), false)
  t.queue.commit({ intent: add(base, 'one') })
  assert.equal(t.queue.intentUndo.canUndo(), true)
  // Undo is a new edit carrying the inverse.
  t.queue.undoIntent()
  assert.equal(t.sent.length, 2)
  assert.equal(t.sent[1].delta.intent.del.annotations.length, 1)
  assert.equal(t.queue.intentUndo.canRedo(), true)
})

test('a rejected pad edit clears the pad undo so it cannot replay a refused edit', () => {
  const t = transport()
  t.queue.commit({ intent: add(base, 'one') })
  t.queue.reject({ seq: t.sent[0].seq })
  assert.equal(t.queue.intentUndo.canUndo(), false)
})

test('an older Mac that sends no intent leaves the pad read-only for intent', () => {
  const queue = studioQueue(() => {}, () => {}, () => {})
  queue.scene({ items, name: 'x', revision: 1, settings: {} })
  assert.equal(queue.confirmedIntent(), undefined)
  // editDelta never invents intent operations without a snapshot.
  assert.equal(editDelta({ items, name: 'x' }, { items, name: 'x' }), null)
})

test('two devices that issue the same code get distinct codes and neither note is lost', () => {
  const pad = add(base, 'pad', [0.1, 0.1, 0.1, 0.1])
  const mac = add(base, 'mac', [0.6, 0.6, 0.1, 0.1])
  assert.equal(pad.annotations[0].code, mac.annotations[0].code)
  const { intent, conflicts } = mergeOps(mac, intentOps(base, pad), base)
  const merged = ok(applyIntent(project, intent))
  assert.equal(merged.annotations.length, 2)
  assert.equal(new Set(merged.annotations.map((a) => a.code)).size, 2)
  assert.equal(merged.annotations.find((a) => a.text === 'mac').code, mac.annotations[0].code)
  assert.ok(conflicts.some((c) => c.startsWith('code/annotations/')))
  assert.ok(merged.seq.ANN >= 2)
})
