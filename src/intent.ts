// Canonical schema for project.intent: types, constants, migration, validation
// and pure helpers. No React or DOM, so Node, Vite and a future MCP server share it.
// Erasable TypeScript only: no enums, namespaces or parameter properties.
import { uid, clamp, inFrame } from './model.js'

export const schemaVersion = 1
export const kinds = ['SCR', 'ANN', 'REF', 'RUL', 'REV'] as const
export const platforms = ['web', 'ios', 'android', 'desktop', 'other'] as const
export const themes = ['light', 'dark'] as const
export const breakpoints = ['desktop', 'tablet', 'mobile'] as const
export const RELATIONS = [
  'targets',
  'references',
  'contains',
  'inherits',
  'overrides',
  'protects',
  'navigates_to',
  'transitions_to',
  'variant_of',
  'instance_of',
  'supersedes',
  'verifies',
] as const
export const codePattern = /^(SCR|ANN|REF|RUL|REV)-(\d{3,6})$/
export const limits = { text: 200, notes: 4000, list: 20000, seq: 999999, id: 128 }

export type Kind = (typeof kinds)[number]
export type Platform = (typeof platforms)[number]
export type Theme = (typeof themes)[number]
export type Breakpoint = (typeof breakpoints)[number]
export type Relation = (typeof RELATIONS)[number]
export type Id = string | number

export interface Screen {
  id?: string
  code?: string
  name?: string
  route?: string
  platform?: Platform
  theme?: Theme
  breakpoint?: Breakpoint
  variantOf?: string
  viewport?: string
  device?: string
  notes?: string
  deleted?: boolean
}
export interface Entity {
  id?: string
  code?: string
  [key: string]: unknown
}
export interface Intent {
  schemaVersion: typeof schemaVersion
  seq: Record<Kind, number>
  screens: Record<string, Screen>
  annotations: Entity[]
  references: Entity[]
  rules: Record<string, Entity>
  revisions: Entity[]
  groups: Entity[]
  redactions: Entity[]
}
export interface Item {
  id: Id
  type: string
  x: number
  y: number
  w: number
  h: number
  name?: string
  link?: Id | null
  device?: string
  kind?: string
  unit?: string
  transition?: string
  [key: string]: unknown
}
export interface ProjectLike {
  items: Item[]
  intent?: unknown
}
export interface Edge {
  type: Relation
  from: string
  to: string
  data?: Record<string, unknown>
}
export interface ScreenInfo {
  code: string
  name: string
  route: string
  platform: Platform
  viewport: string
  device: string
  theme: Theme
  breakpoint: Breakpoint
  variantOf: string
  notes: string
  deleted: boolean
}
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Point {
  x: number
  y: number
}
export type NRect = [number, number, number, number]
export type NPoint = [number, number]

type Raw = Record<string, unknown>
const entityLists = { annotations: 'ANN', references: 'REF', revisions: 'REV' } as const
const reserved = new Set(['__proto__', 'constructor', 'prototype'])

export const emptyIntent = (): Intent => ({
  schemaVersion,
  seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0 },
  screens: {},
  annotations: [],
  references: [],
  rules: {},
  revisions: [],
  groups: [],
  redactions: [],
})

const plain = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = limits.text) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const has = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)
export const validKey = (k: unknown): k is string =>
  typeof k === 'string' && /^[\w.-]{1,128}$/.test(k) && !reserved.has(k)
const codeNumber = (code: unknown, kind?: Kind) => {
  const m = typeof code === 'string' ? codePattern.exec(code) : null
  return m && (!kind || m[1] === kind) ? +m[2] : 0
}
const pad = (kind: Kind, n: number) => kind + '-' + String(n).padStart(3, '0')

// Each step upgrades one schema version. Add the next step, never edit old ones.
const migrations: Record<number, (raw: Raw) => Raw> = {
  // Pre-release drafts used `version`. A missing intent becomes an empty one.
  0: ({ version, ...rest }) => ({ ...rest, schemaVersion: 1 }),
}

