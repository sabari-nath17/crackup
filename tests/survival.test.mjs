// The survival invariant: at every boundary, canonicalization either keeps every
// record under its kind and ID, with every relationship pointing where it did,
// or the intent stays exactly as it was, opaque and read-only.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyIntent,
  canonicalProject,
  emptyIntent,
  isOpaqueIntent,
  limits,
  opaqueReason,
  validIntent,
} from '../src/intent.ts'
import { readProject } from '../src/io.js'
import { createCode, exchange } from '../src/cloud.js'

const frame = (id, x = 0) => ({ id, type: 'frame', name: id, x, y: 0, w: 400, h: 800, fill: '#ffffff' })
const items = [frame('home'), frame('detail', 500), { id: 'shot', type: 'rect', name: 'Shot', x: 1000, y: 0, w: 100, h: 100 }]
const project = (intent) => ({ id: 'p', name: 'P', updated: 1, items, intent })
const file = async (intent) => (await readProject(new Blob([JSON.stringify(project(intent))]))).intent
let sealed
globalThis.fetch = async (_, { method, body }) =>
  method === 'PUT'
    ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
    : new Response(sealed, { headers: { 'X-Revision': '1' } })
const cloud = async (intent) => {
  const code = createCode()
  // The writer validates too, so seal the raw project the way another build would.
  await exchange({ code }, 'PUT', [canonicalProject(project(intent))])
  return (await exchange({ code }, 'GET')).projects[0].intent
}
const note = (id, code, extra = {}) => ({ ...(id ? { id } : {}), code, screen: 'home', region: [0.1, 0.1, 0.2, 0.2], ...extra })
const ref = { id: 'ref', code: 'REF-001', item: 'shot', kind: 'screenshot', title: 'Example' }
const link = (to, extra = {}) => ({ id: 'link', ref: 'ref', target: { kind: 'annotation', id: to }, adopt: ['layout'], note: 'Keep it', ...extra })

test('Codex B1: a valid 120-character ID is kept verbatim, with its link, through file and cloud', async () => {
  const long = 'annotation-' + 'a'.repeat(109)
  assert.equal(long.length, 120)
  const raw = { ...emptyIntent(), seq: { ...emptyIntent().seq, ANN: 1, REF: 1 }, annotations: [note(long, 'ANN-001')], references: [ref], links: [link(long)] }
  for (const out of [await file(raw), await cloud(raw)]) {
    assert.equal(out.annotations[0].id, long)
    assert.deepEqual(out.links.map((l) => l.target.id), [long])
  }
})

test('Codex B2: a generated ID never takes an existing one, so a link keeps its target', async () => {
  const raw = {
    schemaVersion: 4,
    annotations: [note(null, 'ANN-001', { text: 'First note without an ID' }), note('annotation-1', 'ANN-002', { text: 'Existing target' })],
    references: [ref],
    links: [link('annotation-1')],
  }
  for (const out of [await file(raw), await cloud(raw)]) {
    const target = out.annotations.find((a) => a.id === out.links[0].target.id)
    assert.equal(target.code, 'ANN-002')
    assert.notEqual(out.annotations[0].id, 'annotation-1')
  }
})

test('Codex E: an uncodable rule in a fully shaped v4 intent stays opaque, never dropped', async () => {
  const rule = { id: 'r1', code: 'RUL-typo', scope: { level: 'project', target: '' }, category: 'colors', key: 'brand', value: '#111111', status: 'approved', version: 1, created: 1, updated: 1 }
  const raw = { ...emptyIntent(), seq: { ...emptyIntent().seq, RUL: limits.seq }, rules: { r1: rule } }
  assert.equal(opaqueReason(raw, items), 'capacity')
  assert.deepEqual(await file(raw), raw)
  assert.deepEqual(await cloud(raw), raw)
  assert.equal(applyIntent(project(emptyIntent()), raw).ok, false)
})

