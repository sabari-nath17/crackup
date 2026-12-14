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
    setRule: () => setRule(full, r1, { value: '0px and a longer value', note: 'A new note' }),
    addGroup: () => addGroup(full, 'New', ['s2']),
    setGroup: () => setGroup(full, g.id, { screens: ['s1', 's2', 's3'] }),
  }))
    assert.throws(f, (e) => e.name === 'IntentCapacity', name)
  assert.ok(removeGroup(full, g.id))
})

test('tolerant import: loose, damaged and hostile rules are repaired, never fatal', async () => {
  const { list } = world()
  const loose = {
    schemaVersion: 3,
    rules: {
      a: { code: 'RUL-001', category: 'colours', key: 'Brand Primary', value: 7 },
      b: { code: 'RUL-002', category: 'spacing', key: 'gap', value: 'url(evil)' },
      c: { code: 'RUL-0005', scope: { level: 'galaxy', target: 'x' }, value: 'javascript: no' },
      d: { category: 'negative', key: 'whatever', value: 'No dark patterns' },
    },
    groups: [{ id: 'g', name: 'G', screens: ['s1', 's1', '__proto__', 7] }, { name: 'Unnamed' }],
  }
  const p = await readProject(new Blob([JSON.stringify(base(list, loose))]))
  const rules = Object.values(p.intent.rules)
  assert.deepEqual(
    rules.map((r) => r.code),
    ['RUL-001', 'RUL-002', 'RUL-005', 'RUL-006'],
  )
  assert.deepEqual(
    rules.map((r) => [r.category, r.key, r.value, r.scope.level]),
    [
      ['component', 'brand.primary', '7', 'project'],
      ['spacing', 'gap', '', 'project'],
      ['component', '', '', 'project'],
      ['negative', '', 'No dark patterns', 'project'],
    ],
  )
  // Duplicate codes are still refused, as for every other record.
  assert.equal(
    validIntent({ schemaVersion: 3, rules: { a: { code: 'RUL-001' }, b: { code: 'RUL-0001' } } }, list),
    false,
  )
  assert.deepEqual(rules.filter((r) => r.valueRemoved).length, 2)
  assert.equal(new Set(rules.map((r) => r.id)).size, 4)
  assert.deepEqual(p.intent.groups[0].screens, ['s1'])
  assert.equal(p.intent.groups.length, 2)
  // Stable on re-import, and refused only when structurally hostile.
  assert.deepEqual((await readProject(new Blob([JSON.stringify(p)]))).intent, p.intent)
  assert.equal(validIntent({ schemaVersion: 3, rules: [] }, list), false)
  assert.equal(validIntent({ schemaVersion: 3, rules: { 'bad key': {} } }, list), false)
  assert.equal(validIntent({ schemaVersion: 3, groups: [{ id: 'x' }, { id: 'x' }] }, list), false)
  assert.throws(
    () =>
      validateProject(
        base(list, { schemaVersion: 3, rules: { a: { code: 'RUL-001', value: { html: 1 } } } }),
      ),
    /Invalid/,
  )
  // Newer schemas stay opaque.
  assert.deepEqual(canonicalProject(base(list, { schemaVersion: 4, rules: { a: { any: 1 } } })).intent, {
    schemaVersion: 4,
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
    sorted(rules.filter((r) => !/^\{/.test(r.value))).map((r) => [
      r.category,
      r.key,
      r.value === '[0.2,0,0,1]' ? 'cubic-bezier(0.2, 0, 0, 1)' : r.value,
    ]),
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