/** Upgrade raw stored intent to the current schemaVersion without cleaning it.
 * Throws for a newer schema this build does not understand. */
export function migrateIntent(raw: unknown): Raw {
  if (!plain(raw)) return { ...emptyIntent() }
  let v = Number.isInteger(raw.schemaVersion) ? (raw.schemaVersion as number) : 0
  if (v > schemaVersion) throw new Error('This project uses a newer intent format.')
  let out = raw
  for (; v < schemaVersion; v++) out = migrations[v](out)
  return out
}

function cleanScreen(s: Raw): Screen {
  const out: Screen = {}
  const id = text(s.id, limits.id)
  if (id) out.id = id
  if (codeNumber(s.code, 'SCR')) out.code = s.code as string
  for (const k of ['name', 'route', 'device'] as const) {
    const v = text(s[k])
    if (v != null) out[k] = v
  }
  const notes = text(s.notes, limits.notes)
  if (notes != null) out.notes = notes
  const viewport = text(s.viewport, 40)
  if (viewport) out.viewport = viewport
  if (has(platforms, s.platform)) out.platform = s.platform
  if (has(themes, s.theme)) out.theme = s.theme
  if (has(breakpoints, s.breakpoint)) out.breakpoint = s.breakpoint
  if (validKey(s.variantOf)) out.variantOf = s.variantOf
  if (s.deleted === true) out.deleted = true
  return out
}

// True when linking `from` as a variant of `to` would loop back to `from`.
export function wouldCycle(screens: Record<string, Screen>, from: Id, to: Id) {
  const start = String(from)
  let at: string | undefined = String(to)
  for (let n = 0; at != null && n <= limits.list; n++) {
    if (at === start) return true
    at = screens[at]?.variantOf
  }
  return at != null
}

/** Accept missing, legacy, partial or newer data and return the current shape.
 * Valid unique codes are kept, and seq never falls below a code in use. */
export function normalizeIntent(raw: unknown): Intent {
  let src: Raw
  try {
    src = migrateIntent(raw)
  } catch {
    src = plain(raw) ? raw : {}
  }
  const out = emptyIntent()
  if (plain(src.seq))
    for (const k of kinds) {
      const n = src.seq[k]
      if (Number.isSafeInteger(n) && (n as number) > 0) out.seq[k] = Math.min(n as number, limits.seq)
    }
  const used = new Set<string>()
  const keep = (o: Raw, kind: Kind) => {
    const n = codeNumber(o.code, kind)
    if (!n || used.has(o.code as string)) return false
    used.add(o.code as string)
    out.seq[kind] = Math.max(out.seq[kind], n)
    return true
  }
  const strip = ({ code, ...rest }: Raw): Entity => rest
  if (plain(src.screens))
    for (const [key, s] of Object.entries(src.screens).slice(0, limits.list)) {
      if (!plain(s) || !validKey(key)) continue
      const screen = cleanScreen(s)
      if (!keep(screen as Raw, 'SCR')) delete screen.code
      out.screens[key] = screen
    }
  for (const [key, s] of Object.entries(out.screens))
    if (s.variantOf != null && wouldCycle(out.screens, key, s.variantOf)) delete s.variantOf
  for (const [k, kind] of Object.entries(entityLists) as [keyof typeof entityLists, Kind][]) {
    const list = src[k]
    if (Array.isArray(list))
      out[k] = list
        .filter(plain)
        .slice(0, limits.list)
        .map((o) => (keep(o, kind) ? (o as Entity) : strip(o)))
  }
  for (const k of ['groups', 'redactions'] as const) {
    const list = src[k]
    if (Array.isArray(list)) out[k] = list.filter(plain).slice(0, limits.list) as Entity[]
  }
  if (plain(src.rules))
    for (const [key, r] of Object.entries(src.rules).slice(0, limits.list))
      if (plain(r) && validKey(key)) out.rules[key] = keep(r, 'RUL') ? (r as Entity) : strip(r)
  return out
}

/** Bounded shape check for untrusted input (imports, sync). Repairable gaps,
 * such as a missing code, pass and are fixed by normalizeIntent. */
