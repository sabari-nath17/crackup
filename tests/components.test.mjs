// M9: components, states, motion, the sandbox runtime and the compiler hook.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import vm from 'node:vm'
import {
  ensureScreens,
  canonicalProject,
  normalizeIntent,
  validIntent,
  opaqueReason,
  preserves,
  applyIntent,
  edges,
  effectiveRules,
  addRule,
  markReference,
  addLink,
  addComponent,
  setComponent,
  removeComponent,
  setComponentProp,
  resetComponentProp,
  setStateSpec,
  addMotion,
  setMotion,
  removeMotion,
  addInstance,
  removeInstance,
  resolveProps,
  propDelta,
  stateId,
  parseStateId,
  cleanProps,
  componentCategories,
  componentStates,
  limits,
  emptyIntent,
} from '../src/intent.ts'
import { compile } from '../src/compiler.ts'
import { registry } from '../src/components/registry.ts'
import { describeMotion } from '../src/components/spec.ts'
import { acceptMessage, isolated } from '../src/components/protocol.ts'
import { validateProject } from '../src/io.js'

const frame = (id, x = 0) => ({ id, type: 'frame', name: 'Frame ' + id, x, y: 0, w: 400, h: 800, fill: '#fff' })
const base = (items, intent) => ({ id: 'p', name: 'P', updated: 1, items, ...(intent ? { intent } : {}) })
const json = (v) => JSON.parse(JSON.stringify(v))
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const items = [frame('s1'), frame('s2', 500), { id: 'img', type: 'image', name: 'Shot', x: 1000, y: 0, w: 300, h: 200, src: png }]
const start = () => ensureScreens(base(items))
const tabs = registry.find((r) => r.id === 'nav-tabs-01')
function world() {
  let i = start()
  let c
  ;[c, i] = addComponent(i, { source: tabs.id, category: 'navigation', name: 'Tabs', props: tabs.defaultProps }, 1)
  let inst
  ;[inst, i] = addInstance(i, c.id, { screen: 's1', region: [0.1, 0.2, 0.5, 0.1] }, 2)
  return { c, inst, intent: i }
}
const re = (i) => canonicalProject(json(validateProject(json(base(items, i)))))

test('the registry has at least two live components in each of the eight categories', () => {
  assert.deepEqual([...componentCategories].sort(), ['commerce', 'display', 'feedback', 'inputs', 'layout', 'motion', 'navigation', 'overlays'])
  for (const k of componentCategories) assert.ok(registry.filter((r) => r.category === k).length >= 2, k)
  assert.equal(new Set(registry.map((r) => r.id)).size, registry.length)
  for (const r of registry) {
    assert.equal(Object.keys(cleanProps(r.defaultProps)).length >= Object.keys(r.defaultProps).filter((k) => r.defaultProps[k] !== '').length, true, r.id)
    for (const p of r.propSchema) assert.ok(p.label && p.key, r.id)
  }
  const html = fs.readFileSync('public/sandbox/runtime.html', 'utf8')
  for (const r of registry) assert.ok(html.includes("registerComponent('" + r.id + "'"), r.id)
  assert.equal(componentStates.length, 30)
})

test('a component has a canonical shape and CMP code, and edits are one clean helper each', () => {
  const { c, intent } = world()
  assert.equal(c.code, 'CMP-001')
  assert.deepEqual(Object.keys(c), ['id', 'code', 'source', 'category', 'name', 'props', 'overrides', 'states', 'motion', 'instances', 'instanceOverrides', 'created', 'updated'])
  assert.equal(intent.seq.CMP, 1)
  // Code, id and creation time are fixed whatever the changes say.
  const j = setComponent(intent, c.id, { name: 'Main tabs', code: 'CMP-999', id: 'x', created: 9 }, 5)
  assert.deepEqual([j.components[0].code, j.components[0].id, j.components[0].created, j.components[0].name], ['CMP-001', c.id, 1, 'Main tabs'])
  assert.equal(setComponent(j, c.id, { name: 'Main tabs' }, 6), j, 'no change returns the same intent')
  // A second component takes the next code; removing one retires its code.
  let [d, k] = addComponent(j, { source: 'x', category: 'display', name: 'D' })
  assert.equal(d.code, 'CMP-002')
  k = removeComponent(k, c.id)
  assert.equal(addComponent(k, { source: 'y', category: 'display', name: 'E' })[0].code, 'CMP-003')
})