// A small deterministic PRNG, so a failing case can be replayed from its seed.
function rng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}
function randomIntent(seed) {
  const r = rng(seed)
  const pick = (list) => list[Math.floor(r() * list.length)]
  const chance = (p) => r() < p
  const id = (base, n) => {
    const x = r()
    if (x < 0.55) return base + n
    if (x < 0.65) return base + (n - 1) // a repeat
    if (x < 0.75) return undefined // missing
    if (x < 0.85) return base + '-' + (n + 1) // looks like a generated ID
    if (x < 0.95) return base + '-' + 'x'.repeat(100 + n) // long and valid
    return 'bad id' // invalid
  }
  const code = (kind, n) => {
    const x = r()
    if (x < 0.8) return kind + '-' + String(n + 1).padStart(3, '0')
    if (x < 0.9) return kind + '-typo'
    if (x < 0.97) return undefined
    return kind + '-001' // a collision, which is refused
  }
  const screens = {}
  for (const [n, k] of ['home', 'detail', ...(chance(0.3) ? ['gone'] : [])].entries())
    // Screens follow the M1 rules (valid codes, known variants), which refuse rather than repair.
    screens[k] = {
      code: 'SCR-' + String(n + 1).padStart(3, '0'),
      ...(k === 'gone' ? { deleted: true } : {}),
      ...(chance(0.4) ? { variantOf: pick(['home', 'detail', 'gone'].filter((v) => v !== k)) } : {}),
    }
  const annotations = Array.from({ length: Math.floor(r() * 5) }, (_, n) => note(id('n', n), code('ANN', n), { screen: pick(['home', 'detail', 'gone']) }))
  const references = Array.from({ length: Math.floor(r() * 3) }, (_, n) => ({ id: id('r', n), code: code('REF', n), item: pick(['shot', 'shot', 'missing']), kind: 'screenshot' }))
  const targets = [...annotations.map((a) => ['annotation', a.id]), ['screen', 'home'], ['screen', 'nowhere'], ['annotation', 'ghost']]
  const links = Array.from({ length: Math.floor(r() * 4) }, (_, n) => {
    const [kind, to] = pick(targets)
    return { id: id('l', n), ref: pick([...references.map((x) => x.id), 'nope']), target: { kind, id: to }, adopt: ['layout'] }
  })
  const groups = Array.from({ length: Math.floor(r() * 3) }, (_, n) => ({ id: id('g', n), name: 'G' + n, screens: [pick(['home', 'detail', 'gone'])] }))
  const rules = {}
  for (let n = 0; n < Math.floor(r() * 4); n++) {
    const rid = id('rule', n)
    const level = pick(['project', 'group', 'screen', 'region'])
    const target = level === 'group' ? pick(groups.map((g) => g.id).concat('nog')) : level === 'screen' ? 'home' : level === 'region' ? pick(annotations.map((a) => a.id).concat('non')) : ''
    rules[rid && !/\s/.test(rid) ? rid : 'k' + n] = { ...(rid ? { id: rid } : {}), code: code('RUL', n), scope: { level, target }, category: 'colors', key: 'k' + n, value: '#123456', status: 'approved', version: 1, created: 1, updated: 1 }
  }
  const seq = chance(0.15) ? { ...emptyIntent().seq, ANN: limits.seq, RUL: limits.seq, REF: limits.seq } : undefined
  return { ...(chance(0.5) ? emptyIntent() : {}), schemaVersion: 4, ...(seq ? { seq } : {}), screens, annotations, references, links, groups, rules }
}
// An oracle written separately from the implementation's own check.
function oracle(raw, out) {
  const problems = []
  const uniq = (list) => {
    const c = new Map()
    for (const o of list) if (typeof o.id === 'string' && /^[\w.-]{1,128}$/.test(o.id)) c.set(o.id, (c.get(o.id) || 0) + 1)
    return new Set([...c].filter(([, n]) => n === 1).map(([k]) => k))
  }
  for (const kind of ['annotations', 'references', 'links', 'groups']) {
    if (out[kind].length !== raw[kind].length) problems.push(kind + ' count')
    for (const k of uniq(raw[kind])) if (!out[kind].some((o) => o.id === k)) problems.push(kind + ' lost ' + k)
  }
  const outNote = new Map(out.annotations.map((a) => [a.id, a]))
  for (const a of raw.annotations) if (uniq(raw.annotations).has(a.id) && outNote.get(a.id).screen !== a.screen) problems.push('annotation screen')
  const outLink = new Map(out.links.map((l) => [l.id, l]))
  for (const l of raw.links)
    if (uniq(raw.links).has(l.id)) {
      const o = outLink.get(l.id)
      if (!o || o.ref !== l.ref || o.target.kind !== l.target.kind || o.target.id !== l.target.id) problems.push('link moved ' + l.id)
    }
  if (Object.keys(out.rules).length !== Object.keys(raw.rules).length) problems.push('rules count')
  const ruleIds = uniq(Object.entries(raw.rules).map(([k, v]) => ({ id: v.id ?? k })))
  for (const [k, v] of Object.entries(raw.rules)) {
    const rid = v.id ?? k
    if (!ruleIds.has(rid)) continue
    const o = out.rules[rid]
    if (!o) problems.push('rule lost ' + rid)
    else if (o.scope.level !== v.scope.level || (v.scope.target && o.scope.target !== v.scope.target)) problems.push('rule scope ' + rid)
  }
  for (const [k, sc] of Object.entries(raw.screens)) {
    if (!out.screens[k]) problems.push('screen lost ' + k)
    else if (sc.variantOf && raw.screens[sc.variantOf] && out.screens[k].variantOf !== sc.variantOf) problems.push('variant moved ' + k)
  }
  return problems
}

