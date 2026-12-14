// M12: deterministic analyzers, suggestions and guest reviews. Pure logic, no browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseColor, ratio } from '../src/analyze/color.js'
import { extractPalette } from '../src/analyze/palette.js'
import { checkContrast, ruleContrast, layerContrast } from '../src/analyze/contrast.js'
import { computeDHash, hammingDistance, findDuplicates } from '../src/analyze/duplicates.js'
import { paletteDrift } from '../src/analyze/drift.js'
import { radiusCandidates, spacingCandidates } from '../src/analyze/spacing.js'
import { analyze } from '../src/analyze/index.js'
import {
  addAnnotation,
  addRule,
  addGroup,
  applyIntent,
  emptyIntent,
  ensureScreens,
  isOpaqueIntent,
  normalizeIntent,
  preserves,
  validIntent,
  setAnnotation,
  removeAnnotation,
} from '../src/intent.ts'
import { addReview, decisionOf, onlyReviewsGrew, reviewHistory, threadOf } from '../src/reviews.ts'

const image = (w, h, f) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = f(x, y)
      data.set([r, g, b, a], (y * w + x) * 4)
    }
  return { data, width: w, height: h }
}
const flat = (rgb, w = 32, h = 48) => image(w, h, () => rgb)
const split = (a, b, w = 32, h = 48) => image(w, h, (x) => (x < w / 2 ? a : b))
// The same picture at any size: stripes are laid out in fractions of the image.
const stripes = (w = 64, h = 64) => image(w, h, (x, y) => (Math.floor((x * 8) / w) + Math.floor((y * 4) / h)) % 2 ? [20, 20, 30] : [240, 240, 250])
const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !ArrayBuffer.isView(o) && !Object.isFrozen(o)) {
    Object.freeze(o)
    Object.values(o).forEach(deepFreeze)
  }
  return o
}

test('colours parse strictly and translucent or hostile values are not colours', () => {
  assert.deepEqual(parseColor('#fff'), [255, 255, 255])
  assert.deepEqual(parseColor('#8C42FA'), [140, 66, 250])
  assert.deepEqual(parseColor('rgb(1, 2, 3)'), [1, 2, 3])
  assert.deepEqual(parseColor('#112233ff'), [17, 34, 51])
  for (const bad of ['#11223380', 'rgba(1,2,3,.5)', 'rgb(300,0,0)', 'red', '#12', '', null, undefined, 4, {}, 'url(#x)'])
    assert.equal(parseColor(bad), null, String(bad))
  assert.equal(Math.round(ratio([0, 0, 0], [255, 255, 255])), 21)
})

test('palette extraction is deterministic, finds the real colours and tolerates hostile images', () => {
  const img = split([200, 30, 40], [20, 40, 220])
  const a = extractPalette(img, 4),
    b = extractPalette(img, 4)
  assert.deepEqual(a, b)
  assert.deepEqual(a.map((c) => c.hex).sort(), ['#1428dc', '#c81e28'].sort())
  assert.ok(Math.abs(a.reduce((n, c) => n + c.share, 0) - 1) < 1e-9)
  assert.deepEqual(extractPalette(image(4, 4, () => [1, 2, 3, 0])), [], 'transparent pixels are skipped')
  for (const bad of [null, undefined, {}, { data: [], width: 0, height: 0 }, { data: new Uint8ClampedArray(3), width: 9, height: 9 }, { data: 'x', width: 1, height: 1 }])
    assert.deepEqual(extractPalette(bad), [])
  assert.deepEqual(extractPalette(flat([5, 5, 5]), 0), [])
})

test('WCAG AA ratios: the 4.5 boundary and the pair heuristic by scope', () => {
  assert.equal(checkContrast('#777777', '#ffffff').AA, false)
  assert.equal(checkContrast('#767676', '#ffffff').AA, true)
  assert.equal(checkContrast('#777', '#fff').AALarge, true)
  assert.equal(checkContrast('nope', '#fff'), null)
  const rule = (code, key, value, level = 'project', target = '') => ({ code, key, value, category: 'colors', status: 'approved', scope: { level, target } })
  const rules = {
    a: rule('RUL-001', 'text.primary', '#999999'),
    b: rule('RUL-002', 'background.page', '#ffffff'),
    c: rule('RUL-003', 'text.strong', '#000000'),
    d: rule('RUL-004', 'background.card', '#ffffff', 'screen', 's1'),
    e: { ...rule('RUL-005', 'text.note', '#abcdef'), category: 'typography' },
  }
  const out = ruleContrast(rules)
  assert.deepEqual(out.map((o) => [o.text.code, o.surface.code]), [['RUL-001', 'RUL-002']])
  assert.deepEqual(ruleContrast(null), [])
  assert.deepEqual(ruleContrast({ x: null, y: 5 }), [])
})

