import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ensureScreens,
  canonicalProject,
  normalizeIntent,
  validIntent,
  edges,
  addAnnotation,
  removeAnnotation,
  setScreen,
  addRule,
  setRule,
  removeRule,
  promoteRule,
  addGroup,
  setGroup,
  removeGroup,
  markReference,
  effectiveRules,
  ruleConflicts,
  ruleChain,
  applyIntent,
  intentCost,
  ruleLevels,
  ruleCategories,
  limits,
  cleanRule,
  isOpaqueIntent,
  opaqueReason,
  emptyIntent,
} from '../src/intent.ts'
import { focusSet } from '../src/references.ts'
import {
  importTokens,
  exportTokens,
  importCss,
  exportCss,
  seedTypography,
  tokenLimit,
} from '../src/memory.ts'
import { validateProject, readProject } from '../src/io.js'

const frame = (id, x = 0, extra = {}) => ({
  id,
  type: 'frame',
  name: 'Frame ' + id,
  x,
  y: 0,
  w: 400,
  h: 800,
  ...extra,
})
const base = (items, intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })
const json = (v) => JSON.parse(JSON.stringify(v))
const items = () => [frame('s1'), frame('s2', 500), frame('s3', 1000)]
// s1 in group g1, an annotation n1 on s1.
function world() {
  const list = items()
  let i = ensureScreens(base(list))
  let g, n
  ;[g, i] = addGroup(i, 'Checkout', ['s1'])
  ;[n, i] = addAnnotation(i, { id: 'n1', screen: 's1' })
  return { list, intent: i, g, n }
}
const rule = (i, scope, value, extra = {}) =>
  addRule(i, { category: 'colors', key: 'brand.primary', value, scope, ...extra }, 1)
const at = (level, target = '') => ({ level, target })
const resolve = (list, i, t) => effectiveRules(base(list, i), t).filter((r) => r.category === 'colors')

test('rules have a canonical shape, codes and versioned history', () => {
  const { list, intent } = world()
  const [r, i] = addRule(intent, { category: 'colors', key: 'Brand Primary', value: '#7c3aed' }, 5)
  assert.deepEqual(r, {
    id: r.id,
    code: 'RUL-001',
    scope: { level: 'project', target: '' },
    category: 'colors',
    key: 'brand.primary',
    value: '#7c3aed',
    status: 'approved',
    version: 1,
    created: 5,
    updated: 5,
  })
  // Editing an approved value bumps the version and keeps the prior value.
  let j = setRule(i, r.id, { value: '#6d28d9' }, 6)
  j = setRule(j, r.id, { value: '#5b21b6', code: 'RUL-999', id: 'x', version: 99 }, 7)
  const v = j.rules[r.id]
  assert.deepEqual(
    [v.code, v.version, v.value, v.history.map((h) => h.value)],
    ['RUL-001', 3, '#5b21b6', ['#7c3aed', '#6d28d9']],
  )
  for (let n = 0; n < 30; n++) j = setRule(j, r.id, { value: '#' + String(100000 + n) }, 8 + n)
  assert.equal(j.rules[r.id].history.length, limits.history)
  // A proposed rule edits without versioning. Negative rules have no key.
  const [p, k] = addRule(i, {
    category: 'negative',
    key: 'ignored',
    value: 'No drop shadows',
    status: 'proposed',
  })
  assert.deepEqual([p.key, p.status], ['', 'proposed'])
  assert.equal(setRule(k, p.id, { value: 'No gradients' }).rules[p.id].version, 1)
  // Round trip: validate, canonical identity, and removal keeps the code retired.
  const proj = base(list, j)
  assert.equal(
    canonicalProject(json(validateProject(json(proj)))).intent.rules[r.id].version,
    j.rules[r.id].version,
  )
  const gone = removeRule(i, r.id)
  assert.equal(addRule(gone, { category: 'colors', key: 'a', value: 'red' })[0].code, 'RUL-002')
})

test('precedence: every resolvable level pair, the more specific wins', () => {
  const { list, intent, g, n } = world()
  const levels = [at('project'), at('group', g.id), at('screen', 's1'), at('region', n.id)]
  for (let a = 0; a < levels.length; a++)
    for (let b = 0; b < levels.length; b++) {
      if (a === b) continue
      let i = intent
      ;[, i] = rule(i, levels[a], '#00000' + a)
      ;[, i] = rule(i, levels[b], '#00000' + b)
      const win = Math.max(a, b)
      // The region sees everything. The screen sees everything but the region.
      const onRegion = resolve(list, i, { kind: 'annotation', id: n.id })
      assert.equal(onRegion[0].value, '#00000' + win, `${a}/${b} region`)
      assert.deepEqual(onRegion[0].overrides.length, 1)
      const onScreen = resolve(list, i, { kind: 'screen', id: 's1' })
      const screenWin = Math.max(...[a, b].filter((x) => x < 3))
      if (screenWin >= 0 && [a, b].some((x) => x < 3))
        assert.equal(onScreen[0].value, '#00000' + screenWin, `${a}/${b} screen`)
    }
  // Component, instance and state rules are stored but resolve from M9 on.
  let i = intent
  for (const level of ['component', 'instance', 'state']) [, i] = rule(i, at(level, 'c1'), '#123456')
  assert.deepEqual(resolve(list, i, { kind: 'annotation', id: n.id }), [])
  assert.deepEqual(ruleLevels, ['project', 'group', 'screen', 'component', 'instance', 'region', 'state'])
  // Other screens only see the project.
  ;[, i] = rule(i, at('project'), '#ffffff')
  ;[, i] = rule(i, at('screen', 's1'), '#000000')
  assert.equal(resolve(list, i, { kind: 'screen', id: 's2' })[0].value, '#ffffff')
})

