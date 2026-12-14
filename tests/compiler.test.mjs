import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { compile, md, mdLine, overlaps, modes, reservedModes } from '../src/compiler.ts'
import { compileAsync, compileSize } from '../src/compileClient.js'
import { focusSet } from '../src/references.ts'
import { emptyIntent, regionIn, ensureScreens, normalizeIntent } from '../src/intent.ts'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const frame = (id, x, extra = {}) => ({ id, type: 'frame', name: id[0].toUpperCase() + id.slice(1), x, y: 0, w: 400, h: 800, fill: '#fff', ...extra })
const image = (id, x, y, extra = {}) => ({ id, type: 'image', name: id, src: png, x, y, w: 100, h: 80, ...extra })
const ann = (id, code, screen, region, extra = {}) => ({ id, code, screen, region, action: 'Change', text: 'Note ' + code, strict: false, ...extra })
const rule = (id, code, extra = {}) => ({
  id,
  code,
  scope: { level: 'project', target: '' },
  category: 'spacing',
  key: 'gap',
  value: '8px',
  status: 'approved',
  version: 1,
  created: 1,
  updated: 1,
  ...extra,
})
// One sketch that trips every validation rule, plus a clean screen.
function fixture() {
  return {
    id: 'compile',
    name: 'Shop',
    updated: 1,
    items: [
      frame('home', 0),
      frame('tab', 500, { w: 768, h: 1024 }),
      frame('detail', 1400),
      frame('turned', 2000, { rotation: 90 }),
      image('img1', 3000, 0),
      image('img2', 50, 600), // on Home, unlinked
      image('img6', 3200, 0),
      image('img7', 3600, 0),
      { id: 'site', type: 'frame', name: 'Site shot', x: 3800, y: 0, w: 300, h: 200 },
      { id: 'hot', type: 'rect', name: 'Row', x: 1450, y: 100, w: 200, h: 60, link: 'home' },
      image('broken', 3400, 0, { src: 'data:image/png;base64,AAAA' }),
    ],
    intent: {
      ...emptyIntent(),
      seq: { ...emptyIntent().seq, SCR: 4, ANN: 9, REF: 7, RUL: 9 },
      screens: {
        home: { code: 'SCR-001', route: '/home', breakpoint: 'mobile' },
        tab: { code: 'SCR-002', variantOf: 'home', breakpoint: 'tablet', alignment: { previous: 0.5, next: 0.75 } },
        detail: { code: 'SCR-003', route: '/detail' },
        turned: { code: 'SCR-004' },
      },
      annotations: [
        ann('a1', 'ANN-001', 'home', [0.1, 0.1, 0.4, 0.2], { strict: true, text: 'Make the title bigger', affects: ['typography'] }),
        ann('a2', 'ANN-002', 'home', [0.3, 0.2, 0.4, 0.3], { action: 'Preserve', text: 'Keep the navigation', protects: ['layout', 'logic'], protectedProperties: ['order'] }),
        ann('a3', 'ANN-003', 'home', [0.8, 0.8, 0, 0], { action: 'Question', text: 'Collapse on tablet?' }),
        ann('a4', 'ANN-004', 'home', [0.6, 0.6, 0.1, 0.1], { action: 'Connect', text: 'Opens detail' }),
        ann('a5', 'ANN-005', 'gone', [0.1, 0.1, 0.1, 0.1], { text: 'On a deleted screen' }),
        ann('a6', 'ANN-006', 'detail', [0.1, 0.1, 0.6, 0.1], { action: 'Connect', text: 'Back to home' }),
        ann('a7', 'ANN-007', 'detail', [0.5, 0.5, 0.2, 0.2], { action: 'Explain', text: 'Live data' }),
        ann('a8', 'ANN-008', 'tab', [0.1, 0.1, 0.2, 0.2], { strict: true, text: 'Two columns', status: 'reopened' }),
        ann('a9', 'ANN-009', 'detail', [0.1, 0.4, 0.2, 0.2], { text: 'Approved already', status: 'approved' }),
      ],
      references: [
        { id: 'r1', code: 'REF-001', item: 'img1', kind: 'image', title: 'Stripe' },
        { id: 'r2', code: 'REF-002', item: 'img2', kind: 'image', title: 'Loose' },
        { id: 'r3', code: 'REF-003', item: 'gone-layer', kind: 'image', title: 'Lost' },
        { id: 'r4', code: 'REF-004', item: 'site', kind: 'website', title: 'Site', sourceRemoved: true },
        { id: 'r5', code: 'REF-005', item: 'img6', kind: 'component', title: 'Card' },
        { id: 'r6', code: 'REF-006', item: 'img7', kind: 'image', title: 'Second' },
        { id: 'r7', code: 'REF-007', item: 'broken', kind: 'image', title: 'Unreadable' },
      ],
      links: [
        { id: 'l1', ref: 'r1', target: { kind: 'annotation', id: 'a1' }, adopt: ['spacing', 'motion'] },
        { id: 'l2', ref: 'r1', target: { kind: 'screen', id: 'home' }, adopt: ['colors'], scope: 'variants' },
        { id: 'l3', ref: 'r6', target: { kind: 'screen', id: 'home' }, adopt: ['colors'] },
        { id: 'l4', ref: 'r3', target: { kind: 'screen', id: 'home' }, adopt: [] },
        { id: 'l5', ref: 'r4', target: { kind: 'screen', id: 'detail' }, adopt: ['layout'] },
        { id: 'l6', ref: 'r5', target: { kind: 'component', id: 'ProjectCard' }, adopt: ['layout'] },
        { id: 'l7', ref: 'r7', target: { kind: 'screen', id: 'detail' }, adopt: [] },
      ],
      rules: {
        u1: rule('u1', 'RUL-001'),
        u2: rule('u2', 'RUL-002', { category: 'colors', key: 'brand', value: '#111111' }),
        u3: rule('u3', 'RUL-003', { category: 'colors', key: 'brand', value: '#222222' }),
        u4: rule('u4', 'RUL-004', { key: 'pad', value: '4px', status: 'proposed' }),
        u5: rule('u5', 'RUL-005', { key: 'tight', value: '', valueRemoved: true }),
        u6: rule('u6', 'RUL-006', { category: 'negative', key: '', value: 'No heavy drop shadows' }),
        u7: rule('u7', 'RUL-007', { scope: { level: 'screen', target: 'detail' }, key: 'gap', value: '16px' }),
        // Two region rules on ANN-001: the explicit override wins over the lower code.
        u8: rule('u8', 'RUL-008', { scope: { level: 'region', target: 'a1' }, key: 'gap', value: '12px' }),
        u9: rule('u9', 'RUL-009', { scope: { level: 'region', target: 'a1' }, key: 'gap', value: '14px', overrides: true }),
      },
    },
  }
}
const codes = (list) => list.map((i) => i.code + (i.refs.length ? ':' + i.refs.join(',') : ''))
const sha = (r) => createHash('sha256').update(r.files['intent.json'] + r.files['instructions.md'] + r.files['acceptance-criteria.md']).digest('hex')

