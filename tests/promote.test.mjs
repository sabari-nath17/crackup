// M11: Freehand promotion tests
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectCircle, detectArrow, findPromotionTarget } from '../src/promote.js'

test('detectCircle recognizes a closed circular stroke', () => {
  // Create a rough circle
  const points = []
  const cx = 100, cy = 100, r = 50
  for (let i = 0; i <= 32; i++) {
    const angle = (i / 32) * Math.PI * 2
    // Add some jitter to simulate hand-drawn
    const jitter = (Math.random() - 0.5) * 10
    points.push({
      x: cx + (r + jitter) * Math.cos(angle),
      y: cy + (r + jitter) * Math.sin(angle)
    })
  }

  const result = detectCircle(points)
  assert.ok(result.isCircle, 'should detect circle')
  assert.ok(result.bounds, 'should have bounds')
  assert.ok(Math.abs(result.bounds.x - (cx - r)) < 15, 'bounds.x should be near expected')
  assert.ok(Math.abs(result.bounds.y - (cy - r)) < 15, 'bounds.y should be near expected')
  assert.ok(Math.abs(result.bounds.w - r * 2) < 25, 'bounds.w should be near diameter')
  assert.ok(Math.abs(result.bounds.h - r * 2) < 25, 'bounds.h should be near diameter')
})

test('detectCircle rejects an open arc', () => {
  // Create an arc that doesn't close
  const points = []
  const cx = 100, cy = 100, r = 50
  for (let i = 0; i <= 24; i++) {  // Only 3/4 of circle
    const angle = (i / 32) * Math.PI * 2
    points.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle)
    })
  }

  const result = detectCircle(points)
  assert.equal(result.isCircle, false, 'should not detect open arc as circle')
})

test('detectCircle rejects a straight line', () => {
  const points = []
  for (let i = 0; i <= 20; i++) {
    points.push({ x: 10 + i * 5, y: 100 })
  }

  const result = detectCircle(points)
  assert.equal(result.isCircle, false, 'should not detect line as circle')
})

test('detectCircle rejects strokes that are too small', () => {
  const points = []
  const cx = 100, cy = 100, r = 5  // Too small
  for (let i = 0; i <= 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    points.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle)
    })
  }

  const result = detectCircle(points)
  assert.equal(result.isCircle, false, 'should reject tiny circles')
})

test('detectArrow recognizes a straight stroke', () => {
  const points = []
  const startX = 50, startY = 50
  const endX = 200, endY = 100

  // Draw a reasonably straight line
  for (let i = 0; i <= 20; i++) {
    const t = i / 20
    points.push({
      x: startX + (endX - startX) * t,
      y: startY + (endY - startY) * t
    })
  }

  const result = detectArrow(points)
  assert.ok(result.isArrow, 'should detect arrow')
  assert.ok(result.start, 'should have start point')
  assert.ok(result.end, 'should have end point')
  assert.ok(Math.abs(result.start.x - startX) < 1, 'start.x should match')
  assert.ok(Math.abs(result.start.y - startY) < 1, 'start.y should match')
  assert.ok(Math.abs(result.end.x - endX) < 1, 'end.x should match')
  assert.ok(Math.abs(result.end.y - endY) < 1, 'end.y should match')
})

test('detectArrow rejects curved or zigzag strokes', () => {
  const points = []
  // Create a zigzag
  for (let i = 0; i <= 20; i++) {
    points.push({
      x: 50 + i * 5,
      y: 50 + (i % 2 === 0 ? 0 : 20)
    })
  }

  const result = detectArrow(points)
  assert.equal(result.isArrow, false, 'should not detect zigzag as arrow')
})

test('detectArrow rejects strokes that are too short', () => {
  const points = [
    { x: 50, y: 50 },
    { x: 55, y: 52 },
    { x: 60, y: 54 }
  ]

  const result = detectArrow(points)
  assert.equal(result.isArrow, false, 'should reject short strokes')
})

test('findPromotionTarget identifies annotation target for circle', () => {
  const circleDetection = {
    isCircle: true,
    bounds: { x: 90, y: 90, w: 20, h: 20 }
  }

  const items = [
    {
      type: 'frame',
      id: 'frame1',
      x: 50,
      y: 50,
      w: 100,
      h: 100,
      flipX: false,
      flipY: false,
      angle: 0
    }
  ]

  const inScreen = (point, item) => {
    if (point.x >= item.x && point.x <= item.x + item.w &&
        point.y >= item.y && point.y <= item.y + item.h) {
      return {
        x: (point.x - item.x) / item.w,
        y: (point.y - item.y) / item.h
      }
    }
    return null
  }

  const result = findPromotionTarget(circleDetection, items, inScreen, null)
  assert.equal(result.promotionType, 'annotation', 'should detect annotation promotion')
  assert.equal(result.targetScreenId, 'frame1', 'should target the correct screen')
  assert.ok(result.region, 'should have a region')
  assert.equal(result.region.length, 4, 'region should have 4 values')
})

