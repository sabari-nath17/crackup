// Canonical schema for project.intent: types, constants, migration, validation
// and pure helpers. No React or DOM, so Node, Vite and a future MCP server share it.
// Erasable TypeScript only: no enums, namespaces or parameter properties.
//
// Boundaries (IndexedDB and localStorage load, file import, cloud unseal) call
// validIntent and canonicalProject. After that, in-memory intent is canonical,
// so ensureScreens can take a cheap fast path on every commit.
import { uid, clamp, inFrame } from './model.js'

export const schemaVersion = 1
export const kinds = ['SCR', 'ANN', 'REF', 'RUL', 'REV', 'CMP'] as const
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
export const codePattern = /^(SCR|ANN|REF|RUL|REV|CMP)-(\d{3,6})$/
// list: records per collection, also the screen record budget including tombstones.
// total: array elements and object keys anywhere in intent, including extension
// fields and newer-schema data. extra: entries in unknown v1 fields.
export const limits = {
  text: 200,
  notes: 4000,
  list: 20000,
  seq: 999999,
  id: 128,
  total: 500000,
  extra: 20000,
  future: 1000,
}

export type Kind = (typeof kinds)[number]
export type Platform = (typeof platforms)[number]
export type Theme = (typeof themes)[number]
export type Breakpoint = (typeof breakpoints)[number]
export type Relation = (typeof RELATIONS)[number]
export type EndpointKind = 'screen' | 'layer' | 'annotation' | 'reference' | 'rule' | 'revision' | 'component'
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
  components: Entity[]
  groups: Entity[]
  redactions: Entity[]
  // v1 extension fields are kept within limits.extra.
  [extension: string]: unknown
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
/** A typed graph edge. `from` and `to` are internal IDs (frame or layer IDs as
 * strings), qualified by their kind. Codes are display metadata only. */