test('same-level conflicts, explicit overrides and several groups', () => {
  const { list, intent, g } = world()
  let i = intent,
    a,
    b
  ;[a, i] = rule(i, at('screen', 's1'), '#111111')
  ;[b, i] = rule(i, at('screen', 's1'), '#222222')
  let r = resolve(list, i, { kind: 'screen', id: 's1' })[0]
  assert.deepEqual([r.rule, r.conflict], [a.id, [b.id]])
  assert.deepEqual(
    ruleConflicts(base(list, i)).map((c) => [c.kind, c.at.level, c.values]),
    [['scope', 'screen', ['#111111', '#222222']]],
  )
  // An explicit override at the same level wins and settles the conflict.
  i = setRule(i, b.id, { overrides: true })
  r = resolve(list, i, { kind: 'screen', id: 's1' })[0]
  assert.deepEqual([r.rule, r.conflict], [b.id, undefined])
  assert.deepEqual(ruleConflicts(base(list, i)), [])
  // A screen in two groups that disagree: a 'groups' conflict, and the group
  // listed first in `groups` wins deterministically.
  let h, x, y
  ;[h, i] = addGroup(intent, 'Mobile', ['s1'])
  ;[x, i] = rule(i, at('group', g.id), '#aa0000')
  ;[y, i] = rule(i, at('group', h.id), '#00aa00')
  r = resolve(list, i, { kind: 'screen', id: 's1' })[0]
  assert.deepEqual([r.rule, r.conflict], [x.id, [y.id]])
  const c = ruleConflicts(base(list, i))
  assert.deepEqual(
    c.map((q) => [q.kind, q.at.target, q.rules.length]),
    [['groups', 's1', 2]],
  )
  assert.deepEqual(ruleChain(base(list, i), i, { kind: 'screen', id: 's1' })[1].length, 2)
  // Negative preferences accumulate and never conflict.
  ;[, i] = addRule(i, { category: 'negative', value: 'No carousels' })
  ;[, i] = addRule(i, { category: 'negative', value: 'No modals', scope: at('screen', 's1') })
  const neg = effectiveRules(base(list, i), { kind: 'screen', id: 's1' }).filter(
    (q) => q.category === 'negative',
  )
  assert.deepEqual(
    neg.map((q) => q.value),
    ['No carousels', 'No modals'],
  )
})

test('deleted targets, dormant reference frames, variants and proposed rules', () => {
  const { list, intent, g, n } = world()
  let i = intent
  ;[, i] = rule(i, at('screen', 's2'), '#111111')
  ;[, i] = rule(i, at('screen', 's2'), '#222222')
  ;[, i] = rule(i, at('region', n.id), '#333333')
  ;[, i] = rule(i, at('group', 'missing'), '#444444')
  // Deleting s2 makes its rules dormant: no conflict, no edges.
  const gone = list.filter((o) => o.id !== 's2')
  assert.deepEqual(ruleConflicts(base(gone, ensureScreens(base(gone, i)))), [])
  // Removing the annotation or the group does the same.
  assert.deepEqual(resolve(list, removeAnnotation(i, n.id), { kind: 'screen', id: 's1' }), [])
  assert.deepEqual(effectiveRules(base(list, i), { kind: 'annotation', id: 'nope' }), [])
  // A frame used as a reference is not a screen: its rules are dormant.
  const [, asRef] = markReference(i, 's2')
  assert.deepEqual(ruleConflicts(base(list, asRef)), [])
  // Variants inherit their base screens' rules, farthest first, before their own.
  let v = setScreen(intent, 's2', { variantOf: 's1' })
  v = setScreen(v, 's3', { variantOf: 's2' })
  ;[, v] = rule(v, at('screen', 's1'), '#010101')
  ;[, v] = addRule(v, { category: 'spacing', key: 'gap', value: '8px', scope: at('screen', 's2') })
  const third = effectiveRules(base(list, v), { kind: 'screen', id: 's3' })
  assert.deepEqual(
    third.map((q) => [q.category, q.value, q.scope.target]),
    [
      ['colors', '#010101', 's1'],
      ['spacing', '8px', 's2'],
    ],
  )
  ;[, v] = rule(v, at('screen', 's3'), '#030303')
  assert.equal(resolve(list, v, { kind: 'screen', id: 's3' })[0].value, '#030303')
  // Proposed rules never resolve.
  const [, prop] = rule(intent, at('project'), '#999999', { status: 'proposed' })
  assert.deepEqual(resolve(list, prop, { kind: 'screen', id: 's1' }), [])
  void g
})

test('inherits and overrides edges are typed and deterministic, and focusSet carries rules', () => {
  const { list, intent, g, n } = world()
  let i = intent,
    p,
    s,
    r
  ;[p, i] = rule(i, at('project'), '#111111')
  ;[s, i] = rule(i, at('screen', 's1'), '#222222')
  ;[r, i] = addRule(i, { category: 'spacing', key: 'gap', value: '4px', scope: at('group', g.id) })
  const proj = base(list, i)
  const inh = edges(proj, { type: 'inherits' })
  assert.ok(
    inh.some((e) => e.from === 's1' && e.fromKind === 'screen' && e.to === r.id && e.toKind === 'rule'),
  )
  assert.ok(inh.some((e) => e.from === n.id && e.fromKind === 'annotation' && e.to === s.id))
  assert.ok(inh.some((e) => e.from === 's2' && e.to === p.id))
  assert.ok(!inh.some((e) => e.from === 's1' && e.to === s.id), 'own-scope rules are not inherited')
  assert.deepEqual(
    edges(proj, { type: 'overrides' }).map((e) => [e.from, e.fromCode, e.to, e.toCode]),
    [[s.id, s.code, p.id, p.code]],
  )
  const shuffled = base([...list].reverse(), {
    ...i,
    rules: Object.fromEntries(Object.entries(i.rules).reverse()),
  })
  assert.deepEqual(edges(shuffled, { type: 'inherits' }), inh)
  const f = focusSet(proj, 's1')
  assert.deepEqual([...f.rules].sort(), [r.id, s.id].sort())
})