test('fuzz: canonicalization either preserves every ID and relationship or stays opaque', async () => {
  let writable = 0,
    opaque = 0,
    refused = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const raw = randomIntent(seed)
    if (!validIntent(raw, items)) {
      refused++
      continue
    }
    const read = await readProject(new Blob([JSON.stringify(project(raw))]))
    if (isOpaqueIntent(raw, items)) {
      assert.deepEqual(read.intent, JSON.parse(JSON.stringify(raw)), 'opaque intent changed, seed ' + seed)
      opaque++
      continue
    }
    assert.deepEqual(oracle(raw, read.intent), [], 'seed ' + seed)
    // Stable: reading the result again changes nothing.
    assert.deepEqual((await readProject(new Blob([JSON.stringify(read)]))).intent, read.intent, 'seed ' + seed)
    writable++
  }
  // The generator reaches all three outcomes often enough to mean something.
  assert.ok(writable > 60 && opaque > 60, JSON.stringify({ writable, opaque, refused }))
})

// Round 4: compaction at the screen-record cap.
const { ensureScreens, reimportProblem } = await import('../src/intent.ts')
const code = (n) => 'SCR-' + String(n).padStart(3, '0')
function atCap(extra = {}) {
  const screens = {
    'old-base': { id: 's-base', code: code(1), deleted: true },
    'old-variant': { id: 's-variant', code: code(2), deleted: true, variantOf: 'old-base' },
    home: { id: 's-home', code: code(3) },
    ...extra,
  }
  for (let i = Object.keys(screens).length; i < limits.list; i++) screens['old-' + i] = { id: 's-' + i, code: code(i + 1), deleted: true }
  return { ...emptyIntent(), seq: { ...emptyIntent().seq, SCR: limits.list }, screens }
}
const grow = (p, id) => {
  const items = [...p.items, { ...frame(id, 600), id }]
  return { ...p, items, intent: ensureScreens({ ...p, items }) }
}
test('Codex round 4: compaction keeps every tombstone a retained record depends on', async () => {
  const start = { id: 'cap', name: 'Cap', updated: 1, items: [frame('home')], intent: atCap() }
  const opened = await readProject(new Blob([JSON.stringify(start)]))
  assert.equal(isOpaqueIntent(opened.intent, opened.items), false)
  // A paste adds a screen: one tombstone goes, never the base of a kept variant.
  const next = grow(opened, 'pasted')
  assert.equal(Object.keys(next.intent.screens).length, limits.list)
  // The loose end (old-variant, held by nothing) is the one evicted; every kept
  // screen's variant still resolves.
  assert.equal(next.intent.screens['old-variant'], undefined)
  for (const sc of Object.values(next.intent.screens)) if (sc.variantOf) assert.ok(next.intent.screens[sc.variantOf])
  assert.equal(reimportProblem(next), '')
  // When the variant is itself held (an annotation sits on it), its base stays too.
  const heldVariant = {
    ...opened,
    intent: { ...opened.intent, seq: { ...opened.intent.seq, ANN: 1 }, annotations: [{ id: 'n', code: 'ANN-001', screen: 'old-variant', region: [0, 0, 0.1, 0.1], orphaned: true }] },
  }
  const kept = grow(heldVariant, 'pasted')
  assert.equal(kept.intent.screens['old-variant'].variantOf, 'old-base')
  assert.ok(kept.intent.screens['old-base'])
  assert.equal(reimportProblem(kept), '')
  // Download, re-import and cloud all keep it, relationship included.
  const again = await readProject(new Blob([JSON.stringify(next)]))
  assert.deepEqual(again.intent, next.intent)
  const code_ = createCode()
  await exchange({ code: code_ }, 'PUT', [next])
  assert.deepEqual((await exchange({ code: code_ }, 'GET')).projects[0].intent, next.intent)
})
test('compaction frees a chain of tombstones from its loose end, and refuses when all are held', () => {
  // Every other tombstone is held by a rule, a group, a link target or an annotation.
  const screens = {
    a: { code: code(1), deleted: true },
    b: { code: code(2), deleted: true, variantOf: 'a' },
    c: { code: code(3), deleted: true, variantOf: 'b' },
    home: { code: code(4) },
  }
  const rules = { r: { id: 'r', code: 'RUL-001', scope: { level: 'screen', target: 'home' }, category: 'colors', key: 'k', value: '#111111', status: 'approved', version: 1, created: 1, updated: 1 } }
  const base = { ...emptyIntent(), seq: { ...emptyIntent().seq, SCR: 4 }, screens, rules }
  const p = { id: 'p', name: 'P', updated: 1, items: [frame('home')], intent: base }
  // Shrink the cap for this case by filling the rest with held tombstones.
  const fill = {}
  for (let i = 4; i < limits.list; i++) fill['h' + i] = { code: code(i + 1), deleted: true }
  const groups = [{ id: 'g', name: 'Held', screens: Object.keys(fill) }]
  const full = { ...p, intent: { ...base, seq: { ...base.seq, SCR: limits.list }, screens: { ...screens, ...fill }, groups } }
  // Three screens can be freed, one link at a time from the loose end: c, then b, then a.
  let q = full
  for (const [n, gone] of [
    [1, 'c'],
    [2, 'b'],
    [3, 'a'],
  ]) {
    q = grow(q, 'new' + n)
    assert.equal(q.intent.screens[gone], undefined, gone)
    assert.equal(reimportProblem(q), '')
  }
  // Nothing else is free: the next screen is refused rather than breaking a hold.
  assert.throws(() => grow(q, 'new4'), /screen|capacity|more/i)
})

