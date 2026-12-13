import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { broadContact, penReading } from '../src/pen.js'
import { appendSamples } from '../src/liveInk.js'
import { nibProfile, strokePath } from '../src/ink.js'
import { useCanvas } from '../src/input.js'

test('native orientation fallback covers grazing angles, projected tilt and clockwise roll', () => {
  const nativeEvent = { altitudeAngle: 0, azimuthAngle: (3 * Math.PI) / 2, tiltX: 0, tiltY: 0 }
  const flat = penReading({ nativeEvent, pressure: 1.2, twist: -1 })
  assert.deepEqual(flat, { tiltX: 0, tiltY: -90, pressure: 1, twist: 359 })
  const diagonal = penReading({ altitudeAngle: Math.PI / 4, azimuthAngle: Math.PI / 4 })
  assert.ok(Math.abs(diagonal.tiltX - 35.2644) < 0.001)
  const profile = nibProfile(diagonal, 'pencil', 10)
  assert.ok(Math.abs(profile.angle - Math.PI / 4) < 1e-6)
  assert.ok(Math.abs(profile.a - 9.75) < 1e-6)
  assert.equal(penReading({ ...nativeEvent, tiltX: 14 }).tiltX, 14)
  assert.deepEqual(penReading({ tiltY: Infinity, pressure: NaN, twist: NaN }), {
    tiltX: 0,
    tiltY: 0,
    pressure: 0.5,
    twist: 0,
  })
})

test('coalesced samples retain their own angles and force, recover a missing tip and tolerate a throwing API', () => {
  const points = []
  const event = { pointerType: 'pen', clientX: 52, clientY: 24, twist: 48, pressure: 0.8 }
  function emit(getCoalescedEvents) {
    appendSamples(points, { ...event, nativeEvent: { getCoalescedEvents } }, { left: 2, top: 4 }, (p) => p)
  }
  emit(() => [
    { clientX: 3, clientY: 4, pressure: 0.01, altitudeAngle: Math.PI / 4, azimuthAngle: Math.PI / 2 },
    { clientX: 30, clientY: 18, tiltX: -52, twist: 10 },
  ])
  assert.deepEqual(
    points.map((p) => [p.x, p.y, p.pressure, p.twist]),
    [
      [1, 0, 0.01, 48],
      [28, 14, 0.8, 10],
      [50, 20, 0.8, 48],
    ],
  )
  assert.ok(Math.abs(points[0].tiltY - 45) < 1e-5)
  assert.equal(points[1].tiltX, -52)
  emit(() => {
    throw new Error('unavailable')
  })
  assert.deepEqual(points[3], points[2])
  assert.doesNotMatch(strokePath(points, 'pencil', 8), /NaN|Infinity/)
})

function setup(settings = {}) {
  const camera = { live: { cam: { x: 0, y: 0, z: 1 } }, settle() {} }
  const log = []
  let api,
    reads = 0
  const target = {
    closest: () => null,
    dataset: {},
    setPointerCapture() {},
    getBoundingClientRect() {
      reads++
      return { left: 0, top: 0 }
    },
  }
  function Canvas() {
    api = useCanvas({
      camera,
      canvas: { current: target },
      settings,
      items: [],
      ids: [],
      tool: 'pen',
      style: { size: 4 },
      world: ({ x, y }) => {
        const c = camera.live.cam
        return { x: (x - c.x) / c.z, y: (y - c.y) / c.z }
      },
      setCam: (cam) => {
        camera.live.cam = cam
      },
      undo: () => log.push('undo'),
      redo: () => log.push('redo'),
      commit: () => log.push('commit'),
      setFocus: () => log.push('focus'),
    })
    return null
  }
  renderToStaticMarkup(createElement(Canvas))
  function emit(type, id, x, extra) {
    api.events['onPointer' + type]({
      target,
      pointerId: id,
      pointerType: id === 9 ? 'pen' : 'touch',
      button: 0,
      clientX: x,
      clientY: 40,
      ...extra,
    })
  }
  return { emit, state: api.state, log, live: camera.live, reads: () => reads }
}

test('palm before pen, growing contacts, hover expiry and opt-out preserve deliberate finger input', (t) => {
  assert.ok(!broadContact({ width: 22, height: 26 }))
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { emit, state, live, reads } = setup()
  emit('Down', 1, 10, { width: 64, height: 14 })
  assert.equal(reads(), 0)
  emit('Down', 2, 20)
  emit('Move', 2, 60)
  assert.equal(live.cam.x, 40)
  emit('Move', 2, 65, { width: 40, height: 38 })
  assert.equal(live.cam.x, 0)
  assert.equal(state.touch.size, 0)
  emit('Down', 3, 25)
  emit('Move', 3, 70)
  for (let i = 0; i < 100; i++) emit('Move', 9, 80 + i, { buttons: 0 })
  assert.equal(live.cam.x, 0)
  assert.equal(reads(), 3)
  emit('Down', 4, 30)
  assert.equal(state.touch.size, 0)
  now += 251
  emit('Down', 5, 35)
  assert.equal(state.touch.size, 1)
  const bypass = setup({ palmGuard: false, finger: true })
  bypass.emit('Move', 9, 120)
  bypass.emit('Down', 1, 40, { width: 80 })
  bypass.emit('Up', 1, 40)
  assert.deepEqual(bypass.log, ['commit'])
  const strict = setup({ palmGuard: false, penOnly: true })
  strict.emit('Down', 1, 40)
  assert.equal(strict.state.touch.size, 0)
})

test('a cancelled pinch rebases remaining contacts without phantom undo, redo or zoom jump', () => {
  const { emit, live, log } = setup()
  emit('Down', 1, 100)
  emit('Down', 2, 200)
  emit('Move', 2, 300)
  assert.equal(live.cam.z, 2)
  emit('Down', 3, 400)
  emit('Cancel', 1, 100)
  emit('Move', 3, 410)
  assert.equal(live.cam.z, 2.2)
  emit('Up', 2, 300)
  emit('Up', 3, 410)
  emit('Down', 4, 100)
  emit('Down', 5, 200)
  emit('Move', 5, 200, { height: 80 })
  emit('Up', 4, 100)
  emit('Up', 5, 200)
  assert.deepEqual(log, [])
  emit('Down', 6, 100)
  emit('Down', 7, 200)
  emit('Up', 6, 100)
  emit('Up', 7, 200)
  assert.deepEqual(log, ['undo'])
})