test('text layers are checked against the shape under them, the frame, or skipped over images', () => {
  const frame = { id: 'f', type: 'frame', x: 0, y: 0, w: 300, h: 300 }
  const text = (id, fill, extra = {}) => ({ id, type: 'text', x: 10, y: 10, w: 100, h: 20, text: 'Hello', fill, fontSize: 16, ...extra })
  const owner = () => frame
  assert.equal(layerContrast([frame, text('t', '#aaaaaa')], owner).length, 1, 'grey on the default white frame')
  assert.equal(layerContrast([frame, text('t', '#111111')], owner).length, 0)
  const dark = { id: 'r', type: 'rect', x: 0, y: 0, w: 200, h: 100, fill: '#101010' }
  assert.equal(layerContrast([frame, dark, text('t', '#111111')], owner).length, 1, 'dark on dark')
  assert.equal(layerContrast([frame, dark, text('t', '#ffffff')], owner).length, 0)
  assert.equal(layerContrast([frame, { id: 'i', type: 'image', x: 0, y: 0, w: 300, h: 300 }, text('t', '#aaaaaa')], owner).length, 0, 'unknown background')
  assert.equal(layerContrast([frame, text('t', '#888888', { fontSize: 32 })], owner).length, 0, 'large text needs 3:1')
  assert.equal(layerContrast([frame, text('t', '#aaaaaa', { hidden: true }), text('u', 'rgba(0,0,0,.2)')], owner).length, 0, 'hidden and translucent are skipped')
  assert.equal(layerContrast([text('t', '#aaaaaa')]).length, 1, 'no frame at all reads as white')
})

test('dHash: stable, tolerant of rescaling, and apart for different pictures', () => {
  const a = stripes(64, 64),
    big = stripes(128, 128)
  assert.equal(computeDHash(a), computeDHash(a))
  assert.equal(computeDHash(a).length, 16)
  assert.ok(hammingDistance(computeDHash(a), computeDHash(big)) <= 4)
  const other = image(64, 64, (x, y) => ((x * y) % 7 < 3 ? [10, 200, 10] : [240, 30, 30]))
  assert.ok(hammingDistance(computeDHash(a), computeDHash(other)) > 8)
  assert.equal(hammingDistance('ab', 'abc'), Infinity)
  assert.equal(hammingDistance('zz', 'ab'), Infinity)
  assert.equal(hammingDistance('', ''), Infinity)
  assert.equal(computeDHash(null), '')
})

test('duplicates: same picture found once; blank screens of different colours are not duplicates', () => {
  const pairs = findDuplicates([
    { id: 'a', image: stripes(64, 64) },
    { id: 'b', image: stripes(96, 96) },
    { id: 'c', image: flat([255, 255, 255]) },
    { id: 'd', image: flat([20, 20, 20]) },
    { id: 'e', image: flat([255, 255, 255], 16, 16) },
    { id: 'x', image: null },
  ])
  assert.deepEqual(pairs.map((p) => [p.a, p.b]), [['a', 'b'], ['c', 'e']])
})

test('drift: only approved colours count, greys are exempt, strays are reported by share', () => {
  const rules = {
    a: { category: 'colors', status: 'approved', value: '#8c42fa', key: 'brand.primary' },
    p: { category: 'colors', status: 'proposed', value: '#00ff00', key: 'brand.maybe' },
  }
  const on = split([140, 66, 250], [255, 255, 255]),
    off = split([230, 120, 20], [140, 66, 250]),
    grey = split([30, 30, 30], [250, 250, 250])
  const out = paletteDrift([{ id: 'on', image: on }, { id: 'off', image: off }, { id: 'grey', image: grey }], rules)
  assert.deepEqual(out.map((d) => d.id), ['off'])
  assert.ok(out[0].share > 0.4 && out[0].strays[0].hex === '#e67814')
  assert.deepEqual(paletteDrift([{ id: 'off', image: off }], {}), [], 'no approved palette, no drift')
  assert.deepEqual(paletteDrift([{ id: 'off', image: off }], { p: rules.p }), [], 'proposed rules are not a promise')
})

