import test from 'node:test'
import assert from 'node:assert/strict'
import { devices } from '../src/devices.js'
import { elements } from '../src/catalog.js'
import { kits } from '../src/kits.js'
import { sets } from '../src/sets.js'
import { instantiate } from '../src/model.js'
import { applyDelta, editDelta, studioQueue, canvasPrefs } from '../src/padEdits.js'

const base = { name: 'Sketch', items: [], revision: 1 }
const rect = (id) => ({ type: 'rect', id, x: 1, y: 1, w: 4, h: 6 })
test('all tablet catalog insertions survive serialization, validation and deletion', () => {
  for (const entry of [...devices, ...elements, ...sets, ...kits]) {
    const next = { ...base, items: instantiate(entry, 20, 30) }
    const delta = JSON.parse(JSON.stringify(editDelta(base, next)))
    const merged = { ...base, ...applyDelta(base, delta) }
    assert.deepEqual(merged.items, JSON.parse(JSON.stringify(next.items)), entry.name)
    assert.deepEqual(applyDelta(merged, editDelta(merged, base)).items, [])
  }
})
test('tablet reorders reference existing layer data and cannot change storage or permissions', () => {
  const doc = { ...base, items: [rect('one'), rect('two')] }
  const delta = editDelta(doc, { ...doc, items: doc.items.toReversed() })
  assert.deepEqual(delta.patch, [
    [0, 1],
    [1, 0],
  ])
  const changes = applyDelta(doc, { ...delta, deleted: true, id: 1, settings: {}, folderId: 2 })
  assert.deepEqual(Object.keys(changes), ['items'])
  assert.equal(changes.items[1], doc.items[0])
  for (const bad of [
    { count: 20001, patch: [] },
    { count: 2, patch: [[1, 0]] },
    { count: 3, patch: [] },
    { count: 1, patch: [[0, 8]] },
    { count: 1, patch: [[0, { ...rect('x'), type: 'image', src: 'invalid' }]] },
    { name: 3 },
    { textStyles: 1 },
  ])
    assert.throws(() => applyDelta(doc, bad))
  assert.deepEqual(
    canvasPrefs({ step: 8, grid: 'Lines', finger: false, mask: true, columns: -1, unknown: 2 }),
    { step: 8, grid: 'Lines', mask: true },
  )
})
test('100 edits under latency retain all appended layers, ordered history and current object identity', () => {
  let host = base,
    local
  const pending = []
  const q = studioQueue(
    (m) => pending.push(m),
    (state) => (local = state),
    assert.fail,
  )
  q.scene(base)
  for (let i = 0; i < 100; i++) q.commit({ items: [rect(i)] }, base.items)
  const optimistic = local.items
  for (let i = 0; i < 100; i++) {
    assert.equal(pending.length, Math.min(8, 100 - i))
    const { revision, seq, delta } = pending.shift()
    assert.equal(revision, host.revision)
    host = { ...host, ...applyDelta(host, delta), revision: revision + 1, receipt: seq }
    q.scene({ ...host, items: [] })
  }
  assert.equal(q.pending, false)
  assert.equal(local.items, optimistic)
  assert.deepEqual(
    host.items,
    Array.from({ length: 100 }, (_, i) => rect(i)),
  )
})
test('a stale edit cancels dependent changes and restores the newer host sketch', () => {
  let display, msg
  const sent = []
  const q = studioQueue(
    (m) => sent.push(m),
    (s) => (display = s),
    (s) => (msg = s),
  )
  q.scene(base)
  q.commit({ items: [rect('temp')] })
  q.commit({ name: 'dependent' })
  const host = { ...base, items: [rect('new')], revision: 2 }
  q.scene(host)
  q.reject({ seq: 1 })
  assert.equal(display, host)
  assert.equal(sent.length, 2)
  assert.equal(sent[1].parent, 1)
  q.reject({ seq: 2 })
  assert.match(msg, /restored/)
  q.commit({ name: 'later' })
  assert.equal(sent.at(-1).revision, 2)
})
test('moving a photo sends geometry only while replacing its content includes new bytes', () => {
  const src = 'data:image/png;base64,iVBORw0KGgoAAAAN' + 'AAAA'.repeat(262144)
  const image = { ...rect('photo'), type: 'image', src }
  const doc = { ...base, items: [image] }
  const moved = { ...doc, items: [{ ...image, x: 80, w: 900 }] }
  const message = JSON.stringify(editDelta(doc, moved))
  assert.ok(message.length < 200)
  const delta = JSON.parse(message)
  assert.deepEqual(applyDelta(doc, delta).items, moved.items)
  assert.throws(() => applyDelta({ ...doc, items: [{ ...image, id: 'other' }] }, delta))
  const replacement = { ...image, src: src.slice(0, -4) }
  const patch = editDelta(doc, { items: [replacement] })
  assert.equal(patch.patch[0][1].src, replacement.src)
})