test('every validation rule fires, with stable codes and no internal IDs in the text', () => {
  const r = compile(fixture(), { mode: 'project' })
  assert.deepEqual(codes(r.errors), [
    'E-BROKEN-REFERENCE:REF-003,SCR-001',
    'E-BROKEN-REFERENCE:REF-004',
    'E-BROKEN-REFERENCE:REF-007',
    'E-MISSING-DEPENDENCY:REF-005',
    'E-MISSING-TARGET:ANN-005',
  ])
  assert.deepEqual(codes(r.warnings), [
    'W-LINK-CONFLICT:REF-001,REF-006,SCR-001',
    'W-OPEN-QUESTION:ANN-003',
    'W-OUTDATED-SCREENSHOT:SCR-002',
    'W-PROTECTED-OVERLAP:ANN-001,ANN-002',
    'W-RULE-CONFLICT:RUL-002,RUL-003',
    'W-RULE-PROPOSED:RUL-004',
    'W-RULE-VALUE-REMOVED:RUL-005',
    'W-UNDEFINED-TRIGGER:ANN-004',
    'W-UNLINKED-REFERENCE:REF-002',
  ])
  // ANN-006 has a prototype link inside its region, so it is not reported.
  assert.deepEqual(r.intent.changes.find((c) => c.code === 'ANN-006').interaction, { navigatesTo: ['SCR-001'] })
  const internal = /\b(a\d|r\d|u\d|l\d|img\d|home|detail|turned|gone-layer)\b/
  for (const i of [...r.errors, ...r.warnings]) assert.doesNotMatch(i.message, internal, i.message)
  for (const f of Object.values(r.files)) assert.doesNotMatch(f.replace(/"(id|item)": "[^"]*"/g, ''), /"(a\d|r\d|u\d|l\d)"/)
  assert.equal(r.ready, false)
})

test('acknowledging every warning makes a result without errors ready', () => {
  const p = fixture()
  // Drop everything that causes an error.
  p.intent.annotations = p.intent.annotations.filter((a) => a.id !== 'a5')
  p.intent.links = p.intent.links.filter((l) => !['l4', 'l5', 'l6', 'l7'].includes(l.id))
  let r = compile(p, { mode: 'project' })
  assert.deepEqual(r.errors, [])
  assert.equal(r.ready, false)
  r = compile(p, { mode: 'project', acknowledged: r.warnings.map((w) => w.key) })
  assert.equal(r.ready, true)
  assert.ok(r.warnings.every((w) => w.acknowledged))
  assert.ok(r.files['instructions.md'].includes('(acknowledged)'))
})

test('every mode scopes as the spec says', () => {
  const p = fixture()
  const scope = (r) => ({
    screens: r.intent.targets.map((t) => t.screenId),
    changes: r.intent.changes.map((c) => c.code),
    preserve: r.intent.preserve.map((c) => c.code),
  })
  // Quick: just the selection, with the protections on its screen.
  assert.deepEqual(scope(compile(p, { mode: 'quick', selection: ['a1'] })), { screens: ['SCR-001'], changes: ['ANN-001'], preserve: ['ANN-002'] })
  assert.deepEqual(codes(compile(p, { mode: 'quick' }).errors), ['E-NO-SCOPE'])
  // Screen: one screen, all its annotations.
  assert.deepEqual(scope(compile(p, { mode: 'screen', screens: ['home'] })), {
    screens: ['SCR-001'],
    changes: ['ANN-001', 'ANN-003', 'ANN-004'],
    preserve: ['ANN-002'],
  })
  // Responsive: the variant group, from any member.
  const resp = compile(p, { mode: 'responsive', screens: ['tab'] })
  assert.deepEqual(scope(resp).screens, ['SCR-001', 'SCR-002'])
  assert.deepEqual(resp.intent.responsive, [
    {
      base: 'SCR-001',
      screens: [
        { screenId: 'SCR-001', breakpoint: 'mobile', viewport: '400×800 px', platform: 'other' },
        { screenId: 'SCR-002', breakpoint: 'tablet', viewport: '768×1024 px', platform: 'other' },
      ],
    },
  ])
  // Project: every screen, and the orphan.
  assert.deepEqual(scope(compile(p, { mode: 'project' })).screens, ['SCR-001', 'SCR-002', 'SCR-003', 'SCR-004'])
  assert.ok(scope(compile(p, { mode: 'project' })).changes.includes('ANN-005'))
  // Revision: open and reopened only, from status; protections still travel.
  const rev = compile(p, { mode: 'revision' })
  assert.ok(!scope(rev).changes.includes('ANN-009'))
  assert.ok(scope(rev).changes.includes('ANN-008'))
  assert.deepEqual(scope(rev).preserve, ['ANN-002'])
  assert.ok(codes(rev.warnings).includes('W-REVISION-PREVIEW'))
  // Rules: design memory only.
  const rules = compile(p, { mode: 'rules' })
  assert.deepEqual(scope(rules), { screens: [], changes: [], preserve: [] })
  assert.deepEqual(rules.intent.designRules.rules.map((r) => r.code), ['RUL-001', 'RUL-002', 'RUL-003', 'RUL-007', 'RUL-008', 'RUL-009'])
  assert.deepEqual(rules.intent.designRules.avoid.map((r) => r.code), ['RUL-006'])
  // Reserved modes: one clear error, never a throw.
  for (const m of ['component', 'motion']) {
    const r = compile(p, { mode: m })
    assert.deepEqual(codes(r.errors), ['E-MODE-UNAVAILABLE'])
    assert.match(r.errors[0].message, /Milestone 9/)
    assert.equal(r.ready, false)
  }
  assert.deepEqual(Object.keys(reservedModes).sort(), ['component', 'motion'])
  for (const m of modes) assert.doesNotThrow(() => compile(p, { mode: m }), m)
})

test('screen scope is the focus set: annotations, references and effective rules', () => {
  const p = fixture()
  const r = compile(p, { mode: 'screen', screens: ['home'] })
  const view = ensureScreens(p)
  const f = focusSet({ ...p, intent: view }, 'home')
  const code = (id, kind) => (kind === 'annotation' ? view.annotations : view.references).find((x) => x.id === id)?.code
  assert.deepEqual(
    [...r.intent.changes.map((c) => c.code), ...r.intent.preserve.map((c) => c.code)].sort(),
    [...f.annotations].map((id) => code(id, 'annotation')).sort(),
  )
  // Live references only: the focus set also keeps the orphaned REF-003, which compile reports as an error instead.
  assert.deepEqual(
    r.intent.references.map((x) => x.code),
    [...f.references].map((id) => code(id, 'reference')).filter((c) => c !== 'REF-003').sort(),
  )
  const ruleCodes = [...f.rules].map((id) => view.rules[id].code).sort()
  assert.deepEqual([...r.intent.designRules.rules, ...r.intent.designRules.avoid].map((x) => x.code).sort(), ruleCodes)
  assert.deepEqual(r.intent.designRules.rules.find((x) => x.code === 'RUL-009').appliesTo, ['ANN-001'])
  assert.equal(r.intent.designRules.rules.find((x) => x.code === 'RUL-008'), undefined)
  // Inherited plus local override: SCR-003 gets its own gap.
  const d = compile(p, { mode: 'screen', screens: ['detail'] })
  assert.deepEqual(d.intent.designRules.rules.find((x) => x.key === 'gap'), {
    code: 'RUL-007',
    category: 'spacing',
    key: 'gap',
    value: '16px',
    level: 'screen',
    target: 'SCR-003',
    appliesTo: ['SCR-003'],
  })
})

test('byte-identical output: a pinned hash, and the same bytes for shuffled input', () => {
  const r = compile(fixture(), { mode: 'project' })
  assert.equal(sha(r), sha(compile(fixture(), { mode: 'project' })))
  assert.equal(sha(r), PINNED)
  // Reorder every collection whose order carries no meaning.
  const shuffled = fixture()
  const i = shuffled.intent
  i.annotations.reverse()
  i.references.reverse()
  i.links.reverse()
  i.rules = Object.fromEntries(Object.entries(i.rules).reverse())
  i.screens = Object.fromEntries(Object.entries(i.screens).reverse())
  for (const m of modes) {
    const opts = { mode: m, selection: ['a1', 'a4'], screens: ['home'] }
    assert.equal(sha(compile(shuffled, opts)), sha(compile(fixture(), opts)), m)
  }
  // A timestamp only when asked for.
  assert.doesNotMatch(r.files['intent.json'], /generated/)
  const at = compile(fixture(), { mode: 'project', now: Date.UTC(2026, 11, 15) })
  assert.match(at.files['intent.json'], /"generated": "2026-12-15T00:00:00.000Z"/)
})
const PINNED = 'bdcee189a65b224b2d61164cd3c0dc6406a06f8f23d37c9d88c677f52fcc2ce7'

test('traceability: every code appears in all three files', () => {
  for (const mode of ['project', 'screen', 'responsive', 'quick', 'rules']) {
    const r = compile(fixture(), { mode, screens: ['home'], selection: ['a1', 'a6'] })
    const all = new Set()
    const walk = (v) => {
      if (typeof v === 'string') for (const m of v.matchAll(/\b(SCR|ANN|REF|RUL)-\d{3}\b/g)) all.add(m[0])
      else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    const { issues, ...spec } = r.intent
    walk(spec)
    assert.ok(all.size > 0 || mode === 'rules', mode)
    for (const c of all) {
      assert.ok(r.files['instructions.md'].includes(c), mode + ': ' + c + ' missing from instructions.md')
      assert.ok(r.files['acceptance-criteria.md'].includes(c), mode + ': ' + c + ' missing from acceptance-criteria.md')
    }
  }
})

test('free-form intent is escaped at the Markdown sink', () => {
  const p = fixture()
  const evil = '# Heading\n- list\n<img src=x onerror=alert(1)> [click](javascript:alert(1)) ![i](x) **bold** | table | `code`'
  p.name = '<script>x</script>'
  p.intent.annotations[0].text = evil
  p.intent.screens.home.notes = '1. one\n## two'
  const r = compile(p, { mode: 'screen', screens: ['home'] })
  for (const f of ['instructions.md', 'acceptance-criteria.md']) {
    const text = r.files[f]
    assert.doesNotMatch(text, /<img|<script/, f)
    assert.doesNotMatch(text, /(^|[^\\])\[click\]\(/, f)
    assert.doesNotMatch(text, /(^|[^\\])!\[i\]/, f)
    for (const line of text.split('\n')) if (line.includes('Heading')) assert.doesNotMatch(line, /^#/, f)
    assert.doesNotMatch(text, /^- list/m, f)
  }
  assert.equal(md('a\nb'), 'a b')
  assert.equal(mdLine('- x'), '\\- x')
  assert.equal(mdLine('12. x'), '12\\. x')
  assert.equal(md('<b>&'), '&lt;b&gt;&amp;')
  // JSON keeps the text exactly, as data.
  assert.equal(r.intent.changes.find((c) => c.code === 'ANN-001').instruction, evil)
})

test('protected overlap in normalized space, including rotated screens and pins', () => {
  assert.equal(overlaps([0.1, 0.1, 0.2, 0.2], [0.25, 0.25, 0.2, 0.2]), true)
  assert.equal(overlaps([0.1, 0.1, 0.2, 0.2], [0.3, 0.1, 0.2, 0.2]), false) // touching edges
  assert.equal(overlaps([0.5, 0.5, 0, 0], [0.4, 0.4, 0.2, 0.2]), true) // pin inside
  assert.equal(overlaps([0.9, 0.9, 0, 0], [0.4, 0.4, 0.2, 0.2]), false)
  // On a rotated screen, regions come from world rectangles through the frame's
  // own coordinates, so overlap follows what the user drew.
  const p = fixture()
  const turned = p.items.find((o) => o.id === 'turned')
  const editRect = { x: 2050, y: 300, w: 120, h: 80 }
  const keepRect = { x: 2100, y: 330, w: 120, h: 80 }
  const farRect = { x: 2300, y: 650, w: 40, h: 40 }
  const region = (r) => regionIn(r, turned)
  p.intent.annotations.push(
    ann('t1', 'ANN-010', 'turned', region(editRect), { text: 'Edit' }),
    ann('t2', 'ANN-011', 'turned', region(keepRect), { action: 'Preserve', text: 'Keep' }),
    ann('t3', 'ANN-012', 'turned', region(farRect), { text: 'Far' }),
  )
  p.intent.seq.ANN = 12
  const r = compile(p, { mode: 'screen', screens: ['turned'] })
  assert.deepEqual(codes(r.warnings).filter((c) => c.startsWith('W-PROTECTED')), ['W-PROTECTED-OVERLAP:ANN-010,ANN-011'])
})

test('opaque, legacy and pre-intent projects compile what is readable and never throw', () => {
  const base = fixture()
  const future = { ...base, intent: { schemaVersion: 9, annotations: [{ code: 'ANN-001' }] } }
  const r = compile(future, { mode: 'project' })
  assert.deepEqual(codes(r.warnings).filter((c) => c.startsWith('W-READ-ONLY')), ['W-READ-ONLY-INTENT'])
  // References are unreadable there, so the reference frame counts as a screen too.
  assert.deepEqual(r.intent.targets.length, 5)
  const cyclic = { ...base, intent: { schemaVersion: 4, screens: { home: { variantOf: 'tab' }, tab: { variantOf: 'home' } } } }
  assert.ok(codes(compile(cyclic, { mode: 'project' }).warnings).includes('W-READ-ONLY-INTENT'))
  const plain = { id: 'x', name: 'Old', updated: 1, items: [frame('home', 0)] }
  const p = compile(plain, { mode: 'project' })
  assert.deepEqual(p.intent.targets.map((t) => t.screenId), ['SCR-001'])
  assert.deepEqual(p.errors, [])
  const legacy = { ...base, intent: { schemaVersion: 1, screens: { home: { code: 'SCR-001' } } } }
  assert.doesNotThrow(() => compile(legacy, { mode: 'project' }))
  assert.doesNotThrow(() => compile({ items: [] }, { mode: 'nonsense' }))
})

test('compile never mutates the project', () => {
  const freeze = (v) => {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      Object.freeze(v)
      Object.values(v).forEach(freeze)
    }
    return v
  }
  const p = freeze(fixture())
  const before = JSON.stringify(p)
  for (const m of modes) compile(p, { mode: m, screens: ['home'], selection: ['a1'] })
  assert.equal(JSON.stringify(p), before)
})

test('output size is bounded, and a large project compiles in under a second', async () => {
  const p = fixture()
  const r = compile(p, { mode: 'project', maxFileBytes: 2000 })
  assert.ok(codes(r.errors).some((c) => c.startsWith('E-OUTPUT-TOO-LARGE')))
  assert.ok(Object.values(r.files).every((f) => f.length <= 2000))
  // 5,000 rules and 2,000 annotations on 50 screens.
  const frames = Array.from({ length: 50 }, (_, n) => frame('s' + n, n * 500))
  const intent = {
    ...emptyIntent(),
    annotations: Array.from({ length: 2000 }, (_, n) =>
      ann('n' + n, 'ANN-' + String(n + 1).padStart(3, '0'), 's' + (n % 50), [(n % 7) / 10, (n % 5) / 10, 0.1, 0.1], {
        action: n % 10 === 0 ? 'Preserve' : 'Change',
        strict: n % 3 === 0,
      }),
    ),
    rules: Object.fromEntries(
      Array.from({ length: 5000 }, (_, n) => [
        'u' + n,
        rule('u' + n, 'RUL-' + String(n + 1).padStart(3, '0'), {
          key: 'gap.' + n,
          scope: n < 2000 ? { level: 'region', target: 'n' + n } : n < 4000 ? { level: 'screen', target: 's' + (n % 50) } : { level: 'project', target: '' },
        }),
      ]),
    ),
  }
  const big = { id: 'big', name: 'Big', updated: 1, items: frames, intent: normalizeIntent(intent, frames) }
  assert.ok(compileSize(big) > 3000)
  const t = performance.now()
  const out = compile(big, { mode: 'project' })
  const ms = performance.now() - t
  assert.ok(ms < 1000, 'took ' + Math.round(ms) + ' ms')
  assert.equal(out.intent.changes.length + out.intent.preserve.length, 2000)
  assert.ok(out.files['intent.json'].length < 8_000_000)
  // Without Worker (Node), the client compiles synchronously with the same result.
  assert.equal(sha(await compileAsync(big, { mode: 'project' })), sha(out))
})
