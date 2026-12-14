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
  // Revision: open, reopened and needs-adjustment only, from status; protections still travel.
  const rev = compile(p, { mode: 'revision' })
  assert.ok(!scope(rev).changes.includes('ANN-009'))
  assert.ok(scope(rev).changes.includes('ANN-008'))
  assert.deepEqual(scope(rev).preserve, ['ANN-002'])
  // M7 supplies revisions, so the preview notice is gone.
  assert.ok(!codes(rev.warnings).includes('W-REVISION-PREVIEW'))
  // Rules: design memory only.
  const rules = compile(p, { mode: 'rules' })
  assert.deepEqual(scope(rules), { screens: [], changes: [], preserve: [] })
  // Project-wide memory only: no screen, region or component rules.
  assert.deepEqual(rules.intent.designRules.rules.map((r) => r.code), ['RUL-001', 'RUL-002', 'RUL-003'])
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
const PINNED = '4443236ce08f83f322d248cfe0a7356e5c6f0e139b3d1e3eff7ec92d720b9c99'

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
  // Past the limit, every file carries the error and nothing else of the scope.
  const r = compile(p, { mode: 'project', maxFileBytes: 2000 })
  assert.ok(codes(r.errors).some((c) => c.startsWith('E-OUTPUT-TOO-LARGE')))
  assert.ok(r.intent.issues.some((i) => i.code === 'E-OUTPUT-TOO-LARGE'))
  assert.deepEqual([r.intent.changes, r.intent.targets], [[], []])
  for (const f of Object.values(r.files)) assert.ok(f.includes('E-OUTPUT-TOO-LARGE'))
  assert.equal(r.ready, false)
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

// Milestone 5 review, round 1.
const { setAcks, applyIntent, ruleChain, toWorld, canonicalIntent } = await import('../src/intent.ts')
const { readProject } = await import('../src/io.js')
const { createCode, exchange } = await import('../src/cloud.js')
const vfix = () => ({
  id: 'v',
  name: 'Variants',
  updated: 1,
  items: [frame('home', 0), frame('phone', 480, { w: 360 }), frame('detail', 900), image('art', 1350, 120), image('other', 1500, 120)],
  intent: {
    ...emptyIntent(),
    seq: { ...emptyIntent().seq, SCR: 3, ANN: 5, REF: 2, RUL: 6 },
    screens: {
      home: { code: 'SCR-001', route: '/home', breakpoint: 'desktop' },
      phone: { code: 'SCR-002', route: '/phone', breakpoint: 'mobile', variantOf: 'home' },
      detail: { code: 'SCR-003', route: '/detail' },
    },
    annotations: [
      ann('focus', 'ANN-001', 'home', [0.1, 0.1, 0.1, 0.1]),
      ann('protect', 'ANN-002', 'home', [0.3, 0.3, 0.2, 0.2], { action: 'Preserve' }),
      ann('away', 'ANN-003', 'detail', [0.2, 0.2, 0.2, 0.2]),
      ann('mobile', 'ANN-004', 'phone', [0.2, 0.1, 0.1, 0.1], { status: 'reopened' }),
      ann('go', 'ANN-005', 'detail', [0.5, 0.5, 0.1, 0.1], { action: 'Connect' }),
    ],
    references: [
      { id: 'r', code: 'REF-001', item: 'art', kind: 'image', title: 'Art' },
      { id: 'r2', code: 'REF-002', item: 'other', kind: 'image', title: 'Other' },
    ],
    links: [
      { id: 'l', ref: 'r', target: { kind: 'screen', id: 'home' }, adopt: ['colors', 'layout'], scope: 'variants' },
      { id: 'l2', ref: 'r2', target: { kind: 'screen', id: 'detail' }, adopt: ['layout'] },
    ],
    rules: {
      a: rule('a', 'RUL-001'),
      b: rule('b', 'RUL-002', { key: 'specific', scope: { level: 'screen', target: 'home' } }),
      c: rule('c', 'RUL-003', { key: 'specific', value: '12px', scope: { level: 'screen', target: 'home' } }),
      d: rule('d', 'RUL-004', { key: 'region', scope: { level: 'region', target: 'away' } }),
      e: rule('e', 'RUL-005', { key: 'internal', scope: { level: 'component', target: 'company-cmp-internal-77' } }),
      f: rule('f', 'RUL-006', { key: 'detail', scope: { level: 'screen', target: 'detail' } }),
    },
  },
})

