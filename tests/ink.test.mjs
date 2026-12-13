import assert from 'node:assert/strict'
import test from 'node:test'
import { detectShape, strokePath } from '../src/ink.js'

const trace = (...pairs) => pairs.map(([x, y]) => ({ x, y }))
const stylus = (x, pressure, extra) => ({ x, y: 0, pointerType: 'pen', pressure, ...extra })
const tools = [
  'pen',
  'pencil',
  'marker',
  'highlighter',
  'brush',
  'fountain',
  'crayon',
  'monoline',
  'calligraphy',
  'watercolor',
  'technical',
  'airbrush',
]

// Decode the absolute SVG segments to inspect the actual geometry.
function segments(path) {
  assert.match(path, /^M[MLQCZ0-9. -]*Z$/)
  const counts = { M: 2, L: 2, Q: 4, C: 6, Z: 0 }
  return path.match(/[MLQCZ][^MLQCZ]*/g).map((command) => {
    const op = command[0]
    const values = command.slice(1).split(/\s+/).filter(Boolean).map(Number)
    assert.equal(values.length, counts[op])
    assert.ok(values.every(Number.isFinite))
    return { op, values }
  })
}

function width(tool, pressure, extra = {}) {
  const points = [stylus(0, pressure, extra), stylus(100, pressure, extra)]
  return 2 * segments(strokePath(points, tool, 10))[0].values[1]
}

test('all nibs produce finite, smooth closed outlines for taps and turns', () => {
  const points = [
    stylus(0, 0, { tiltX: -90, twist: 359 }),
    stylus(12, 0.7, { y: 15, tiltY: 80, twist: 1 }),
    stylus(34, 1, { y: 29, tiltX: 40, tiltY: -35, twist: 120 }),
    stylus(40, 0.3, { y: -5 }),
  ]
  for (const tool of tools) {
    const path = segments(strokePath(points, tool, 4))
    assert.ok(
      path.some((s) => s.op === 'Q'),
      tool,
    )
    assert.deepEqual(path.at(-2).values.slice(-2), path[0].values)
    const dot = segments(strokePath(points.slice(0, 1), tool, 4))
    assert.deepEqual(dot.at(-2).values.slice(-2), dot[0].values)
    assert.ok(dot[0].values[1] > 0)
  }
})

test('nominal size gives the requested diameter and round caps', () => {
  const path = segments(strokePath(trace([-10, 5], [30, 5]), 'pen', 8))
  assert.deepEqual(path[0].values, [-10, 9])
  assert.deepEqual(path[1].values, [30, 9])
  assert.deepEqual(path[2].values.slice(-2), [34, 5])
  assert.deepEqual(path[3].values.slice(-2), [30, 1])
  assert.deepEqual(path.at(-3).values.slice(-2), [-14, 5])
})

test('pressure varies within a stroke, clamps, and preserves fixed-width tools', () => {
  const path = segments(strokePath([stylus(0, 0.1), stylus(80, 1)], 'brush', 10))
  assert.ok(path[1].values[1] > path[0].values[1] * 4)
  assert.equal(width('pencil', -1), width('pencil', 0))
  assert.equal(width('pen', 2), width('pen', 1))
  assert.equal(width('brush', undefined), 10)
  for (const tool of ['technical', 'monoline']) {
    assert.equal(width(tool, 0), 10)
    assert.equal(width(tool, 1, { tiltX: 45, twist: 123 }), 10)
  }
})

test('pencil shading depends on tilt magnitude and direction', () => {
  const along = width('pencil', 0.5, { tiltX: 65 })
  const across = width('pencil', 0.5, { tiltY: -65 })
  assert.ok(along > width('pencil', 0.5))
  assert.ok(across > along * 1.5)
  assert.equal(across, width('pencil', 0.5, { tiltY: 65 }))
})

test('barrel rotation changes chisel width with a half-turn period', () => {
  const broad = width('calligraphy', 0.5, { twist: 125 })
  const narrow = width('calligraphy', 0.5, { twist: 35 })
  assert.ok(broad > 4 * narrow)
  assert.equal(narrow, width('calligraphy', 0.5, { twist: 215 }))
})

test('mouse and touch retain nominal width even on release', () => {
  for (const pointerType of ['mouse', 'touch']) {
    assert.equal(width('pen', 0, { pointerType }), 10)
    assert.equal(width('pen', 1, { pointerType, tiltY: 60 }), 10)
  }
})

test('empty, invalid and repeated samples do not introduce invalid geometry', () => {
  assert.equal(strokePath([], 'pen', 4), '')
  assert.equal(strokePath([null, { x: NaN, y: 1 }], 'pen', 4), '')
  assert.equal(strokePath(trace([0, 0]), 'pen', 0), '')
  const tap = stylus(2, 0.8)
  assert.equal(strokePath([tap, tap, stylus(2, 0)], 'pen', 4), strokePath([tap], 'pen', 4))
  segments(strokePath([stylus(0, NaN, { twist: NaN, tiltY: Infinity })], 'brush', 6))
  const reversal = segments(strokePath(trace([0, 0], [30, 0], [0, 0]), 'marker', 8))
  assert.equal(reversal.filter((s) => s.op === 'Z').length, 2)
})

