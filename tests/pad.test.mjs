import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signal } from '../netlify/functions/pad.mjs'
import { packets } from '../src/padLink.js'

test('pairing requires a private mailbox and accepts one answer before expiry', async () => {
  const map = new Map()
  const store = {
    getWithMetadata: (k) => map.get(k),
    delete: (k) => map.delete(k),
    set(k, data, opts) {
      if (opts.onlyIfNew ? map.has(k) : map.get(k)?.etag !== opts.onlyIfMatch) return { modified: false }
      map.set(k, { data, metadata: opts.metadata, etag: opts.metadata.kind })
      return { modified: true }
    },
  }
  const send = async (method, kind, now = 0, token = 'a'.repeat(64), size = 80) => {
    const req = new Request('https://example.org/api/pad', {
      method,
      headers: { authorization: 'Bearer ' + token, 'X-Pad': kind },
      body: method === 'PUT' ? new Uint8Array(size) : undefined,
    })
    return (await signal(req, store, now)).status
  }
  assert.equal(await send('PUT', 'offer', 0, 'bad'), 401)
  assert.equal(await send('PUT', 'offer', 0, undefined, 40000), 400)
  assert.equal(await send('PUT', 'answer'), 404)
  assert.equal(await send('PUT', 'offer'), 201)
  assert.equal(await send('GET', 'offer', 0, 'b'.repeat(64)), 404)
  assert.equal(await send('PUT', 'offer'), 409)
  assert.equal(await send('GET', 'offer'), 200)
  assert.equal(await send('GET', 'answer'), 204)
  assert.deepEqual((await Promise.all([send('PUT', 'answer'), send('PUT', 'answer')])).sort(), [201, 409])
  assert.equal(await send('GET', 'offer'), 409)
  assert.equal(await send('GET', 'answer'), 200)
  assert.equal(await send('DELETE', 'offer'), 204)
  assert.equal(map.size, 0)
  await send('PUT', 'offer')
  assert.equal(await send('GET', 'offer', 180001), 410)
  assert.equal(map.size, 0)
})

test('large sketches retain unicode, ordering and stroke messages under backpressure', () => {
  const output = [],
    sizes = []
  const d = {
    readyState: 'open',
    bufferedAmount: 300000,
    send(data) {
      sizes.push(new TextEncoder().encode(data).length)
      this.onmessage({ data: new TextDecoder().decode(new TextEncoder().encode(data)) })
    },
  }
  const send = packets(d, (m) => output.push(m), assert.fail)
  const scene = { type: 'scene', name: 'a'.repeat(11974) + '🎨'.repeat(75000) }
  send(scene)
  send({ type: 'finish' })
  assert.equal(output.length, 0)
  d.bufferedAmount = 0
  d.onbufferedamountlow()
  assert.deepEqual(output, [scene, { type: 'finish' }])
  assert.ok(sizes.length > 10 && Math.max(...sizes) < 65536)
})

test('camera and heartbeat messages overtake a large transfer without breaking it', () => {
  const output = []
  const d = {
    readyState: 'open',
    bufferedAmount: 0,
    sent: [],
    send(data) {
      this.sent.push(data)
    },
  }
  const send = packets(d, (m) => output.push(m), assert.fail)
  const scene = { type: 'scene', name: 'x'.repeat(200000) }
  d.bufferedAmount = 200000
  send(scene)
  send({ type: 'ack', id: 1 })
  send({ type: 'ping', t: 5 })
  send({ type: 'view', x: 1, y: 2, scale: 0.01 })
  // Only priority frames leave while the bulk buffer is above its limit.
  assert.deepEqual(
    d.sent.map((c) => c[0]),
    ['!', '!'],
  )
  d.bufferedAmount = 0
  d.onbufferedamountlow()
  const deliver = (list) => list.forEach((data) => d.onmessage({ data }))
  // Interleave a priority frame between the chunks of the scene.
  const chunks = d.sent.slice(2)
  deliver([chunks[0], '!' + JSON.stringify({ type: 'pong', t: 1 }), ...chunks.slice(1)])
  deliver(d.sent.slice(0, 2))
  assert.deepEqual(
    output.map((m) => m.type),
    ['pong', 'scene', 'ack', 'ping', 'view'],
  )
  assert.equal(output[1].name.length, 200000)
})

test('a pasted pairing link or bare code yields the invitation secret', async () => {
  const { pairingCode } = await import('../src/padLink.js')
  const code = 'ab'.repeat(24)
  assert.equal(pairingCode('https://crackup-studio.netlify.app/?pad#pad=' + code), code)
  assert.equal(pairingCode('  ' + code.toUpperCase() + '\n'), code)
  assert.equal(pairingCode('https://example.org/?pad#pad=' + code + 'ff'), null)
  assert.equal(pairingCode('hello'), null)
})

test('probes and views use the control channel while bulk data is queued', () => {
  const channel = () => ({
    readyState: 'open',
    bufferedAmount: 0,
    sent: [],
    send(data) {
      this.sent.push(data)
      this.bufferedAmount += data.length
    },
  })
  const bulk = channel(),
    ctl = channel()
  const send = packets(bulk, () => {}, assert.fail)
  send.attach(ctl)
  send({ type: 'scene', src: 'a'.repeat(300000) })
  send({ type: 'ping', id: 1, t: 0 })
  send({ type: 'view', x: 0, y: 0, scale: 1 })
  assert.deepEqual(
    ctl.sent.map((c) => JSON.parse(c.slice(1)).type),
    ['ping', 'view'],
  )
  // Bulk stays bounded by the send buffer limit; the rest waits in the app.
  assert.ok(bulk.bufferedAmount < 128 * 1024 + 12002)
  const before = send.backlog()
  bulk.bufferedAmount = 0
  bulk.onbufferedamountlow()
  assert.ok(send.backlog() < before)
  // The control channel only carries whole priority frames.
  const got = []
  const other = channel()
  const recv = packets(
    other,
    (m) => got.push(m.type),
    () => got.push('fail'),
  )
  const ctl2 = channel()
  recv.attach(ctl2)
  ctl2.onmessage({ data: '!' + JSON.stringify({ type: 'pong', id: 1 }) })
  ctl2.onmessage({ data: '.' + JSON.stringify({ type: 'scene' }) })
  assert.deepEqual(got, ['pong', 'fail'])
})
