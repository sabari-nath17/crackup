import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../netlify/functions/library.mjs'

export function memoryStore() {
  const entries = new Map()
  let seq = 0
  return {
    async getWithMetadata(key) {
      return entries.get(key)
    },
    async set(key, data, opts) {
      if (opts.onlyIfNew ? entries.has(key) : entries.get(key)?.etag !== opts.onlyIfMatch)
        return { modified: false }
      const etag = 'r' + ++seq
      entries.set(key, { data, etag })
      return { modified: true, etag }
    },
  }
}
test('private library requires a capability, checks revisions and isolates devices', async () => {
  const store = memoryStore()
  const call = (method, rev, token = 'a'.repeat(64), size = 50) =>
    handle(
      new Request('https://example.org/api/library', {
        method,
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/octet-stream',
          ...(rev ? { 'X-Revision': rev } : {}),
        },
        body: method === 'PUT' ? new Uint8Array(size) : undefined,
      }),
      store,
    )
  assert.equal((await call('GET', null, 'bad')).status, 401)
  assert.equal((await call('PUT')).status, 428)
  assert.equal((await call('PUT', 'new', undefined, 4000001)).status, 413)
  assert.equal((await call('PUT', 'new', undefined, 4)).status, 400)
  assert.equal((await call('PUT', 'new')).status, 204)
  assert.equal((await call('PUT', 'new')).status, 409)
  assert.equal((await call('GET', null, 'b'.repeat(64))).status, 404)
  const response = await call('GET')
  assert.equal((await response.arrayBuffer()).byteLength, 50)
  assert.equal(response.headers.get('x-revision'), 'r1')
  assert.equal((await call('GET', 'r1')).status, 204)
  assert.equal((await call('PUT', 'r1')).status, 204)
  assert.equal((await call('PUT', 'r1')).status, 409)
  assert.equal((await call('DELETE', 'r1')).status, 409)
  assert.equal((await call('DELETE', 'r2')).status, 204)
  assert.equal((await call('GET')).status, 404)
})