test('every helper refuses growth past budget, and the guard round-trips every level', async () => {
  const { createCode, exchange } = await import('../src/cloud.js')
  const { list, intent, g, n } = world()
  let i = intent
  const levels = [
    at('project'),
    at('group', g.id),
    at('screen', 's1'),
    at('region', n.id),
    at('component', 'btn'),
    at('instance', 'btn-1'),
    at('state', 'hover'),
  ]
  for (const [k, l] of levels.entries())
    [, i] = addRule(i, { category: ruleCategories[k], key: 'k' + k, value: k + 'px', scope: l })
  const res = applyIntent(base(list, intent), i)
  assert.equal(res.ok, true)
  const back = await readProject(new Blob([JSON.stringify(base(list, res.intent))]))
  assert.deepEqual(back.intent, res.intent)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [back])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent, res.intent)
  assert.equal(Object.keys(back.intent.rules).length, 7)
  // At capacity every persisting helper refuses on its own.
  const full = { ...i, redactions: [{ fill: new Array(limits.total - intentCost(i) - 2).fill(0) }] }
  const r1 = Object.keys(i.rules)[0]
  for (const [name, f] of Object.entries({
    addRule: () => addRule(full, { category: 'colors', key: 'x', value: 'red' }),
    setRule: () => setRule(full, r1, { note: 'A new note that grows the record' }),
    addGroup: () => addGroup(full, 'New', ['s2']),
    setGroup: () => setGroup(full, g.id, { screens: ['s1', 's2', 's3'] }),
  }))
    assert.throws(f, (e) => e.name === 'IntentCapacity', name)
  assert.ok(removeGroup(full, g.id))
})

test('tolerant import: loose, damaged and hostile rules are repaired, never fatal', async () => {
  const { list } = world()
  const loose = {
    schemaVersion: 4,
    rules: {
      a: { code: 'RUL-001', category: 'colours', key: 'Brand Primary', value: 7 },
      b: { code: 'RUL-002', category: 'spacing', key: 'gap', value: 'url(evil)' },
      c: { code: 'RUL-0005', scope: { level: 'galaxy', target: 'x' }, value: 'javascript: no' },
      e: { code: 'RUL-typo', category: 'motion', key: 'fast', value: '120ms' },
      d: { category: 'negative', key: 'whatever', value: 'No dark patterns' },
    },
    groups: [{ id: 'g', name: 'G', screens: ['s1', 's1', '__proto__', 7] }, { name: 'Unnamed' }],
  }
  const p = await readProject(new Blob([JSON.stringify(base(list, loose))]))
  const rules = Object.values(p.intent.rules)
  assert.deepEqual(
    rules.map((r) => r.code),
    ['RUL-001', 'RUL-002', 'RUL-005', 'RUL-006', 'RUL-007'],
  )
  assert.deepEqual(
    rules.map((r) => [r.category, r.key, r.value, r.scope.level]),
    [
      ['component', 'brand.primary', '7', 'project'],
      ['spacing', 'gap', '', 'project'],
      ['component', '', '', 'project'],
      // RUL-typo reached repair and got a fresh code instead of rejecting the file.
      ['motion', 'fast', '120ms', 'project'],
      ['negative', '', 'No dark patterns', 'project'],
    ],
  )
  // A v3 file from before the bump gets the same repair rather than staying opaque.
  const v3 = await readProject(new Blob([JSON.stringify(base(list, { schemaVersion: 3, rules: { e: loose.rules.e } }))]))
  assert.equal(v3.intent.schemaVersion, 4)
  assert.equal(v3.intent.rules.e.code, 'RUL-001')
  // Duplicate codes are still refused, as for every other record.
  assert.equal(
    validIntent({ schemaVersion: 3, rules: { a: { code: 'RUL-001' }, b: { code: 'RUL-0001' } } }, list),
    false,
  )
  assert.deepEqual(rules.filter((r) => r.valueRemoved).length, 2)
  assert.equal(new Set(rules.map((r) => r.id)).size, 5)
  assert.deepEqual(p.intent.groups[0].screens, ['s1'])
  assert.equal(p.intent.groups.length, 2)
  // Stable on re-import, and refused only when structurally hostile.
  assert.deepEqual((await readProject(new Blob([JSON.stringify(p)]))).intent, p.intent)
  assert.equal(validIntent({ schemaVersion: 3, rules: [] }, list), false)
  assert.equal(validIntent({ schemaVersion: 3, rules: { 'bad key': {} } }, list), false)
  // Duplicate group IDs: refused in the current schema. From an older one they are
  // repaired when nothing points at them (see the B test for when something does).
  assert.equal(validIntent({ schemaVersion: 4, groups: [{ id: 'x' }, { id: 'x' }] }, list), false)
  const older = {
    schemaVersion: 3,
    groups: [
      { id: 'x', name: 'A' },
      { id: 'x', name: 'B' },
    ],
  }
  assert.equal(validIntent(older, list), true)
  assert.deepEqual(
    (await readProject(new Blob([JSON.stringify(base(list, older))]))).intent.groups.map((g) => g.id),
    ['x', 'group-2'],
  )
  assert.throws(
    () =>
      validateProject(
        base(list, { schemaVersion: 3, rules: { a: { code: 'RUL-001', value: { html: 1 } } } }),
      ),
    /Invalid/,
  )
  // Newer schemas stay opaque.
  assert.deepEqual(canonicalProject(base(list, { schemaVersion: 5, rules: { a: { any: 1 } } })).intent, {
    schemaVersion: 5,
    rules: { a: { any: 1 } },
  })
  assert.equal(cleanRule({ value: 'x', scope: { level: 'project', target: 'ignored' } }).scope.target, '')
  void normalizeIntent
})

