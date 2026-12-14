// M12: the deterministic design-intelligence pass. Pure: the same project and pixels always give the
// same suggestions, in the same order, so it runs unchanged on the main thread, in a worker and in tests.
// Nothing here edits intent. Each suggestion only describes a change a person may accept.
import { ownership, screenRole, ruleConflicts } from '../intent.ts'
import { parseColor, distance } from './color.js'
import { extractPalette } from './palette.js'
import { ruleContrast, layerContrast, AA } from './contrast.js'
import { findDuplicates } from './duplicates.js'
import { paletteDrift } from './drift.js'
import { radiusCandidates, spacingCandidates } from './spacing.js'

export { extractPalette, ruleContrast, layerContrast, findDuplicates, paletteDrift, radiusCandidates, spacingCandidates }
export { checkContrast } from './contrast.js'
export { computeDHash, hammingDistance } from './duplicates.js'

const fixed = (n) => n.toFixed(1)
const pct = (n) => Math.round(n * 100) + '%'
/** The most images one pass reads. Bigger projects are sampled by area, largest first. */
export const maxImages = 60

/** @typedef {{ id: string, subject: 'screen'|'reference', code?: string, image: { data: Uint8ClampedArray, width: number, height: number } }} Picture
 * Suggestion: { key, kind, severity: 'info'|'warn', title, detail, codes: string[], draft?: {...}, action?: {...} }
 * A `draft` is a change Accept commits through applyIntent: { type: 'rule', fields } or { type: 'group', name, screens }.
 * An `action` only navigates: { type: 'show', screen } or { type: 'open', panel }. */
