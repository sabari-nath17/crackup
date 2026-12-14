// Integrator: schema v5, after Milestones 6 to 12. One version bump types every
// field those milestones added while v4 was current. Files from the released
// pre-intent build, v3 and v4 all load through import and cloud with every
// record kept (the survival invariant); newer files stay opaque.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  schemaVersion,
  emptyIntent,
  ensureScreens,
  migrateIntent,
  normalizeIntent,
  validIntent,
  preserves,
  isOpaqueIntent,
  opaqueReason,
  applyIntent,
  addAnnotation,
} from '../src/intent.ts'
import { readProject, validateProject } from '../src/io.js'
import { currentSchema } from '../src/safeData.js'

import { items, png, everyField, fields, keysOf } from './fields.helpers.mjs'
const base = (intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })
const clone = (v) => JSON.parse(JSON.stringify(v))
const read = (project) => {
  const text = JSON.stringify(project)
  return readProject({ size: text.length, text: async () => text })
}
// A mock of the encrypted cloud store: PUT seals, GET returns what was sealed.
async function throughCloud(project) {
  const { createCode, exchange } = await import('../src/cloud.js')
  let sealed
  const fetch = globalThis.fetch
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  try {
    const code = createCode()
    await exchange({ code }, 'PUT', [project])
    return (await exchange({ code }, 'GET')).projects[0]
  } finally {
    globalThis.fetch = fetch
  }
}
test('the schema is v5 everywhere, and 4 → 5 moves every field as it is', () => {
  assert.equal(schemaVersion, 5)
  assert.equal(currentSchema, 5)
  assert.equal(emptyIntent().schemaVersion, 5)
  const v4 = { ...clone(everyField()), schemaVersion: 4 }
  const m = migrateIntent(v4)
  assert.deepEqual(m, { ...v4, schemaVersion: 5 })
})

test('a v4 file with a record of every M6 to M12 field upgrades through import and cloud, keeping every record', async () => {
  const v5 = everyField()
  for (const f of fields) assert.ok(keysOf(v5[f]).length > 0, f + ' has a record')
  const v4 = { ...clone(v5), schemaVersion: 4 }
  assert.equal(validIntent(v4, items), true)
  assert.equal(opaqueReason(v4, items), '')
  const n = normalizeIntent(v4, items)
  assert.equal(preserves(v4, n, items), '')
  const imported = await read(base(v4))
  assert.equal(imported.intent.schemaVersion, 5)
  assert.equal(isOpaqueIntent(imported.intent, imported.items), false)
  for (const f of fields) assert.deepEqual(keysOf(imported.intent[f]), keysOf(v5[f]), f)
  assert.deepEqual(imported.intent, v5)
  // The cloud carries it unchanged, and what comes back re-imports identically.
  const cloud = await throughCloud(imported)
  assert.deepEqual(cloud.intent, imported.intent)
  assert.deepEqual((await read(cloud)).intent, v5)
})

test('a v4 capture or voice field that does not have the typed shape stays opaque and unchanged; in v5 it is refused', async () => {
  const v5 = everyField()
  const badCapture = { ...clone(v5), schemaVersion: 4, extensionCaptures: { detail: { source: 'extension', mode: 'viewport', captured: 1, extra: 'field' } } }
  const badVoice = { ...clone(v5), schemaVersion: 4, voice: { [v5.annotations[0].id]: { mime: 'audio/webm', data: 'data:image/png;base64,AAAA', ms: 1 } } }
  for (const raw of [badCapture, badVoice]) {
    assert.equal(validIntent(raw, items), true, 'v4 extension data is only budget-checked')
    assert.equal(opaqueReason(raw, items), 'older')
    const kept = await read(base(raw))
    assert.deepEqual(kept.intent, raw, 'stored exactly as it was')
    assert.equal(isOpaqueIntent(kept.intent, kept.items), true)
    assert.deepEqual((await throughCloud(kept)).intent, raw)
    // The guard refuses to write over it.
    assert.equal(applyIntent(kept, (i) => i).ok, false)
    assert.equal(validIntent({ ...raw, schemaVersion: 5 }, items), false)
  }
  // Hostile v5 shapes are refused at the boundary.
  for (const voice of [{ x: { data: 'data:audio/webm;base64,AAAA', ms: 1, src: 'x' } }, { x: { data: 'javascript:alert(1)', ms: 1 } }, { x: { data: 'data:audio/webm;base64,' + 'A'.repeat(800000), ms: 1 } }])
    assert.equal(validIntent({ ...v5, voice }, items), false)
  for (const extensionCaptures of [[], { detail: { source: 'page', mode: 'viewport', captured: 1 } }, { detail: { source: 'extension', mode: 'viewport', captured: 1, elements: [{ sel: 'a', tag: 'A!', role: '', box: [0, 0, 1, 1] }] } }])
    assert.equal(validIntent({ ...v5, extensionCaptures }, items), false)
})