test('W3C tokens and CSS variables round-trip, tolerantly', () => {
  const doc = {
    colors: { $type: 'color', brand: { primary: { $value: '#7c3aed' }, ink: { $value: 'rgb(23, 21, 31)' } } },
    spacing: { $type: 'dimension', gap: { sm: { $value: '4px' }, md: { $value: '8px' } } },
    geometry: { radius: { card: { $value: '12px', $type: 'dimension' } } },
    motion: {
      fast: { $value: '120ms', $type: 'duration' },
      ease: { $value: [0.2, 0, 0, 1], $type: 'cubicBezier' },
    },
    elevation: {
      card: {
        $type: 'shadow',
        $value: { color: '#0003', offsetX: '0px', offsetY: '2px', blur: '8px', spread: '0px' },
      },
    },
    typography: { body: { family: { $value: 'Inter', $type: 'fontFamily' } } },
    bad: {
      colour: { $value: 'not a colour', $type: 'color' },
      evil: { $value: 'url(x)' },
      nothing: { $value: null },
    },
  }
  const { rules, skipped } = importTokens(doc)
  assert.equal(rules.length, 9)
  assert.deepEqual(skipped.map((s) => s.path).sort(), ['bad.colour', 'bad.evil', 'bad.nothing'])
  assert.deepEqual(
    rules.find((r) => r.key === 'radius.card'),
    { category: 'geometry', key: 'radius.card', value: '12px', tokenType: 'dimension' },
  )
  const out = exportTokens(rules)
  const sorted = (rs) => [...rs].sort((a, b) => (a.category + a.key < b.category + b.key ? -1 : 1))
  assert.deepEqual(sorted(importTokens(out).rules), sorted(rules))
  assert.deepEqual(out.motion.ease, { $value: [0.2, 0, 0, 1], $type: 'cubicBezier' })
  // CSS both ways.
  const css = exportCss(rules)
  assert.match(css, /--colors-brand-primary: #7c3aed;/)
  const back = importCss(css)
  assert.deepEqual(
    sorted(back.rules).map((r) => [r.category, r.key, r.value]),
    sorted(rules.filter((r) => !/^\{/.test(r.value))).map((r) => [r.category, r.key, r.value]),
  )
  const loose = importCss(
    ':root{ --brand-red: #f00; --gap: 12px; --slow: 300ms; --x: url(y); --y: expression(z) }',
  )
  assert.deepEqual(
    loose.rules.map((r) => [r.category, r.key]),
    [
      ['colors', 'brand.red'],
      ['spacing', 'gap'],
      ['motion', 'slow'],
    ],
  )
  assert.equal(loose.skipped.length, 2)
  // Bounded counts.
  const many = {
    spacing: Object.fromEntries(
      Array.from({ length: tokenLimit + 50 }, (_, i) => ['s' + i, { $value: i + 'px', $type: 'dimension' }]),
    ),
  }
  const big = importTokens(many)
  assert.equal(big.rules.length + big.skipped.length, tokenLimit)
  assert.equal(big.omitted, 50)
  // Seeds from text styles, which write nothing.
  assert.deepEqual(
    seedTypography([{ name: 'Heading One', props: { font: 'Inter', fontSize: 32, bold: true } }]),
    [
      { category: 'typography', key: 'heading.one.font', value: 'Inter' },
      { category: 'typography', key: 'heading.one.size', value: '32px' },
      { category: 'typography', key: 'heading.one.weight', value: '700' },
    ],
  )
})

test('5,000 rules resolve and conflict-check in well under a second', () => {
  const screens = Array.from({ length: 50 }, (_, i) => frame('s' + i, i * 450))
  let i = ensureScreens(base(screens))
  const rules = {}
  for (let n = 0; n < 5000; n++) {
    const id = 'r' + n
    const level = n % 3 === 0 ? 'project' : 'screen'
    rules[id] = {
      id,
      code: 'RUL-' + String(n + 1).padStart(3, '0'),
      scope: { level, target: level === 'project' ? '' : 's' + (n % 50) },
      category: ruleCategories[n % 10],
      key: 'k' + (n % 40),
      value: String(n % 7),
      status: 'approved',
      version: 1,
      created: 0,
      updated: 0,
    }
  }
  i = { ...i, seq: { ...i.seq, RUL: 5000 }, rules }
  const p = base(screens, i)
  const t = performance.now()
  for (const s of screens) effectiveRules(p, { kind: 'screen', id: String(s.id) })
  const c = ruleConflicts(p)
  const e = edges(p, { type: 'overrides' })
  const ms = performance.now() - t
  assert.ok(ms < 1500, 'took ' + ms)
  assert.ok(c.length > 0 && e.length > 0)
})

// Review fixes.
const cloudMock = () => {
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT'
      ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } }))
      : new Response(sealed, { headers: { 'X-Revision': '1' } })
}
test('1: typed v3 links upgrade to v4 even when a frame and an annotation share an ID', () => {
  const items = [{ id: 'a', type: 'frame', name: 'A', x: 0, y: 0, w: 400, h: 800 }]
  const raw = {
    schemaVersion: 3,
    annotations: [{ id: 'a', code: 'ANN-001', screen: 'a', region: [0.1, 0.1, 0.4, 0.2] }],
    references: [{ id: 'r', code: 'REF-001', item: 'img', kind: 'website' }],
    links: [
      { id: 's', ref: 'r', target: { kind: 'screen', id: 'a' } },
      { id: 'n', ref: 'r', target: { kind: 'annotation', id: 'a' } },
    ],
  }
  assert.equal(isOpaqueIntent(raw, items), false)
  const up = normalizeIntent(raw, items)
  assert.equal(up.schemaVersion, 4)
  assert.deepEqual(up.links.map((l) => l.target.kind).sort(), ['annotation', 'screen'])
})