test('originals are kept and only the diff is exported; resetting to the original removes the change', () => {
  const { c, intent } = world()
  let i = setComponentProp(intent, c.id, 'active', 2, undefined, 3)
  assert.deepEqual(i.components[0].overrides, { active: 2 })
  assert.deepEqual(i.components[0].props.active, 0, 'the original is untouched')
  assert.deepEqual(propDelta(i.components[0]), [{ key: 'active', from: 0, to: 2 }])
  // Setting the value back to the original is no change at all.
  const back = setComponentProp(i, c.id, 'active', 0, undefined, 4)
  assert.deepEqual(back.components[0].overrides, {})
  assert.deepEqual(propDelta(back.components[0]), [])
  assert.deepEqual(resetComponentProp(i, c.id, 'active', undefined, 5).components[0].overrides, {})
  // Unsafe keys and values are refused, not stored.
  assert.equal(setComponentProp(i, c.id, '__proto__', 1), i)
  assert.equal(setComponentProp(i, c.id, 'x', { a: 1 }), i)
  assert.equal(setComponentProp(i, c.id, 'x', 'z'.repeat(501)), i)
})

test('editing the component updates every instance that has not set that prop itself', () => {
  let { c, inst, intent } = world()
  let second
  ;[second, intent] = addInstance(intent, c.id, { screen: 's2' })
  intent = setComponentProp(intent, c.id, 'active', 1)
  const own = setComponentProp(intent, c.id, 'active', 2, inst.id)
  const cc = (i) => i.components[0]
  assert.equal(resolveProps(cc(intent), { instance: inst.id }).active, 1)
  assert.equal(resolveProps(cc(intent), { instance: second.id }).active, 1)
  // The instance with its own value keeps it; the other follows.
  const later = setComponentProp(own, c.id, 'active', 5)
  assert.equal(resolveProps(cc(later), { instance: inst.id }).active, 2, 'the override holds')
  assert.equal(resolveProps(cc(later), { instance: second.id }).active, 5, 'the other instance follows')
  assert.equal(resolveProps(cc(later)).active, 5)
  // Other props still follow on the instance that overrides one.
  const labels = setComponentProp(later, c.id, 'tabs', ['A', 'B'])
  assert.deepEqual(resolveProps(cc(labels), { instance: inst.id }).tabs, ['A', 'B'])
  // Removing the instance's override returns it to following the component.
  const follow = resetComponentProp(labels, c.id, 'active', inst.id)
  assert.equal(resolveProps(cc(follow), { instance: inst.id }).active, 5)
  assert.deepEqual(follow.components[0].instanceOverrides, {})
  // State props sit between the component and the instance.
  const st = setStateSpec(follow, c.id, 'hover', { props: { active: 3 } })
  assert.equal(resolveProps(cc(st), { state: 'hover' }).active, 3)
  assert.equal(resolveProps(cc(st), { state: 'hover', instance: inst.id }).active, 3)
  assert.equal(resolveProps(cc(setComponentProp(st, c.id, 'active', 4, inst.id)), { state: 'hover', instance: inst.id }).active, 4)
  // Removing an instance drops its overrides.
  assert.deepEqual(removeInstance(own, c.id, inst.id).components[0].instanceOverrides, {})
})

test('states keep instruction text and prop diffs; empty clears; unknown states are refused', () => {
  const { c, intent } = world()
  let i = setStateSpec(intent, c.id, 'error', { instruction: '  Shake and show red.  ' })
  assert.deepEqual(i.components[0].states, { error: { instruction: 'Shake and show red.' } })
  i = setStateSpec(i, c.id, 'error', { instruction: '' })
  assert.deepEqual(i.components[0].states, {})
  assert.equal(setStateSpec(i, c.id, 'bogus', { instruction: 'x' }), i)
  assert.equal(parseStateId(stateId('a.b-c', 'hover')).component, 'a.b-c')
  assert.equal(parseStateId('a.nope'), null)
})