test('one import policy at every boundary: cycles and merged links open opaque, unreferenced repeats repair', async () => {
  const cycle = { ...emptyIntent(), screens: { home: { id: 's1', code: 'SCR-001', variantOf: 'detail' }, detail: { id: 's2', code: 'SCR-002', variantOf: 'home' } } }
  const merged = { ...emptyIntent(), annotations: [note('n', 'ANN-001')], references: [ref], links: [link('n', { id: 'a' }), link('n', { id: 'b' })] }
  const repeated = { ...emptyIntent(), annotations: [note('same', 'ANN-001'), note('same', 'ANN-002')] }
  for (const [label, raw, outcome] of [
    ['variant cycle', cycle, 'lossy'],
    ['merged link pair', merged, 'lossy'],
    ['unreferenced repeated annotation ID', repeated, ''],
  ]) {
    assert.equal(validIntent(raw, items), true, label)
    assert.equal(opaqueReason(raw, items), outcome, label)
    const viaFile = await file(raw)
    const viaCloud = await cloud(raw)
    if (outcome) {
      assert.deepEqual(viaFile, raw, label)
      assert.deepEqual(viaCloud, raw, label)
      assert.equal(applyIntent(project(emptyIntent()), raw).ok, false, label)
    } else {
      assert.deepEqual(viaFile.annotations.map((a) => a.id), ['same', 'annotation-2'], label)
      assert.deepEqual(viaCloud, viaFile, label)
    }
  }
})

