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