test('review 1: inherited dependencies count, through variant scope, inherited rules and raw evidence', () => {
  const p = vfix()
  p.items = p.items.filter((o) => o.id !== 'art') // REF-001's image is gone
  for (const id of ['home', 'phone']) {
    const r = compile(p, { mode: 'screen', screens: [id] })
    assert.ok(codes(r.errors).some((c) => c.startsWith('E-BROKEN-REFERENCE:REF-001')), id)
    // The base screen's same-level rule conflict reaches its variant too.
    assert.ok(codes(r.warnings).includes('W-RULE-CONFLICT:RUL-002,RUL-003'), id)
    assert.equal(r.ready, false, id)
  }
  // A dangling link in a read-only file keeps its diagnostic.
  const q = vfix()
  q.intent.references = q.intent.references.filter((r) => r.id !== 'r')
  const r = compile(q, { mode: 'screen', screens: ['home'], acknowledged: ['W-READ-ONLY-INTENT:'] })
  assert.ok(codes(r.warnings).includes('W-READ-ONLY-INTENT'))
  assert.ok(codes(r.errors).includes('E-BROKEN-REFERENCE:SCR-001'))
  assert.equal(r.ready, false)
})

test('review 2: no code outside the computed scope appears in any file, in any mode', () => {
  const p = vfix()
  const view = canonicalIntent(p)
  const all = new Set([
    ...Object.values(view.screens).map((s) => s.code),
    ...view.annotations.map((a) => a.code),
    ...view.references.map((r) => r.code),
    ...Object.values(view.rules).map((r) => r.code),
  ])
  const byId = (id) => view.screens[id]?.code
  const note = (id) => view.annotations.find((a) => a.id === id)
  // The scope, from the spec, independently of the compiler.
  const scopeFor = (mode, opts) => {
    let S = []
    if (mode === 'quick') S = [...new Set(opts.selection.map((id) => note(id).screen))]
    else if (mode === 'screen') S = opts.screens
    else if (mode === 'responsive') S = ['home', 'phone']
    else if (mode === 'project' || mode === 'revision') S = ['home', 'phone', 'detail']
    const N =
      mode === 'quick'
        ? [...opts.selection, ...view.annotations.filter((a) => a.action === 'Preserve' && S.includes(a.screen)).map((a) => a.id)]
        : view.annotations.filter((a) => S.includes(a.screen)).map((a) => a.id)
    const tiers = new Set(mode === 'rules' ? ['project:'] : [])
    for (const id of S) for (const t of ruleChain(p, view, { kind: 'screen', id })) for (const k of t) tiers.add(k)
    for (const id of N) tiers.add('region:' + id)
    const reach = (l) =>
      l.target.kind === 'screen' ? S.includes(l.target.id) || (l.scope === 'variants' && S.some((s) => view.screens[s]?.variantOf === l.target.id)) : N.includes(l.target.id)
    const allowed = new Set([
      ...S.map(byId),
      // Screens the scope resolves through (a variant's base) are named by code.
      ...[...tiers].filter((k) => k.startsWith('screen:')).map((k) => byId(k.slice(7))),
      ...N.map((id) => note(id).code),
      ...view.links.filter(reach).map((l) => view.references.find((r) => r.id === l.ref).code),
      ...Object.values(view.rules)
        .filter((r) => tiers.has(r.scope.level + ':' + (r.scope.target || '')))
        .map((r) => r.code),
    ])
    return allowed
  }
  const cases = [
    ['quick', { selection: ['focus'] }],
    ['screen', { screens: ['home'] }],
    ['screen', { screens: ['phone'] }],
    ['screen', { screens: ['detail'] }],
    ['responsive', { screens: ['phone'] }],
    ['project', {}],
    ['revision', {}],
    ['rules', {}],
  ]
  for (const [mode, opts] of cases) {
    const r = compile(p, { mode, ...opts })
    const allowed = scopeFor(mode, opts)
    for (const c of all)
      if (!allowed.has(c))
        for (const [n, f] of Object.entries(r.files)) assert.ok(!new RegExp('\\b' + c + '\\b').test(f), mode + ' ' + JSON.stringify(opts) + ': ' + c + ' leaks into ' + n)
    for (const f of Object.values(r.files)) assert.doesNotMatch(f, /company-cmp-internal-77/)
  }
  // Quick and screen on the base never describe the phone variant.
  for (const mode of ['quick', 'screen']) {
    const r = compile(p, { mode, screens: ['home'], selection: ['focus'] })
    assert.deepEqual(r.intent.responsive, [])
    assert.doesNotMatch(r.files['intent.json'], /SCR-002/)
  }
  // An explicit project selection of screens that do not exist is no scope, not everything.
  const stale = compile(p, { mode: 'project', screens: ['stale-screen'] })
  assert.deepEqual(stale.intent.targets, [])
  assert.ok(codes(stale.errors).includes('E-NO-SCOPE'))
})