test('the guard checks only changed records on a small edit, with the full path result, fast', async () => {
  const { normalizeIntent, ensureScreens: reconcile, setAnnotation, setRule } = await import('../src/intent.ts')
  const code3 = (k, n) => k + '-' + String(n).padStart(3, '0')
  const frames = Array.from({ length: 50 }, (_, n) => ({ id: 's' + n, type: 'frame', name: 'S' + n, x: n * 500, y: 0, w: 400, h: 750 }))
  const layers = [...frames, ...Array.from({ length: 19950 }, (_, n) => ({ id: 'layer-' + n, type: 'rect', name: 'L', x: 0, y: 0, w: 1, h: 1 }))]
  const raw = {
    ...emptyIntent(),
    annotations: Array.from({ length: 1000 }, (_, n) => ({ id: 'a' + n, code: code3('ANN', n + 1), screen: 's' + (n % 50), text: 'Note', region: [0.1, 0.1, 0.1, 0.1] })),
    references: Array.from({ length: 500 }, (_, n) => ({ id: 'r' + n, code: code3('REF', n + 1), item: 'layer-' + (n + 1), kind: 'image' })),
    links: Array.from({ length: 2000 }, (_, n) => ({ id: 'l' + n, ref: 'r' + (n % 500), target: { kind: 'annotation', id: 'a' + ((n * 3 + Math.floor(n / 500)) % 1000) }, adopt: ['layout'] })),
    groups: frames.map((f, n) => ({ id: 'g' + n, name: 'G' + n, screens: [f.id] })),
    rules: Object.fromEntries(Array.from({ length: 5000 }, (_, n) => ['u' + n, { id: 'u' + n, code: code3('RUL', n + 1), scope: n < 2500 ? { level: 'region', target: 'a' + (n % 1000) } : { level: 'project', target: '' }, category: 'spacing', key: 'gap.' + n, value: '8px', status: 'approved', version: 1, created: 1, updated: 1 }])),
  }
  let p = { id: 'd', name: 'D', updated: 1, items: layers, intent: normalizeIntent(raw, layers) }
  p = { ...p, intent: applyIntent(p, reconcile(p)).intent }
  const full = (q, proposed) => normalizeIntent(reconcile({ ...q, intent: proposed }), q.items)
  const edits = [
    (i) => setAnnotation(i, 'a0', { text: 'Typed' }),
    (i) => setAnnotation(i, 'a1', { text: 'Avoid url(x) in CSS', status: 'in_review' }),
    (i) => setRule(i, 'u4000', { value: '12px' }),
    (i) => setRule(i, 'u4001', { value: 'url(x)' }), // cleaned: takes the full path
    (i) => setAnnotation(i, 'a2', { screen: 's7' }), // a relationship: takes the full path
    (i) => ({ ...i, links: i.links.map((l) => (l.id === 'l0' ? { ...l, note: 'Kept' } : l)) }),
  ]
  const times = []
  for (const edit of edits) {
    const proposed = edit(p.intent)
    const t = performance.now()
    const r = applyIntent(p, proposed)
    times.push(performance.now() - t)
    assert.equal(r.ok, true)
    assert.deepEqual(r.intent, full(p, proposed))
    p = { ...p, intent: r.intent }
  }
  assert.equal(p.intent.rules.u4001.valueRemoved, true)
  // Typing: a run of single-field edits stays well inside a frame.
  const typing = []
  for (let n = 0; n < 20; n++) {
    const proposed = setAnnotation(p.intent, 'a0', { text: 'Typed ' + n })
    const t = performance.now()
    const r = applyIntent(p, proposed)
    typing.push(performance.now() - t)
    p = { ...p, intent: r.intent }
  }
  typing.sort((a, b) => a - b)
  assert.ok(typing[10] < 16 && typing[18] < 25, JSON.stringify(typing.map((x) => +x.toFixed(1))))
  assert.deepEqual(p.intent, full(p, p.intent))
})
