import { validateProject } from './io.js'
import { canonicalProject } from './intent.ts'
import { toWire, fromWire } from './safeData.js'
import { uid } from './model.js'

const encoder = new TextEncoder()
const digest = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
const encode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
export const createCode = () => encode(crypto.getRandomValues(new Uint8Array(32)))
const content = ({ openedAt, ...project }) => project
export const fingerprint = (projects) =>
  digest(
    encoder.encode(
      JSON.stringify(projects.map(content).sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))),
    ),
  )
const maxBytes = 100 * 1024 * 1024
const tooBig =
  'Library exceeds the cloud limit (4 MB compressed, 100 MiB raw). Export large projects and reduce the library to resume sync.'

async function credentials(code) {
  if (!crypto.subtle || !globalThis.CompressionStream)
    throw Error('Use a current browser over HTTPS to sync.')
  if (!/^[\w-]{43}$/.test(code)) throw Error('Enter the 43-character sync key.')
  const raw = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/') + '='), (c) =>
    c.charCodeAt(0),
  )
  if (encode(raw) !== code) throw Error('Check the last character of your sync key.')
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { key, token: await digest(encoder.encode('crackup-v1:' + code)) }
}

function validate(projects) {
  if (!Array.isArray(projects) || new Set(projects.map((p) => String(p.id))).size !== projects.length)
    throw Error('Invalid library.')
  projects.forEach(validateProject)
  return projects
}

async function seal(projects, key) {
  const plain = new Blob([JSON.stringify(validate(projects).map(toWire))])
  if (plain.size > maxBytes) throw Error(tooBig)
  const packed = await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  if (packed.byteLength + 28 > 4_000_000) throw Error(tooBig)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed)
  return new Blob([iv, encrypted], { type: 'application/octet-stream' })
}

async function unseal(data, key) {
  const compressed = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12) },
    key,
    data.slice(12),
  )
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  let size = 0
  const chunks = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxBytes) {
      await reader.cancel()
      throw Error(tooBig)
    }
    chunks.push(value)
  }
  // Unsealing is a boundary: repair supported intent once, as storage loads do.
  const read = JSON.parse(await new Blob(chunks).text())
  return validate(Array.isArray(read) ? read.map(fromWire) : read).map(canonicalProject)
}

export async function exchange({ code, revision }, method, projects) {
  const { key, token } = await credentials(code)
  const headers = { Authorization: 'Bearer ' + token }
  if (revision) headers['X-Revision'] = revision
  const body = method === 'PUT' ? await (await seal(projects, key)).arrayBuffer() : undefined
  if (body) headers['Content-Type'] = 'application/octet-stream'
  const res = await fetch('/api/library', {
    method,
    headers,
    body,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(25000),
  })
  if (res.status === 409) return { conflict: true }
  if (res.status === 404) throw Error('No library found. Check the key or the hosted site.')
  if (res.status === 413) throw Error(tooBig)
  if (res.status === 429) throw Error('Too many sync requests. Try again in a minute.')
  if (!res.ok || !res.headers.get('X-Revision'))
    throw Error('Storage unavailable. Try again on the hosted site.')
  if (method === 'DELETE') return {}
  if (method === 'GET' && res.status === 204) return { unchanged: true }
  const records = method === 'GET' ? await unseal(await res.arrayBuffer(), key) : projects
  return {
    projects: records,
    cloud: { code, revision: res.headers.get('X-Revision'), hash: await fingerprint(records) },
  }
}

// Both versions survive a conflict. Retain hierarchy and trash references when
// a local record needs a new ID. Links inside sketches are document-relative.
export function mergeCopies(remote, local) {
  const index = new Map(remote.map((p) => [p.id, p]))
  const extras = local.filter(
    (p) => !index.has(p.id) || JSON.stringify(content(index.get(p.id))) !== JSON.stringify(content(p)),
  )
  const remap = new Map(extras.filter((p) => index.has(p.id)).map((p) => [p.id, uid()]))
  if (!extras.length) return remote
  return [
    ...remote,
    ...extras.map((p) => ({
      ...p,
      id: remap.get(p.id) ?? p.id,
      name: remap.has(p.id) ? p.name + ' (local copy)' : p.name,
      folderId: remap.get(p.folderId) ?? p.folderId,
      deletedBy: remap.get(p.deletedBy) ?? p.deletedBy,
    })),
  ]
}
