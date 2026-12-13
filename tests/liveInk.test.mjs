import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useCanvas } from '../src/input.js'
import { strokePath } from '../src/ink.js'

const rect = { left: 30, top: 40, width: 640, height: 480 }
const cam = { x: 12, y: -6, z: 2 }
const event = (x, y, props = {}) => ({
  pointerType: 'pen',
  pointerId: 1,
  button: 0,
  pressure: 0.65,
  clientX: x * cam.z + cam.x + rect.left,
  clientY: y * cam.z + cam.y + rect.top,
  target: { closest: () => null, dataset: {} },
  ...props,
})
const touch = (id, x = 1, y = 1) => event(x, y, { pointerType: 'touch', pointerId: id })

// Run the hook in a minimal React render, then drive its real pointer handlers.
// Control the frame queue to test the work per frame without timing assertions.
function harness(t, options = {}) {
  const frames = new Map(),
    paths = [],
    commits = [],
    actions = [],
    transforms = []
  let next = 0
  for (const [key, value] of Object.entries({
    Path2D: class {
      constructor(d) {
        this.d = d
      }
    },
    devicePixelRatio: 2,
    requestAnimationFrame: (fn) => {
      frames.set(++next, fn)
      return next
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => (before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]))
  }
  const ctx = {
    setTransform: (...args) => transforms.push(args),
    fill: (path) => paths.push(path.d),
    clearRect: () => actions.push('clear'),
  }
  const live = {
    style: {},
    getContext(type, attrs) {
      assert.equal(type, '2d')
      this.attrs = attrs
      return ctx
    },
  }
  const E = {
    canvas: { current: { getBoundingClientRect: () => rect, setPointerCapture() {} } },
    live: { current: live },
    cam,
    world: (p) => ({ x: (p.x - cam.x) / cam.z, y: (p.y - cam.y) / cam.z }),
    mode: 'Design',
    tool: 'select',
    ids: [],
    items: [],
    settings: {},
    style: { size: 5, opacity: 0.35 },
    color: '#1398df',
    commit: ({ items }) => {
      actions.push('commit')
      commits.push(items.at(-1))
    },
    select() {},
    selectTool() {},
    setPanel() {},
    setCam: (c) => actions.push(c),
    undo: () => actions.push('undo'),
    redo: () => actions.push('redo'),
    setFocus: () => actions.push('focus'),
    ...options,
  }
  let result
  function Canvas() {
    result = useCanvas(E)
    return null
  }
  renderToStaticMarkup(createElement(Canvas))
  return {
    ...result.events,
    state: result.state,
    paths,
    live,
    commits,
    frames,
    actions,
    transforms,
    ctx,
    paint() {
      const queue = [...frames.values()]
      frames.clear()
      queue.forEach((fn) => fn())
    },
  }
}

test('coalesced stylus samples drive one transformed preview per frame and an exact SVG commit', (t) => {
  const h = harness(t, { style: { size: 3, opacity: 1 } })
  h.state.lastPen = 'pencil'
  h.state.lastPenStyle = { size: 5, opacity: 0.35 }
  h.onPointerDown(event(0, 0))
  const samples = [
    event(10, 5, { pressure: 0.1, tiltX: 30, tiltY: -5, twist: 359 }),
    event(12, 15, { pressure: 1, tiltX: 30, tiltY: 60, twist: 1 }),
  ]
  h.onPointerMove(event(12, 15, { nativeEvent: { getCoalescedEvents: () => samples } }))
  h.onPointerMove(event(30, 20, { tiltX: 45, nativeEvent: { twist: 70, getCoalescedEvents: () => [] } }))
  assert.equal(h.frames.size, 1)
  assert.equal(h.paths.length, 0)
  assert.deepEqual(h.live.attrs, { desynchronized: true })
  assert.equal(h.live.width, 1280)
  assert.equal(h.live.height, 960)
  assert.equal(h.live.style.opacity, '0.35')
  assert.equal(h.ctx.fillStyle, '#1398df')
  assert.deepEqual(h.transforms[0], [4, 0, 0, 4, 24, -12])
  h.paint()
  const expected = [
    { x: 0, y: 0, pressure: 0.65 },
    { x: 10, y: 5, pressure: 0.1, tiltX: 30, tiltY: -5, twist: 359 },
    { x: 12, y: 15, pressure: 1, tiltX: 30, tiltY: 60, twist: 1 },
    { x: 30, y: 20, pressure: 0.65, tiltX: 45, twist: 70 },
  ]
  assert.deepEqual(h.paths, [strokePath(expected, 'pencil', 5)])
  h.onPointerMove(event(32, 24))
  h.paint()
  expected.push({ x: 32, y: 24, pressure: 0.65 })
  assert.equal(h.paths[1], strokePath(expected.slice(-2), 'pencil', 5))
  h.onPointerUp(event(40, 25, { pressure: 0 }))
  expected.push({ x: 40, y: 25, pressure: 0 })
  const stroke = h.commits[0]
  assert.equal(stroke.name, 'pencil')
  assert.equal(stroke.opacity, 0.35)
  assert.equal(
    stroke.d,
    strokePath(
      expected.map((p) => ({ ...p, x: p.x + 5, y: p.y + 5 })),
      'pencil',
      5,
    ),
  )
  assert.deepEqual(h.actions, ['commit', 'clear'])
  assert.equal(h.state.drag, null)
})

test('a 10,000-point frame has a bounded preview and retains the complete trace', (t) => {
  const h = harness(t, { tool: 'brush' })
  h.onPointerDown(event(0, 0))
  const samples = Array.from({ length: 10000 }, (_, i) => event(i + 1, 0))
  h.onPointerMove(event(10000, 0, { nativeEvent: { getCoalescedEvents: () => samples } }))
  h.paint()
  assert.equal(h.paths.length, 1)
  assert.ok(h.paths[0].match(/Q/g).length <= 2 * 64)
  assert.match(h.paths[0], /10000 /)
  assert.equal(h.state.drag.points.length, 10001)
  h.onPointerUp(event(10000, 0))
  assert.equal(h.commits[0].d.match(/Q/g).length, 2 * 9999)
})

test('a zero-pressure pen tap commits before the first frame without leaving a stale preview', (t) => {
  const h = harness(t)
  h.onPointerDown(event(20, 10, { pressure: 0 }))
  h.onPointerUp(event(20, 10, { pressure: 0 }))
  assert.equal(h.frames.size, 0)
  h.paint()
  assert.equal(h.paths.length, 0)
  assert.equal(h.commits[0].d, strokePath([{ x: 5, y: 5 }], 'pen', 5))
})

test('auto detection commits styled geometry even without an overlay', (t) => {
  const h = harness(t, { settings: { detect: 'auto' }, live: { current: null } })
  h.onPointerDown(event(30, 20))
  h.onPointerMove(event(0, 20))
  h.onPointerUp(event(0, 20))
  const line = h.commits[0]
  assert.equal(line.type, 'line')
  assert.ok(line.flipX)
  assert.equal(line.strokeWidth, 5)
  assert.equal(line.stroke, '#1398df')
})

test('hold detection replaces the preview, ignores jitter and resumes on movement', (t) => {
  const h = harness(t, { settings: { detect: 'hold' } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  h.onPointerDown(event(0, 0))
  h.onPointerMove(event(50, 0))
  t.mock.timers.tick(430)
  assert.equal(h.live.style.visibility, 'hidden')
  assert.equal(h.state.drag.detected.type, 'line')
  h.onPointerMove(event(50.5, 0))
  assert.equal(h.live.style.visibility, 'hidden')
  h.onPointerMove(event(60, 0))
  assert.equal(h.live.style.visibility, '')
  assert.equal(h.state.drag.detected, null)
  t.mock.timers.tick(430)
  h.onPointerUp(event(60, 0))
  assert.equal(h.commits[0].type, 'line')
  assert.equal(h.commits[0].w, 60)
  assert.equal(h.live.style.visibility, '')
})

test('pen contact preempts a pinch, ignores stray releases and lets gestures resume after 250 ms', (t) => {
  const h = harness(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  h.onPointerDown(touch(2))
  h.onPointerDown(touch(3, 30))
  h.onPointerDown(event(0, 0))
  h.onPointerDown(touch(4))
  h.onPointerUp(touch(2))
  h.onPointerUp(touch(3))
  assert.equal(h.state.touch.size, 0)
  assert.equal(h.state.drag.tool, 'pen')
  h.onPointerUp(event(0, 0))
  h.onPointerDown(touch(5))
  h.onPointerUp(touch(5))
  assert.equal(h.state.drag, null)
  assert.deepEqual(h.actions, ['commit', 'clear'])
  now += 251
  h.onPointerDown(touch(6))
  h.onPointerDown(touch(7, 40))
  h.onPointerUp(touch(6))
  h.onPointerUp(touch(7))
  assert.equal(h.actions.at(-1), 'undo')
  h.onPointerDown(touch(8))
  h.onPointerDown(touch(9, 40))
  h.onPointerMove(touch(9, 60))
  assert.ok(h.actions.at(-1).z > cam.z)
})

test('automatic ink respects selection opt-out, resize handles, panning and prototype mode', (t) => {
  const h = harness(t, { settings: { autoPen: false } })
  h.onPointerDown(event(0, 0))
  assert.equal(h.state.drag.tool, 'box')
  h.onPointerCancel(event(0, 0))
  const design = harness(t)
  design.onPointerDown(event(0, 0, { target: { closest: () => null, dataset: { handle: 'se' } } }))
  assert.equal(design.state.drag.tool, 'resize')
  design.onPointerCancel(event(0, 0))
  design.state.space = true
  design.onPointerDown(event(2, 2))
  assert.equal(design.state.drag.tool, 'pan')
  const proto = harness(t, { mode: 'Prototype' })
  proto.onPointerDown(event(0, 0))
  assert.equal(proto.state.drag.tool, 'box')
})

test('lost capture cancels an active preview and never commits the interrupted stroke', (t) => {
  const h = harness(t)
  h.onPointerDown(event(5, 5))
  h.paint()
  h.onPointerMove(event(6, 6))
  h.onLostPointerCapture(event(6, 6))
  assert.equal(h.frames.size, 0)
  assert.equal(h.state.drag, null)
  assert.deepEqual(h.actions, ['clear'])
  assert.equal(h.commits.length, 0)
})

test('a regular 2D context still previews ink if desynchronized is unsupported', (t) => {
  const h = harness(t)
  const calls = []
  h.live.getContext = (type, options) => {
    calls.push([type, options])
    if (options) throw new TypeError('unsupported context attribute')
    return h.ctx
  }
  h.onPointerDown(event(5, 5))
  h.paint()
  assert.equal(h.paths.length, 1)
  assert.deepEqual(calls, [
    ['2d', { desynchronized: true }],
    ['2d', undefined],
  ])
  h.onPointerCancel(event(5, 5))
  assert.deepEqual(h.actions, ['clear'])
})

test('finger-disabled ink tools pan and multi-touch taps still redo and toggle focus', (t) => {
  const h = harness(t, { tool: 'marker', settings: { finger: false } })
  h.onPointerDown(touch(1, 5, 5))
  h.onPointerMove(touch(1, 10, 8))
  h.onPointerUp(touch(1, 10, 8))
  assert.deepEqual(h.actions[0], { ...cam, x: cam.x + 10, y: cam.y + 6 })
  for (const count of [3, 4]) {
    for (let i = 1; i <= count; i++) h.onPointerDown(touch(i))
    for (let i = 1; i <= count; i++) h.onPointerUp(touch(i))
  }
  assert.deepEqual(h.actions.slice(1), ['redo', 'focus'])
  assert.equal(h.commits.length, 0)
})