test('motion is validated, clamped and described in plain English', () => {
  let { c, intent } = world()
  let ix
  ;[ix, intent] = addMotion(intent, c.id, { from: 'default', to: 'hover', trigger: 'hover', durationMs: 99999, easing: 'bogus', keyboard: 'Enter' })
  assert.equal(ix, 0)
  let m = intent.components[0].motion[0]
  assert.deepEqual([m.durationMs, m.easing, m.reducedMotion, m.interruption, m.keyboard], [10000, 'ease', true, 'jump', 'Enter'])
  intent = setMotion(intent, c.id, 0, { durationMs: 250, easing: 'spring', interruption: 'reverse', reducedMotion: false, navigatesTo: 's2', to: 'nonsense' })
  m = intent.components[0].motion[0]
  assert.deepEqual([m.durationMs, m.easing, m.interruption, m.reducedMotion, m.navigatesTo, m.to], [250, 'spring', 'reverse', false, 's2', 'default'])
  const text = describeMotion(m, 'SCR-002')
  assert.match(text, /On hover, the component goes from default to default/)
  assert.match(text, /250 ms/)
  assert.match(text, /spring curve/)
  assert.match(text, /reverses/)
  assert.match(text, /Keyboard: Enter/)
  assert.match(text, /keeps animating under reduced motion/)
  assert.match(text, /navigates to SCR-002/)
  intent = setMotion(intent, c.id, 0, { keyboard: '', navigatesTo: '' })
  assert.equal('keyboard' in intent.components[0].motion[0], false)
  assert.equal(removeMotion(intent, c.id, 0).components[0].motion.length, 0)
})

test('component data survives save, validate, canonicalize and reload byte for byte', () => {
  let { c, inst, intent } = world()
  intent = setComponentProp(intent, c.id, 'active', 2)
  intent = setComponentProp(intent, c.id, 'active', 1, inst.id)
  intent = setStateSpec(intent, c.id, 'hover', { instruction: 'Underline.', props: { active: 1 } })
  intent = addMotion(intent, c.id, { from: 'default', to: 'hover', navigatesTo: 's2' })[1]
  assert.equal(opaqueReason(json(intent), items), '')
  const once = re(intent)
  assert.deepEqual(once.intent.components, intent.components)
  assert.deepEqual(re(once.intent).intent, once.intent)
  const r = applyIntent(base(items, intent), intent)
  assert.equal(r.ok, true)
})

test('hostile and legacy component input is repaired without losing a record', () => {
  const junk = [
    null,
    5,
    'x',
    [],
    { id: 'a', code: 'CMP-001', props: { ok: 'yes', __proto__: { bad: 1 }, fn: () => 1, deep: { n: 1 }, big: 'z'.repeat(9999), list: [1, 'a', {}, null, true] }, states: { hover: { instruction: 7 }, bogus: { instruction: 'x' }, error: { instruction: 'Red', props: { n: Infinity } } }, motion: [null, { trigger: 'bad', durationMs: -5, easing: 7 }, 'x'], instances: [{ screen: 's1', region: [-1, 5, 'a', 9] }, { screen: '../x' }, { screen: 's2', id: 'dup' }, { screen: 's2', id: 'dup' }], instanceOverrides: { dup: { a: 1 }, ghost: { a: 2 } } },
    { id: 'a', code: 'CMP-001', name: 'Twin' },
    { code: 'CMP-0003', category: 'nope', source: 4 },
    { id: 'b', code: 'bad' },
  ]
  const n = normalizeIntent({ schemaVersion: 4, seq: { CMP: 0 }, components: junk }, items)
  assert.equal(n.components.length, 4, 'every record is kept')
  assert.deepEqual(n.components.map((c) => c.code), ['CMP-001', 'CMP-002', 'CMP-003', 'CMP-004'].map((_, i) => n.components[i].code))
  assert.equal(new Set(n.components.map((c) => c.code)).size, 4)
  assert.equal(new Set(n.components.map((c) => c.id)).size, 4, 'ids stay unique and the first keeps its own')
  const a = n.components[0]
  assert.equal(a.id, 'a')
  assert.equal('fn' in a.props || 'deep' in a.props || 'big' in a.props, false)
  assert.deepEqual(a.props.list, [1, 'a', true])
  assert.deepEqual(a.states, { error: { instruction: 'Red' } })
  assert.equal(a.motion.length, 1, 'only record-shaped motion is kept')
  assert.deepEqual([a.motion[0].trigger, a.motion[0].durationMs, a.motion[0].easing], ['click', 0, 'ease'])
  assert.equal(JSON.stringify(Object.keys(a.props).sort()), JSON.stringify(['list', 'ok']))
  assert.deepEqual(a.instances.map((i) => i.screen), ['s1', 's2', 's2'])
  assert.deepEqual(a.instances[0].region, [0, 1, 0, 0])
  assert.equal(new Set(a.instances.map((i) => i.id)).size, 3)
  assert.deepEqual(Object.keys(a.instanceOverrides), ['dup'])
  assert.equal(Object.getPrototypeOf(a.props), Object.prototype)
  assert.equal(({}).bad, undefined)
  // Re-reading the repaired form changes nothing.
  assert.deepEqual(normalizeIntent(json(n), items).components, n.components)
})

