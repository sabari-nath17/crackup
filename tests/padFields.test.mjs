// Integrator (M11 × M6 to M12): pad intent sync carries every field the later
// milestones added, as keyed record operations, merged three-way against a Mac
// that changed something else meanwhile, guarded by the survival invariant, and
// refusing a forged record of each kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import { addAnnotation, applyIntent } from '../src/intent.ts'
import { intentOps, receiveIntent, checkOps } from '../src/padIntent.js'
import { applyDelta, editDelta } from '../src/padEdits.js'
import { items, annotated, adders, hostile, fields, keysOf } from './fields.helpers.mjs'

const guard = (before, after) => {
  const out = applyIntent({ items, intent: before }, after)
  assert.ok(out.ok, out.message)
  return out.intent
}
const macEdit = (intent) => guard(intent, addAnnotation(intent, { screen: 'detail', region: [0.2, 0.2, 0.2, 0.2], text: 'Mac note' }, 9)[1])

for (const field of fields) {
  test(`two devices sync ${field}: pad edit, concurrent Mac edit, both survive, and the pad converges`, () => {
    const base = annotated()
    // The pad adds a record of this field; the Mac adds an annotation meanwhile.
    const pad = guard(base, adders[field](base))
    const mac = macEdit(base)
    const ops = checkOps(intentOps(base, pad))
    assert.ok(ops.set?.[field] || ops.whole?.[field], 'the edit travels as ' + field + ' operations')
    assert.equal(ops.whole?.annotations, undefined, 'no whole-collection resend')
    const merged = receiveIntent(items, mac, { ops }, base)
    assert.equal(merged.ok, true, merged.message)
    assert.deepEqual(keysOf(merged.intent[field]), keysOf(pad[field]), field + ' arrived')
    assert.ok(merged.intent.annotations.some((a) => a.text === 'Mac note'), 'the Mac edit survives')
    // The Mac sends its result back; the pad ends with exactly the Mac's intent.
    const back = receiveIntent(items, pad, { ops: intentOps(pad, merged.intent) }, null)
    assert.equal(back.ok, true, back.message)
    assert.deepEqual(back.intent, merged.intent)
  })
}

for (const field of Object.keys(hostile)) {
  test(`a forged ${field} record from a peer is refused and changes nothing`, () => {
    const base = annotated()
    const pad = guard(base, adders[field](base))
    const ops = intentOps(base, pad)
    const set = ops.set[field]
    const key = Object.keys(set)[0]
    const forged = { ...ops, set: { ...ops.set, [field]: { ...set, [key]: hostile[field](set[key]) } } }
    const got = receiveIntent(items, base, { ops: forged }, base)
    assert.equal(got.ok, false, field)
    // Through the Mac's delta path too.
    const delta = editDelta({ items, intent: base }, { items, intent: pad })
    assert.throws(() => applyDelta({ name: 'p', items, intent: base }, { ...delta, intent: forged }))
  })
}

test('a peer cannot drop a record it does not name: deleting one record keeps every other field', () => {
  let all = annotated()
  for (const f of fields) all = guard(all, adders[f](all))
  const pad = guard(all, { ...all, revisions: all.revisions.slice(1), verifications: all.verifications.filter((v) => v.revision !== all.revisions[0].id) })
  const ops = intentOps(all, pad)
  const got = receiveIntent(items, all, { ops }, all)
  assert.equal(got.ok, true, got.message)
  for (const f of fields) if (f !== 'revisions' && f !== 'verifications') assert.deepEqual(keysOf(got.intent[f]), keysOf(all[f]), f)
  assert.equal(got.intent.revisions.length, all.revisions.length - 1)
})

test('two devices drawing a mask at once both keep it, with distinct codes', () => {
  const base = annotated()
  const pad = guard(base, adders.redactions(base))
  const mac = guard(base, adders.redactions(base))
  assert.equal(pad.redactions[0].code, mac.redactions[0].code, 'both issued the same code')
  const got = receiveIntent(items, mac, { ops: intentOps(base, pad) }, base)
  assert.equal(got.ok, true, got.message)
  assert.equal(got.intent.redactions.length, 2)
  assert.equal(new Set(got.intent.redactions.map((r) => r.code)).size, 2)
})