test('review 3: triggers use the hotspot geometry, rotation included; a boundary pin is not inside', () => {
  const at = { x: 25, y: 50 }
  const base = (home, hot, notes) => ({
    id: 't',
    name: 'T',
    updated: 1,
    items: [home, frame('detail', 900), { id: 'hot', type: 'rect', name: 'Hot', x: hot.x - 8, y: hot.y - 8, w: 16, h: 16, link: 'detail' }],
    intent: { ...emptyIntent(), screens: { home: { code: 'SCR-001' }, detail: { code: 'SCR-003' } }, annotations: notes },
  })
  // A pin far from the only hotspot is not satisfied by it.
  let r = compile(base(frame('home', 0), at, [ann('pin', 'ANN-001', 'home', [0.9, 0.9, 0, 0], { action: 'Connect' })]), { mode: 'screen', screens: ['home'] })
  assert.ok(codes(r.warnings).includes('W-UNDEFINED-TRIGGER:ANN-001'))
  assert.deepEqual(r.intent.changes[0].interaction.navigatesTo, [])
  // A pin on the hotspot is.
  r = compile(base(frame('home', 0), at, [ann('pin', 'ANN-001', 'home', [25 / 400, 50 / 800, 0, 0], { action: 'Connect' })]), { mode: 'screen', screens: ['home'] })
  assert.deepEqual(r.intent.changes[0].interaction.navigatesTo, ['SCR-003'])
  assert.match(r.files['acceptance-criteria.md'], /navigates to SCR-003/)
  // On a rotated screen, a hotspot drawn over the region satisfies it.
  const turned = frame('home', 0, { w: 400, h: 600, rotation: 90 })
  const seen = toWorld({ x: 25, y: 50 }, turned)
  r = compile(base(turned, seen, [ann('box', 'ANN-001', 'home', [0.04, 0.07, 0.1, 0.1], { action: 'Connect' })]), { mode: 'screen', screens: ['home'] })
  assert.ok(!codes(r.warnings).some((c) => c.startsWith('W-UNDEFINED-TRIGGER')))
  assert.deepEqual(r.intent.changes[0].interaction.navigatesTo, ['SCR-003'])
  // A pin exactly on a protected region's edge is not inside it.
  r = compile(base(frame('home', 0), at, [ann('edge', 'ANN-001', 'home', [0.1, 0.2, 0, 0]), ann('keep', 'ANN-002', 'home', [0.1, 0.1, 0.3, 0.3], { action: 'Preserve' })]), {
    mode: 'screen',
    screens: ['home'],
  })
  assert.ok(!codes(r.warnings).some((c) => c.startsWith('W-PROTECTED-OVERLAP')))
})