test('lines preserve start and end in every quadrant and have positive bounds', () => {
  for (const dx of [-40, 0, 40]) {
    for (const dy of [-30, 0, 30]) {
      if (!dx && !dy) continue
      const shape = detectShape(trace([1, 2], [1 + dx / 2, 2.4 + dy / 2], [1 + dx, 2 + dy]))
      assert.equal(shape.type, 'line')
      assert.equal(shape.x, Math.min(1, 1 + dx))
      assert.equal(shape.y, Math.min(2, 2 + dy))
      assert.ok(shape.w > 0 && shape.h > 0)
      assert.ok(Math.abs(shape.w - Math.abs(dx)) < 0.01)
      assert.ok(Math.abs(shape.h - Math.abs(dy)) < 0.01)
      assert.equal(!!shape.flipX, dx < 0)
      assert.equal(!!shape.flipY, dy < 0)
    }
  }
})

test('arrows use the shaft bounds and support retraced or crossed wings', () => {
  const arrow = trace([90, 90], [40, 41], [10, 10], [40, 20], [10, 10], [20, 40])
  const expected = { type: 'arrow', x: 10, y: 10, w: 80, h: 80, flipX: true, flipY: true }
  assert.deepEqual(detectShape(arrow), expected)
  assert.deepEqual(detectShape(arrow.toReversed()), expected)
  const horizontal = detectShape(trace([0, 20], [80, 20], [60, 10], [60, 30], [80, 20]))
  assert.equal(horizontal.type, 'arrow')
  assert.equal(horizontal.w, 80)
  assert.ok(horizontal.h < 0.01)
})

test('retracing a wing can overshoot the tip without changing the shaft direction', () => {
  const points = trace([0, 0], [50, 0], [100, 0], [80, 10], [102, 0], [80, -10])
  for (let angle = 0; angle < 360; angle += 15) {
    const radians = (angle * Math.PI) / 180
    const c = Math.cos(radians),
      s = Math.sin(radians)
    const arrow = detectShape(points.map(({ x, y }) => ({ x: x * c - y * s, y: x * s + y * c })))
    assert.equal(arrow?.type, 'arrow', String(angle))
    assert.ok(Math.abs(arrow.w * (arrow.flipX ? -1 : 1) - 100 * c) < 0.01)
    assert.ok(Math.abs(arrow.h * (arrow.flipY ? -1 : 1) - 100 * s) < 0.01)
  }
})

test('rectangles tolerate uneven sampling, jitter, an open seam and either winding', () => {
  const box = trace([-10, 1], [40, 0], [42, 0], [90, 1], [89, 21], [90, 50], [-9, 49], [-10, 5])
  const expected = { type: 'rect', x: -10, y: 0, w: 100, h: 50 }
  const original = structuredClone(box)
  assert.deepEqual(detectShape(box), expected)
  assert.deepEqual(box, original)
  assert.deepEqual(detectShape(box.toReversed()), expected)
  assert.deepEqual(detectShape(trace([-10, 0], [-10, 50], [90, 50], [90, 0], [-10, 0])), expected)
})

test('circles and elongated ellipses are recognized independently of aspect ratio', () => {
  for (const ry of [8, 60, 125]) {
    const oval = Array.from({ length: 64 }, (_, i) => {
      const theta = (Math.PI * i) / 32
      return { x: 20 + 60 * Math.cos(theta), y: 30 + ry * Math.sin(theta) }
    })
    assert.deepEqual(detectShape(oval), { type: 'ellipse', x: -40, y: 30 - ry, w: 120, h: 2 * ry })
    assert.equal(detectShape(oval.concat(oval)), null)
  }
})

test('dots, fragments, backtracks, single hooks and unrelated closed gestures stay freehand', () => {
  for (const points of [
    [],
    [[2, 1]],
    [
      [2, 2],
      [2, 2],
    ],
    [
      [1, 1],
      [3, 2],
    ],
    [
      [0, 0],
      [100, 0],
      [5, 0],
      [90, 0],
    ],
    [
      [0, 0],
      [50, 0],
      [100, 0],
      [80, 20],
    ],
    [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
    [
      [0, 0],
      [50, 90],
      [100, 0],
      [0, 0],
    ],
    [
      [0, 50],
      [50, 100],
      [100, 50],
      [50, 0],
      [0, 50],
    ],
    [
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100],
      [0, 0],
    ],
  ]) {
    assert.equal(detectShape(trace(...points)), null, JSON.stringify(points))
  }
})