test('findPromotionTarget identifies screen-link for arrow between frames', () => {
  const arrowDetection = {
    isArrow: true,
    start: { x: 75, y: 75 },
    end: { x: 225, y: 75 },
    shaft: []
  }

  const items = [
    {
      type: 'frame',
      id: 'frame1',
      x: 50,
      y: 50,
      w: 50,
      h: 50,
      flipX: false,
      flipY: false,
      angle: 0
    },
    {
      type: 'frame',
      id: 'frame2',
      x: 200,
      y: 50,
      w: 50,
      h: 50,
      flipX: false,
      flipY: false,
      angle: 0
    }
  ]

  const inScreen = (point, item) => {
    if (point.x >= item.x && point.x <= item.x + item.w &&
        point.y >= item.y && point.y <= item.y + item.h) {
      return {
        x: (point.x - item.x) / item.w,
        y: (point.y - item.y) / item.h
      }
    }
    return null
  }

  const result = findPromotionTarget(arrowDetection, items, inScreen, null)
  assert.equal(result.promotionType, 'screen-link', 'should detect screen-link promotion')
  assert.equal(result.targetScreenId, 'frame1', 'should identify start frame')
  assert.equal(result.targetRefId, 'frame2', 'should identify end frame')
})

test('circle detection handles ellipses', () => {
  // Create an ellipse
  const points = []
  const cx = 100, cy = 100, rx = 60, ry = 30
  for (let i = 0; i <= 32; i++) {
    const angle = (i / 32) * Math.PI * 2
    points.push({
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle)
    })
  }

  const result = detectCircle(points)
  assert.ok(result.isCircle, 'should detect ellipse as circle')
  assert.ok(result.bounds, 'should have bounds')
})

test('arrow detection with natural jitter', () => {
  const points = []
  const startX = 50, startY = 50
  const endX = 200, endY = 100

  // Draw with some natural hand jitter
  for (let i = 0; i <= 20; i++) {
    const t = i / 20
    const jitter = (Math.random() - 0.5) * 3
    points.push({
      x: startX + (endX - startX) * t + jitter,
      y: startY + (endY - startY) * t + jitter
    })
  }

  const result = detectArrow(points)
  assert.ok(result.isArrow, 'should detect arrow with natural jitter')
})

import { promotionFor } from '../src/promote.js'

const frames = [
  { id: 'a', type: 'frame', x: 0, y: 0, w: 400, h: 800 },
  { id: 'b', type: 'frame', x: 600, y: 0, w: 400, h: 800 },
]
const photo = { id: 'p', type: 'image', x: -700, y: 0, w: 400, h: 400 }
const refs = [{ id: 'ref1', item: 'p' }]
const ring = (cx, cy, r, n = 40) =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((i / n) * 2 * Math.PI), y: cy + r * Math.sin((i / n) * 2 * Math.PI) }))
const line = (a, b, n = 20) =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }))
const sketch = { frames, references: refs, items: [...frames, photo] }

test('promotionFor: a circle on a screen offers a region annotation', () => {
  const p = promotionFor(ring(200, 300, 60), sketch)
  assert.equal(p.kind, 'annotation')
  assert.equal(p.label, 'Make annotation')
  assert.equal(p.screen, 'a')
  assert.ok(p.region.every((n) => n >= 0 && n <= 1))
  assert.ok(Math.abs(p.region[0] - (140 / 400)) < 0.02)
})

test('promotionFor: a ring around a whole screen, or in empty space, offers nothing', () => {
  assert.equal(promotionFor(ring(200, 400, 380), sketch), null)
  assert.equal(promotionFor(ring(2000, 2000, 60), sketch), null)
})

test('promotionFor: an arrow from a reference to a screen offers Link reference', () => {
  const p = promotionFor(line({ x: -500, y: 200 }, { x: 150, y: 300 }), sketch)
  assert.equal(p.kind, 'reference')
  assert.equal(p.label, 'Link reference')
  assert.equal(p.ref, 'ref1')
  assert.equal(p.refItem, 'p')
})

test('promotionFor: an arrow between two screens offers Link screens; the same screen does not', () => {
  const p = promotionFor(line({ x: 300, y: 400 }, { x: 700, y: 400 }), sketch)
  assert.deepEqual([p.kind, p.label, p.from, p.to], ['screens', 'Link screens', 'a', 'b'])
  assert.equal(promotionFor(line({ x: 50, y: 100 }, { x: 350, y: 500 }), sketch), null)
})

test('promotionFor: orphaned references, hidden layers, hostile points and tiny strokes', () => {
  const orphan = { ...sketch, references: [{ id: 'ref1', item: 'p', orphaned: true }] }
  assert.equal(promotionFor(line({ x: -500, y: 200 }, { x: 150, y: 300 }), orphan), null)
  const hidden = { ...sketch, items: [...frames, { ...photo, hidden: true }] }
  assert.equal(promotionFor(line({ x: -500, y: 200 }, { x: 150, y: 300 }), hidden), null)
  for (const bad of [null, undefined, [], [{ x: NaN, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }], 'x', [{}, {}, {}]])
    assert.equal(promotionFor(bad, sketch), null)
  assert.equal(promotionFor(line({ x: 100, y: 100 }, { x: 110, y: 100 }), sketch), null)
  assert.equal(promotionFor(ring(200, 300, 4), sketch), null)
  assert.equal(promotionFor(ring(200, 300, 60), {}), null)
})

test('promotionFor: a scribble is neither a circle nor an arrow', () => {
  const zig = Array.from({ length: 30 }, (_, i) => ({ x: 100 + i * 5, y: 300 + (i % 2) * 80 }))
  assert.equal(promotionFor(zig, sketch), null)
})