test('spacing and radius come from recurring layout, and a lone value is not a pattern', () => {
  const f = { id: 'f', type: 'frame', x: 0, y: 0, w: 400, h: 600 }
  const box = (i) => ({ id: 'b' + i, type: 'rect', x: 20, y: 20 + i * 70, w: 300, h: 50, radius: i < 3 ? 12 : 4 })
  const items = [f, ...[0, 1, 2, 3].map(box)]
  assert.deepEqual(radiusCandidates(items), [[12, 3]])
  assert.deepEqual(radiusCandidates(items, 4), [])
  assert.deepEqual(spacingCandidates(items, () => f), [[20, 3]])
  assert.deepEqual(spacingCandidates(items, () => null), [])
  assert.deepEqual(spacingCandidates([{ id: 'n', type: 'rect', x: NaN, y: 'a', w: 1, h: 1 }, null].filter(Boolean), () => f), [])
})

// A project with two screens, one annotation, and rule conflicts, contrast problems and duplicates to find.
function project() {
  const items = [
    { id: 'f1', type: 'frame', name: 'Home', x: 0, y: 0, w: 300, h: 500 },
    { id: 'f2', type: 'frame', name: 'Home copy', x: 400, y: 0, w: 300, h: 500 },
    { id: 't1', type: 'text', x: 20, y: 20, w: 200, h: 24, text: 'Faint', fill: '#bbbbbb', fontSize: 16 },
  ]
  let intent = ensureScreens({ items, intent: emptyIntent() })
  const ids = Object.keys(intent.screens)
  let a
  ;[a, intent] = addAnnotation(intent, { screen: 'f1', region: [0.1, 0.1, 0.4, 0.2], action: 'Change', text: 'Make the title bolder' }, 1)
  return { items, intent: intent, ids, note: a }
}
const pics = () => [
  { id: 'f1', subject: 'screen', image: stripes(64, 64) },
  { id: 'f2', subject: 'screen', image: stripes(80, 80) },
]

test('analyze is pure and deterministic: frozen input, same output, no intent returned', () => {
  const p = project()
  const input = deepFreeze({ items: p.items, intent: p.intent, images: pics() })
  const one = analyze(input),
    two = analyze(input)
  assert.deepEqual(one, two)
  assert.ok(one.suggestions.some((s) => s.kind === 'duplicate'))
  assert.ok(one.suggestions.some((s) => s.kind === 'palette'))
  assert.ok(one.suggestions.some((s) => s.kind === 'contrast' && s.key === 'layer-contrast:f1'))
  const keys = one.suggestions.map((s) => s.key)
  assert.equal(new Set(keys).size, keys.length, 'suggestion keys are unique, so a dismissal is exact')
  assert.ok(one.notes.some((n) => /DOM metadata/.test(n)), 'spacing and radius are skipped with a note')
  assert.deepEqual(analyze({ items: p.items, intent: null, images: pics() }).suggestions, [])
  assert.deepEqual(analyze({}).suggestions, [])
  assert.doesNotThrow(() => analyze({ items: [null, 5, { type: 'text' }].filter((x) => x && typeof x === 'object'), intent: p.intent, images: [{ id: 'x', subject: 'screen', image: { data: new Uint8ClampedArray(2), width: 9, height: 9 } }] }))
})

test('accepting a suggestion goes through applyIntent, survives, and stops being suggested', () => {
  const p = project()
  const first = analyze({ items: p.items, intent: p.intent, images: pics() })
  const palette = first.suggestions.find((s) => s.kind === 'palette')
  assert.equal(palette.draft.fields.status, 'proposed', 'a suggested rule is only ever proposed')
  const before = JSON.stringify(p.intent)
  // Analysis alone never edits intent.
  assert.equal(JSON.stringify(p.intent), before)
  const done = applyIntent(p, (i) => addRule(i, palette.draft.fields)[1])
  assert.ok(done.ok)
  assert.equal(Object.values(done.intent.rules)[0].status, 'proposed')
  const again = analyze({ items: p.items, intent: done.intent, images: pics() })
  assert.ok(!again.suggestions.some((s) => s.key === palette.key), 'an accepted colour is no longer suggested')
  // The duplicate screens group, once accepted, silences the duplicate suggestion.
  const dup = first.suggestions.find((s) => s.kind === 'duplicate')
  assert.deepEqual(dup.draft.screens, ['f1', 'f2'])
  const grouped = applyIntent(p, (i) => addGroup(i, dup.draft.name, dup.draft.screens)[1])
  assert.ok(grouped.ok)
  assert.ok(!analyze({ items: p.items, intent: grouped.intent, images: pics() }).suggestions.some((s) => s.kind === 'duplicate'))
  // A contrast rule from a text layer is scoped to the screen and survives the guard.
  const c = first.suggestions.find((s) => s.key === 'layer-contrast:f1')
  const rule = applyIntent(p, (i) => addRule(i, c.draft.fields)[1])
  assert.ok(rule.ok, rule.message)
  assert.ok(!analyze({ items: p.items, intent: rule.intent, images: pics() }).suggestions.some((s) => s.key === 'layer-contrast:f1'))
})