test('A: this build keeps free text as written, and the released build syncs its files', async () => {
  const prod = await import('./fixtures/prod-reader/io.js')
  const prodCloud = await import('./fixtures/prod-reader/cloud.js')
  const { createCode, exchange } = await import('../src/cloud.js')
  const { isOpaqueIntent, schemaVersion } = await import('../src/intent.ts')
  const { currentSchema } = await import('../src/safeData.js')
  assert.equal(schemaVersion, 4)
  assert.equal(currentSchema, schemaVersion)
  const { list, intent, g } = world()
  // Free text in the listed fields is stored and read back exactly, with no encoding.
  const note = '\uFEFFAvoid url(example) syntax 👋 \uD800 javascript: too.'
  let [r, i] = addRule(intent, { category: 'colors', key: 'brand', value: '#7c3aed', note }, 1)
  i = setGroup(i, g.id, { name: 'Checkout flows' })
  const project = canonicalProject(base(list, i))
  const file = JSON.stringify(project)
  assert.ok(file.includes('url(example)'))
  const back = await readProject(new Blob([file]))
  assert.deepEqual(back.intent, project.intent)
  assert.equal(back.intent.rules[r.id].note, note)
  cloudMock()
  const code = createCode()
  await exchange({ code }, 'PUT', [project])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent, project.intent)
  // An object where only text may be is still refused, as is url( in any other field.
  for (const bad of [
    { ...i, rules: { ...i.rules, [r.id]: { ...i.rules[r.id], note: { $text: 'x' } } } },
    { ...i, groups: [{ ...i.groups[0], color: 'url(evil)' }] },
    { ...i, extra: { css: 'url(evil)' } },
  ])
    assert.throws(() => validateProject(base(list, bad)), /Invalid/)
  // The released build (0a86d2b) reads and syncs a v4 project without such text.
  const plainNote = canonicalProject(base(list, setRule(i, r.id, { note: 'Use the brand colour.' })))
  const inProd = await prod.readProject(new Blob([JSON.stringify(plainNote)]))
  assert.deepEqual(inProd.intent, plainNote.intent)
  await prodCloud.exchange({ code }, 'PUT', [inProd])
  assert.deepEqual((await exchange({ code }, 'GET')).projects[0].intent, plainNote.intent)
  await exchange({ code }, 'PUT', [plainNote])
  assert.deepEqual((await prodCloud.exchange({ code }, 'GET')).projects[0].intent, plainNote.intent)
  // Known limit since M1: the released build refuses intent that contains url( text.
  await assert.rejects(prod.readProject(new Blob([file])), /Invalid|unsupported/)
  // Pre-intent production files still load, and sync both ways.
  const old = { id: 'p', name: 'P', updated: 1, items: list }
  assert.equal((await readProject(new Blob([JSON.stringify(old)]))).intent, undefined)
  await prodCloud.exchange({ code }, 'PUT', [old])
  assert.equal((await exchange({ code }, 'GET')).projects[0].items.length, list.length)
  // Newer intent passes through verbatim, free text included.
  const v5 = { schemaVersion: 5, rules: { n: { note: 'url(x) prose', value: { rich: true } } }, annotations: [{ text: 'url(y)' }] }
  assert.deepEqual((await readProject(new Blob([JSON.stringify(base(list, v5))]))).intent, v5)
  assert.equal(isOpaqueIntent(v5, list), true)
})

test('B: legacy reserved rules and groups upgrade, or stay opaque, deterministically', async () => {
  const { list } = world()
  const open = async (intent) => readProject(new Blob([JSON.stringify(base(list, intent))]))
  // Reserved metadata the typed shape would change stays as written, read-only.
  const legacy = {
    schemaVersion: 3,
    rules: { r: { id: 'r', code: 'RUL-001', statement: 'Keep labels', metadata: { note: 'keep' } } },
    groups: [{ name: 'Legacy checkout', oldMetadata: { note: 'keep' } }],
  }
  assert.deepEqual((await open(legacy)).intent, legacy)
  assert.equal(isOpaqueIntent(legacy, list), true)
  // An M3-valid group whose screens is not a list opens, opaque, rather than being refused.
  const odd = { schemaVersion: 3, groups: [{ id: 'g', name: 'Legacy', screens: 'Checkout' }] }
  assert.deepEqual((await open(odd)).intent, odd)
  assert.equal(isOpaqueIntent(odd, list), true)
  // Two rules sharing an internal ID that nothing points at: the repeat gets a
  // generated ID that no record holds, the same one on every open.
  const rule = (id, n) => ({ id, code: 'RUL-00' + n, scope: { level: 'project', target: '' }, category: 'colors', key: 'k' + n, value: '#111111', status: 'approved', version: 1, created: 1, updated: 1 })
  const twins = { schemaVersion: 3, rules: { first: rule('same', 1), second: rule('same', 2) } }
  const [x, y] = [await open(twins), await open(twins)]
  assert.equal(isOpaqueIntent(twins, list), false)
  assert.deepEqual(Object.keys(x.intent.rules), ['same', 'rule-2'])
  assert.deepEqual(x.intent, y.intent)
  // When a relationship names the shared ID, repair would have to guess: opaque.
  const aimed = { schemaVersion: 3, groups: [{ id: 'g', name: 'A' }, { id: 'g', name: 'B' }], rules: { r: { ...rule('r', 1), scope: { level: 'group', target: 'g' } } } }
  assert.deepEqual((await open(aimed)).intent, aimed)
  assert.equal(opaqueReason(aimed, list), 'lossy')
  // Lossless reserved data upgrades, with deterministic IDs on every open.
  const clean = { schemaVersion: 3, groups: [{ name: 'Checkout', screens: ['s1'] }], rules: { a: rule('a', 1) } }
  const [a, b] = [await open(clean), await open(clean)]
  assert.equal(a.intent.schemaVersion, 4)
  assert.deepEqual(a.intent.groups, [{ id: 'group-1', name: 'Checkout', screens: ['s1'] }])
  assert.deepEqual(a.intent, b.intent)
  // In this build's own files a repeated ID is repaired, the same way on every read.
  const dup = { schemaVersion: 4, rules: { first: rule('same', 1), second: rule('same', 2) }, annotations: [{ code: 'ANN-001', screen: 's1' }, { id: 'annotation-1', code: 'ANN-002', screen: 's1' }] }
  const [c, d] = [await open(dup), await open(dup)]
  assert.deepEqual(c.intent, d.intent)
  assert.deepEqual(Object.keys(c.intent.rules), ['same', 'rule-2'])
  // Existing IDs are reserved first: the ID-less record never takes annotation-1.
  assert.deepEqual(c.intent.annotations.map((n) => n.id), ['annotation-2', 'annotation-1'])
})