test('review 5: printable output does not depend on layer order', () => {
  const plainSketch = { id: 'x', name: 'Old', updated: 1, items: [frame('home', 0), frame('detail', 500)] }
  const a = compile(plainSketch, { mode: 'project' })
  const b = compile({ ...plainSketch, items: [...plainSketch.items].reverse() }, { mode: 'project' })
  assert.equal(sha(a), sha(b))
  assert.deepEqual(a.intent.targets.map((t) => [t.screenId, t.name]), [['SCR-001', 'Home'], ['SCR-002', 'Detail']])
  // Nested frames of equal size both holding an unlinked reference: one owner, whatever the order.
  const nested = {
    id: 'n',
    name: 'N',
    updated: 1,
    items: [frame('home', 0), frame('inner', 20, { w: 110, h: 160 }), frame('twin', 20, { w: 110, h: 160 }), image('loose', 40, 40, { w: 20, h: 20 })],
    intent: { ...emptyIntent(), screens: { home: { code: 'SCR-001' }, inner: { code: 'SCR-002' }, twin: { code: 'SCR-003' } }, references: [{ id: 'r', code: 'REF-001', item: 'loose', kind: 'image' }] },
  }
  for (const s of ['home', 'inner', 'twin']) {
    const x = compile(nested, { mode: 'screen', screens: [s] })
    const y = compile({ ...nested, items: [...nested.items].reverse() }, { mode: 'screen', screens: [s] })
    assert.equal(sha(x), sha(y), s)
  }
})

test('review 6: every distinct conflict is kept, and every code an issue names is traced', () => {
  const p = vfix()
  p.intent.links.push({ id: 'l3', ref: 'r2', target: { kind: 'screen', id: 'home' }, adopt: ['colors', 'layout'] })
  const r = compile(p, { mode: 'screen', screens: ['home'] })
  const conflicts = r.warnings.filter((w) => w.code === 'W-LINK-CONFLICT')
  assert.equal(conflicts.length, 2)
  assert.deepEqual(conflicts.map((w) => w.key).sort(), ['W-LINK-CONFLICT:REF-001,REF-002,SCR-001:colors.same', 'W-LINK-CONFLICT:REF-001,REF-002,SCR-001:layout.same'])
  // An unlinked reference named only by a warning is traced in the criteria.
  const q = { id: 'q', name: 'Q', updated: 1, items: [frame('home', 0), image('loose', 30, 50)], intent: { ...emptyIntent(), screens: { home: { code: 'SCR-001' } }, references: [{ id: 'r', code: 'REF-001', item: 'loose', kind: 'image' }] } }
  const u = compile(q, { mode: 'screen', screens: ['home'] })
  for (const f of Object.values(u.files)) assert.ok(f.includes('REF-001'))
  for (const i of [...r.errors, ...r.warnings]) for (const c of i.refs) assert.ok(r.files['acceptance-criteria.md'].includes(c), c)
})

test('review 7: a Worker that cannot even be constructed falls back to the main thread', async () => {
  const p = fixture()
  const want = compile(p, { mode: 'project' })
  globalThis.Worker = class {
    constructor() {
      throw new DOMException('Worker initialization disabled', 'SecurityError')
    }
  }
  try {
    const got = await compileAsync(p, { mode: 'project' }, { threshold: 0 })
    assert.equal(sha(got), sha(want))
    assert.equal(sha(await compileAsync(p, { mode: 'project' }, { threshold: 0 })), sha(want))
  } finally {
    delete globalThis.Worker
  }
})