test('erasing sends only the new cuts and the receiver rebuilds the stroke', async () => {
  const { editDelta, restoreImage } = await import('../src/padEdits.js')
  const ink = { id: 'a', type: 'ink', x: 0, y: 0, w: 10, h: 10, d: 'M0 0L10 10'.repeat(500), vw: 10, vh: 10 }
  const cut = [0.1, 0.1, 0.2, 0.2, 0.5, 0.5]
  const after = { ...ink, cuts: [cut] }
  const delta = editDelta({ items: [ink] }, { items: [after] })
  assert.deepEqual(delta.patch, [[0, { id: 'a', cutsFrom: 0, cuts: [cut] }]])
  assert.ok(JSON.stringify(delta).length < 100)
  assert.deepEqual(restoreImage([ink], delta.patch[0][1]), after)
  const more = { ...after, cuts: [cut, [0, 0, 0.1, 0.1, 1, 1]] }
  assert.deepEqual(editDelta({ items: [after] }, { items: [more] }).patch[0][1].cuts, [
    [0, 0, 0.1, 0.1, 1, 1],
  ])
  // Any other change sends the full layer.
  const moved = { ...after, x: 4 }
  assert.equal(editDelta({ items: [ink] }, { items: [moved] }).patch[0][1], moved)
  assert.throws(() => restoreImage([{ ...ink, id: 'b' }], delta.patch[0][1]))
})

test('a held tablet edit merges with newer Mac changes and reports conflicts', async () => {
  const { mergeItems } = await import('../src/padEdits.js')
  const a = { id: 'a' },
    b = { id: 'b' },
    c = { id: 'c' }
  const base = { name: 'S', items: [a, b, c] }
  // The tablet erased b and added d after c. The Mac then added text t.
  const d = { id: 'd' },
    t = { id: 't' }
  const merged = mergeItems(base, { items: [a, c, d] }, { name: 'S', items: [a, b, c, t] })
  assert.deepEqual(merged.changes.items, [a, c, d, t])
  assert.deepEqual(merged.conflicts, [])
  // Both sides changed c: the Mac's version wins and only c is reported.
  const c1 = { id: 'c', x: 1 },
    c2 = { id: 'c', x: 2 }
  const clash = mergeItems(base, { items: [a, b, c1] }, { name: 'S', items: [a, b, c2] })
  assert.deepEqual(clash.conflicts, ['c'])
  assert.equal(clash.changes.items, undefined)
  // The tablet cut a and b while the Mac deleted a: b's cut survives, a is a conflict.
  const aCut = { id: 'a', cuts: [[0, 0, 1]] },
    bCut = { id: 'b', cuts: [[0, 0, 1]] }
  const vanished = mergeItems(base, { items: [aCut, bCut, c] }, { name: 'S', items: [b, c] })
  assert.deepEqual(vanished.changes.items, [bCut, c])
  assert.deepEqual(vanished.conflicts, ['a'])
  // Two legal edits can together exceed the layer budget.
  const many = Array.from({ length: 19999 }, (_, i) => ({ id: 'l' + i }))
  const over = mergeItems(
    { items: many },
    { items: [...many, { id: 'pad' }] },
    { items: [...many, { id: 'mac' }] },
  )
  assert.equal(over.over, true)
  // Renames merge when the Mac kept the old name.
  assert.deepEqual(mergeItems(base, { name: 'New' }, base).changes, { name: 'New' })
  assert.deepEqual(mergeItems(base, { name: 'New' }, { ...base, name: 'Mac' }).conflicts, ['name'])
})