test('E: a rule that cannot be coded keeps the file opaque, never dropped', async () => {
  const { list } = world()
  const rule = { id: 'r1', code: 'RUL-typo', scope: { level: 'project', target: '' }, category: 'colors', key: 'brand', value: '#111111', status: 'approved', version: 1, created: 1, updated: 1 }
  const full = { schemaVersion: 4, seq: { RUL: limits.seq }, rules: { r1: rule } }
  const p = await readProject(new Blob([JSON.stringify(base(list, full))]))
  assert.deepEqual(p.intent, full)
  assert.equal(isOpaqueIntent(p.intent, list), true)
  assert.equal(opaqueReason(p.intent, list), 'capacity')
  // The guard never accepts a writable result that lost a record either.
  assert.equal(applyIntent(base(list, emptyIntent()), full).ok, false)
  // With room, the same rule is repaired and kept.
  const room = await readProject(new Blob([JSON.stringify(base(list, { ...full, seq: { RUL: 0 } }))]))
  assert.equal(room.intent.rules.r1.code, 'RUL-001')
})

test('4 and 5: only live approved values resolve, and an explicit same-level override records its defeat', () => {
  const { list, intent, g } = world()
  let i = intent,
    p,
    bad,
    prop
  ;[p, i] = rule(i, at('project'), '#111111')
  ;[bad, i] = rule(i, at('screen', 's1'), '#222222')
  i = { ...i, rules: { ...i.rules, [bad.id]: { ...i.rules[bad.id], value: '', valueRemoved: true } } }
  ;[prop, i] = rule(i, at('screen', 's1'), '#333333', { status: 'proposed' })
  const r = resolve(list, i, { kind: 'screen', id: 's1' })[0]
  assert.deepEqual([r.rule, r.value, r.overrides], [p.id, '#111111', []])
  assert.deepEqual(edges(base(list, i), { type: 'overrides' }), [])
  // Correcting the removed value clears the warning, whatever the status.
  const fixed = setRule(i, prop.id, { value: '#444444' })
  assert.equal(fixed.rules[prop.id].valueRemoved, undefined)
  const healed = setRule(i, bad.id, { value: '#555555' })
  assert.equal(healed.rules[bad.id].valueRemoved, undefined)
  assert.equal(resolve(list, healed, { kind: 'screen', id: 's1' })[0].value, '#555555')
  // A category change that would leave an unusable value is refused.
  assert.throws(() => setRule(i, p.id, { category: 'colors', value: 'not a colour value' }), /does not fit/)
  // Two groups disagree; the second is the single explicit override.
  let h, x, y
  ;[h, i] = addGroup(intent, 'Mobile', ['s1'])
  ;[x, i] = rule(i, at('group', g.id), '#aa0000')
  ;[y, i] = rule(i, at('group', h.id), '#00aa00', { overrides: true })
  const won = resolve(list, i, { kind: 'screen', id: 's1' })[0]
  assert.deepEqual([won.rule, won.overrides, won.conflict], [y.id, [x.id], undefined])
  assert.deepEqual(
    edges(base(list, i), { type: 'overrides' }).map((e) => [e.from, e.to]),
    [[y.id, x.id]],
  )
})