test('the survival invariant holds for components: a lost record or id is opaque, and applyIntent refuses it', () => {
  const { c, intent } = world()
  const raw = json(intent)
  assert.equal(opaqueReason(raw, items), '')
  // Every record kept under its id and code, with its instance on the same screen.
  const n = normalizeIntent(raw, items)
  assert.equal(n.components[0].id, c.id)
  assert.equal(n.components[0].instances[0].screen, 's1')
  // The check itself: a normalized form that lost a record, an id, an instance or a state is lossy.
  const lossy = (edit) => {
    const bad = json(n)
    edit(bad)
    return preserves(raw, bad, items)
  }
  assert.equal(preserves(raw, n, items), '')
  assert.equal(lossy((x) => (x.components = [])), 'lossy')
  assert.equal(lossy((x) => (x.components[0].id = 'other')), 'lossy')
  assert.equal(lossy((x) => (x.components[0].instances = [])), 'lossy')
  assert.equal(lossy((x) => (x.components[0].instances[0].screen = 's2')), 'lossy')
  const withState = json(setStateSpec(intent, c.id, 'hover', { instruction: 'Keep me' }))
  const kept = normalizeIntent(withState, items)
  const bad = json(kept)
  bad.components[0].states = {}
  assert.equal(preserves(withState, bad, items), 'lossy')
  const withMotion = json(addMotion(intent, c.id, { to: 'hover' })[1])
  const badMotion = json(normalizeIntent(withMotion, items))
  badMotion.components[0].motion = []
  assert.equal(preserves(withMotion, badMotion, items), 'lossy')
  // Capacity: a record that cannot get a code is reported, not silently dropped.
  const full = json({ ...intent, seq: { ...intent.seq, CMP: limits.seq } })
  full.components.push({ id: 'z', code: 'nope', source: 'a', category: 'display', name: 'z' })
  assert.equal(opaqueReason(full, items), 'capacity')
  // Newer data is untouched.
  assert.equal(opaqueReason({ ...raw, schemaVersion: 99 }, items), 'newer')
})

test('component and state links are wired, resolve through the compiler, and go when the component goes', () => {
  let { c, intent } = world()
  let r
  ;[r, intent] = markReference(intent, 'img', { kind: 'image', title: 'Hover look' }, 1)
  const link = (i, target) => addLink(i, { ref: r.id, target })[1]
  assert.throws(() => link(intent, { kind: 'component', id: 'ghost' }), /no longer exists/)
  assert.throws(() => link(intent, { kind: 'state', id: 'ghost.hover' }), /no longer exists/)
  assert.throws(() => link(intent, { kind: 'state', id: c.id + '.nope' }), /no longer exists/)
  let i = link(intent, { kind: 'component', id: c.id })
  i = link(i, { kind: 'state', id: stateId(c.id, 'hover') })
  assert.equal(i.links.length, 2)
  assert.equal(opaqueReason(json(i), items), '')
  assert.deepEqual(re(i).intent.links, i.links)
  // A link to a component this sketch lacks is kept as data, and the compiler reports it.
  const raw = json(i)
  raw.components = []
  assert.equal(opaqueReason(raw, items), '')
  assert.equal(normalizeIntent(raw, items).links.length, 2)
  assert.ok(compile(base(items, raw), { mode: 'project' }).errors.some((e) => e.code === 'E-MISSING-DEPENDENCY'))
  // Removing the component removes the links to it and to its states.
  const gone = removeComponent(i, c.id)
  assert.equal(gone.links.length, 0)
  assert.equal(gone.references.length, 1)
  assert.equal(opaqueReason(json(gone), items), '')
})