export interface Edge {
  type: Relation
  from: string
  fromKind: EndpointKind
  fromCode?: string
  to: string
  toKind: EndpointKind
  toCode?: string
  data?: Record<string, unknown>
}
export interface EdgeQuery {
  type?: Relation
  from?: Id
  fromKind?: EndpointKind
  to?: Id
  toKind?: EndpointKind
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
type End = { kind: EndpointKind; id: string; code?: string }
const entityLists = { annotations: 'ANN', references: 'REF', revisions: 'REV', components: 'CMP' } as const
const plainLists = ['groups', 'redactions'] as const
const known = new Set([
  'schemaVersion',
  'seq',
  'screens',
  'rules',
  ...Object.keys(entityLists),
  ...plainLists,
])
const reserved = new Set(['__proto__', 'constructor', 'prototype'])

export const emptyIntent = (): Intent => ({
  schemaVersion,
  seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
  screens: {},
  annotations: [],
  references: [],
  rules: {},
  revisions: [],
  components: [],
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
  return m && (!kind || m[1] === kind) && +m[2] > 0 ? +m[2] : 0
}
const pad = (kind: Kind, n: number) => kind + '-' + String(n).padStart(3, '0')
const frameKeys = (items?: Item[]) =>
  items && new Set(items.filter((o) => o?.type === 'frame').map((o) => String(o.id)))

/** Count array elements and object keys, stopping once over budget. */
export function entries(value: unknown, budget = limits.total) {
  let n = 0
  const stack = [value]
  while (stack.length && n <= budget) {
    const v = stack.pop()
    const children = Array.isArray(v) ? v : plain(v) ? Object.values(v) : null
    if (!children) continue
    n += children.length
    if (n > budget) break
    for (const c of children) if (c && typeof c === 'object') stack.push(c)
  }
  return n
}

/** Routes are plain text shown in a form field, never markup or CSS. Edits and
 * imports use this same rule. Returns a reason, or '' when valid. */
export function routeProblem(v: unknown) {
  if (typeof v !== 'string') return 'Route must be text.'
  if (v.length > limits.text) return 'Use ' + limits.text + ' characters or fewer.'
  if (/[\u0000-\u001f\u007f]/.test(v)) return 'Remove tabs, line breaks and control characters.'
  return ''
}

/** True for intent written by a newer build. It is kept as opaque data. */
export const isFutureIntent = (raw: unknown) =>
  plain(raw) && Number.isInteger(raw.schemaVersion) && (raw.schemaVersion as number) > schemaVersion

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
  for (const k of ['name', 'device'] as const) {
    const v = text(s[k])
    if (v != null) out[k] = v
  }
  if (typeof s.route === 'string' && !routeProblem(s.route)) out.route = s.route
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

/** Keys that sit on a variantOf cycle. One iterative pass, linear in screens. */
export function variantCycles(screens: Record<string, unknown>) {
  const state = new Map<string, number>(),
    cyclic = new Set<string>()
  for (const key of Object.keys(screens)) {
    if (state.has(key)) continue
    const path: string[] = []
    let at: string | undefined = key
    while (at != null && plain(screens[at]) && !state.has(at)) {
      state.set(at, 1)
      path.push(at)
      const next: unknown = (screens[at] as Raw).variantOf
      at = typeof next === 'string' ? next : undefined
    }
    if (at != null && state.get(at) === 1)
      for (let i = path.indexOf(at); i < path.length; i++) cyclic.add(path[i])
    for (const k of path) state.set(k, 2)
  }
  return cyclic
}

// True when linking `from` as a variant of `to` would loop back to `from`.
// A single walk along `to`'s chain, bounded by the record count.
export function wouldCycle(screens: Record<string, Screen>, from: Id, to: Id) {
  const start = String(from),
    max = Object.keys(screens).length + 1
  let at: string | undefined = String(to)
  for (let n = 0; at != null && n <= max; n++) {
    if (at === start) return true
    at = screens[at]?.variantOf
  }
  return at != null
}

/** Accept missing, legacy, partial or damaged data and return the canonical
 * shape: lists and counters filled, screen IDs assigned, duplicate or invalid
 * codes removed (they are reissued later), seq at or above every code in use,
 * variant cycles and dangling links broken. With `items`, records whose key is
 * not a frame become tombstones. For a newer schema this is a lossy read-only
 * view, which must never be saved over the original. */
export function normalizeIntent(raw: unknown, items?: Item[]): Intent {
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
  const frames = frameKeys(items)
  if (plain(src.screens))
    for (const [key, s] of Object.entries(src.screens).slice(0, limits.list)) {
      if (!plain(s) || !validKey(key)) continue
      const screen = cleanScreen(s)
      if (!keep(screen as Raw, 'SCR')) delete screen.code
      if (!screen.id) screen.id = uid()
      if (frames && !frames.has(key)) screen.deleted = true
      out.screens[key] = screen
    }
  for (const s of Object.values(out.screens))
    if (s.variantOf != null && !out.screens[s.variantOf] && !frames?.has(s.variantOf)) delete s.variantOf
  // Break each cycle at one link: the first member found, keeping the others.
  const cyclic = variantCycles(out.screens)
  for (const key of cyclic) {
    if (!cyclic.has(key)) continue
    let at: string | undefined = key
    do {
      cyclic.delete(at)
      at = out.screens[at].variantOf
    } while (at != null && at !== key)
    delete out.screens[key].variantOf
  }
  for (const [k, kind] of Object.entries(entityLists) as [keyof typeof entityLists, Kind][]) {
    const list = src[k]
    if (Array.isArray(list))
      out[k] = list
        .filter(plain)
        .slice(0, limits.list)
        .map((o) => (keep(o, kind) ? (o as Entity) : strip(o)))
  }
  for (const k of plainLists) {
    const list = src[k]
    if (Array.isArray(list)) out[k] = list.filter(plain).slice(0, limits.list) as Entity[]
  }
  if (plain(src.rules))
    for (const [key, r] of Object.entries(src.rules).slice(0, limits.list))
      if (plain(r) && validKey(key)) out.rules[key] = keep(r, 'RUL') ? (r as Entity) : strip(r)
  let extra = 0
  for (const [k, v] of Object.entries(src)) {
    if (known.has(k) || !validKey(k)) continue
    extra += 1 + entries(v, limits.extra)
    if (extra <= limits.extra) out[k] = v
  }
  return out
}

/** Bounded check for untrusted input (imports, sync). With `items`, screen
 * keys must name a frame or be explicit tombstones. Gaps that canonicalProject
 * repairs (missing lists, low seq, missing IDs) pass. Newer schema versions pass
 * as opaque data within the entry budget. */
export function validIntent(raw: unknown, items?: Item[]): boolean {
  if (!plain(raw)) return false
  if (entries(raw) > limits.total) return false
  const v = raw.schemaVersion ?? 0
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > limits.future) return false
  if ((v as number) > schemaVersion) return true
  const str = (v: unknown, max = limits.text) => v == null || (typeof v === 'string' && v.length <= max)
  const used = new Set<unknown>()
  const code = (v: unknown, kind: Kind) => {
    if (v == null) return true
    if (!codeNumber(v, kind) || used.has(v)) return false
    used.add(v)
    return true
  }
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
    const frames = frameKeys(items)
    for (const [key, s] of screens) {
      if (!validKey(key) || !plain(s)) return false
      if (
        !code(s.code, 'SCR') ||
        !str(s.id, limits.id) ||
        !str(s.notes, limits.notes) ||
        !str(s.viewport, 40)
      )
        return false
      if (!str(s.name) || !str(s.device) || (s.route != null && routeProblem(s.route))) return false
      if (s.platform != null && !has(platforms, s.platform)) return false
      if (s.theme != null && !has(themes, s.theme)) return false
      if (s.breakpoint != null && !has(breakpoints, s.breakpoint)) return false
      if (s.deleted != null && typeof s.deleted !== 'boolean') return false
      if (frames && !frames.has(key) && s.deleted !== true) return false
      // A variant points at a screen record, or at a frame that gets one on load.
      const to = s.variantOf as string
      if (to != null && (!validKey(to) || to === key || !(plain(raw.screens[to]) || frames?.has(to))))
        return false
    }
    if (variantCycles(raw.screens).size) return false
  }
  const lists: [string, Kind | null][] = [
    ...(Object.entries(entityLists) as [string, Kind][]),
    ...plainLists.map((k): [string, null] => [k, null]),
  ]
  for (const [k, kind] of lists) {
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
  let extra = 0
  for (const [k, v] of Object.entries(raw)) {
    if (known.has(k) || k === 'version') continue
    if (!validKey(k)) return false
    extra += 1 + entries(v, limits.extra)
    if (extra > limits.extra) return false
  }
  return true
}

/** Cheap structural check that intent already has the canonical shape. */
export const isCanonical = (i: unknown): i is Intent =>
  plain(i) &&
  i.schemaVersion === schemaVersion &&
  plain(i.seq) &&
  kinds.every((k) => Number.isSafeInteger((i.seq as Raw)[k])) &&
  plain(i.screens) &&
  plain(i.rules) &&
  [...Object.keys(entityLists), ...plainLists].every((k) => Array.isArray(i[k]))

/** Boundary repair for a validated project. Returns the same object when its
 * intent is absent, from a newer schema, or already canonical. */
export function canonicalProject<P extends ProjectLike>(p: P): P {
  if (p?.intent == null || isFutureIntent(p.intent)) return p
  const intent = normalizeIntent(p.intent, p.items)
  return equal(intent, p.intent) ? p : { ...p, intent }
}
// Deep equality of JSON data, ignoring key order.
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]))
  if (!plain(a) || !plain(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
}

const capacity = () =>
  Object.assign(
    new Error('This sketch has issued every screen code it can hold. Add new frames to another sketch.'),
    {
      name: 'IntentCapacity',
    },
  )

export function allocate(intent: Intent, kind: Kind): [string, Intent] {
  if (!has(kinds, kind)) throw new Error('Unknown intent kind ' + kind)
  const n = (intent.seq[kind] || 0) + 1
  if (n > limits.seq) throw capacity()
  return [pad(kind, n), { ...intent, seq: { ...intent.seq, [kind]: n } }]
}

/** Raise every counter to at least `mark`, so codes issued on another history
 * branch are never handed out again. Returns the same intent if nothing rose. */
export function raiseSeq(intent: Intent, mark?: Partial<Record<Kind, number>>): Intent {
  if (!mark) return intent
  let seq: Record<Kind, number> | null = null
  for (const k of kinds)
    if ((mark[k] ?? 0) > intent.seq[k]) {
      seq ??= { ...intent.seq }
      seq[k] = mark[k]!
    }
  return seq ? { ...intent, seq } : intent
}

/** Give every frame a screen record with a code, mark records of deleted frames
 * as tombstones (kept for review) and revive them if the frame returns. When
 * records would exceed limits.list, unreferenced tombstones are compacted while
 * seq keeps their codes retired. Throws an IntentCapacity error rather than
 * leave a frame without a code. Returns the same intent object when nothing
 * changed. Callers must not pass newer-schema intent (see isFutureIntent). */
export function ensureScreens(project: ProjectLike): Intent {
  const intent = isCanonical(project.intent) ? project.intent : normalizeIntent(project.intent, project.items)
  let screens = intent.screens,
    seq = intent.seq.SCR,
    copied = false
  const edit = () => {
    if (!copied) screens = { ...screens }
    copied = true
  }
  const live = new Set<string>(),
    missing: string[] = []
  for (const o of project.items) {
    if (o.type !== 'frame') continue
    const key = String(o.id)
    live.add(key)
    const s = screens[key]
    if (!s?.code) missing.push(key)
    else if (s.deleted) {
      edit()
      const { deleted, ...rest } = s
      screens[key] = rest
    }
  }
  let count = 0
  for (const key in screens) {
    count++
    if (!live.has(key) && !screens[key].deleted) {
      edit()
      screens[key] = { ...screens[key], deleted: true }
    }
  }
  if (missing.length) {
    // Allocation is rare, so also guard against a counter below a code in use.
    for (const key in screens) seq = Math.max(seq, codeNumber(screens[key].code, 'SCR'))
    if (seq + missing.length > limits.seq) throw capacity()
    const over = count + missing.filter((k) => !screens[k]).length - limits.list
    if (over > 0) {
      edit()
      const held = new Set<string>()
      for (const s of Object.values(screens)) if (s.variantOf && !s.deleted) held.add(s.variantOf)
      for (const list of [intent.annotations, intent.references])
        for (const o of list) {
          if (o.target != null) held.add(String(o.target))
          if (Array.isArray(o.targets)) for (const t of o.targets) held.add(String(t))
        }
      let left = over
      for (const key of Object.keys(screens)) {
        if (!left) break
        if (screens[key].deleted && !held.has(key)) {
          delete screens[key]
          left--
        }
      }
      if (left) throw capacity()
    }
    edit()
    for (const key of missing)
      screens[key] = { ...screens[key], id: screens[key]?.id || uid(), code: pad('SCR', ++seq) }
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
 * Codes and IDs are immutable. Invalid routes, missing variant targets and
 * self or cyclic variant links are ignored. */
export function setScreen(intent: Intent, frameId: Id, changes: Partial<Screen>): Intent {
  const key = String(frameId)
  const next: Raw = { ...intent.screens[key] }
  for (const [k, v] of Object.entries(changes)) {
    if (k === 'code' || k === 'id') continue
    const clear = v === '' || v == null
    if (!clear && k === 'route' && routeProblem(v)) continue
    if (
      !clear &&
      k === 'variantOf' &&
      (!intent.screens[v as string] || wouldCycle(intent.screens, key, v as string))
    )
      continue
    if (clear) delete next[k]
    else next[k] = v
  }
  return { ...intent, screens: { ...intent.screens, [key]: cleanScreen(next) } }
}

/** Screens that may not become `frameId`'s variant target: itself and every
 * screen whose variant chain already reaches it. Linear via a reverse index. */
export function variantBlocked(screens: Record<string, Screen>, frameId: Id) {
  const back = new Map<string, string[]>()
  for (const [key, s] of Object.entries(screens))
    if (s.variantOf) {
      const list = back.get(s.variantOf)
      if (list) list.push(key)
      else back.set(s.variantOf, [key])
    }
  const blocked = new Set([String(frameId)]),
    stack = [String(frameId)]
  while (stack.length)
    for (const k of back.get(stack.pop()!) || [])
      if (!blocked.has(k)) {
        blocked.add(k)
        stack.push(k)
      }
  return blocked
}

/** Frames this screen may become a variant of: not itself and no cycle. */
export function variantChoices(intent: Intent, frames: Item[], frameId: Id) {
  const blocked = variantBlocked(intent.screens, frameId)
  return frames.filter((f) => !blocked.has(String(f.id)) && intent.screens[String(f.id)])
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

// Relationship queries. Derived on demand, never stored. They accept any
// validated intent, including partial and newer-schema data, without throwing.
const same = (a: unknown, b: unknown) => String(a) === String(b)
const frameOf = (p: ProjectLike, id: Id) => p.items.find((o) => same(o.id, id) && o.type === 'frame')
const readView = (p: ProjectLike): Intent =>
  isCanonical(p.intent)
    ? p.intent
    : isFutureIntent(p.intent)
      ? normalizeIntent(p.intent)
      : normalizeIntent(p.intent, p.items)
const aims = (o: Entity, id: Id) =>
  same(o.target, id) || (Array.isArray(o.targets) && o.targets.some((t) => same(t, id)))

export function contains(p: ProjectLike, frameId: Id): Item[] {
  const f = frameOf(p, frameId)
  return f ? p.items.filter((o) => inFrame(o, f)) : []
}
/** Frame IDs reached from links on the frame or on layers inside it. */
export function navigatesTo(p: ProjectLike, frameId: Id): Id[] {
  const f = frameOf(p, frameId)
  if (!f) return []
  const frames = new Map(p.items.filter((o) => o.type === 'frame').map((o) => [String(o.id), o.id]))
  const out = new Set<Id>()
  for (const o of p.items)
    if (o.link != null && !same(o.link, f.id) && frames.has(String(o.link)) && (o === f || inFrame(o, f)))
      out.add(frames.get(String(o.link))!)
  return [...out]
}
export const targets = (p: ProjectLike, id: Id) => readView(p).annotations.filter((a) => aims(a, id))
export const references = (p: ProjectLike, id: Id) => readView(p).references.filter((r) => aims(r, id))
export const protects = (p: ProjectLike, id: Id) => targets(p, id).filter((a) => a.action === 'Preserve')

const order = new Map<string, number>(RELATIONS.map((r, i) => [r, i]))
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Typed edges of the intent graph: edges(project, { type?, from?, fromKind?, to?, toKind? }).
 * Endpoints are internal IDs with a kind, and filters match those. Screen codes
 * appear as fromCode and toCode. Edges with the same endpoints are merged, and
 * the list is sorted by relation order, then from kind and ID, then to kind and
 * ID, so the same project always yields the same output. Relations whose data
 * arrives in a later milestone return no edges yet; names and shape are fixed. */
export function edges(p: ProjectLike, q: EdgeQuery = {}): Edge[] {
  let intent = readView(p)
  if (!isFutureIntent(p.intent))
    try {
      intent = ensureScreens({ ...p, intent })
    } catch {
      // At capacity, uncoded frames simply have no display code.
    }
  const screen = (id: Id): End => {
    const code = intent.screens[String(id)]?.code
    return code ? { kind: 'screen', id: String(id), code } : { kind: 'screen', id: String(id) }
  }
  const layer = (id: Id): End => ({ kind: 'layer', id: String(id) })
  const want = (t: Relation) => !q.type || q.type === t
  const frames = p.items.filter((o) => o.type === 'frame')
  const live = new Set(frames.map((f) => String(f.id)))
  const out: Edge[] = []
  const push = (type: Relation, a: End, b: End, data?: Record<string, unknown>) => {
    const e: Edge = { type, from: a.id, fromKind: a.kind, to: b.id, toKind: b.kind }
    if (a.code) e.fromCode = a.code
    if (b.code) e.toCode = b.code
    if (data) e.data = data
    out.push(e)
  }
  if (want('contains'))
    for (const f of frames)
      for (const o of p.items) if (inFrame(o, f)) push('contains', screen(f.id), layer(o.id))
  if (want('navigates_to')) {
    const links = new Map<string, { items: string[]; transitions: string[] }>()
    for (const o of p.items) {
      if (o.link == null || !live.has(String(o.link))) continue
      const sources = o.type === 'frame' ? [o] : frames.filter((f) => inFrame(o, f))
      for (const s of sources.length ? sources : [o]) {
        const a = s.type === 'frame' ? screen(s.id) : layer(s.id),
          b = screen(o.link)
        const key = a.kind + '\n' + a.id + '\n' + b.id
        let d = links.get(key)
        if (!d) {
          d = { items: [], transitions: [] }
          links.set(key, d)
          push('navigates_to', a, b, d)
        }
        d.items.push(String(o.id))
        if (o.transition && !d.transitions.includes(o.transition)) d.transitions.push(o.transition)
      }
    }
    for (const d of links.values()) {
      d.items.sort(cmp)
      d.transitions.sort(cmp)
    }
  }
  if (want('variant_of')) {
    // Never report a cycle, even from intent that skipped a boundary.
    const cyclic = variantCycles(intent.screens)
    for (const [key, s] of Object.entries(intent.screens))
      if (s.variantOf && live.has(key) && live.has(s.variantOf) && !cyclic.has(key))
        push('variant_of', screen(key), screen(s.variantOf))
  }
  const match = (v: string, kind: EndpointKind, id?: Id, k?: EndpointKind) =>
    (id == null || v === String(id)) && (k == null || kind === k)
  return out
    .filter((e) => match(e.from, e.fromKind, q.from, q.fromKind) && match(e.to, e.toKind, q.to, q.toKind))
    .sort(
      (a, b) =>
        order.get(a.type)! - order.get(b.type)! ||
        cmp(a.fromKind, b.fromKind) ||
        cmp(a.from, b.from) ||
        cmp(a.toKind, b.toKind) ||
        cmp(a.to, b.to),
    )
}