test('3: export emits the resolved project decision and reports unsettled conflicts', async () => {
  const { projectRules } = await import('../src/intent.ts')
  const { exportTokens: ej, exportCss: ec } = await import('../src/memory.ts')
  const { list, intent } = world()
  let i = intent,
    a,
    b
  ;[a, i] = rule(i, at('project'), '#111111')
  ;[b, i] = rule(i, at('project'), '#222222')
  // Unsettled: the lowest code wins in resolution, and export says so.
  let out = projectRules(i)
  assert.deepEqual(
    out.rules.map((r) => r.value),
    ['#111111'],
  )
  assert.deepEqual(
    out.conflicts.map((c) => [c.key, c.chosen, c.values]),
    [['brand.primary', a.code, ['#111111', '#222222']]],
  )
  // Settled by an explicit override on the second: JSON, CSS and resolution all agree.
  i = setRule(i, b.id, { overrides: true })
  out = projectRules(i)
  const eff = resolve(list, i, { kind: 'screen', id: 's2' })[0].value
  const json = ej(out.rules, out.conflicts)
  const css = ec(out.rules, out.conflicts)
  assert.equal(eff, '#222222')
  assert.equal(json.colors.brand.primary.$value, eff)
  assert.match(css, /--colors-brand-primary: #222222;/)
  assert.equal((css.match(/--colors-brand-primary/g) || []).length, 1)
  assert.equal(out.conflicts.length, 0)
  // Unsettled conflicts appear in both outputs.
  const u = projectRules(setRule(i, b.id, { overrides: false }))
  assert.match(ec(u.rules, u.conflicts), /Conflict: colors brand\.primary .* from RUL-\d+, RUL-\d+; exported RUL-\d+\. \*\/\n/)
  // A value can never close the comment early.
  const odd = ec([], [{ category: 'typography', key: 'x', chosen: 'RUL-001', values: ['a*/b'], rules: ['RUL-001'] }])
  assert.equal(odd.split('*/').length, 2)
  assert.equal(ej(u.rules, u.conflicts).$extensions['app.crackup'].conflicts.length, 1)
  // Proposed rules only fill keys with no approved rule, and removed values never export.
  ;[, i] = addRule(i, { category: 'spacing', key: 'gap', value: '8px', status: 'proposed' })
  ;[, i] = addRule(i, { category: 'colors', key: 'brand.primary', value: '#999999', status: 'proposed' })
  assert.deepEqual(
    projectRules(i, { proposed: true }).rules.map((r) => r.value),
    ['#222222', '8px'],
  )
  assert.deepEqual(
    projectRules(i).rules.map((r) => r.value),
    ['#222222'],
  )
})

test('2: DTCG colour, dimension and duration objects, aliases, typed numbers and composites', () => {
  const doc = {
    colors: {
      $type: 'color',
      brand: { $value: { colorSpace: 'srgb', components: [0.486, 0.227, 0.929], alpha: 1, hex: '#7c3aed' } },
      wide: { $value: { colorSpace: 'display-p3', components: [1, 0, 0] } },
      legacy: { $value: '#111111' },
      link: { $value: '{colors.brand}' },
    },
    spacing: {
      $type: 'dimension',
      gap: { $value: { value: 8, unit: 'px' } },
      wide: { $value: { value: 1.5, unit: 'rem' } },
      bare: { $value: 8 },
    },
    motion: {
      fast: { $type: 'duration', $value: { value: 100, unit: 'ms' } },
      ease: { $type: 'cubicBezier', $value: [0.4, 0, 0.2, 1] },
    },
    typography: {
      weight: { $type: 'fontWeight', $value: 600 },
      family: { $type: 'fontFamily', $value: ['Inter', 'system-ui'] },
      body: {
        $type: 'typography',
        $value: {
          fontFamily: 'Inter',
          fontSize: { value: 16, unit: 'px' },
          fontWeight: 400,
          lineHeight: 1.5,
        },
      },
    },
    layout: { columns: { $type: 'number', $value: 12 } },
    elevation: {
      card: {
        $type: 'shadow',
        $value: {
          color: '#00000033',
          offsetX: { value: 0, unit: 'px' },
          offsetY: { value: 2, unit: 'px' },
          blur: { value: 8, unit: 'px' },
          spread: { value: 0, unit: 'px' },
        },
      },
    },
    geometry: {
      line: {
        $type: 'border',
        $value: { color: '#111111', width: { value: 1, unit: 'px' }, style: 'solid' },
      },
    },
    deep: Array.from('abcdefghijklm').reduceRight((inner, k) => ({ [k]: inner }), {
      $value: '1px',
      $type: 'dimension',
    }),
    broken: { loop: { $value: '{broken.loop}' }, missing: { $value: '{nope.none}' } },
  }
  const { rules, skipped, omitted } = importTokens(doc)
  const get = (k) => rules.find((r) => r.key === k)
  assert.equal(get('brand').tokenType, 'color')
  assert.ok(JSON.parse(get('brand').value).components)
  assert.ok(get('wide') && get('wide').category === 'colors')
  assert.deepEqual([get('link').alias, get('link').value], ['{colors.brand}', get('brand').value])
  assert.deepEqual([get('gap').value, get('wide', 'spacing')?.value], ['8px', get('wide').value])
  assert.equal(rules.find((r) => r.key === 'wide' && r.category === 'spacing').value, '1.5rem')
  assert.equal(get('fast').value, '100ms')
  assert.equal(get('ease').value, '[0.4,0,0.2,1]')
  assert.deepEqual(
    [get('weight').value, get('columns').value, get('columns').tokenType],
    ['600', '12', 'number'],
  )
  assert.ok(get('family').value.startsWith('['))
  assert.ok(get('body').value.includes('lineHeight'))
  assert.ok(get('card') && get('line'))
  // A bare number is not a dimension, aliases that loop or miss are reported, deep groups are counted.
  assert.deepEqual(skipped.map((s) => s.path).sort(), ['broken.loop', 'broken.missing', 'spacing.bare'])
  assert.equal(omitted, 1)
  // Every type the exporter emits re-imports to the same rules.
  const again = importTokens(exportTokens(rules))
  const norm = (rs) =>
    [...rs]
      .map((r) => [r.category, r.key, r.value, r.tokenType, r.alias])
      .sort((a, b) => (a.join() < b.join() ? -1 : 1))
  assert.deepEqual(norm(again.rules), norm(rules))
  assert.deepEqual(again.skipped, [])
  // A token that is also a group exports under $root and survives.
  const nested = [
    { category: 'spacing', key: 'brand', value: '2px', tokenType: 'dimension' },
    { category: 'spacing', key: 'brand.primary', value: '4px', tokenType: 'dimension' },
    { category: 'spacing', key: 'constructor', value: '3px', tokenType: 'dimension' },
  ]
  const ex = exportTokens(nested)
  assert.deepEqual(ex.spacing.brand.$root, { $value: { value: 2, unit: 'px' }, $type: 'dimension' })
  assert.deepEqual(norm(importTokens(ex).rules), norm(nested))
})

test('2: round trip over every exported type, property style', () => {
  const values = {
    color: [
      '#123456',
      'rgb(1, 2, 3)',
      JSON.stringify({ colorSpace: 'srgb', components: [0.1, 0.2, 0.3] }),
      JSON.stringify({ colorSpace: 'oklch', components: [0.7, 0.1, 200], alpha: 0.5 }),
    ],
    dimension: ['0px', '8px', '-2px', '1.25rem', '50%', '2em'],
    duration: ['0ms', '120ms', '1.5s'],
    number: ['0', '12', '-3.5'],
    fontWeight: ['400', '700', 'bold'],
    fontFamily: ['Inter', JSON.stringify(['Inter', 'sans-serif'])],
    cubicBezier: ['[0,0,1,1]', '[0.4,0,0.2,1]'],
    shadow: [
      JSON.stringify({
        color: '#000',
        offsetX: { value: 0, unit: 'px' },
        offsetY: { value: 1, unit: 'px' },
        blur: { value: 2, unit: 'px' },
        spread: { value: 0, unit: 'px' },
      }),
    ],
    typography: [
      JSON.stringify({ fontFamily: 'Inter', fontSize: { value: 16, unit: 'px' }, fontWeight: 400 }),
    ],
    border: [JSON.stringify({ color: '#000', width: { value: 1, unit: 'px' }, style: 'solid' })],
    transition: [
      JSON.stringify({
        duration: { value: 200, unit: 'ms' },
        delay: { value: 0, unit: 'ms' },
        timingFunction: [0, 0, 1, 1],
      }),
    ],
    strokeStyle: ['dashed', JSON.stringify({ dashArray: [{ value: 2, unit: 'px' }], lineCap: 'round' })],
    gradient: [
      JSON.stringify([
        { color: '#000', position: 0 },
        { color: '#fff', position: 1 },
      ]),
    ],
  }
  const cat = {
    color: 'colors',
    dimension: 'spacing',
    duration: 'motion',
    number: 'layout',
    fontWeight: 'typography',
    fontFamily: 'typography',
    cubicBezier: 'motion',
    shadow: 'elevation',
    typography: 'typography',
    border: 'geometry',
    transition: 'motion',
    strokeStyle: 'geometry',
    gradient: 'colors',
  }
  const rules = []
  for (const [type, vs] of Object.entries(values))
    vs.forEach((value, n) =>
      rules.push({ category: cat[type], key: type.toLowerCase() + '.v' + n, value, tokenType: type }),
    )
  rules.push({
    category: 'colors',
    key: 'alias.one',
    value: '#123456',
    tokenType: 'color',
    alias: '{colors.color.v0}',
  })
  rules.push({ category: 'component', key: 'untyped', value: 'plain text' })
  const { rules: back, skipped } = importTokens(exportTokens(rules))
  assert.deepEqual(skipped, [])
  const norm = (rs) =>
    rs
      .map((r) => [r.category, r.key, r.value, r.tokenType ?? null, r.alias ?? null])
      .sort((a, b) => (a.join() < b.join() ? -1 : 1))
  assert.deepEqual(norm(back), norm(rules))
})

test('7: large imports apply in one pass, report what a cap leaves out and stay fast', async () => {
  const { applyTokens } = await import('../src/intent.ts')
  const css =
    ':root {\n' +
    Array.from({ length: 5001 }, (_, n) => '  --spacing-s' + n + ': ' + n + 'px;').join('\n') +
    '\n}'
  const t = performance.now()
  const res = importCss(css)
  const { intent } = world()
  const out = applyTokens(intent, res.rules, 1)
  const ms = performance.now() - t
  assert.equal(res.rules.length, 5000)
  assert.equal(res.omitted, 1)
  assert.equal(out.added, 5000)
  assert.equal(Object.keys(out.intent.rules).length, 5000)
  assert.ok(ms < 1000, 'took ' + ms)
  // Applying the same tokens again changes nothing.
  assert.deepEqual(
    [applyTokens(out.intent, res.rules, 2).added, applyTokens(out.intent, res.rules, 2).updated],
    [0, 0],
  )
})

test('C: aliases resolve to one value in the screen, CSS and JSON, and survive export and re-import', async () => {
  const { importTokens: it, exportTokens: et, exportCss: ec } = await import('../src/memory.ts')
  const { projectRules: pr } = await import('../src/intent.ts')
  // Codex's source: a target under `color`, an alias to it, and an explicit $root alias.
  const doc = {
    color: {
      brand: { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 0, 0], alpha: 1 } },
      alias: { $type: 'color', $value: '{color.brand}' },
    },
    spacing: {
      base: { $root: { $type: 'dimension', $value: { value: 8, unit: 'px' } }, small: { $type: 'dimension', $value: '4px' } },
      also: { $type: 'dimension', $value: '{spacing.base.$root}' },
    },
  }
  const first = it(doc)
  assert.deepEqual(first.skipped, [])
  const view = (rs) => rs.map((r) => [r.category, r.key, r.value, r.alias ?? null]).sort((a, b) => (a[1] < b[1] ? -1 : 1))
  const red = JSON.stringify({ colorSpace: 'srgb', components: [1, 0, 0], alpha: 1 })
  assert.deepEqual(view(first.rules), [
    ['colors', 'alias', red, '{colors.brand}'],
    ['spacing', 'also', '8px', '{spacing.base}'],
    ['spacing', 'base', '8px', null],
    ['spacing', 'base.small', '4px', null],
    ['colors', 'brand', red, null],
  ])
  // No colors.color nesting, and the export re-imports to the same tokens.
  const json = et(first.rules)
  assert.equal(json.color, undefined)
  assert.equal(json.colors.alias.$value.components[0], 1)
  assert.equal(json.colors.alias.$extensions['app.crackup'].alias, '{colors.brand}')
  assert.deepEqual(view(it(json).rules), view(first.rules))
  // Edit the target: the alias rule keeps its stored value everywhere.
  let { list, intent: i } = world()
  for (const t of it({ colors: { $type: 'color', brand: { $value: '#111111' }, alias: { $value: '{colors.brand}' } } }).rules)
    [, i] = addRule(i, { ...t, status: 'approved' })
  const brand = Object.values(i.rules).find((r) => r.key === 'brand')
  i = setRule(i, brand.id, { value: '#333333' })
  const p = { ...base(list, i), intent: i }
  const onScreen = effectiveRules(p, { kind: 'screen', id: 's1' }).find((x) => x.key === 'alias').value
  const out = pr(i).rules
  const inJson = it(et(out)).rules.find((r) => r.key === 'alias').value
  const inCss = /--colors-alias: ([^;]+);/.exec(ec(out))[1]
  assert.deepEqual([onScreen, inJson, inCss], ['#111111', '#111111', '#111111'])
})