test('rules resolve at the component, instance and state levels, in that order', () => {
  let { c, inst, intent } = world()
  const rule = (i, level, target, value) => addRule(i, { category: 'colors', key: 'brand.primary', value, scope: { level, target } }, 1)[1]
  intent = rule(intent, 'project', '', '#111111')
  intent = rule(intent, 'screen', 's1', '#222222')
  intent = rule(intent, 'component', c.id, '#333333')
  intent = rule(intent, 'instance', inst.id, '#444444')
  intent = rule(intent, 'state', stateId(c.id, 'hover'), '#555555')
  const p = base(items, intent)
  const value = (t) => effectiveRules(p, t).find((r) => r.key === 'brand.primary')?.value
  assert.equal(value({ kind: 'component', id: c.id }), '#333333', 'component beats project')
  assert.equal(value({ kind: 'component', id: c.id, state: 'hover' }), '#555555', 'state beats component')
  assert.equal(value({ kind: 'component', id: c.id, state: 'error' }), '#333333', 'another state has no rule')
  assert.equal(value({ kind: 'instance', id: inst.id }), '#444444', 'instance beats component and screen')
  assert.equal(value({ kind: 'instance', id: inst.id, state: 'hover' }), '#555555')
  assert.equal(value({ kind: 'screen', id: 's1' }), '#222222', 'screen resolution is unchanged')
  assert.equal(value({ kind: 'component', id: 'ghost' }), undefined)
  // A rule on a removed instance or component no longer resolves.
  const none = removeInstance(intent, c.id, inst.id)
  assert.equal(effectiveRules(base(items, none), { kind: 'instance', id: inst.id }).length, 0)
  const q = base(items, removeComponent(intent, c.id))
  assert.equal(effectiveRules(q, { kind: 'screen', id: 's1' }).find((r) => r.key === 'brand.primary')?.value, '#222222')
  // The rule records are kept: a rule on a component survives save and reload.
  assert.equal(re(intent).intent.rules[Object.keys(intent.rules)[2]].scope.level, 'component')
})

test('edges: instance_of, overrides, transitions_to and navigates_to', () => {
  let { c, inst, intent } = world()
  intent = setComponentProp(intent, c.id, 'active', 3, inst.id)
  intent = addMotion(intent, c.id, { from: 'default', to: 'hover', navigatesTo: 's2' })[1]
  intent = addMotion(intent, c.id, { from: 'default', to: 'hover', trigger: 'focus' })[1]
  const p = base(items, intent)
  const of = edges(p, { type: 'instance_of' })
  assert.deepEqual(of.map((e) => [e.from, e.fromKind, e.to, e.toKind, e.toCode]), [[inst.id, 'instance', c.id, 'component', 'CMP-001']])
  assert.deepEqual(of[0].data.screen, 's1')
  assert.deepEqual(edges(p, { type: 'overrides' }).filter((e) => e.fromKind === 'instance').map((e) => e.data.props), [['active']])
  const tr = edges(p, { type: 'transitions_to' })
  assert.deepEqual(tr.map((e) => [e.from, e.to]), [[stateId(c.id, 'default'), stateId(c.id, 'hover')]], 'one edge for the same pair')
  assert.deepEqual(edges(p, { type: 'navigates_to', fromKind: 'component' }).map((e) => [e.to, e.toCode]), [['s2', 'SCR-002']])
  // Deterministic.
  assert.deepEqual(edges(p), edges(base(items, json(intent))))
  // An instance on a screen that is gone has no edge.
  const gone = base([frame('s2', 500)], intent)
  assert.equal(edges(gone, { type: 'instance_of' }).length, 0)
})