test('rule conflicts and rule contrast surface with their codes', () => {
  const p = project()
  let intent = p.intent
  const add = (fields) => ([, intent] = addRule(intent, fields))
  add({ category: 'colors', key: 'brand.primary', value: '#ff0000', status: 'approved' })
  add({ category: 'colors', key: 'brand.primary', value: '#00ff00', status: 'approved' })
  add({ category: 'colors', key: 'text.body', value: '#cccccc', status: 'approved' })
  add({ category: 'colors', key: 'background.page', value: '#ffffff', status: 'approved' })
  const out = analyze({ items: p.items, intent, images: [] }).suggestions
  const conflict = out.find((s) => s.kind === 'conflict')
  assert.ok(conflict && conflict.codes.length === 2 && conflict.action.panel === 'memory')
  const contrast = out.find((s) => s.key.startsWith('contrast:RUL'))
  assert.ok(contrast && /text\.body on background\.page is 1\.6/.test(contrast.title))
  assert.equal(contrast.draft.fields.category, 'accessibility')
  assert.ok(applyIntent(p, (i) => addRule(intent, contrast.draft.fields)[1]).ok)
})

// ---- guest reviews ----
test('a review adds exactly one entry and nothing else; decisions need a live annotation', () => {
  const p = project()
  const done = addReview(p, { annotation: p.note.id, guest: '  Dana   Client ', status: 'approved', comment: ' Looks good ' }, 5000)
  assert.ok(done.ok)
  assert.equal(done.intent.reviews.length, 1)
  assert.deepEqual({ ...done.review, id: 'x' }, { id: 'x', annotation: p.note.id, guest: 'Dana Client', created: 5000, updated: 5000, status: 'approved', comment: 'Looks good' })
  const { reviews: _a, ...before } = p.intent
  const { reviews: _b, ...after } = done.intent
  assert.deepEqual(after, before)
  assert.ok(onlyReviewsGrew(p.intent, done.intent))
  const refused = (e) => assert.equal(addReview(p, e).ok, false, JSON.stringify(e))
  refused({ annotation: 'nope', guest: 'A', status: 'approved' })
  refused({ annotation: p.note.id, guest: '', status: 'approved' })
  refused({ annotation: p.note.id, guest: 'x'.repeat(201), status: 'approved' })
  refused({ annotation: p.note.id, guest: 'A' })
  refused({ annotation: p.note.id, guest: 'A', status: 'yes' })
  refused({ annotation: p.note.id, guest: 'A', comment: 'x'.repeat(4001) })
  refused({ annotation: p.note.id, guest: 'A', comment: '   ' })
  refused({ annotation: '__proto__', guest: 'A', comment: 'hi' })
  // Deleting its screen orphans the annotation: it can no longer be reviewed.
  const orphan = { items: p.items.filter((o) => o.id !== 'f1'), intent: p.intent }
  assert.equal(addReview(orphan, { annotation: p.note.id, guest: 'A', comment: 'late' }).ok, false)
})

test('the guest guard rejects any change beyond appending reviews', () => {
  const p = project()
  const ok = addReview(p, { annotation: p.note.id, guest: 'A', comment: 'one' }, 1).intent
  const attacks = {
    editsRule: { ...ok, rules: { r: { id: 'r' } } },
    editsText: { ...ok, annotations: [{ ...ok.annotations[0], text: 'hacked' }] },
    dropsReview: { ...ok, reviews: [] },
    rewritesReview: { ...ok, reviews: [{ ...ok.reviews[0], comment: 'rewritten' }] },
    dropsScreen: { ...ok, screens: {} },
  }
  for (const [name, bad] of Object.entries(attacks)) assert.equal(onlyReviewsGrew(ok, bad), false, name)
  assert.ok(onlyReviewsGrew(ok, { ...ok, reviews: [...ok.reviews, { ...ok.reviews[0], id: 'two' }] }))
})