export function validIntent(raw: unknown): boolean {
  if (!plain(raw)) return false
  const str = (v: unknown, max = limits.text) => v == null || (typeof v === 'string' && v.length <= max)
  const code = (v: unknown, kind: Kind) => v == null || codeNumber(v, kind) > 0
  const v = raw.schemaVersion ?? 0
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > schemaVersion) return false
  if (raw.version != null && !(Number.isInteger(raw.version) && (raw.version as number) <= 1)) return false
  if (raw.seq != null) {
    if (!plain(raw.seq)) return false
    for (const [k, n] of Object.entries(raw.seq))
      if (!has(kinds, k) || !Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > limits.seq)
        return false
  }
  if (raw.screens != null) {
    if (!plain(raw.screens)) return false
    const screens = Object.entries(raw.screens)
    if (screens.length > limits.list) return false
    for (const [key, s] of screens) {
      if (!validKey(key) || !plain(s)) return false
      if (
        !code(s.code, 'SCR') ||
        !str(s.id, limits.id) ||
        !str(s.notes, limits.notes) ||
        !str(s.viewport, 40)
      )
        return false
      if (!str(s.name) || !str(s.route) || !str(s.device)) return false
      if (s.platform != null && !has(platforms, s.platform)) return false
      if (s.theme != null && !has(themes, s.theme)) return false
      if (s.breakpoint != null && !has(breakpoints, s.breakpoint)) return false
      if (s.deleted != null && typeof s.deleted !== 'boolean') return false
      if (s.variantOf != null && (!validKey(s.variantOf) || s.variantOf === key)) return false
    }
    const all = raw.screens as Record<string, Screen>
    for (const [key, s] of screens)
      if ((s as Raw).variantOf != null && wouldCycle(all, key, (s as Raw).variantOf as string)) return false
  }
  const lists = { ...entityLists, groups: null, redactions: null }
  for (const [k, kind] of Object.entries(lists) as [string, Kind | null][]) {
    const list = raw[k]
    if (list == null) continue
    if (!Array.isArray(list) || list.length > limits.list) return false
    for (const o of list)
      if (!plain(o) || (kind && !code(o.code, kind)) || !str(o.id, limits.id)) return false
  }
  if (raw.rules != null) {
    if (!plain(raw.rules)) return false
    const rules = Object.entries(raw.rules)
    if (rules.length > limits.list) return false
    for (const [key, r] of rules) if (!validKey(key) || !plain(r) || !code(r.code, 'RUL')) return false
  }
  return true
}

export function allocate(intent: Intent, kind: Kind): [string, Intent] {
  if (!has(kinds, kind)) throw new Error('Unknown intent kind ' + kind)
  const n = (intent.seq[kind] || 0) + 1
  if (n > limits.seq) throw new Error('No ' + kind + ' codes left in this project.')
  return [pad(kind, n), { ...intent, seq: { ...intent.seq, [kind]: n } }]
}

const current = (i: unknown): i is Intent =>
  plain(i) && i.schemaVersion === schemaVersion && plain(i.seq) && plain(i.screens)

/** Give every frame a screen record with a code, mark records of deleted frames
 * as orphans (kept for later review) and revive them if the frame returns.
 * Returns the same intent object when nothing changed. */
export function ensureScreens(project: ProjectLike): Intent {
  const intent = current(project.intent) ? project.intent : normalizeIntent(project.intent)
  let screens = intent.screens,
    seq = intent.seq.SCR,
    copied = false
  const edit = () => {
    if (!copied) screens = { ...screens }
    copied = true
  }
  const live = new Set<string>()
  for (const o of project.items) {
    if (o.type !== 'frame') continue
    const key = String(o.id)
    live.add(key)
    const s = screens[key]
    if (!s?.code) {
      if (seq >= limits.seq) continue
      edit()
      seq++
      screens[key] = { ...s, id: s?.id || uid(), code: pad('SCR', seq) }
    } else if (s.deleted) {
      edit()
      const { deleted, ...rest } = s
      screens[key] = rest
    }
  }
  for (const key in screens)
    if (!live.has(key) && !screens[key].deleted) {
      edit()
      screens[key] = { ...screens[key], deleted: true }
    }
  if (!copied) return intent
  return { ...intent, seq: { ...intent.seq, SCR: seq }, screens }
}

