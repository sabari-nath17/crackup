import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layerRows, moveLayer, ordered } from '../src/stack.js'

const layer = (id, type, props) => ({ id, type, ...props })
const a = layer('a', 'frame')
const b = layer('b', 'frame')
const mark = layer('mark', 'ink')
const dot = layer('dot', 'ink')
const box = layer('box', 'rect', { group: 7 })
const text = layer('text', 'text', { group: 7, locked: true })
const image = layer('image', 'image', { hidden: true })
const original = Object.freeze([a, box, mark, b, text, image, dot])

test('frame backgrounds, hidden layers and the rendered order agree after each valid move', () => {
  const rows = layerRows(original)
  assert.deepEqual(rows, [dot, image, text, mark, box, b, a])
  for (const source of rows)
    for (const target of rows) {
      const next = moveLayer(original, source, target)
      if (source === target || source.locked || (source.type === 'frame') !== (target.type === 'frame')) {
        assert.equal(next, original)
        continue
      }
      const expected = [...rows]
      expected.splice(rows.indexOf(source), 1)
      expected.splice(rows.indexOf(target), 0, source)
      assert.deepEqual(layerRows(next), expected)
      const { frames, objects, ink } = ordered(next)
      assert.deepEqual(
        [...frames, ...objects, ...ink].reverse(),
        expected.filter((o) => !o.hidden),
      )
    }
})

test('moving a drawing underneath a shape leaves only top strokes in the ink overlay', () => {
  const items = [box, mark, dot]
  assert.deepEqual(ordered(items).ink, [mark, dot])
  const next = moveLayer(items, mark, box)
  assert.deepEqual(ordered(next), { frames: [], objects: [mark, box], ink: [dot] })
  assert.equal(moveLayer(items, mark, {}), items)
})
