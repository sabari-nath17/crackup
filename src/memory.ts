// Design tokens in and out of design memory: W3C Design Tokens (community group
// format) and CSS custom properties, both directions, plus seeds from the
// project's text styles. Pure and DOM-free. Imports are tolerant: a bad token
// is reported and skipped, never fatal. Erasable TypeScript only.
import { ruleCategories, ruleKey, limits, type Rule, type RuleCategory } from './intent.ts'

/** Most tokens one import reads. The rest are reported as skipped. */
export const tokenLimit = 5000
// The editor's paint guard (io.js validateProject), so a colour rule is always paintable.
export const paintPattern = /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s,.%+/-]+\))$/i
export const dimensionPattern = /^-?\d+(?:\.\d+)?(?:px|rem|em|%|pt|vw|vh)?$/
export const durationPattern = /^\d+(?:\.\d+)?(?:ms|s)$/
const unsafe = /url\s*\(|javascript\s*:|expression\s*\(|[<>{};]|\/\*/i

export interface TokenRule {
  category: RuleCategory
  key: string
  value: string
  tokenType?: string
}
export interface ImportResult {
  rules: TokenRule[]
  skipped: { path: string; reason: string }[]
}

// $type → category, and back. Unknown types infer from the path or value.
const fromType: Record<string, RuleCategory> = {
  color: 'colors',
  dimension: 'spacing',
  fontFamily: 'typography',
  fontWeight: 'typography',
  fontSize: 'typography',
  lineHeight: 'typography',
  letterSpacing: 'typography',
  typography: 'typography',
  duration: 'motion',
  cubicBezier: 'motion',
  transition: 'motion',
  shadow: 'elevation',
  border: 'geometry',
  strokeStyle: 'geometry',
  number: 'spacing',
}
const toType: Partial<Record<RuleCategory, string>> = {
  colors: 'color',
  spacing: 'dimension',
  geometry: 'dimension',
  motion: 'duration',
  elevation: 'shadow',
  typography: 'fontFamily',
}
const categoryOf = (path: string[], type: string | undefined, value: string): RuleCategory => {
  if (path[0] && (ruleCategories as readonly string[]).includes(path[0]) && path[0] !== 'negative')
    return path[0] as RuleCategory
  if (type && fromType[type]) {
    if (fromType[type] === 'spacing' && /radius|corner|border/i.test(path.join('.'))) return 'geometry'
    return fromType[type]
  }
  if (paintPattern.test(value) && /^#|^(rgb|hsl)/i.test(value)) return 'colors'
  if (durationPattern.test(value)) return 'motion'
  if (dimensionPattern.test(value)) return /radius|corner/i.test(path.join('.')) ? 'geometry' : 'spacing'
  return 'component'
}
/** Why a value cannot be a rule of this category, or ''. */
export function valueProblem(category: RuleCategory, value: string, type?: string): string {
  if (typeof value !== 'string' || !value) return 'Empty value.'
  if (value.length > limits.ruleValue) return 'Value is too long.'
  if (category === 'colors' && !paintPattern.test(value)) return 'Not a colour.'
  if (type === 'dimension' && !dimensionPattern.test(value)) return 'Not a dimension with a unit.'
  if (type === 'duration' && !durationPattern.test(value)) return 'Not a duration in ms or s.'
  if (/url\s*\(|javascript\s*:/i.test(value)) return 'Value is not allowed.'
  return ''
}
const serialize = (v: unknown): string | null => {
  if (typeof v === 'string') return v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (v && typeof v === 'object') {
    try {
      const s = JSON.stringify(v)
      return s.length <= limits.ruleValue ? s : null
    } catch {
      return null
    }
  }
  return null
}

/** Read a W3C Design Tokens document. Groups nest; `$type` inherits down groups.
 * Aliases such as `{colors.brand}` are kept as text. */
export function importTokens(doc: unknown): ImportResult {
  const rules: TokenRule[] = [],
    skipped: ImportResult['skipped'] = []
  const seen = new Set<string>()
  const walk = (node: unknown, path: string[], type: string | undefined, depth: number) => {
    if (rules.length + skipped.length >= tokenLimit) return
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 12) return
    const o = node as Record<string, unknown>
    const t = typeof o.$type === 'string' ? o.$type : type
    if (Object.hasOwn(o, '$value')) {
      const name = path.join('.')
      const value = serialize(o.$value)
      const category = categoryOf(path, t, value ?? '')
      const key = ruleKey(category === path[0] ? path.slice(1).join('.') || path[0] : name)
      if (value == null) return void skipped.push({ path: name, reason: 'Unsupported value.' })
      if (!key) return void skipped.push({ path: name, reason: 'No usable name.' })
      const problem = valueProblem(category, value, t)
      if (problem) return void skipped.push({ path: name, reason: problem })
      const k = category + '\n' + key
      if (seen.has(k)) return void skipped.push({ path: name, reason: 'Duplicate token.' })
      seen.add(k)
      rules.push({ category, key, value, ...(t ? { tokenType: t } : {}) })
      return
    }
    for (const [k, v] of Object.entries(o)) if (!k.startsWith('$')) walk(v, [...path, k], t, depth + 1)
  }
  walk(doc, [], undefined, 0)
  return { rules, skipped }
}

/** Write rules as a W3C Design Tokens document, grouped by category, then by key path. */
export function exportTokens(rules: Pick<Rule, 'category' | 'key' | 'value' | 'tokenType'>[]) {
  const out: Record<string, unknown> = {}
  for (const r of [...rules].sort(byKey)) {
    if (r.category === 'negative' || !r.key) continue
    let node = (out[r.category] ??= {}) as Record<string, unknown>
    const parts = r.key.split('.')
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>
    const type = r.tokenType || toType[r.category]
    let value: unknown = r.value
    if (/^[[{]/.test(r.value))
      try {
        value = JSON.parse(r.value)
      } catch {
        // Keep as text.
      }
    node[parts.at(-1)!] = { $value: value, ...(type ? { $type: type } : {}) }
  }
  return out
}
const byKey = (a: TokenRule, b: TokenRule) =>
  ruleCategories.indexOf(a.category) - ruleCategories.indexOf(b.category) ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

/** Read CSS custom properties (`--name: value;`) from any CSS text. The first
 * name segment picks the category when it names one, otherwise the value does. */
export function importCss(css: string): ImportResult {
  const rules: TokenRule[] = [],
    skipped: ImportResult['skipped'] = []
  const seen = new Set<string>()
  const text = String(css).replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of text.matchAll(/--([a-zA-Z0-9_-]+)\s*:\s*([^;}]*)[;}]?/g)) {
    if (rules.length + skipped.length >= tokenLimit) break
    const name = m[1],
      value = m[2].trim()
    const path = name
      .split(/-+/)
      .filter(Boolean)
      .map((x) => x.toLowerCase())
    const category = categoryOf(path, undefined, value)
    const key = ruleKey((category === path[0] ? path.slice(1) : path).join('.'))
    if (!key) {
      skipped.push({ path: name, reason: 'No usable name.' })
      continue
    }
    if (unsafe.test(value) && !/^(rgb|hsl)a?\(/i.test(value)) {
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
    rules.push({ category, key, value })
  }
  return { rules, skipped }
}

// CSS has no JSON values: a cubic-bezier array becomes cubic-bezier(), and
// other structured tokens (shadows, typography) are left to the JSON export.
const cssValue = (v: string) => {
  if (!/^[[{]/.test(v)) return v
  try {
    const x = JSON.parse(v)
    if (Array.isArray(x) && x.length === 4 && x.every((n) => typeof n === 'number' && Number.isFinite(n)))
      return 'cubic-bezier(' + x.join(', ') + ')'
  } catch {
    // Not JSON after all.
  }
  return ''
}
/** Write rules as CSS custom properties on :root. Keys map dots to dashes. */
export function exportCss(rules: Pick<Rule, 'category' | 'key' | 'value'>[]) {
  const lines = [...rules]
    .sort(byKey as (a: Pick<Rule, 'category' | 'key'>, b: Pick<Rule, 'category' | 'key'>) => number)
    .map((r) => ({ ...r, value: cssValue(r.value) }))
    .filter((r) => r.category !== 'negative' && r.key && r.value && !unsafe.test(r.value))
    .map((r) => '  --' + r.category + '-' + r.key.replace(/\./g, '-') + ': ' + r.value + ';')
  return ':root {\n' + lines.join('\n') + '\n}\n'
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
      const value = typeof v === 'number' && Number.isFinite(v) ? v + 'px' : typeof v === 'string' ? v : ''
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