test('the compiler emits components/<code>.spec.json in component and motion modes, with only the diff', () => {
  let { c, inst, intent } = world()
  intent = setComponentProp(intent, c.id, 'active', 2)
  intent = setStateSpec(intent, c.id, 'hover', { instruction: 'Underline the tab.' })
  intent = addMotion(intent, c.id, { from: 'default', to: 'hover', durationMs: 180 })[1]
  const p = base(items, intent)
  const r = compile(p, { mode: 'component' })
  assert.deepEqual(r.errors, [])
  assert.deepEqual(Object.keys(r.files).sort(), ['acceptance-criteria.md', 'components/CMP-001.spec.json', 'instructions.md', 'intent.json'])
  const spec = JSON.parse(r.files['components/CMP-001.spec.json'])
  assert.equal(spec.schema, 'crackup.component/1')
  assert.deepEqual(spec.changes, [{ prop: 'active', from: 0, to: 2 }])
  assert.deepEqual(spec.instances.map((i) => i.screen), ['SCR-001'])
  assert.deepEqual(spec.states.map((s) => s.state), ['hover'])
  assert.match(spec.motion[0].description, /180 ms/)
  assert.match(r.files['instructions.md'], /CMP-001/)
  assert.match(r.files['acceptance-criteria.md'], /CMP-001 in the hover state: Underline the tab\./)
  // Same project, same bytes.
  assert.deepEqual(compile(p, { mode: 'component' }).files, r.files)
  const m = compile(p, { mode: 'motion' })
  assert.deepEqual(m.errors, [])
  assert.ok(m.files['components/CMP-001.spec.json'])
  assert.doesNotMatch(m.files['acceptance-criteria.md'], /Underline the tab/, 'motion mode carries motion only')
  // Selecting components narrows.
  assert.equal(compile(p, { mode: 'component', components: ['ghost'] }).errors[0].code, 'E-NO-SCOPE')
  // Nothing to compile is one clear error, not an empty file.
  assert.equal(compile(base(items, start()), { mode: 'component' }).errors[0].code, 'E-NO-SCOPE')
  assert.equal(compile(base(items, start()), { mode: 'motion' }).errors[0].code, 'E-NO-SCOPE')
  // Other modes are unchanged.
  assert.deepEqual(Object.keys(compile(p, { mode: 'screen', screens: ['s1'] }).files).sort(), ['acceptance-criteria.md', 'instructions.md', 'intent.json'])
  assert.ok(compile(p, { mode: 'project' }).files['components/CMP-001.spec.json'])
  assert.equal(compile(base(items, start()), { mode: 'project' }).files['components/CMP-001.spec.json'], undefined)
})