test('a file from the released pre-intent build loads, syncs and gains intent only when edited', async () => {
  const released = base()
  assert.ok(validateProject(released))
  const imported = await read(released)
  assert.equal(imported.intent, undefined)
  const cloud = await throughCloud(imported)
  assert.equal(cloud.intent, undefined)
  // Its first intent edit writes v5.
  const p = { ...cloud, intent: ensureScreens(cloud) }
  const [, next] = addAnnotation(p.intent, { screen: 'home' }, 1)
  const out = applyIntent(p, next)
  assert.ok(out.ok, out.message)
  assert.equal(out.intent.schemaVersion, 5)
})

test('a v3 file upgrades through import and cloud with every record kept; an M3 reserved revision stays opaque', async () => {
  const v3 = {
    schemaVersion: 3,
    seq: { SCR: 2, ANN: 1, REF: 1, RUL: 0, REV: 0, CMP: 0 },
    screens: { home: { code: 'SCR-001', route: '/home' }, detail: { code: 'SCR-002' } },
    annotations: [{ id: 'a1', code: 'ANN-001', screen: 'home', region: [0.1, 0.1, 0.3, 0.2], action: 'Change', text: 'Title' }],
    references: [{ id: 'r1', code: 'REF-001', item: 'detail', kind: 'screenshot', title: 'Detail' }],
    links: [{ id: 'l1', ref: 'r1', target: { kind: 'annotation', id: 'a1' }, adopt: ['spacing'] }],
  }
  const imported = await read(base(v3))
  assert.equal(imported.intent.schemaVersion, 5)
  assert.equal(isOpaqueIntent(imported.intent, imported.items), false)
  assert.equal(preserves(migrateIntent(v3), imported.intent, items), '')
  assert.deepEqual(imported.intent.annotations.map((a) => [a.id, a.code, a.screen]), [['a1', 'ANN-001', 'home']])
  assert.deepEqual(imported.intent.links.map((l) => [l.id, l.ref, l.target.id]), [['l1', 'r1', 'a1']])
  assert.deepEqual((await throughCloud(imported)).intent, imported.intent)
  // A reserved revision in an M3 shape is not an M7 revision: kept as it is, read-only.
  const reserved = { ...v3, revisions: [{ id: 'old', code: 'REV-001', screen: 'home', image: 'item-7' }] }
  assert.equal(validIntent(reserved, items), true)
  const kept = await read(base(reserved))
  assert.deepEqual(kept.intent, reserved)
  assert.equal(isOpaqueIntent(kept.intent, kept.items), true)
  assert.deepEqual((await throughCloud(kept)).intent, reserved)
  // One that already has the M7 shape upgrades.
  const shaped = { ...v3, revisions: [{ id: 'new', code: 'REV-001', screen: 'home', image: png, created: 1 }] }
  const up = await read(base(shaped))
  assert.equal(isOpaqueIntent(up.intent, up.items), false)
  assert.deepEqual(up.intent.revisions.map((r) => r.id), ['new'])
})

test('a newer (v6) file is kept as it is, read-only, through import and cloud', async () => {
  const future = { schemaVersion: 6, screens: { home: { code: 'SCR-001', later: true } }, laterField: ['kept'] }
  const kept = await read(base(future))
  assert.deepEqual(kept.intent, future)
  assert.equal(isOpaqueIntent(kept.intent, kept.items), true)
  assert.deepEqual((await throughCloud(kept)).intent, future)
  assert.equal(applyIntent(kept, (i) => i).ok, false)
})
