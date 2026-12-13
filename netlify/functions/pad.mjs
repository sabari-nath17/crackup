import { getStore } from '@netlify/blobs'
import { createHash } from 'node:crypto'

export const config = {
  path: '/api/pad',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}

// The server sees a random capability, never the fragment key or the sketch.
// Each mailbox changes exactly once from an offer to an answer.
const reply = (status, body = null) =>
  new Response(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/octet-stream' },
  })
export async function signal(req, store, now = Date.now()) {
  const token = req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!token) return reply(401)
  const key = createHash('sha256').update(token).digest('hex')
  const action = req.headers.get('X-Pad')
  if (req.method === 'DELETE') {
    await store.delete(key)
    return reply(204)
  }
  if (!['offer', 'answer'].includes(action) || !['GET', 'PUT'].includes(req.method)) return reply(400)
  const first = action === 'offer' && req.method === 'PUT'
  let old
  if (!first) {
    old = await store.getWithMetadata(key, { type: 'arrayBuffer' })
    if (!old) return reply(404)
    if (!(old.metadata?.expires > now)) {
      await store.delete(key)
      return reply(410)
    }
    if (req.method === 'GET') {
      if (action !== old.metadata.kind) return reply(action === 'answer' ? 204 : 409)
      return reply(200, old.data)
    }
    if (old.metadata.kind !== 'offer') return reply(409)
  }
  if (Number(req.headers.get('Content-Length')) > 32768) return reply(413)
  const data = await req.arrayBuffer()
  if (data.byteLength < 29 || data.byteLength > 32768) return reply(400)
  const result = await store.set(key, data, {
    ...(first ? { onlyIfNew: true } : { onlyIfMatch: old.etag }),
    metadata: { kind: action, expires: first ? now + 180000 : old.metadata.expires },
  })
  return reply(result.modified ? 201 : 409)
}

export default async function pad(req) {
  try {
    return await signal(req, getStore({ name: 'pad-pairing-v1', consistency: 'strong' }))
  } catch {
    return reply(503)
  }
}