test('free text in components is escaped at the Markdown sink', () => {
  let { c, intent } = world()
  const evil = '<img src=x onerror=alert(1)> [x](javascript:alert(1)) `tick` # head\n- list'
  intent = setComponent(intent, c.id, { name: evil })
  intent = setStateSpec(intent, c.id, 'error', { instruction: evil })
  intent = addMotion(intent, c.id, { animation: evil })[1]
  const r = compile(base(items, intent), { mode: 'component' })
  for (const f of ['instructions.md', 'acceptance-criteria.md']) {
    assert.doesNotMatch(r.files[f], /<img/, f)
    assert.doesNotMatch(r.files[f], /\n# head/, f)
    assert.doesNotMatch(r.files[f], /\n- list/, f)
  }
  // JSON files hold the text as data.
  assert.equal(JSON.parse(r.files['components/CMP-001.spec.json']).name.length > 0, true)
})

// The sandbox runtime, run in a fake window: the frame must ignore a message from any
// window but its parent, from the wrong origin or token, or with the wrong shape.
function runtime() {
  const html = fs.readFileSync('public/sandbox/runtime.html', 'utf8')
  const code = html.match(/<script>([\s\S]*)<\/script>/)[1]
  const sent = []
  const drawn = []
  const listeners = []
  const root = { children: [], replaceChildren: (f) => drawn.push(f.html), querySelectorAll: () => [], toggleAttribute() {}, offsetWidth: 0 }
  const parent = { postMessage: (m, origin) => sent.push({ m, origin }) }
  const window = {
    parent,
    addEventListener: (t, f) => t === 'message' && listeners.push(f),
    matchMedia: () => ({ matches: false }),
    open: () => null,
    top: {},
    origin: 'null',
  }
  const document = {
    getElementById: () => root,
    createElement: () => {
      const t = { set innerHTML(v) { t.html = v; t.content = { html: v } } }
      return t
    },
    cookie: '',
  }
  const ctx = vm.createContext({ window, document, location: { origin: 'null', href: 'about:srcdoc' }, setTimeout, clearTimeout, requestAnimationFrame: (f) => f(), Object, Math, Number, String, Array, Promise, JSON })
  vm.runInContext(code, ctx)
  const post = (data, source = parent, origin = 'https://app.test') => listeners.forEach((f) => f({ data, source, origin }))
  return { post, sent, drawn, parent }
}
const TOKEN = 'abcdefghijklmnop0123'
test('the sandbox runtime answers only its parent, only after HELLO, and only well-formed messages', () => {
  const r = runtime()
  const render = { v: 1, token: TOKEN, type: 'RENDER', registryId: 'nav-tabs-01', props: {}, state: 'default' }
  r.post(render)
  assert.equal(r.drawn.length, 0, 'nothing before HELLO')
  r.post({ v: 1, type: 'HELLO', token: 'short' })
  r.post({ v: 1, type: 'HELLO', token: TOKEN }, {}, 'https://app.test')
  assert.equal(r.sent.length, 0, 'a message from another window is ignored')
  r.post({ v: 1, type: 'HELLO', token: TOKEN }, r.parent, 'null')
  assert.equal(r.sent.length, 0, 'an opaque origin cannot be the parent')
  r.post({ v: 1, type: 'HELLO', token: TOKEN })
  assert.deepEqual(r.sent.map((s) => [s.m.type, s.origin]), [['READY', 'https://app.test']], 'replies go to the origin that said HELLO, never *')
  r.post({ v: 1, type: 'HELLO', token: 'ZZZZZZZZZZZZZZZZZZZZ' })
  r.post({ ...render, token: 'wrong' + TOKEN })
  r.post({ ...render }, r.parent, 'https://evil.test')
  r.post({ ...render, v: 2 })
  r.post({ ...render, registryId: '../../x' })
  r.post({ ...render, registryId: 'nope-01' })
  r.post({ ...render, props: [1] })
  r.post(JSON.stringify(render))
  r.post(null)
  r.post(Object.create({ v: 1 }))
  assert.equal(r.drawn.length, 0)
  r.post(render)
  assert.equal(r.drawn.length, 1)
  assert.equal(r.sent.at(-1).m.type, 'RENDERED')
})
test('the sandbox runtime escapes every string prop and bounds numbers, lists and images', () => {
  const r = runtime()
  r.post({ v: 1, type: 'HELLO', token: TOKEN })
  const props = {
    tabs: ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', ...Array(40).fill('t')],
    active: 1e9,
    'bad key!': 'x',
    ...JSON.parse('{"__proto__": {"polluted": 1}}'),
  }
  r.post({ v: 1, token: TOKEN, type: 'RENDER', registryId: 'nav-tabs-01', props, state: 'hover<' })
  const html = r.drawn.at(-1)
  assert.doesNotMatch(html, /<img|<script|onerror=alert\(1\)>/)
  assert.match(html, /&#60;img/)
  assert.equal((html.match(/<button/g) || []).length, 24, 'lists are cut at 24')
  r.post({ v: 1, token: TOKEN, type: 'RENDER', registryId: 'layout-grid-01', props: { columns: 1e9, items: ['a'] }, state: 'default' })
  assert.match(r.drawn.at(-1), /repeat\(6, 1fr\)/)
  r.post({ v: 1, token: TOKEN, type: 'RENDER', registryId: 'commerce-product-01', props: { image: 'https://evil.test/x.png" onerror="alert(1)', name: 'x' }, state: 'default' })
  assert.doesNotMatch(r.drawn.at(-1), /evil\.test/)
  r.post({ v: 1, token: TOKEN, type: 'RENDER', registryId: 'commerce-product-01', props: { image: 'data:text/html;base64,AAAA' }, state: 'default' })
  assert.doesNotMatch(r.drawn.at(-1), /text\/html/)
  r.post({ v: 1, token: TOKEN, type: 'RENDER', registryId: 'display-badge-01', props: { text: '`${alert(1)}`', variant: '__proto__' }, state: 'default' })
  assert.doesNotMatch(r.drawn.at(-1), /undefined|`/)
  assert.match(r.drawn.at(-1), /&#96;/)
})
test('the sandbox runtime and host are locked down: CSP, sandbox flags and no wildcard targets', () => {
  const html = fs.readFileSync('public/sandbox/runtime.html', 'utf8')
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1]
  for (const d of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", "object-src 'none'", 'img-src data:'])
    assert.ok(csp.includes(d), d)
  assert.doesNotMatch(csp, /https?:|\*|unsafe-eval/)
  assert.doesNotMatch(html, /postMessage\([^)]*'\*'/)
  const host = fs.readFileSync('src/components/SandboxHost.jsx', 'utf8')
  assert.match(host, /sandbox="allow-scripts"/)
  const code = host.replace(/^\s*\/\/.*$/gm, '')
  assert.deepEqual([...code.matchAll(/sandbox="([^"]*)"/g)].map((m) => m[1]), ['allow-scripts'])
  assert.doesNotMatch(code, /allow-same-origin|allow-top-navigation|allow-popups|allow-forms/)
  assert.match(host, /ev\.source !== frame\.current\?\.contentWindow \|\| ev\.origin !== 'null'/)
  const toml = fs.readFileSync('netlify.toml', 'utf8')
  assert.match(toml, /for = "\/sandbox\/\*"[\s\S]*connect-src 'none'/)
})
test('the host accepts only well-formed frame messages with its own token', () => {
  const ok = { v: 1, token: 't', type: 'READY', components: 16 }
  assert.deepEqual(acceptMessage(ok, 't'), { type: 'READY' })
  for (const bad of [null, 'READY', [], { ...ok, token: 'x' }, { ...ok, v: 2 }, { ...ok, type: 'EVAL' }, { ...ok, components: 'a' }, Object.create(ok), { v: 1, token: 't', type: 'PROOF', reached: { a: 1 } }, { v: 1, token: 't', type: 'MOTION_DONE', id: 1.5 }])
    assert.equal(acceptMessage(bad, 't'), null)
  assert.deepEqual(acceptMessage({ v: 1, token: 't', type: 'PROOF', reached: { fetch: false, originIsOpaque: true } }, 't').reached, { fetch: false, originIsOpaque: true })
  assert.equal(isolated({ fetch: false, originIsOpaque: true }), true)
  assert.equal(isolated({ fetch: true, originIsOpaque: true }), false)
  assert.equal(isolated({ fetch: false, originIsOpaque: false }), false)
  assert.equal(isolated(null), false)
})
test('an empty intent has no components and compiles unchanged', () => {
  assert.deepEqual(emptyIntent().components, [])
  assert.equal(validIntent(emptyIntent()), true)
})
test('component specs carry the rules in effect, per component and per state', () => {
  let { c, intent } = world()
  intent = addRule(intent, { category: 'colors', key: 'brand.primary', value: '#111111', scope: { level: 'component', target: c.id } }, 1)[1]
  intent = addRule(intent, { category: 'colors', key: 'brand.primary', value: '#222222', scope: { level: 'state', target: stateId(c.id, 'hover') } }, 1)[1]
  const spec = JSON.parse(compile(base(items, intent), { mode: 'component' }).files['components/CMP-001.spec.json'])
  assert.deepEqual(spec.rules.map((r) => [r.code, r.value, r.level]), [['RUL-001', '#111111', 'component']])
  assert.deepEqual(spec.states.map((s) => [s.state, s.rules.map((r) => [r.code, r.value])]), [['hover', [['RUL-002', '#222222']]]])
})
