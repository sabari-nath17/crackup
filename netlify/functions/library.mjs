import { getStore } from '@netlify/blobs'
import { createHash } from 'node:crypto'

export const config = {
  path: '/api/library',
  rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}

const limit = 4_000_000
function reply(status, body = null, revision) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Content-Type': 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  }
  if (revision) headers['X-Revision'] = revision
  return new Response(body, { status, headers })
}

// A random capability identifies exactly one encrypted workspace. Neither the
// encryption key nor the capability itself is stored as a blob name.
export async function handle(request, store) {
  const { method, headers } = request
  if (!['PUT', 'GET', 'DELETE'].includes(method)) return reply(405)
  const token = headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
  if (!token) return reply(401)
  const key = createHash('sha256').update(token).digest('hex')
  const revision = headers.get('X-Revision')
  if (method === 'GET') {
    const value = await store.getWithMetadata(key, { type: 'arrayBuffer' })
    if (!value || value.data.byteLength < 28) return reply(404)
    if (value.etag === revision) return reply(204, null, value.etag)
    return reply(200, value.data, value.etag)
  }
  if (!revision || !/^[a-zA-Z0-9._"-]{1,128}$/.test(revision)) return reply(428)
  // Overwrite with an empty marker conditionally so deletion can't erase a newer edit.
  let data = new ArrayBuffer(1)
  if (method === 'DELETE') {
    if (revision === 'new') return reply(428)
  } else {
    if (headers.get('Content-Type') !== 'application/octet-stream') return reply(415)
    if (Number(headers.get('Content-Length')) > limit) return reply(413)
    data = await request.arrayBuffer()
    if (data.byteLength > limit) return reply(413)
    if (data.byteLength < 28) return reply(400)
  }
  const condition = revision === 'new' ? { onlyIfNew: true } : { onlyIfMatch: revision }
  const result = await store.set(key, data, condition)
  return result.modified ? reply(204, null, result.etag) : reply(409)
}

export default async function library(request) {
  try {
    return await handle(request, getStore({ name: 'libraries-v1', consistency: 'strong' }))
  } catch {
    return reply(503)
  }
}