test('review 8: limits in UTF-8 bytes, the error in intent.issues, and an invalid time reported, not thrown', () => {
  const p = vfix()
  p.intent.annotations[0].text = '界'.repeat(340)
  const out = compile(p, { mode: 'quick', selection: ['focus'] })
  const chars = Math.max(...Object.values(out.files).map((f) => f.length))
  const capped = compile(p, { mode: 'quick', selection: ['focus'], maxFileBytes: chars })
  assert.ok(codes(capped.errors).includes('E-OUTPUT-TOO-LARGE'))
  assert.ok(capped.intent.issues.some((i) => i.code === 'E-OUTPUT-TOO-LARGE'))
  assert.ok(JSON.parse(capped.files['intent.json']).issues.some((i) => i.code === 'E-OUTPUT-TOO-LARGE'))
  const roomy = compile(p, { mode: 'quick', selection: ['focus'], maxFileBytes: Math.max(...Object.values(out.files).map((f) => Buffer.byteLength(f))) })
  assert.ok(!codes(roomy.errors).includes('E-OUTPUT-TOO-LARGE'))
  for (const now of [NaN, Infinity, 9e15, 'soon']) {
    const r = compile(p, { mode: 'project', now })
    assert.ok(codes(r.warnings).includes('W-INVALID-TIMESTAMP'), String(now))
    assert.doesNotMatch(r.files['intent.json'], /generated/)
  }
  assert.match(compile(p, { mode: 'project', now: 0 }).files['intent.json'], /"generated": "1970-01-01T00:00:00.000Z"/)
})

test('review 9: bidi controls are made visible in Markdown and reported in JSON', () => {
  const p = vfix()
  p.intent.annotations[0].text = 'Total ‮no ⁦x⁩ here'
  const r = compile(p, { mode: 'quick', selection: ['focus'] })
  for (const f of ['instructions.md', 'acceptance-criteria.md']) {
    assert.doesNotMatch(r.files[f], /[‪-‮⁦-⁩]/)
    assert.match(r.files[f], /\(U\+202E\)/)
  }
  assert.ok(r.intent.issues.some((i) => i.code === 'W-BIDI-CONTROL' && i.refs.includes('ANN-001')))
  // JSON keeps the text as data, unchanged.
  assert.equal(r.intent.changes[0].instruction, p.intent.annotations[0].text)
})

test('review 9: acknowledgements persist in intent, through the guard, file and cloud', async () => {
  const p = vfix()
  const opened = await readProject(new Blob([JSON.stringify(p)]))
  const first = compile(opened, { mode: 'screen', screens: ['home'] })
  const keys = first.warnings.map((w) => w.key)
  assert.ok(keys.length > 0)
  const applied = applyIntent(opened, setAcks(opened.intent, [...keys, 'not a key']))
  assert.equal(applied.ok, true)
  assert.deepEqual(applied.intent.acks, [...keys].sort())
  const saved = { ...opened, intent: applied.intent }
  const fromFile = await readProject(new Blob([JSON.stringify(saved)]))
  assert.deepEqual(fromFile.intent.acks, applied.intent.acks)
  let sealed
  globalThis.fetch = async (_, { method, body }) =>
    method === 'PUT' ? ((sealed = body), new Response(null, { status: 204, headers: { 'X-Revision': '1' } })) : new Response(sealed, { headers: { 'X-Revision': '1' } })
  const code = createCode()
  await exchange({ code }, 'PUT', [saved])
  const fromCloud = (await exchange({ code }, 'GET')).projects[0]
  assert.deepEqual(fromCloud.intent.acks, applied.intent.acks)
  const again = compile(fromCloud, { mode: 'screen', screens: ['home'] })
  assert.ok(again.warnings.every((w) => w.acknowledged))
  // Clearing them removes the field.
  assert.equal(setAcks(applied.intent, []).acks, undefined)
})