export function analyze({ items = [], intent, images = [] } = {}) {
  const out = [],
    notes = []
  if (!intent) return { suggestions: out, notes: ['This sketch’s design intent is read-only, so there is nothing to analyze.'], via: 'none' }
  const project = { items, intent }
  const rules = Object.values(intent.rules || {})
  const codeOf = (id) => intent.screens?.[id]?.code || ''
  const nameOf = (id) => intent.screens?.[id]?.name || items.find((o) => String(o.id) === id)?.name || ''
  const label = (id) => [codeOf(id), nameOf(id)].filter(Boolean).join(' ') || id
  const keys = new Set(rules.map((r) => r.key))
  const freeKey = (base) => {
    for (let i = 1; ; i++) if (!keys.has(base + i)) return base + i
  }
  const pictures = images.slice(0, maxImages)
  if (images.length > maxImages) notes.push(`Read ${maxImages} of ${images.length} images, the largest first.`)
  const screens = pictures.filter((p) => p.subject === 'screen')

  // Palette: candidate colour tokens from the screenshots, minus colours a rule already has.
  const known = rules.filter((r) => r.category === 'colors').map((r) => parseColor(r.value)).filter(Boolean)
  const pool = []
  for (const p of screens)
    for (const c of extractPalette(p.image, 6)) {
      const rgb = parseColor(c.hex)
      const same = pool.find((o) => distance(o.rgb, rgb) < 24)
      if (same) {
        same.share += c.share
        same.from.add(p.id)
      } else pool.push({ ...c, rgb, from: new Set([p.id]) })
    }
  if (!screens.length) notes.push('No screen screenshots to read colours from.')
  pool.sort((a, b) => b.share - a.share || (a.hex < b.hex ? -1 : 1))
  let n = 0
  for (const c of pool) {
    if (n >= 5 || c.share / Math.max(1, screens.length) < 0.03) break
    if (known.some((k) => distance(k, c.rgb) < 20)) continue
    const key = freeKey('palette.color')
    keys.add(key)
    n++
    const from = [...c.from].map(codeOf).filter(Boolean)
    out.push({
      key: 'palette:' + c.hex,
      kind: 'palette',
      severity: 'info',
      title: `Colour ${c.hex} covers ${pct(c.share / screens.length)} of the screens`,
      detail: 'Proposed as a colour token. Rename it before accepting.',
      codes: from,
      swatch: c.hex,
      draft: { type: 'rule', fields: { category: 'colors', key, value: c.hex, status: 'proposed', note: from.length ? 'Extracted from ' + from.join(', ') : 'Extracted from screenshots' } },
    })
  }

  // Spacing and radius, read from the layout. DOM metadata (M10) would be exact; without it these are estimates.
  const owner = ownership(items)
  const own = (o) => owner.get(o)
  const have = (cat, value) => rules.some((r) => r.category === cat && r.value === value)
  const radii = radiusCandidates(items),
    gaps = spacingCandidates(items, own)
  if (!radii.length && !gaps.length)
    notes.push('Spacing and radius skipped: this project has no DOM metadata, and no gap or radius recurs enough in the drawing to suggest.')
  for (const [px, count] of radii) {
    const value = px + 'px'
    if (have('geometry', value)) continue
    const key = 'radius.r' + px
    if (keys.has(key)) continue
    out.push({
      key: 'radius:' + px,
      kind: 'radius',
      severity: 'info',
      title: `Corner radius ${value} is used on ${count} rectangles`,
      detail: 'Estimated from the drawing, not from a DOM measurement.',
      codes: [],
      draft: { type: 'rule', fields: { category: 'geometry', key, value, status: 'proposed', note: `Seen on ${count} rectangles` } },
    })
  }
  for (const [px, count] of gaps) {
    const value = px + 'px'
    if (have('spacing', value)) continue
    const key = 'spacing.s' + px
    if (keys.has(key)) continue
    out.push({
      key: 'spacing:' + px,
      kind: 'spacing',
      severity: 'info',
      title: `A ${value} gap recurs ${count} times`,
      detail: 'Estimated from gaps between neighbouring layers, not from a DOM measurement.',
      codes: [],
      draft: { type: 'rule', fields: { category: 'spacing', key, value, status: 'proposed', note: `Seen ${count} times between layers` } },
    })
  }

  // Contrast: rule pairs, then text layers against their fills.
  for (const c of ruleContrast(intent.rules)) {
    const key = ('contrast.' + c.text.code + '.' + c.surface.code).toLowerCase().replace(/[^a-z0-9.]/g, '')
    if (keys.has(key)) continue
    out.push({
      key: `contrast:${c.text.code}:${c.surface.code}`,
      kind: 'contrast',
      severity: 'warn',
      title: `${c.text.key} on ${c.surface.key} is ${fixed(c.ratio)}:1`,
      detail: `WCAG AA needs ${AA}:1 for text. ${c.text.value} on ${c.surface.value}.`,
      codes: [c.text.code, c.surface.code],
      draft: { type: 'rule', fields: { category: 'accessibility', key, value: `${c.text.key} on ${c.surface.key} must reach ${AA}:1`, status: 'proposed', note: `Currently ${fixed(c.ratio)}:1` } },
    })
  }
  const roles = screenRole(project, intent)
  const byScreen = new Map()
  for (const f of layerContrast(items, own)) {
    const id = f.frame && roles.screen(String(f.frame.id)) ? String(f.frame.id) : ''
    if (!byScreen.has(id)) byScreen.set(id, [])
    byScreen.get(id).push(f)
  }
  for (const [id, list] of [...byScreen].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const worst = Math.min(...list.map((f) => f.ratio))
    if (!id) continue // Text outside every screen is not a screen's contrast problem.
    const where = label(id)
    const base = { category: 'accessibility', key: 'contrast.text', value: `Text on ${where} must reach ${AA}:1 against its background`, status: 'proposed', note: `Worst layer is ${fixed(worst)}:1` }
    if (rules.some((r) => r.key === 'contrast.text' && r.scope?.level === 'screen' && r.scope.target === id)) continue
    out.push({
      key: 'layer-contrast:' + id,
      kind: 'contrast',
      severity: 'warn',
      title: `${list.length} text layer${list.length === 1 ? '' : 's'} on ${where} fall below AA`,
      detail: list.slice(0, 3).map((f) => `“${String(f.layer.text).slice(0, 24)}” ${fixed(f.ratio)}:1`).join(', ') + (list.length > 3 ? '…' : ''),
      codes: codeOf(id) ? [codeOf(id)] : [],
      draft: { type: 'rule', fields: { ...base, scope: { level: 'screen', target: id } } },
    })
  }

  // Duplicates among screens and among references.
  const subject = new Map(pictures.map((p) => [p.id, p]))
  for (const d of findDuplicates(pictures.map((p) => ({ id: p.id, image: p.image })))) {
    const a = subject.get(d.a),
      b = subject.get(d.b)
    if (a.subject !== b.subject) continue
    const ids = [d.a, d.b].sort()
    const kind = a.subject
    const names = ids.map((id) => (kind === 'screen' ? label(id) : subject.get(id).code || id))
    const group = kind === 'screen' ? { type: 'group', name: 'Duplicates: ' + names.map((s) => s.split(' ')[0]).join(', '), screens: ids } : undefined
    if (group && intent.groups?.some((g) => g.screens?.length === 2 && ids.every((id) => g.screens.includes(id)))) continue
    out.push({
      key: `duplicate:${ids.join(':')}`,
      kind: 'duplicate',
      severity: 'info',
      title: `${kind === 'screen' ? 'Screens' : 'References'} ${names.join(' and ')} look like the same picture`,
      detail: d.distance === 0 ? 'Identical at thumbnail size.' : `${d.distance} of 64 hash bits differ.`,
      codes: names.map((s) => s.split(' ')[0]),
      draft: group,
      action: group ? undefined : { type: 'open', panel: 'references' },
    })
  }

  // Drift from the approved palette.
  for (const d of paletteDrift(screens.map((p) => ({ id: p.id, image: p.image })), intent.rules)) {
    out.push({
      key: 'drift:' + d.id,
      kind: 'drift',
      severity: 'warn',
      title: `${label(d.id)} strays from the approved palette`,
      detail: `${pct(d.share)} of it is in ${d.strays.slice(0, 3).map((s) => s.hex).join(', ')}, away from every approved colour.`,
      codes: codeOf(d.id) ? [codeOf(d.id)] : [],
      action: { type: 'show', screen: d.id },
    })
  }

  // Rule conflicts, from the same check the Design memory panel uses.
  for (const c of ruleConflicts(project)) {
    const codes = c.rules.map((id) => intent.rules[id]?.code).filter(Boolean)
    out.push({
      key: ['conflict', c.kind, c.at.level, c.at.target, c.category, c.key].join(':'),
      kind: 'conflict',
      severity: 'warn',
      title: `${c.category} “${c.key}” has ${c.values.length} values: ${c.values.slice(0, 3).join(', ')}`,
      detail: c.kind === 'groups' ? 'A screen is in groups that disagree.' : 'Two rules at one level disagree.',
      codes,
      action: { type: 'open', panel: 'memory' },
    })
  }
  return { suggestions: out, notes, via: 'main' }
}