test('reviews are canonical, escaped as data, round-trip, and survive the guard', () => {
  const p = project()
  let { intent } = p
  const hostile = '<img src=x onerror=alert(1)>\u0000 ${x} {{y}}'
  for (const [guest, status, comment] of [['A', 'approved'], ['B', 'request_changes', hostile], ['A', undefined, 'thread reply']]) {
    const r = addReview({ ...p, intent }, { annotation: p.note.id, guest, status, comment }, intent.reviews.length + 1)
    assert.ok(r.ok, r.message)
    intent = r.intent
  }
  const wire = JSON.parse(JSON.stringify(intent))
  assert.ok(validIntent(wire, p.items))
  assert.equal(isOpaqueIntent(wire, p.items), false)
  const round = normalizeIntent(wire, p.items)
  assert.deepEqual(round, intent)
  assert.deepEqual(normalizeIntent(JSON.parse(JSON.stringify(round)), p.items), round)
  assert.equal(round.reviews[1].comment, hostile.slice(0, 4000), 'free text is data; sinks escape it')
  assert.equal(decisionOf(round, p.note.id), 'changes')
  assert.equal(threadOf(round, p.note.id).length, 3)
  assert.deepEqual(reviewHistory(round).map((r) => r.guest), ['A', 'B', 'A'])
  assert.equal(reviewHistory(round)[0].code, p.note.code)
  // Losing or moving a review is lossy; the survival invariant refuses it.
  assert.ok(preserves(wire, { ...round, reviews: round.reviews.slice(1) }), 'a dropped review is refused')
  assert.ok(preserves(wire, { ...round, reviews: round.reviews.map((r, i) => (i ? r : { ...r, annotation: 'elsewhere' })) }), 'a re-pointed review is refused')
  assert.ok(preserves(wire, { ...round, reviews: [round.reviews[1], round.reviews[0], round.reviews[2]] }), 'a reordered review is refused')
  assert.equal(preserves(wire, round), '')
})

test('hostile and legacy review data never becomes an approval', () => {
  const p = project()
  const base = JSON.parse(JSON.stringify(p.intent))
  const rev = (o) => ({ ...base, reviews: [{ id: 'r1', annotation: p.note.id, guest: 'G', created: 1, updated: 1, ...o }] })
  assert.equal(validIntent(rev({ status: 'approved' }), p.items), true)
  for (const bad of [{ status: 'maybe' }, { status: 5 }, { guest: 5 }, { guest: 'x'.repeat(201) }, { comment: 5 }, { comment: 'x'.repeat(4001) }, { created: '1' }, { annotation: '' }, { annotation: 7 }, { id: '' }])
    assert.equal(validIntent(rev(bad), p.items), false, JSON.stringify(bad))
  assert.equal(validIntent({ ...base, reviews: 'x' }, p.items), false)
  assert.equal(validIntent({ ...base, reviews: [null] }, p.items), false)
  // A review with neither status nor comment normalizes to a bare entry, not an approval.
  const bare = normalizeIntent(rev({}), p.items).reviews[0]
  assert.equal(bare.status, undefined)
  assert.equal(decisionOf(normalizeIntent(rev({}), p.items), p.note.id), 'pending')
  // Legacy intent without the field gets an empty list.
  const { reviews: _, ...legacy } = base
  assert.deepEqual(normalizeIntent(legacy, p.items).reviews, [])
  // Duplicate IDs are re-issued without losing an entry.
  const two = { ...base, reviews: [rev({ comment: 'a' }).reviews[0], rev({ comment: 'b' }).reviews[0]] }
  const out = normalizeIntent(two, p.items).reviews
  assert.equal(out.length, 2)
  assert.notEqual(out[0].id, out[1].id)
})

test('removing an annotation keeps its reviews as history, shown as removed', () => {
  const p = project()
  const r = addReview(p, { annotation: p.note.id, guest: 'A', status: 'approved' }, 1)
  const gone = applyIntent(p, removeAnnotation(r.intent, p.note.id))
  assert.ok(gone.ok, gone.message)
  assert.equal(gone.intent.reviews.length, 1)
  assert.equal(reviewHistory(gone.intent)[0].gone, true)
})