export function platformOf(f: Partial<Item>): Platform {
  const d = f.device || ''
  if (f.kind === 'web' || f.kind === 'browser') return 'web'
  if (f.kind === 'desktop') return 'desktop'
  if (/iphone|ipad|watch|apple/i.test(d)) return 'ios'
  if (/pixel|galaxy|android|samsung|oneplus|wear os/i.test(d)) return 'android'
  return 'other'
}
export function breakpointOf(f: Partial<Item>): Breakpoint {
  if (f.kind === 'phone' || f.kind === 'watch') return 'mobile'
  if (f.kind === 'tablet') return 'tablet'
  const w = f.w ?? 0
  return w && w < 600 ? 'mobile' : w && w < 1024 ? 'tablet' : 'desktop'
}
export const viewportOf = (f: Item) => Math.round(f.w) + '×' + Math.round(f.h) + ' ' + (f.unit || 'px')

/** Resolved metadata for one frame. Stored values win, frame values fill gaps. */
export function screenInfo(intent: Intent | null | undefined, frame: Item): ScreenInfo {
  const s = intent?.screens?.[String(frame.id)] || {}
  return {
    code: s.code || '',
    name: s.name || frame.name || '',
    route: s.route || '',
    platform: s.platform || platformOf(frame),
    viewport: s.viewport || viewportOf(frame),
    device: frame.device || s.device || '',
    theme: s.theme || 'light',
    breakpoint: s.breakpoint || breakpointOf(frame),
    variantOf: s.variantOf || '',
    notes: s.notes || '',
    deleted: !!s.deleted,
  }
}

/** New intent with one screen's fields changed. Empty values clear a field.
 * Codes and IDs are immutable. A self or cyclic variant link is ignored. */
export function setScreen(intent: Intent, frameId: Id, changes: Partial<Screen>): Intent {
  const key = String(frameId)
  const next: Raw = { ...intent.screens[key] }
  for (const [k, v] of Object.entries(changes)) {
    if (k === 'code' || k === 'id') continue
    if (k === 'variantOf' && v != null && v !== '' && wouldCycle(intent.screens, key, v as string)) continue
    if (v === '' || v == null) delete next[k]
    else next[k] = v
  }
  return { ...intent, screens: { ...intent.screens, [key]: cleanScreen(next) } }
}

/** Frames this screen may become a variant of: live, not itself, no cycle. */
export function variantChoices(intent: Intent, frames: Item[], frameId: Id) {
  return frames.filter((f) => String(f.id) !== String(frameId) && !wouldCycle(intent.screens, frameId, f.id))
}

// Normalized anchors: [x, y, w, h] in 0..1 relative to the frame. Moving or
// resizing the frame keeps them aligned with no extra writes.
const unit = (n: number) => clamp(Number.isFinite(n) ? n : 0, 0, 1) as number
export function toNormalizedPoint(p: Point, f: Rect): NPoint {
  return [unit((p.x - f.x) / (f.w || 1)), unit((p.y - f.y) / (f.h || 1))]
}
export function fromNormalizedPoint([x, y]: NPoint, f: Rect): Point {
  return { x: f.x + unit(x) * f.w, y: f.y + unit(y) * f.h }
}
export function toNormalized(r: Rect, f: Rect): NRect {
  const [x0, y0] = toNormalizedPoint(r, f)
  const [x1, y1] = toNormalizedPoint({ x: r.x + r.w, y: r.y + r.h }, f)
  return [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]
}
export function fromNormalized([x, y, w, h]: NRect, f: Rect): Rect {
  const x0 = unit(x),
    y0 = unit(y)
  return {
    x: f.x + x0 * f.w,
    y: f.y + y0 * f.h,
    w: (unit(x0 + unit(w)) - x0) * f.w,
    h: (unit(y0 + unit(h)) - y0) * f.h,
  }
}

