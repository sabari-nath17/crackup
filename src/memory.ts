// Design tokens in and out of design memory: the W3C Design Tokens Format
// (2025.10) and CSS custom properties, both directions, plus seeds from the
// project's text styles. Pure and DOM-free. Imports are tolerant: a token that
// cannot be used is reported with a reason, never fatal, and anything a cap
// leaves out is counted. Exports re-import losslessly. Erasable TypeScript only.
import {
  ruleCategories,
  ruleKey,
  limits,
  colorPattern,
  colorObject,
  gradientStops,
  type Rule,
  type RuleCategory,
} from './intent.ts'

/** Most tokens one import reads, and deepest group nesting. Beyond either the
 * rest is counted in `omitted`. */
export const tokenLimit = 5000
export const depthLimit = 12
export const paintPattern = colorPattern
export const dimensionPattern = /^-?\d+(?:\.\d+)?(?:px|rem|em|%|pt|vw|vh)$/
export const durationPattern = /^\d+(?:\.\d+)?(?:ms|s)$/
const unsafe = /url\s*\(|javascript\s*:|expression\s*\(|[<>{};]|\/\*/i
const banned = /url\s*\(|javascript\s*:|expression\s*\(/i
const aliasPattern = /^\{([^{}]+)\}$/

export interface TokenRule {
  category: RuleCategory
  key: string
  value: string
  tokenType?: string
  alias?: string
}
export interface ImportResult {
  rules: TokenRule[]
  skipped: { path: string; reason: string }[]
  /** Tokens or groups beyond the count or depth cap, never read. */
  omitted: number
}
type Conflict = { category: RuleCategory; key: string; chosen: string; values: string[]; rules: string[] }
type Out = Pick<Rule, 'category' | 'key' | 'value' | 'tokenType' | 'alias'>

// $type → category.
const fromType: Record<string, RuleCategory> = {
  color: 'colors',
  dimension: 'spacing',
  fontFamily: 'typography',
  fontWeight: 'typography',
  typography: 'typography',
  duration: 'motion',
  cubicBezier: 'motion',
  transition: 'motion',
  shadow: 'elevation',
  border: 'geometry',
  strokeStyle: 'geometry',
  gradient: 'colors',
  number: 'spacing',
}
const json = (v: unknown) => {
  try {
    const s = JSON.stringify(v)
    return s && s.length <= limits.ruleValue ? s : null
  } catch {
    return null
  }
}
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const bezier = (v: unknown) => Array.isArray(v) && v.length === 4 && v.every(isNum)

/** The token type a rule exports as, when it has none recorded. */
export function inferType(category: RuleCategory, value: string): string | undefined {
  if (colorObject(value) || (category === 'colors' && colorPattern.test(value))) return 'color'
  if (/^cubic-bezier\(/i.test(value)) return 'cubicBezier'
  if (/^\[/.test(value)) {
    try {
      if (bezier(JSON.parse(value))) return 'cubicBezier'
    } catch {
      // Not JSON.
    }
  }
  if (durationPattern.test(value)) return 'duration'
  if (dimensionPattern.test(value)) return 'dimension'
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return category === 'typography' ? 'fontWeight' : 'number'
  return undefined
}

/** Convert a token $value of a given type to a rule value, or say why not. */
function toRuleValue(type: string | undefined, v: unknown): { value: string } | { reason: string } {
  const obj = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  switch (type) {
    case 'color':
      if (typeof v === 'string') return colorPattern.test(v) ? { value: v } : { reason: 'Not a colour.' }
      if (obj) {
        const s = json(obj)
        return s && colorObject(s) ? { value: s } : { reason: 'Not a colour.' }
      }
      return { reason: 'Not a colour.' }
    case 'dimension':
      if (typeof v === 'string')
        return dimensionPattern.test(v) ? { value: v } : { reason: 'A dimension needs a unit.' }
      if (obj && isNum(obj.value) && typeof obj.unit === 'string') {
        const s = obj.value + obj.unit
        return dimensionPattern.test(s) ? { value: s } : { reason: 'Unknown dimension unit.' }
      }
      return { reason: 'A dimension needs a unit.' }
    case 'duration':
      if (typeof v === 'string')
        return durationPattern.test(v) ? { value: v } : { reason: 'A duration needs ms or s.' }
      if (obj && isNum(obj.value) && obj.value >= 0 && (obj.unit === 'ms' || obj.unit === 's'))
        return { value: obj.value + obj.unit }
      return { reason: 'A duration needs ms or s.' }
    case 'number':
    case 'fontWeight':
      if (isNum(v)) return { value: String(v) }
      if (typeof v === 'string' && v && !unsafe.test(v)) return { value: v }
      return { reason: 'Not a number.' }
    case 'cubicBezier':
      return bezier(v) ? { value: json(v)! } : { reason: 'A cubic Bézier needs four numbers.' }
    default: {
      // fontFamily, composites (shadow, typography, border, transition,
      // gradient, strokeStyle) and untyped values are kept as written.
      if (typeof v === 'string')
        return v && !banned.test(v) ? { value: v } : { reason: 'Value is not allowed.' }
      if (isNum(v)) return { value: String(v) }
      if (v && typeof v === 'object') {
        const s = json(v)
        if (!s) return { reason: 'Value is too large.' }
        return banned.test(s) ? { reason: 'Value is not allowed.' } : { value: s }
      }
      return { reason: 'Unsupported value.' }
    }
  }
}

/** Why a value cannot be a rule of this category, or ''. */
export function valueProblem(category: RuleCategory, value: string, type?: string): string {
  if (typeof value !== 'string' || !value) return 'Empty value.'
  if (value.length > limits.ruleValue) return 'Value is too long.'
  if (category === 'colors' && !colorPattern.test(value) && !colorObject(value) && !gradientStops(value))
    return 'Not a colour.'
  if (type === 'dimension' && !dimensionPattern.test(value)) return 'Not a dimension with a unit.'
  if (type === 'duration' && !durationPattern.test(value)) return 'Not a duration in ms or s.'
  if (banned.test(value)) return 'Value is not allowed.'
  return ''
}
// Group names that mean a category, so `color.brand` and `colors.brand` are one token.
const categoryNames: Record<string, RuleCategory> = { color: 'colors', colour: 'colors', colours: 'colors', space: 'spacing' }
const named = (seg: string | undefined): RuleCategory | null =>
  seg && (ruleCategories as readonly string[]).includes(seg) && seg !== 'negative'
    ? (seg as RuleCategory)
    : (seg && Object.hasOwn(categoryNames, seg) && categoryNames[seg]) || null
const categoryOf = (path: string[], type: string | undefined, value: string): RuleCategory => {
  const n = named(path[0])
  if (n) return n
  if (type && fromType[type]) {
    if (fromType[type] === 'spacing' && /radius|corner|border/i.test(path.join('.'))) return 'geometry'
    return fromType[type]
  }
  const t = inferType('component', value)
  if (t === 'color' || (colorPattern.test(value) && /^#|^(rgb|hsl)/i.test(value))) return 'colors'
  if (t === 'duration' || t === 'cubicBezier') return 'motion'
  if (t === 'dimension') return /radius|corner/i.test(path.join('.')) ? 'geometry' : 'spacing'
  return 'component'
}

/** Read a W3C Design Tokens document: nested groups, inherited `$type`,
 * `$root` tokens, aliases (resolved, and kept as `alias`), colour, dimension
 * and duration objects, typed numbers and composite values. */
export function importTokens(doc: unknown): ImportResult {
  type Raw = { path: string[]; type?: string; value: unknown; alias?: string }
  const raw = new Map<string, Raw>()
  let omitted = 0
  const walk = (node: unknown, path: string[], type: string | undefined, depth: number) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return
    if (depth > depthLimit) {
      omitted++
      return
    }
    const o = node as Record<string, unknown>
    const t = typeof o.$type === 'string' ? o.$type : type
    if (Object.hasOwn(o, '$value')) {
      // Our own export keeps an alias beside the resolved value.
      const ext = o.$extensions && typeof o.$extensions === 'object' ? (o.$extensions as Record<string, unknown>)['app.crackup'] : null
      const kept = ext && typeof ext === 'object' ? (ext as Record<string, unknown>).alias : undefined
      const alias = typeof kept === 'string' && aliasPattern.test(kept) && kept.length <= 202 ? kept : undefined
      if (raw.size >= tokenLimit) omitted++
      else raw.set(path.join('.'), { path, type: t, value: o.$value, alias })
    }
    for (const k of Object.keys(o)) {
      // A root token is addressed as `group.$root`; its rule key is the group's path.
      if (k === '$root') walk(o[k], [...path, '$root'], t, depth + 1)
      else if (!k.startsWith('$')) walk(o[k], [...path, k], t, depth + 1)
    }
  }
  walk(doc, [], undefined, 0)
  const rules: TokenRule[] = [],
    skipped: ImportResult['skipped'] = []
  const seen = new Set<string>()
  // Follow an alias chain to a concrete value, refusing cycles and long chains.
  const resolve = (
    start: Raw,
  ): { value: unknown; type?: string; alias?: string; target?: string } | { reason: string } => {
    let at = start,
      alias: string | undefined,
      target: string | undefined
    for (let n = 0; n < 10; n++) {
      const m = typeof at.value === 'string' ? aliasPattern.exec(at.value) : null
      if (!m) return { value: at.value, type: start.type ?? at.type, alias: alias ?? start.alias, target }
      alias ??= at.value as string
      target ??= m[1].trim()
      const next = raw.get(m[1].trim())
      if (!next) return { reason: 'Unresolved alias ' + at.value + '.' }
      at = next
    }
    return { reason: 'Alias chain is too long or circular.' }
  }
  // Where each token landed, to point aliases at the imported identity.
  const landed = new Map<string, TokenRule>()
  const pointing: [TokenRule, string][] = []
  for (const t of raw.values()) {
    const name = t.path.join('.')
    const path = t.path.at(-1) === '$root' ? t.path.slice(0, -1) : t.path
    const r = resolve(t)
    if ('reason' in r) {
      skipped.push({ path: name, reason: r.reason })
      continue
    }
    const v = toRuleValue(r.type, r.value)
    if ('reason' in v) {
      skipped.push({ path: name, reason: v.reason })
      continue
    }
    const category = categoryOf(path, r.type, v.value)
    const key = ruleKey(named(path[0]) === category ? path.slice(1).join('.') || path[0] : path.join('.'))
    if (!key) {
      skipped.push({ path: name, reason: 'No usable name.' })
      continue
    }
    const problem = valueProblem(category, v.value)
    if (problem) {
      skipped.push({ path: name, reason: problem })
      continue
    }
    const k = category + '\n' + key
    if (seen.has(k)) {
      skipped.push({ path: name, reason: 'Duplicate token.' })
      continue
    }
    seen.add(k)
    const rule: TokenRule = {
      category,
      key,
      value: v.value,
      ...(r.type ? { tokenType: r.type } : {}),
      ...(r.alias ? { alias: r.alias } : {}),
    }
    rules.push(rule)
    landed.set(name, rule)
    if (r.target) pointing.push([rule, r.target])
  }
  // An alias names the token it resolved through as this import stored it, so a
  // re-export and re-import keep pointing at the same rule.
  for (const [rule, target] of pointing) {
    const to = landed.get(target)
    if (to) rule.alias = '{' + to.category + '.' + to.key + '}'
  }
  return { rules, skipped, omitted }
}

// A rule value as a token $value of its type.
// Aliases are resolved when imported: every rule stores its value, which the
// screen, CSS and JSON all use. The alias is kept beside it as where it came from.
function toTokenValue(type: string | undefined, r: Out): unknown {
  const v = r.value
  if (/^[[{]/.test(v)) {
    try {
      return JSON.parse(v)
    } catch {
      // Keep as text.
    }
  }
  const m = /^(-?\d+(?:\.\d+)?)(px|rem)$/.exec(v)
  if (type === 'dimension' && m) return { value: +m[1], unit: m[2] }
  const d = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(v)
  if (type === 'duration' && d) return { value: +d[1], unit: d[2] }
  if ((type === 'number' || type === 'fontWeight') && /^-?\d+(?:\.\d+)?$/.test(v)) return +v
  return v
}

const own = () => Object.create(null) as Record<string, unknown>
/** Write rules as a W3C Design Tokens document, grouped by category, then key
 * path. A token whose path is also a group lives under `$root`. Conflicts left
 * unsettled are listed under `$extensions['app.crackup']`. */
export function exportTokens(rules: Out[], conflicts: Conflict[] = []) {
  const out = own()
  for (const r of [...rules].sort(byKey)) {
    if (r.category === 'negative' || !r.key) continue
    const type = r.tokenType || inferType(r.category, r.value)
    const token = {
      $value: toTokenValue(type, r),
      ...(type ? { $type: type } : {}),
      ...(r.alias ? { $extensions: { 'app.crackup': { alias: r.alias } } } : {}),
    }
    const parts = [r.category, ...r.key.split('.')]
    let node = out
    for (const part of parts.slice(0, -1)) {
      let child = node[part] as Record<string, unknown> | undefined
      if (!child) child = node[part] = own()
      else if (Object.hasOwn(child, '$value')) {
        // A token here already: move it to $root so the group can hold children.
        const moved = own()
        moved.$root = child
        child = node[part] = moved
      }
      node = child
    }
    const last = parts.at(-1)!
    const there = node[last] as Record<string, unknown> | undefined
    if (there && !Object.hasOwn(there, '$value')) there.$root = token
    else node[last] = token
  }
  if (conflicts.length) out.$extensions = { 'app.crackup': { conflicts } }
  return JSON.parse(JSON.stringify(out))
}
const byKey = (a: { category: RuleCategory; key: string }, b: { category: RuleCategory; key: string }) =>
  ruleCategories.indexOf(a.category) - ruleCategories.indexOf(b.category) ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

/** Read CSS custom properties (`--name: value;`). The first name segment picks
 * the category when it names one, otherwise the value does. Easing written as
 * cubic-bezier() becomes a cubic Bézier token. */
export function importCss(css: string): ImportResult {
  const rules: TokenRule[] = [],
    skipped: ImportResult['skipped'] = []
  let omitted = 0
  const seen = new Set<string>()
  const text = String(css).replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of text.matchAll(/--([a-zA-Z0-9_-]+)\s*:\s*([^;}]*)[;}]?/g)) {
    if (rules.length + skipped.length >= tokenLimit) {
      omitted++
      continue
    }
    const name = m[1]
    let value = m[2].trim()
    const path = name
      .split(/-+/)
      .filter(Boolean)
      .map((x) => x.toLowerCase())
    let tokenType: string | undefined
    const c = /^cubic-bezier\(([^)]*)\)$/i.exec(value)
    if (c) {
      const n = c[1].split(',').map((x) => +x.trim())
      if (bezier(n)) {
        value = JSON.stringify(n)
        tokenType = 'cubicBezier'
      }
    }
    const category = categoryOf(path, tokenType, value)
    const key = ruleKey((category === path[0] ? path.slice(1) : path).join('.'))
    if (!key) {
      skipped.push({ path: name, reason: 'No usable name.' })
      continue
    }
    if (!tokenType && unsafe.test(value) && !/^(rgb|hsl)a?\(/i.test(value)) {
      skipped.push({ path: name, reason: 'Value is not allowed.' })
      continue
    }
    const problem = valueProblem(category, value)
    if (problem) {
      skipped.push({ path: name, reason: problem })
      continue
    }
    const k = category + '\n' + key
    if (seen.has(k)) {
      skipped.push({ path: name, reason: 'Duplicate property.' })
      continue
    }
    seen.add(k)
    rules.push({ category, key, value, ...(tokenType ? { tokenType } : {}) })
  }
  return { rules, skipped, omitted }
}

// CSS has no JSON values: a cubic Bézier becomes cubic-bezier(), an sRGB colour
// object becomes its hex or rgb(), and other structured tokens are left to JSON.
function cssValue(v: string) {
  const c = colorObject(v)
  if (c) {
    if (typeof c.hex === 'string' && /^#[\da-f]{6}$/i.test(c.hex)) return c.hex
    if (c.colorSpace === 'srgb' && c.components.every(isNum)) {
      const [r, g, b] = (c.components as number[]).map((n) => Math.round(Math.max(0, Math.min(1, n)) * 255))
      return isNum(c.alpha) && c.alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${c.alpha})` : `rgb(${r}, ${g}, ${b})`
    }
    return ''
  }
  if (!/^[[{]/.test(v)) return v
  try {
    const x = JSON.parse(v)
    if (bezier(x)) return 'cubic-bezier(' + x.join(', ') + ')'
  } catch {
    // Not JSON after all.
  }
  return ''
}
// CSS is an output sink: a value is written only when it is valid for its token
// type, so free text can never close the declaration or the rule. Anything else
// is left out and counted.
const cssText = /^[\w\s,.'"%#()+\-/]*$/
function cssFits(type: string | undefined, category: RuleCategory, v: string) {
  if (v.length > limits.ruleValue || unsafe.test(v.replace(/^cubic-bezier\([^)]*\)$/i, ''))) return false
  if (type === 'color' || category === 'colors') return colorPattern.test(v)
  if (type === 'dimension') return dimensionPattern.test(v)
  if (type === 'duration') return durationPattern.test(v)
  if (type === 'number' || type === 'fontWeight') return /^-?\d+(?:\.\d+)?$/.test(v)
  if (type === 'cubicBezier') return /^cubic-bezier\([\d\s,.-]+\)$/.test(v)
  // Font families and other plain text: letters, numbers, commas and balanced quotes.
  return cssText.test(v) && (v.match(/"/g) || []).length % 2 === 0 && (v.match(/'/g) || []).length % 2 === 0
}
/** Write rules as CSS custom properties on :root. Keys map dots to dashes.
 * Unsettled conflicts are listed in a header comment. */
export function exportCss(rules: Out[], conflicts: Conflict[] = []) {
  const head = conflicts.map(
    (c) =>
      '/* Conflict: ' +
      c.category +
      ' ' +
      c.key +
      ' has ' +
      c.values.join(', ') +
      ' from ' +
      c.rules.join(', ') +
      '; exported ' +
      c.chosen +
      '. */\n',
  ).map((line) => '/*' + line.slice(2, -3).replace(/\*\//g, '* /') + '*/\n')
  let dropped = 0
  const lines: string[] = []
  for (const r of [...rules].sort(byKey)) {
    if (r.category === 'negative' || !r.key || !ruleKey(r.key)) continue
    const value = cssValue(r.value)
    if (!value) continue
    if (!cssFits(r.tokenType || inferType(r.category, r.value), r.category, value)) {
      dropped++
      continue
    }
    lines.push('  --' + r.category + '-' + ruleKey(r.key).replace(/\./g, '-') + ': ' + value + ';')
  }
  if (dropped)
    head.push('/* Left out ' + dropped + ' value' + (dropped > 1 ? 's' : '') + ' that are not valid CSS for their token type. */\n')
  return head.join('') + ':root {\n' + lines.join('\n') + '\n}\n'
}

/** A CSS colour to paint a swatch with, from a paint string or an sRGB object. */
export function swatchColor(v: string): string {
  if (colorPattern.test(v)) return v
  const c = cssValue(v)
  return c && colorPattern.test(c) ? c : ''
}

/** Proposed typography rules from the project's saved text styles. Nothing is
 * written: the panel shows these until the user adds them. */
export function seedTypography(textStyles: unknown): TokenRule[] {
  if (!Array.isArray(textStyles)) return []
  const out: TokenRule[] = []
  const seen = new Set<string>()
  for (const s of textStyles.slice(0, 200)) {
    if (!s || typeof s !== 'object') continue
    const st = s as { name?: unknown; props?: Record<string, unknown> }
    const base = ruleKey(typeof st.name === 'string' ? st.name : '')
    if (!base || !st.props) continue
    const add = (k: string, v: unknown) => {
      const value = isNum(v) ? v + 'px' : typeof v === 'string' ? v : ''
      const key = base + '.' + k
      if (!value || seen.has(key) || valueProblem('typography', value)) return
      seen.add(key)
      out.push({ category: 'typography', key, value })
    }
    add('font', st.props.font)
    add('size', st.props.fontSize)
    if (st.props.bold) add('weight', '700')
  }
  return out
}