// Relationship queries. Derived on demand, never stored.
const frameOf = (p: ProjectLike, id: Id) => p.items.find((o) => o.id === id && o.type === 'frame')
const intentOf = (p: ProjectLike) => (current(p.intent) ? p.intent : normalizeIntent(p.intent))
const aims = (o: Entity, id: Id) => o.target === id || (Array.isArray(o.targets) && o.targets.includes(id))

export function contains(p: ProjectLike, frameId: Id): Item[] {
  const f = frameOf(p, frameId)
  return f ? p.items.filter((o) => inFrame(o, f)) : []
}
/** Frame IDs reached from links on the frame or on layers inside it. */
export function navigatesTo(p: ProjectLike, frameId: Id): Id[] {
  const f = frameOf(p, frameId)
  if (!f) return []
  const frames = new Set(p.items.filter((o) => o.type === 'frame').map((o) => o.id))
  const out = new Set<Id>()
  for (const o of p.items)
    if (o.link != null && o.link !== frameId && frames.has(o.link) && (o === f || inFrame(o, f)))
      out.add(o.link)
  return [...out]
}
export const targets = (p: ProjectLike, id: Id) => intentOf(p).annotations.filter((a) => aims(a, id))
export const references = (p: ProjectLike, id: Id) => intentOf(p).references.filter((r) => aims(r, id))
export const protects = (p: ProjectLike, id: Id) => targets(p, id).filter((a) => a.action === 'Preserve')

const order = new Map<string, number>(RELATIONS.map((r, i) => [r, i]))
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Typed edges of the intent graph, sorted by relation order, then from, then to.
 * Entities are named by code where they have one (screens), otherwise by ID.
 * `from` and `to` filters accept either form. Relations without data yet
 * return no edges until their milestone adds it. */
export function edges(p: ProjectLike, q: { type?: Relation; from?: Id; to?: Id } = {}): Edge[] {
  const intent = ensureScreens(p)
  const name = (id: Id) => intent.screens[String(id)]?.code || String(id)
  const want = (t: Relation) => !q.type || q.type === t
  const frames = p.items.filter((o) => o.type === 'frame')
  const live = new Set(frames.map((f) => String(f.id)))
  const out: Edge[] = []
  if (want('contains'))
    for (const f of frames)
      for (const o of p.items)
        if (inFrame(o, f)) out.push({ type: 'contains', from: name(f.id), to: String(o.id) })
  if (want('navigates_to')) {
    const links = new Map<string, Edge & { data: { items: string[]; transitions: string[] } }>()
    for (const o of p.items) {
      if (o.link == null || !live.has(String(o.link))) continue
      const sources = o.type === 'frame' ? [o] : frames.filter((f) => inFrame(o, f))
      for (const s of sources.length ? sources : [o]) {
        const from = s.type === 'frame' ? name(s.id) : String(s.id),
          to = name(o.link)
        const key = from + '\n' + to
        if (!links.has(key))
          links.set(key, { type: 'navigates_to', from, to, data: { items: [], transitions: [] } })
        const d = links.get(key)!.data
        d.items.push(String(o.id))
        if (o.transition && !d.transitions.includes(o.transition)) d.transitions.push(o.transition)
      }
    }
    for (const e of links.values()) {
      e.data.items.sort(cmp)
      e.data.transitions.sort(cmp)
      out.push(e)
    }
  }
  if (want('variant_of'))
    for (const [key, s] of Object.entries(intent.screens))
      if (s.variantOf && live.has(key) && live.has(s.variantOf))
        out.push({ type: 'variant_of', from: name(key), to: name(s.variantOf) })
  const match = (v: string, id?: Id) => id == null || v === String(id) || v === name(id)
  return out
    .filter((e) => match(e.from, q.from) && match(e.to, q.to))
    .sort((a, b) => order.get(a.type)! - order.get(b.type)! || cmp(a.from, b.from) || cmp(a.to, b.to))
}
