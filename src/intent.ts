// Canonical schema for project.intent: types, constants, migration, validation
// and pure helpers. No React or DOM, so Node, Vite and a future MCP server share it.
// Erasable TypeScript only: no enums, namespaces or parameter properties.
//
// Boundaries (IndexedDB and localStorage load, file import, cloud unseal) call
// validIntent and canonicalProject. After that, in-memory intent is canonical,
// so ensureScreens can take a cheap fast path on every commit.
import { uid, clamp, inFrame } from './model.js'
import { checkIntentData, isRaster } from './safeData.js'

export const schemaVersion = 5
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
// Annotation vocabulary. Defaults: action Change, status open, flexible, normal priority.
export const actions = [
  'Change',
  'Add',
  'Remove',
  'Replace',
  'Move',
  'Resize',
  'Restyle',
  'Match',
  'Preserve',
  'Connect',
  'Explain',
  'Question',
] as const
export const priorities = ['low', 'normal', 'high'] as const
export const statuses = ['open', 'in_review', 'approved', 'reopened', 'needs_adjustment'] as const
export const scopes = ['visual', 'layout', 'logic', 'accessibility'] as const
// M7: Verification results for implementation review.
export const verificationResults = ['approved', 'needs_adjustment', 'reopened'] as const
// M12: Guest review statuses
export const reviewStatuses = ['approved', 'request_changes'] as const
// Suggested property chips. Custom properties match propertyPattern.
export const properties = [
  'layout',
  'spacing',
  'size',
  'position',
  'color',
  'typography',
  'copy',
  'icon',
  'image',
  'border',
  'shadow',
  'state',
  'motion',
  'behavior',
  'data',
] as const
export const propertyPattern = /^[a-z][a-z0-9 _-]{0,39}$/i
// A replacement screenshot whose aspect ratio differs by more than this raises a warning.
export const alignmentThreshold = 0.05
// References and their links (schema 3).
export const refKinds = [
  'screenshot',
  'image',
  'website',
  'component',
  'typography',
  'palette',
  'rule',
  'code',
] as const
export const traitGroups = [
  { name: 'Structure and form', traits: ['layout', 'spacing', 'density', 'hierarchy'] },
  {
    name: 'Visual styling',
    traits: ['typography', 'colors', 'radius', 'borders', 'shadows', 'iconography'],
  },
  { name: 'Behaviour', traits: ['motion', 'interaction'] },
] as const
export const traits = traitGroups.flatMap((g) => g.traits)
// component and state targets are reserved for M9.
export const linkTargets = ['screen', 'annotation', 'component', 'state'] as const
export const linkScopes = ['target', 'variants'] as const
// Design memory (M4). Levels in precedence order, least to most specific.
export const ruleLevels = ['project', 'group', 'screen', 'component', 'instance', 'region', 'state'] as const
export const ruleCategories = [
  'colors',
  'typography',
  'spacing',
  'geometry',
  'layout',
  'elevation',
  'motion',
  'iconography',
  'accessibility',
  'responsive',
  'component',
  'negative',
] as const
export const ruleStatuses = ['proposed', 'approved'] as const
// Rule keys are dotted lowercase paths, such as `brand.primary` or `radius.card`.
export const ruleKeyPattern = /^[a-z0-9]+(?:\.[a-z0-9]+)*$/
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
  affects: 24,
  ink: 2000,
  source: 2000,
  ruleValue: 2000,
  ruleKey: 80,
  history: 20,
  groupName: 80,
}

export type Kind = (typeof kinds)[number]
export type Platform = (typeof platforms)[number]
export type Theme = (typeof themes)[number]
export type Breakpoint = (typeof breakpoints)[number]
export type Relation = (typeof RELATIONS)[number]
export type Action = (typeof actions)[number]
export type Priority = (typeof priorities)[number]
export type Status = (typeof statuses)[number]
export type Scope = (typeof scopes)[number]
export type EndpointKind =
  'screen' | 'layer' | 'annotation' | 'reference' | 'rule' | 'revision' | 'component' | 'state' | 'instance'
export type RefKind = (typeof refKinds)[number]
export type Trait = (typeof traits)[number]
export type LinkTarget = (typeof linkTargets)[number]
export type LinkScope = (typeof linkScopes)[number]
export type RuleLevel = (typeof ruleLevels)[number]
export type RuleCategory = (typeof ruleCategories)[number]
export type RuleStatus = (typeof ruleStatuses)[number]
export type VerificationResult = (typeof verificationResults)[number]
export type ReviewStatus = (typeof reviewStatuses)[number]
/** A design decision. `scope.target` is '' at project level, a group ID, a
 * frame ID (screen), an annotation ID (region) or a reserved component,
 * instance or state ID. Negative rules (category `negative`) carry free text in
 * `value`, have no key and never collide. Editing an approved rule's value
 * bumps `version` and keeps prior values in `history` (newest last, bounded). */
export interface Rule {
  id: string
  code: string
  scope: { level: RuleLevel; target: string }
  category: RuleCategory
  key: string
  value: string
  note?: string
  source?: { ref: string }
  status: RuleStatus
  version: number
  history?: { version: number; value: string; updated: number }[]
  /** Explicitly wins over same-level rules with the same key. */
  overrides?: true
  /** The W3C design token `$type` this rule came from or exports as. */
  tokenType?: string
  /** A token alias such as `{colors.brand}`, kept as written. `value` holds its resolution. */
  alias?: string
  /** Set when an imported value was unsafe and removed. */
  valueRemoved?: true
  created: number
  updated: number
}
/** A named set of screens. A screen may belong to several groups. */
export interface Group {
  id: string
  name: string
  screens: string[]
}
/** A layer (image or frame) used as a reference. `crop` is the reference's own
 * sub-region of the item, [x, y, w, h] in 0..1, independent of any artwork crop.
 * `orphaned` is set exactly while the item is missing. */
export interface Reference {
  id: string
  code: string
  item: string
  kind: RefKind
  source?: string
  /** Set when an imported source could not be used and was removed. */
  sourceRemoved?: true
  title: string
  crop?: NRect
  orphaned?: true
  created: number
  updated: number
}
/** A reference applied to a target. `adopt` lists traits in canonical order. An
 * empty list links the reference as context only. `scope: 'variants'` also
 * applies the link to the target screen's variants. */
export interface Link {
  id: string
  ref: string
  target: { kind: LinkTarget; id: string }
  adopt: Trait[]
  note?: string
  scope: LinkScope
}
/** M12: One entry in an annotation's review thread: a guest's comment, a decision
 * (approved or changes requested) or both. Append-only history in intent.reviews;
 * a guest can add entries and change nothing else. */
export interface Review {
  id: string
  annotation: string
  guest: string
  status?: ReviewStatus
  comment?: string
  created: number
  updated: number
}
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
  // Aspect ratio (width / height) of the screenshot the annotations were placed on.
  aspect?: number
  // Present while a replacement screenshot drifts more than 5% from `aspect`.
  alignment?: Alignment
}
export interface Alignment {
  previous: number
  next: number
  dismissed?: true
}
/** A semantic annotation on one screen. `region` is [x, y, w, h] in 0..1 of the
 * frame; a pin has w = h = 0. `orphaned` is set while its frame does not exist. */
export interface Annotation {
  id: string
  code: string
  screen: string
  region: NRect
  action: Action
  text: string
  strict: boolean
  priority: Priority
  status: Status
  affects: string[]
  protects: Scope[]
  // Preserve only: properties that must not change. Empty means every property.
  protectedProperties: string[]
  ink: string[]
  orphaned?: true
  created: number
  updated: number
}
/** M7: A screen revision for implementation review. The image is a data URL
 * validated as a raster format. Revisions are stored in intent.revisions and
 * create `supersedes` edges to their screen. */
export interface Revision {
  id: string
  code: string
  screen: string
  image: string
  created: number
  note?: string
  /** Checklist items ticked on this revision, by key (protect:ANN-001, accept:...). */
  checked?: string[]
}
/** M7: A verification record for an annotation's implementation status. Stored
 * in intent.verifications and creates `verifies` edges from verification to annotation. */
export interface Verification {
  id: string
  annotation: string
  revision: string
  result: VerificationResult
  note?: string
  created: number
}
/** M8: one agent's report on an annotation, imported from the MCP staging file. */
export const agentReportStatuses = ['completed', 'blocked', 'skipped'] as const
export interface AgentReport {
  status: (typeof agentReportStatuses)[number]
  note: string
  at: string
}
export const agentReportLimits = { note: 4000, at: 40, entries: 20000 }
const agentReportKey = /^ANN-\d{3,6}$/
const agentReportOk = (o: unknown) =>
  plain(o) &&
  has(agentReportStatuses, o.status) &&
  typeof o.note === 'string' &&
  o.note.length <= agentReportLimits.note &&
  typeof o.at === 'string' &&
  o.at.length <= agentReportLimits.at
/** M8: canonical agent reports, keyed by annotation code in code order, or undefined when none. */
function cleanAgentReports(v: unknown): Record<string, AgentReport> | undefined {
  if (!plain(v)) return undefined
  const keys = Object.keys(v)
    .filter((k) => agentReportKey.test(k) && agentReportOk(v[k]))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)) || (a < b ? -1 : a > b ? 1 : 0))
  if (!keys.length) return undefined
  const out: Record<string, AgentReport> = {}
  for (const k of keys) {
    const o = v[k] as Raw
    out[k] = { status: o.status as AgentReport['status'], note: o.note as string, at: o.at as string }
  }
  return out
}

// M9: Component library, states and motion. Stored in intent.components (CMP codes).
export const componentCategories = [
  'navigation',
  'inputs',
  'display',
  'feedback',
  'overlays',
  'motion',
  'commerce',
  'layout',
] as const
/** Every state of spec §10.1: interaction, data, disclosure, validation, motion and context. */
export const componentStates = [
  'default',
  'hover',
  'pressed',
  'focused',
  'enabled',
  'disabled',
  'loading',
  'populated',
  'empty',
  'error',
  'selected',
  'unselected',
  'indeterminate',
  'collapsed',
  'expanded',
  'valid',
  'invalid',
  'submitting',
  'completed',
  'active',
  'inactive',
  'hidden',
  'entering',
  'visible',
  'exiting',
  'light',
  'dark',
  'desktop',
  'tablet',
  'mobile',
] as const
export const motionTriggers = ['click', 'hover', 'focus', 'scroll', 'swipe'] as const
export const easingCurves = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'spring'] as const
export const interruptionBehaviors = ['jump', 'reverse', 'complete'] as const
export type ComponentCategory = (typeof componentCategories)[number]
export type ComponentState = (typeof componentStates)[number]
export type MotionTrigger = (typeof motionTriggers)[number]
export type EasingCurve = (typeof easingCurves)[number]
export type InterruptionBehavior = (typeof interruptionBehaviors)[number]
/** Props are plain data: strings, finite numbers, booleans and short lists of those. */
export type PropValue = string | number | boolean | (string | number | boolean)[]
export type Props = Record<string, PropValue>

/** One state of a component. Reference links to a state are intent links of kind `state`. */
export interface StateSpec {
  instruction?: string
  /** Prop changes in this state, as a diff over the resolved props. */
  props?: Props
}
/** A transition between two states of a component (`transitions_to`). */
export interface MotionSpec {
  trigger: MotionTrigger
  from: ComponentState
  to: ComponentState
  animation: string
  durationMs: number
  easing: EasingCurve
  interruption: InterruptionBehavior
  keyboard?: string
  reducedMotion: boolean
  /** A screen ID the transition navigates to (`navigates_to`). */
  navigatesTo?: string
}
/** One placement of a component on a screen (`instance_of`). */
export interface ComponentInstance {
  id: string
  screen: string
  /** Normalized [x, y, w, h] on the screen. */
  region: NRect
}
export interface Component {
  id: string
  code: string
  /** A registry ID, or the URL of an external reference (never rendered live). */
  source: string
  category: ComponentCategory
  name: string
  /** The upstream props as first placed. */
  props: Props
  /** Only the props the user changed. Exports carry just this diff. */
  overrides: Props
  states: Partial<Record<ComponentState, StateSpec>>
  motion: MotionSpec[]
  instances: ComponentInstance[]
  /** Per-instance prop changes, by instance ID. An instance with an entry stops following the component's overrides for those props. */
  instanceOverrides: Record<string, Props>
  created: number
  updated: number
}

/** M10: DOM context of one element on a captured page (see `src/bridge.js`). */
export interface CaptureElement {
  sel: string
  tag: string
  role: string
  box: NRect
  px?: [number, number, number, number]
  styles?: Record<string, string>
  parent?: { tag: string; display: string; direction: string; columns: string }
  sensitive?: true
  text?: string
  label?: string
  testid?: string
  type?: string
  attrs?: [string, string][]
}
/** M10: what the browser extension recorded about a captured screen. */
export interface CaptureRecord {
  source: 'extension'
  mode: (typeof captureModes)[number]
  captured: number
  step?: number
  label?: string
  url?: string
  route?: string
  title?: string
  viewport?: { width: number; height: number } | null
  dpr?: number
  theme?: 'light' | 'dark'
  elements?: CaptureElement[]
  image?: { w: number; h: number }
}
export const captureModes = ['viewport', 'fullpage', 'element', 'region', 'delayed', 'responsive', 'sequential'] as const
const captureStyleKeys = ['color', 'background', 'font', 'size', 'weight', 'line', 'padding', 'margin', 'radius', 'display', 'position']
const optStr = (v: unknown, max: number) => v === undefined || (typeof v === 'string' && v.length <= max)
const finite = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const only = (o: Raw, keys: string[]) => Object.keys(o).every((k) => keys.includes(k))
const nums = (v: unknown, min: number, max: number) => Array.isArray(v) && v.length === 4 && v.every((n) => finite(n, min, max))
function captureElementOk(e: unknown) {
  if (!plain(e) || !only(e, ['sel', 'tag', 'role', 'box', 'px', 'styles', 'parent', 'sensitive', 'text', 'label', 'testid', 'type', 'attrs'])) return false
  if (typeof e.sel !== 'string' || !e.sel || e.sel.length > 240) return false
  if (typeof e.tag !== 'string' || !/^[a-z][a-z0-9-]{0,29}$/.test(e.tag) || !optStr(e.role, 30) || !nums(e.box, 0, 1)) return false
  if (e.px !== undefined && !nums(e.px, -1e6, 1e6)) return false
  if (e.styles !== undefined && (!plain(e.styles) || !Object.entries(e.styles).every(([k, v]) => captureStyleKeys.includes(k) && optStr(v, 60))))
    return false
  if (e.parent !== undefined && (!plain(e.parent) || !only(e.parent, ['tag', 'display', 'direction', 'columns']) || !Object.values(e.parent).every((v) => optStr(v, 60))))
    return false
  if (e.sensitive !== undefined && e.sensitive !== true) return false
  if (![optStr(e.text, 80), optStr(e.label, 80), optStr(e.testid, 80), optStr(e.type, 20)].every(Boolean)) return false
  if (e.attrs !== undefined && (!Array.isArray(e.attrs) || e.attrs.length > 12 || !e.attrs.every((a) => Array.isArray(a) && a.length === 2 && optStr(a[0], 40) && typeof a[0] === 'string' && optStr(a[1], 80) && typeof a[1] === 'string')))
    return false
  return true
}
/** M10: the shape the bridge writes for one captured screen. Anything else is malformed. */
export function captureOk(o: unknown) {
  if (!plain(o) || !only(o, ['source', 'mode', 'captured', 'step', 'label', 'url', 'route', 'title', 'viewport', 'dpr', 'theme', 'elements', 'image'])) return false
  if (o.source !== 'extension' || !has(captureModes, o.mode) || !finite(o.captured, 0, Number.MAX_SAFE_INTEGER)) return false
  if (o.step !== undefined && !(Number.isInteger(o.step) && finite(o.step, 1, 100))) return false
  if (![optStr(o.label, 80), optStr(o.url, 300), optStr(o.route, 200), optStr(o.title, 120)].every(Boolean)) return false
  if (o.viewport !== undefined && o.viewport !== null) {
    const vp = o.viewport
    if (!plain(vp) || !only(vp, ['width', 'height']) || !Number.isInteger(vp.width) || !Number.isInteger(vp.height) || !finite(vp.width, 1, 20000) || !finite(vp.height, 1, 20000))
      return false
  }
  if (o.dpr !== undefined && !finite(o.dpr, 0.5, 8)) return false
  if (o.theme !== undefined && o.theme !== 'light' && o.theme !== 'dark') return false
  if (o.elements !== undefined && (!Array.isArray(o.elements) || o.elements.length > 40 || !o.elements.every(captureElementOk))) return false
  if (o.image !== undefined && (!plain(o.image) || !only(o.image, ['w', 'h']) || !finite(o.image.w, 0, 30000) || !finite(o.image.h, 0, 30000))) return false
  return true
}
/** M10: every frame-keyed capture record is well formed, within the old extra-field budget. */
export function capturesOk(v: unknown) {
  return plain(v) && entries(v, limits.extra) <= limits.extra && Object.entries(v).every(([k, r]) => validKey(k) && captureOk(r))
}
/** M11: a bounded audio note attached to an annotation (see `src/voice.js`). */
export interface VoiceNote {
  mime: string
  data: string
  ms: number
}
export const voiceLimits = { bytes: 500 * 1024, ms: 60000, count: 20, total: 4 * 1024 * 1024 }
const audioUrl = /^data:audio\/(?:webm|ogg|mp4|mpeg|wav|x-m4a)(?:;codecs=[a-z0-9.]+)?;base64,[A-Za-z0-9+/]+={0,2}$/i
/** Decoded size in bytes of a base64 data URL. */
export function dataUrlSize(dataUrl: unknown) {
  if (!dataUrl || typeof dataUrl !== 'string') return 0
  const idx = dataUrl.indexOf(',')
  if (idx === -1) return 0
  const data = dataUrl.slice(idx + 1)
  const padding = (data.match(/=/g) || []).length
  return Math.floor((data.length * 3) / 4) - padding
}
/** True when `v` is a well-formed, bounded voice note: a base64 audio data URL only. */
export function validVoice(v: unknown): v is VoiceNote {
  return (
    plain(v) &&
    (v.mime === undefined || (typeof v.mime === 'string' && /^audio\/[a-z0-9.+-]{1,40}$/i.test(v.mime))) &&
    typeof v.data === 'string' &&
    v.data.length <= voiceLimits.bytes * 1.4 &&
    audioUrl.test(v.data) &&
    dataUrlSize(v.data) <= voiceLimits.bytes &&
    typeof v.ms === 'number' &&
    Number.isFinite(v.ms) &&
    v.ms >= 0 &&
    v.ms <= voiceLimits.ms + 500
  )
}
/** M11: every note is valid and the sketch stays within the count and total size. */
export function voiceOk(v: unknown) {
  if (!plain(v)) return false
  const notes = Object.entries(v)
  if (notes.length > voiceLimits.count) return false
  let total = 0
  for (const [k, n] of notes) {
    if (!validKey(k) || !validVoice(n) || !only(n as unknown as Raw, ['mime', 'data', 'ms'])) return false
    total += dataUrlSize(n.data)
  }
  return total <= voiceLimits.total
}
const sortedRecord = <T>(v: Record<string, T>) => Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
export interface Entity {
  id?: string
  code?: string
  [key: string]: unknown
}
export interface Intent {
  schemaVersion: typeof schemaVersion
  seq: Record<Kind, number>
  screens: Record<string, Screen>
  annotations: Annotation[]
  references: Reference[]
  links: Link[]
  rules: Record<string, Rule>
  revisions: Revision[]
  components: Component[]
  groups: Group[]
  redactions: Redaction[]
  verifications: Verification[]
  /** M8: the latest agent report per annotation code. Optional, absent when empty. */
  agentReports?: Record<string, AgentReport>
  reviews: Review[] // M12: guest review comments and approvals
  /** M10: page context of captured screens, keyed by frame ID. Optional, typed from v5. */
  extensionCaptures?: Record<string, CaptureRecord>
  /** M11: one voice note per annotation, keyed by annotation ID. Optional, typed from v5. */
  voice?: Record<string, VoiceNote>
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
const entityLists = { revisions: 'REV', components: 'CMP' } as const // revisions: see cleanRevision (M7)
const plainLists = [] as const
const known = new Set([
  'schemaVersion',
  'seq',
  'screens',
  'rules',
  'groups',
  'annotations',
  'references',
  'links',
  'verifications',
  'agentReports',
  'extensionCaptures',
  'voice',
  'acks',
  'redactions', // M6
  'reviews', // M12
  ...Object.keys(entityLists),
  ...plainLists,
])
/** A compile issue the user accepted: its code, the codes it is about and any
 * discriminator (`W-LINK-CONFLICT:REF-001,REF-002,SCR-001:colors`). */
export const ackPattern = /^[EW]-[A-Z][A-Z-]{1,40}:[\w.,:-]{0,240}$/
export const ackLimit = 2000
const cleanAcks = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === 'string' && ackPattern.test(k)))].sort().slice(0, ackLimit) : []
/** Intent with these acknowledged compile issues, sorted; none removes the field. */
export function setAcks(intent: Intent, keys: string[]): Intent {
  const acks = cleanAcks(keys)
  const { acks: _old, ...rest } = intent as Intent & { acks?: string[] }
  if (sameJson(_old || [], acks)) return intent
  return withinBudget((acks.length ? { ...rest, acks } : rest) as Intent)
}
const reserved = new Set(['__proto__', 'constructor', 'prototype'])

export const emptyIntent = (): Intent => ({
  schemaVersion,
  seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
  screens: {},
  annotations: [],
  references: [],
  links: [],
  rules: {},
  revisions: [],
  components: [],
  groups: [],
  redactions: [],
  verifications: [],
  reviews: [], // M12
})

const plain = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = limits.text) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const has = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)
export const validKey = (k: unknown): k is string =>
  typeof k === 'string' && /^[\w.-]{1,128}$/.test(k) && !reserved.has(k)
/** IDs for a list read from storage. Valid unique IDs are kept verbatim. Every
 * valid ID in the input is reserved before any new one is assigned, so a
 * generated ID (`base-N`) never takes a record's existing identity. Reads never
 * invent random IDs, so one file always opens to the same records. */
export function assignIds(raw: unknown[], base: string): string[] {
  const reserved = new Set(raw.filter(validKey))
  const used = new Set<string>()
  return raw.map((id, n) => {
    if (validKey(id) && !used.has(id)) {
      used.add(id)
      return id
    }
    let k = n + 1,
      next = base + '-' + k
    while (reserved.has(next) || used.has(next)) next = base + '-' + ++k
    used.add(next)
    return next
  })
}
const codeNumber = (code: unknown, kind?: Kind) => {
  const m = typeof code === 'string' ? codePattern.exec(code) : null
  return m && (!kind || m[1] === kind) && +m[2] > 0 ? +m[2] : 0
}
const pad = (kind: Kind, n: number) => kind + '-' + String(n).padStart(3, '0')
/** The one accepted spelling of a code: at least three digits, no extra leading
 * zeros. ANN-001 is canonical, ANN-0001 is an alias of it. Returns '' if invalid. */
export const canonicalCode = (code: unknown, kind: Kind) => {
  const n = codeNumber(code, kind)
  return n ? pad(kind, n) : ''
}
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
const clean = new WeakMap<object, { items?: unknown; ok: boolean; reason: OpaqueReason; n?: Intent }>()
export type OpaqueReason = '' | 'newer' | 'older' | 'capacity' | 'lossy'
/** True when older intent migrates without losing a record or a relationship
 * and its canonical form fits the budget. Every migrated link must survive
 * canonicalization with its target kind and ID, and no v2 target may name both
 * an annotation and a screen. With `items`, frames count as screens. Cached. */
export function upgradesCleanly(raw: unknown, items?: Item[]): boolean {
  const why = opaqueReason(raw, items)
  return why === '' || why === 'newer'
}
// Intent this build produced by canonicalization. Only these skip the survival
// check: a complete-looking shape (isCanonical) proves nothing about storage.
const verified = new WeakSet<object>()
// The items each verified intent was canonicalized against. Records such as
// annotation ink and reference items are cleaned against them.
const verifiedWith = new WeakMap<object, unknown>()
const costs = new WeakMap<object, number>()

/** The survival invariant, run on every incoming intent at every boundary (load,
 * import, cloud, and every edit through applyIntent). Canonicalization may
 * repair shapes, but it must keep every record of `m` (the migrated input) under
 * its kind and ID, and every relationship that pointed at something must still
 * point at the same thing. Returns '' when that holds; otherwise why not:
 * `capacity` when a record was lost for want of a code, else `lossy`.
 * A relationship to an ID that two records share is ambiguous, so it is lossy too. */
export function preserves(m: Raw, n: Intent, items?: Item[]): OpaqueReason {
  const lost = (kind?: Kind): OpaqueReason => (kind && n.seq[kind] >= limits.seq ? 'capacity' : 'lossy')
  const list = (v: unknown) => (Array.isArray(v) ? (v.filter(plain).slice(0, limits.list) as Raw[]) : [])
  const counts = (ids: unknown[]) => {
    const c = new Map<string, number>()
    for (const id of ids) if (validKey(id)) c.set(id, (c.get(id) || 0) + 1)
    return c
  }
  const frames = frameKeys(items)
  const screens = plain(m.screens) ? m.screens : {}
  const isScreen = (k: unknown) => validKey(k) && ((Object.hasOwn(screens, k) && plain(screens[k])) || !!frames?.has(k))
  const A = list(m.annotations),
    R = list(m.references),
    G = list(m.groups),
    L = list(m.links),
    RED = list(m.redactions),
    REV = list(m.reviews) // M12
  const rules = plain(m.rules)
    ? (Object.entries(m.rules)
        .slice(0, limits.list)
        .filter(([k, r]) => validKey(k) && plain(r)) as [string, Raw][])
    : []
  // Every record is still there. Lists keep their order, so records align by index.
  if (n.annotations.length !== A.length) return lost('ANN')
  if (n.references.length !== R.length) return lost('REF')
  if (n.groups.length !== G.length) return lost()
  if (n.redactions.length !== RED.length) return lost()
  if (n.reviews.length !== REV.length) return lost() // M12
  if (Object.keys(n.rules).length !== rules.length) return lost('RUL')
  for (const [k, sc] of Object.entries(screens).slice(0, limits.list))
    if (validKey(k) && plain(sc) && !n.screens[k]) return lost('SCR')
  // Valid unique IDs are kept verbatim.
  const aIds = counts(A.map((o) => o.id)),
    rIds = counts(R.map((o) => o.id)),
    gIds = counts(G.map((o) => o.id)),
    redIds = counts(RED.map((o) => o.id)),
    revIds = counts(REV.map((o) => o.id)), // M12
    ruleIds = counts(rules.map(([k, r]) => (validKey(r.id) ? r.id : k)))
  const unique = (c: Map<string, number>, id: unknown) => validKey(id) && c.get(id) === 1
  const kept = (raw: Raw[], out: { id: string }[], c: Map<string, number>) =>
    raw.every((o, i) => !unique(c, o.id) || out[i].id === o.id)
  if (
    !kept(A, n.annotations, aIds) ||
    !kept(R, n.references, rIds) ||
    !kept(G, n.groups, gIds) ||
    !kept(RED, n.redactions, redIds) ||
    !kept(REV, n.reviews, revIds) // M12
  )
    return 'lossy'
  // M9: every component is kept, under its ID, with its code, instances and placements.
  const C = list(m.components)
  if (n.components.length !== C.length) return lost('CMP')
  const cIds = counts(C.map((o) => o.id))
  for (const [i, c] of C.entries()) {
    if (unique(cIds, c.id) && n.components[i].id !== c.id) return 'lossy'
    const ins = (Array.isArray(c.instances) ? c.instances.filter(plain) : []) as Raw[]
    const out = new Map(n.components[i].instances.map((x) => [x.id, x]))
    for (const x of ins) {
      if (!validKey(x.screen)) continue
      const same = validKey(x.id) ? out.get(x.id) : undefined
      if (validKey(x.id) && (!same || same.screen !== x.screen)) return 'lossy'
    }
    // Each state and motion record that held something still does.
    if (plain(c.states))
      for (const s of componentStates) if (plain(c.states[s]) && Object.keys(c.states[s] as Raw).length && !n.components[i].states[s] && stateHolds(c.states[s] as Raw)) return 'lossy'
    if (Array.isArray(c.motion) && n.components[i].motion.length !== Math.min(c.motion.filter(plain).length, MOTION_MAX)) return 'lossy'
  }
  for (const id of ruleIds.keys()) if (ruleIds.get(id) === 1 && !n.rules[id]) return 'lossy'
  // Every relationship that pointed at something still points at the same thing.
  for (const [i, a] of A.entries()) if (validKey(a.screen) && n.annotations[i].screen !== a.screen) return 'lossy'
  for (const [i, red] of RED.entries()) if (validKey(red.screen) && n.redactions[i].screen !== red.screen) return 'lossy'
  for (const [i, r] of R.entries()) if (validKey(r.item) && n.references[i].item !== r.item) return 'lossy'
  // M12: Review relationships to annotations must be preserved
  for (const [i, rev] of REV.entries()) if (validKey(rev.annotation) && n.reviews[i].annotation !== rev.annotation) return 'lossy'
  for (const [i, g] of G.entries())
    if (Array.isArray(g.screens)) {
      const has = new Set(n.groups[i].screens)
      for (const k of g.screens) if (validKey(k) && !has.has(k)) return 'lossy'
    }
  for (const [k, sc] of Object.entries(screens))
    if (plain(sc) && validKey(k) && isScreen(sc.variantOf) && n.screens[k]?.variantOf !== sc.variantOf) return 'lossy'
  // M7: revisions and verifications keep their records, IDs and relationships.
  const V = list(m.revisions),
    W = list(m.verifications)
  if (n.revisions.length !== V.length) return lost('REV')
  if (n.verifications.length !== W.length) return 'lossy'
  const vIds = counts(V.map((o) => o.id)),
    wIds = counts(W.map((o) => o.id))
  if (!kept(V, n.revisions, vIds) || !kept(W, n.verifications, wIds)) return 'lossy'
  for (const [i, r] of V.entries()) if (validKey(r.screen) && n.revisions[i].screen !== r.screen) return 'lossy'
  for (const [i, w] of W.entries())
    if (
      (validKey(w.annotation) && n.verifications[i].annotation !== w.annotation) ||
      (validKey(w.revision) && n.verifications[i].revision !== w.revision)
    )
      return 'lossy'
  // M8: every agent report keeps its annotation code.
  if (plain(m.agentReports))
    for (const [k, o] of Object.entries(m.agentReports)) if (agentReportKey.test(k) && plain(o) && !n.agentReports?.[k]) return 'lossy'
  // M10 and M11: every capture record and voice note keeps its key.
  for (const k of ['extensionCaptures', 'voice'] as const)
    if (plain(m[k])) for (const key of Object.keys(m[k] as Raw)) if (!(n[k] as Raw | undefined)?.[key]) return 'lossy'
  // Links are records too: each one is kept, under its ID, with the same reference and target.
  if (n.links.length !== L.length) return 'lossy'
  const lIds = counts(L.map((o) => o.id))
  const byId = new Map(n.links.map((l) => [l.id, l]))
  const live = new Set(n.links.map(linkKey))
  for (const o of L) {
    const l = cleanLink(o)
    if ((rIds.get(l.ref) || 0) > 1 || (l.target.kind === 'annotation' && (aIds.get(l.target.id) || 0) > 1))
      return 'lossy'
    const out = unique(lIds, o.id) ? byId.get(o.id as string) : null
    if (unique(lIds, o.id) ? !out || linkKey(out) !== linkKey(l) : !live.has(linkKey(l))) return 'lossy'
  }
  for (const [k, r] of rules) {
    const sc = plain(r.scope) ? r.scope : null
    if (!sc || !(ruleLevels as readonly string[]).includes(sc.level as string)) continue
    const id = validKey(r.id) ? r.id : k
    if (!unique(ruleIds, id)) continue
    const t = sc.target
    if ((sc.level === 'group' && (gIds.get(t as string) || 0) > 1) || (sc.level === 'region' && (aIds.get(t as string) || 0) > 1))
      return 'lossy'
    // Pointed at something if any record holds that ID, valid or not: a record
    // whose ID had to be repaired cannot keep the relationship, so it is lossy.
    const named =
      typeof t === 'string' &&
      t !== '' &&
      (sc.level === 'group'
        ? G.some((g) => g.id === t)
        : sc.level === 'region'
          ? A.some((a) => a.id === t)
          : sc.level === 'screen' && isScreen(t))
    const out = n.rules[id].scope
    if (out.level !== sc.level || (named && out.target !== t)) return 'lossy'
  }
  return ''
}
/** Why intent must stay as it is, read-only: `newer` (a newer schema), `older`
 * (an upgrade would lose reserved data), `capacity` (a record could not be
 * given a code) or `lossy` (canonicalization would lose a record or move a
 * relationship). '' when it is writable. */
export function opaqueReason(raw: unknown, items?: Item[]): OpaqueReason {
  if (!plain(raw)) return ''
  const v = Number.isInteger(raw.schemaVersion) ? (raw.schemaVersion as number) : 0
  if (v > schemaVersion) return 'newer'
  if (verified.has(raw)) return ''
  const hit = clean.get(raw)
  if (hit && hit.items === items) return hit.reason
  let reason: OpaqueReason = '',
    normalized: Intent | undefined
  try {
    const m = migrateIntent(raw)
    for (const k of ['annotations', 'references', 'links'])
      if (Array.isArray(m[k]) && (m[k] as unknown[]).length > limits.list) reason = 'older'
    // An M2 aim the 2 → 3 migration typed as an annotation must not also name a screen.
    if (!reason && v < 3 && Array.isArray(m.links)) {
      const frames = frameKeys(items)
      const screens = plain(raw.screens) ? raw.screens : {}
      for (const l of m.links as Raw[]) {
        const t = l.target as { kind: string; id: string }
        if (t.kind === 'annotation' && (Object.hasOwn(screens, t.id) || frames?.has(t.id))) reason = 'older'
      }
    }
    // Reserved rule and group fields from before v4 must come through cleaning as they were.
    if (!reason && v < 4 && !reservedUpgrade(m)) reason = 'older'
    // Before v5 the capture and voice fields were extension data: they upgrade
    // only when they already have the typed shape.
    if (!reason && v < 5 && ((m.extensionCaptures != null && !capturesOk(m.extensionCaptures)) || (m.voice != null && !voiceOk(m.voice))))
      reason = 'older'
    if (!reason) {
      const n = normalizeIntent(raw, items)
      reason = preserves(m, n, items)
      if (!reason && v < schemaVersion && intentCost(n) > limits.total) reason = 'older'
      if (!reason) normalized = n
    }
  } catch {
    reason = 'older'
  }
  clean.set(raw, { items, ok: !reason, reason, n: normalized })
  return reason
}
// The canonical form opaqueReason already computed for `raw` with these items,
// so the guard canonicalizes and runs the survival check once per edit.
const normalizedFor = (raw: unknown, items?: Item[]) => {
  const hit = plain(raw) ? clean.get(raw) : undefined
  return hit && hit.items === items ? hit.n : undefined
}
/** The canonical form of a project's writable intent for read-only consumers
 * (the compiler): verified intent as it is, anything else canonicalized, never
 * trusted for its shape alone. Opaque intent is the caller's to handle. */
export function canonicalIntent(p: ProjectLike): Intent {
  const raw = p.intent
  if (plain(raw) && verified.has(raw) && verifiedWith.get(raw) === p.items) return raw as unknown as Intent
  return normalizedFor(raw, p.items) ?? normalizeIntent(raw, p.items)
}
/** Intent this build must keep as it is and show read-only: written by a newer
 * build, or older intent that would lose data or relationships on upgrade. */
export const isOpaqueIntent = (raw: unknown, items?: Item[]) => opaqueReason(raw, items) !== ''
export const isFutureIntent = (raw: unknown) =>
  plain(raw) && Number.isInteger(raw.schemaVersion) && (raw.schemaVersion as number) > schemaVersion

// Each step upgrades one schema version. Add the next step, never edit old ones.
const migrations: Record<number, (raw: Raw) => Raw> = {
  // v5 (integrator, after M6 to M12) types every field those milestones added
  // while v4 was current: redactions, revisions, verifications, reviews,
  // components and agentReports, plus extensionCaptures (M10) and voice (M11),
  // which v4 kept as extension data. The builds that wrote them used the typed
  // shapes already, so the data moves as it is; canonicalization fills empty
  // lists. A v4 capture or voice field that does not fit stays opaque
  // (opaqueReason), and preserves checks every record of every field.
  4: (raw) => ({ ...raw, schemaVersion: 5 }),
  // Pre-release drafts used `version`. A missing intent becomes an empty one.
  0: ({ version, ...rest }) => ({ ...rest, schemaVersion: 1 }),
  // v1 reserved annotations as loose records aimed by `target` or `targets`.
  // v2 gives them a screen; cleanAnnotation fills every other field.
  1: (raw) => ({
    ...raw,
    schemaVersion: 2,
    ...(Array.isArray(raw.annotations)
      ? {
          annotations: raw.annotations.map((o) => {
            if (!plain(o) || o.screen != null) return o
            const t = o.target ?? (Array.isArray(o.targets) ? o.targets[0] : undefined)
            const { target, targets, ...rest } = o
            return t == null ? rest : { ...rest, screen: String(t) }
          }),
        }
      : {}),
  }),
  // v2 reserved references as loose records aimed by `target` or `targets`.
  // v3 gives each one an item (unknown here, so it is orphaned until linked to
  // a layer) and turns each target into a link that adopts nothing yet.
  // Every ID is deterministic and unique, so migrating the same file twice, or
  // on two devices, gives the same result, and no relationship is redirected.
  // v2 had no `links`: a field of that name was an extension and moves aside.
  2: (raw) => {
    const out: Raw = { ...raw, schemaVersion: 3 }
    if (Object.hasOwn(raw, 'links')) {
      let key = 'v2links'
      while (Object.hasOwn(raw, key)) key += '_'
      out[key] = raw.links
      delete out.links
    }
    if (!Array.isArray(raw.references)) return out
    const used = new Set<string>()
    for (const o of raw.references) if (plain(o) && validKey(o.id)) used.add(o.id)
    const taken = new Set<string>()
    let n = 0
    const fresh = (prefix: string, pool: Set<string>) => {
      let id: string
      do id = prefix + ++n
      while (pool.has(id))
      pool.add(id)
      return id
    }
    const links: Raw[] = []
    const linkIds = new Set<string>()
    // A v2 target named a screen or an annotation by ID. Annotation IDs win
    // here; upgradesCleanly keeps a file read-only when that is ambiguous.
    const notes = new Set<string>()
    if (Array.isArray(raw.annotations))
      for (const a of raw.annotations) if (plain(a) && validKey(a.id)) notes.add(a.id)
    out.references = raw.references.map((o) => {
      if (!plain(o)) return o
      const { target, targets, ...rest } = o
      // The first record keeps a valid ID. Repeats and ID-less records get fresh ones.
      const id = validKey(o.id) && !taken.has(o.id) ? o.id : fresh('ref-', used)
      taken.add(id)
      const aims = [target, ...(Array.isArray(targets) ? targets : [])].filter((t) => t != null)
      for (const t of aims)
        links.push({
          id: fresh('link-', linkIds),
          ref: id,
          target: { kind: notes.has(String(t)) ? 'annotation' : 'screen', id: String(t) },
        })
      return { ...rest, id }
    })
    out.links = links
    return out
  },
  // v4 gives rules and groups their typed shape. Earlier builds kept them as
  // loose reserved records. Groups without an ID get a deterministic one here;
  // upgradesCleanly keeps the document read-only when a record would change.
  3: (raw) => {
    const out: Raw = { ...raw, schemaVersion: 4 }
    if (Array.isArray(raw.groups)) {
      const used = new Set<string>()
      for (const g of raw.groups) if (plain(g) && validKey(g.id)) used.add(g.id)
      let n = 0
      out.groups = raw.groups.map((g) => {
        if (!plain(g) || validKey(g.id)) return g
        let id: string
        do id = 'group-' + ++n
        while (used.has(id))
        used.add(id)
        return { id, ...g }
      })
    }
    return out
  },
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
  if (ratio(s.aspect)) out.aspect = s.aspect
  if (validAlignment(s.alignment)) {
    out.alignment = { previous: s.alignment.previous, next: s.alignment.next }
    if (s.alignment.dismissed === true) out.alignment.dismissed = true
    // An alignment always compares with the stored baseline.
    out.aspect ??= s.alignment.previous
  }
  return out
}

// Stored aspect ratios are positive, finite and kept at full precision.
const ratio = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 1e-4 && n <= 1e4
/** Screenshots must be between 1:1000 and 1000:1. Thinner rasters are refused. */
export const aspectLimit = 1000
export const usableAspect = (n: number) => Number.isFinite(n) && n >= 1 / aspectLimit && n <= aspectLimit
const validAlignment = (a: unknown): a is Alignment =>
  plain(a) && ratio(a.previous) && ratio(a.next) && (a.dismissed == null || typeof a.dismissed === 'boolean')
const propertyList = (v: unknown) =>
  Array.isArray(v)
    ? uniq(v.filter((x): x is string => typeof x === 'string' && propertyPattern.test(x))).slice(
        0,
        limits.affects,
      )
    : []

/** Reference sources are plain http(s) URLs, shown as text or as a link with
 * rel=noopener. They also pass the project-wide data check, so `url(` and
 * `javascript:` never appear. Returns a reason, or '' when valid. */
export function sourceProblem(v: unknown) {
  if (typeof v !== 'string') return 'Source must be text.'
  if (v.length > limits.source) return 'Use ' + limits.source + ' characters or fewer.'
  // Any Unicode space, C0 or C1 control, or invisible format character.
  if (/[\s\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/.test(v))
    return 'Remove spaces and control characters.'
  if (/url\s*\(|javascript\s*:/i.test(v)) return 'This address is not allowed.'
  // An absolute URL with an authority: `http:example.test` is refused, even
  // though a browser would resolve it, because it reads as something else.
  if (!/^https?:\/\//i.test(v)) return 'Enter a full address starting with https://'
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return 'Enter a full address starting with https://'
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'Only http and https addresses are allowed.'
  if (!u.host) return 'The address needs a host name.'
  if (u.username || u.password) return 'Remove the user name or password from the address.'
  if (u.href.length > limits.source) return 'Use ' + limits.source + ' characters or fewer.'
  if (/url\s*\(|javascript\s*:/i.test(u.href)) return 'This address is not allowed.'
  return ''
}
/** A stored source as it can still be used: valid as is, or an older spelling
 * such as `http:example.test` or surrounding spaces, made absolute. Returns
 * the normalized href, or '' when no unambiguous destination remains. */
export function repairSource(v: unknown): string {
  if (typeof v !== 'string') return ''
  let t = v.trim()
  const m = /^(https?):\/{0,2}(?=[^/])/i.exec(t)
  if (m && !/^https?:\/\//i.test(t)) t = m[1] + '://' + t.slice(m[0].length)
  return sourceProblem(t) ? '' : normalSource(t)
}
/** The stored form of a valid source: the parsed, normalized href. */
export const normalSource = (v: string) => new URL(v).href
/** The host to show for a stored source, exactly as parsed, or ''. */
export function sourceHost(v: unknown) {
  if (typeof v !== 'string' || sourceProblem(v)) return ''
  return new URL(v).host
}
/** A crop rect with positive size, clamped. Null otherwise. */
const cleanCrop = (v: unknown): NRect | null => {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === 'number' && Number.isFinite(n)))
    return null
  const r = clampRegion(v)
  return r[2] > 0 && r[3] > 0 ? r : null
}

/** Canonical reference fields in a fixed key order. */
export function cleanReference(o: Raw, items?: Set<string>): Reference {
  const item = validKey(o.item) ? o.item : ''
  const out: Reference = {
    id: validKey(o.id) ? o.id : uid(),
    code: typeof o.code === 'string' ? o.code : '',
    item,
    kind: has(refKinds, o.kind) ? o.kind : 'image',
    title: text(o.title) ?? '',
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
  // Imports are tolerant: a stored source that no longer passes the edit rule is
  // repaired when its destination is unambiguous, otherwise removed and flagged.
  if (typeof o.source === 'string' && o.source !== '') {
    const fixed = repairSource(o.source)
    if (fixed) out.source = fixed
    else out.sourceRemoved = true
  } else if (o.sourceRemoved === true) out.sourceRemoved = true
  const crop = cleanCrop(o.crop)
  if (crop) out.crop = crop
  if (!item || (items ? !items.has(item) : o.orphaned === true)) out.orphaned = true
  return out
}
function referenceOk(o: Raw) {
  return (
    (o.id == null || validKey(o.id)) &&
    (o.item == null || o.item === '' || validKey(o.item)) &&
    (o.kind == null || has(refKinds, o.kind)) &&
    // Any bounded string: canonicalization repairs or removes it, never refusing the file.
    (o.source == null || (typeof o.source === 'string' && o.source.length <= limits.source * 8)) &&
    (o.sourceRemoved == null || typeof o.sourceRemoved === 'boolean') &&
    (o.title == null || (typeof o.title === 'string' && o.title.length <= limits.text)) &&
    (o.crop == null || cleanCrop(o.crop) != null) &&
    (o.orphaned == null || typeof o.orphaned === 'boolean') &&
    [o.created, o.updated].every((n) => n == null || (typeof n === 'number' && n >= 0))
  )
}
const traitList = (v: unknown): Trait[] =>
  Array.isArray(v) ? traits.filter((t) => (v as unknown[]).includes(t)) : []
/** Canonical link fields in a fixed key order. */
export function cleanLink(o: Raw): Link {
  const t = plain(o.target) ? o.target : {}
  const out: Link = {
    id: validKey(o.id) ? o.id : uid(),
    ref: validKey(o.ref) ? o.ref : '',
    target: { kind: has(linkTargets, t.kind) ? t.kind : 'screen', id: validKey(t.id) ? t.id : '' },
    adopt: traitList(o.adopt),
    scope: has(linkScopes, o.scope) ? o.scope : 'target',
  }
  // Variant scope applies to screens only, until annotations map across variants.
  if (out.target.kind !== 'screen') out.scope = 'target'
  const note = text(o.note, limits.notes)
  if (note) out.note = note
  return out
}
function linkOk(o: Raw) {
  return (
    (o.id == null || validKey(o.id)) &&
    validKey(o.ref) &&
    plain(o.target) &&
    has(linkTargets, o.target.kind) &&
    validKey(o.target.id) &&
    (o.adopt == null ||
      (Array.isArray(o.adopt) && o.adopt.length <= traits.length && o.adopt.every((t) => has(traits, t)))) &&
    (o.note == null || (typeof o.note === 'string' && o.note.length <= limits.notes)) &&
    (o.scope == null || has(linkScopes, o.scope))
  )
}
const ruleKeyOf = (v: unknown) =>
  typeof v === 'string'
    ? v
        .trim()
        .toLowerCase()
        .replace(/[\s_\-/]+/g, '.')
        .replace(/[^a-z0-9.]/g, '')
        .replace(/\.{2,}/g, '.')
        .replace(/^\.|\.$/g, '')
        .slice(0, limits.ruleKey)
    : ''
/** Canonical rule key: lowercase dotted path. `Brand Primary` → `brand.primary`. */
export const ruleKey = ruleKeyOf
const unsafeValue = (v: string) => /url\s*\(|javascript\s*:/i.test(v)
// The editor's paint guard (io.js), shared so colour rules are always paintable.
export const colorPattern = /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s,.%+/-]+\))$/i
/** A DTCG colour object, such as { colorSpace: 'srgb', components: [1, 0, 0] }, as JSON text. */
export function colorObject(
  v: string,
): { colorSpace: string; components: unknown[]; alpha?: number; hex?: string } | null {
  if (!v.startsWith('{')) return null
  try {
    const o = JSON.parse(v)
    if (
      plain(o) &&
      typeof o.colorSpace === 'string' &&
      Array.isArray(o.components) &&
      o.components.length >= 3
    )
      return o as { colorSpace: string; components: unknown[] }
  } catch {
    // Not JSON.
  }
  return null
}
/** A DTCG gradient: a JSON list of stops, each with a colour and a position. */
export function gradientStops(v: string) {
  if (!v.startsWith('[')) return false
  try {
    const o = JSON.parse(v)
    return Array.isArray(o) && o.length > 0 && o.every((x) => plain(x) && (typeof x.color === 'string' || plain(x.color)) && typeof x.position === 'number')
  } catch {
    return false
  }
}
/** True when a rule's value can take part in resolution and export: present,
 * safe and, for colours, paintable or a colour object. */
export function ruleValueOk(category: RuleCategory, value: string) {
  if (typeof value !== 'string' || !value.trim() || unsafeValue(value)) return false
  if (category === 'colors') return colorPattern.test(value) || !!colorObject(value) || gradientStops(value)
  return true
}
/** Canonical rule fields in a fixed key order. Tolerant: unknown enums fall
 * back to defaults and an unsafe value is removed and flagged. */
export function cleanRule(o: Raw, key?: string): Rule {
  const sc = plain(o.scope) ? o.scope : {}
  const level: RuleLevel = has(ruleLevels, sc.level) ? sc.level : 'project'
  const category: RuleCategory = has(ruleCategories, o.category) ? o.category : 'component'
  const raw =
    typeof o.value === 'string'
      ? o.value.slice(0, limits.ruleValue)
      : typeof o.value === 'number' && Number.isFinite(o.value)
        ? String(o.value)
        : ''
  const out: Rule = {
    id: validKey(o.id) ? o.id : key && validKey(key) ? key : uid(),
    code: typeof o.code === 'string' ? o.code : '',
    scope: { level, target: level === 'project' ? '' : validKey(sc.target) ? sc.target : '' },
    category,
    key: category === 'negative' ? '' : ruleKeyOf(o.key),
    value: unsafeValue(raw) ? '' : raw,
    status: has(ruleStatuses, o.status) ? o.status : 'approved',
    version: Number.isSafeInteger(o.version) && (o.version as number) >= 1 ? (o.version as number) : 1,
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
  const note = text(o.note, limits.notes)
  if (note) out.note = note
  if (plain(o.source) && validKey(o.source.ref)) out.source = { ref: o.source.ref }
  if (Array.isArray(o.history)) {
    const h = o.history
      .filter(plain)
      .filter((x) => Number.isSafeInteger(x.version) && typeof x.value === 'string' && !unsafeValue(x.value))
      .map((x) => ({
        version: x.version as number,
        value: (x.value as string).slice(0, limits.ruleValue),
        updated: finiteTime(x.updated),
      }))
      .slice(-limits.history)
    if (h.length) out.history = h
  }
  if (o.overrides === true) out.overrides = true
  if (typeof o.tokenType === 'string' && /^[a-zA-Z]{1,40}$/.test(o.tokenType)) out.tokenType = o.tokenType
  if (typeof o.alias === 'string' && /^\{[A-Za-z0-9_.$ -]{1,200}\}$/.test(o.alias)) out.alias = o.alias
  if (unsafeValue(raw) || o.valueRemoved === true) out.valueRemoved = true
  return out
}
export const checkKey = /^[\w.:|-]{1,160}$/
/** M7: Largest revision image, as a data URL (characters). */
export const revisionImageLimit = 12_000_000
/** M7: Canonical revision fields. The image is checked by validIntent, so only
 * a raster data URL ever reaches a cleaner. */
export function cleanRevision(o: Raw): Revision {
  const out: Revision = {
    id: validKey(o.id) ? o.id : uid(),
    code: typeof o.code === 'string' ? o.code : '',
    screen: validKey(o.screen) ? o.screen : '',
    image: typeof o.image === 'string' ? o.image : '',
    created: finiteTime(o.created),
  }
  const note = text(o.note, limits.notes)
  if (note) out.note = note
  if (Array.isArray(o.checked)) {
    const keys = uniq(o.checked.filter((k): k is string => typeof k === 'string' && checkKey.test(k))).slice(0, 500)
    if (keys.length) out.checked = keys
  }
  return out
}
/** M7: Canonical verification fields. */
export function cleanVerification(o: Raw): Verification {
  const out: Verification = {
    id: validKey(o.id) ? o.id : uid(),
    annotation: validKey(o.annotation) ? o.annotation : '',
    revision: validKey(o.revision) ? o.revision : '',
    result: has(verificationResults, o.result) ? o.result : 'reopened',
    created: finiteTime(o.created),
  }
  const note = text(o.note, limits.notes)
  if (note) out.note = note
  return out
}
function revisionOk(o: Raw) {
  return (
    isRaster(o.image) &&
    (o.image as string).length <= revisionImageLimit &&
    validKey(o.screen) &&
    (o.note == null || (typeof o.note === 'string' && o.note.length <= limits.notes)) &&
    (o.checked == null || (Array.isArray(o.checked) && o.checked.length <= 500 && o.checked.every((k) => typeof k === 'string' && checkKey.test(k)))) &&
    (o.created == null || (typeof o.created === 'number' && o.created >= 0))
  )
}
function verificationOk(o: Raw) {
  return (
    validKey(o.annotation) &&
    validKey(o.revision) &&
    has(verificationResults, o.result) &&
    (o.note == null || (typeof o.note === 'string' && o.note.length <= limits.notes)) &&
    (o.created == null || (typeof o.created === 'number' && o.created >= 0))
  )
}

/** Canonical group fields. Screen IDs are unique and valid. */
export function cleanGroup(o: Raw): Group {
  return {
    id: validKey(o.id) ? o.id : '',
    name: text(o.name, limits.groupName) ?? '',
    screens: Array.isArray(o.screens) ? uniq(o.screens.filter(validKey)).slice(0, limits.list) : [],
  }
}
// M12: canonical review fields. A decision is never defaulted: a missing or
// unknown status stays a plain comment, so damaged data cannot become an approval.
export function cleanReview(o: Raw): Review {
  const r: Review = {
    id: validKey(o.id) ? o.id : uid(),
    annotation: validKey(o.annotation) ? o.annotation : '',
    guest: text(o.guest, limits.text)?.trim() || 'Guest',
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
  if (has(reviewStatuses, o.status)) r.status = o.status
  const comment = text(o.comment, limits.notes)
  if (comment) r.comment = comment
  return r
}
const linkKey = (l: Link) => l.ref + '\n' + l.target.kind + '\n' + l.target.id
const byLink = (a: Link, b: Link) =>
  a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : linkKey(a) < linkKey(b) ? -1 : linkKey(a) > linkKey(b) ? 1 : 0
// M12: Review validation
function reviewOk(o: Raw) {
  return (
    validKey(o.id) &&
    validKey(o.annotation) &&
    (o.guest == null || (typeof o.guest === 'string' && o.guest.length <= limits.text)) &&
    (o.status == null || has(reviewStatuses, o.status)) &&
    (o.comment == null || (typeof o.comment === 'string' && o.comment.length <= limits.notes)) &&
    (o.created == null || typeof o.created === 'number') &&
    (o.updated == null || typeof o.updated === 'number')
  )
}

/** Clamp any [x, y, w, h] to the unit square. Non-finite or missing values
 * become 0. Negative sizes become 0 (a pin). Missing regions cover the screen. */
export function clampRegion(r: unknown): NRect {
  if (!Array.isArray(r) || r.length !== 4) return [0, 0, 1, 1]
  const [x, y, w, h] = r.map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0))
  // Six decimals keep stored regions free of float noise and still sub-pixel.
  const x0 = round6(clamp(x, 0, 1) as number),
    y0 = round6(clamp(y, 0, 1) as number)
  return [x0, y0, round6(clamp(w, 0, 1 - x0) as number), round6(clamp(h, 0, 1 - y0) as number)]
}
const round6 = (n: number) => Math.round(n * 1e6) / 1e6
const uniq = <T>(list: T[]) => [...new Set(list)]
const finiteTime = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : 0)

/** Canonical annotation fields in a fixed key order. Unknown fields are
 * dropped, enums fall back to defaults and lists are filtered and capped. */
export function cleanAnnotation(o: Raw, frames?: Set<string>): Annotation {
  const screen = validKey(o.screen) ? o.screen : ''
  const out: Annotation = {
    id: validKey(o.id) ? o.id : uid(),
    code: typeof o.code === 'string' ? o.code : '',
    screen,
    region: clampRegion(o.region),
    action: has(actions, o.action) ? o.action : 'Change',
    text: text(o.text, limits.notes) ?? '',
    strict: o.strict === true,
    priority: has(priorities, o.priority) ? o.priority : 'normal',
    status: has(statuses, o.status) ? o.status : 'open',
    affects: propertyList(o.affects),
    protects: Array.isArray(o.protects) ? scopes.filter((k) => (o.protects as unknown[]).includes(k)) : [],
    protectedProperties: propertyList(o.protectedProperties),
    ink: Array.isArray(o.ink) ? uniq(o.ink.filter(validKey)).slice(0, limits.ink) : [],
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
  if (!screen || (frames ? !frames.has(screen) : o.orphaned === true)) out.orphaned = true
  return out
}

/** Redaction (Milestone 6): blur or solid mask over a screen region. */
export interface Redaction {
  id: string
  code: string
  screen: string
  region: NRect
  style: 'blur' | 'solid'
  /** Fingerprint of the screen's raster layers (box in the frame, rotation,
   * crop, image digest) when the mask was drawn or last confirmed. Export is
   * blocked while it differs from the screen as it is now (`redactionBasis`). */
  basis?: string
  created: number
  updated: number
}
export const basisPattern = /^v\d:[0-9a-f]{8,64}$/

export function cleanRedaction(o: Raw, frames?: Set<string>, code?: string): Redaction {
  const screen = validKey(o.screen) ? o.screen : ''
  return {
    id: validKey(o.id) ? o.id : uid(),
    code: code || (typeof o.code === 'string' ? o.code : ''),
    screen,
    region: clampRegion(o.region),
    // Solid is the default: a mosaic can be partly reversible, so it is opt-in.
    style: o.style === 'blur' ? 'blur' : 'solid',
    ...(typeof o.basis === 'string' && basisPattern.test(o.basis) ? { basis: o.basis } : {}),
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
}

/** Type check for one stored annotation. Gaps are allowed (canonicalization
 * fills them), wrong types are not. */
function annotationOk(o: Raw) {
  const list = (v: unknown, max: number, ok: (x: unknown) => boolean) =>
    v == null || (Array.isArray(v) && v.length <= max && v.every(ok))
  return (
    (o.id == null || validKey(o.id)) &&
    (o.screen == null || o.screen === '' || validKey(o.screen)) &&
    (o.region == null ||
      (Array.isArray(o.region) && o.region.length === 4 && o.region.every((n) => typeof n === 'number'))) &&
    (o.action == null || has(actions, o.action)) &&
    (o.text == null || (typeof o.text === 'string' && o.text.length <= limits.notes)) &&
    (o.strict == null || typeof o.strict === 'boolean') &&
    (o.priority == null || has(priorities, o.priority)) &&
    (o.status == null || has(statuses, o.status)) &&
    list(o.affects, limits.affects, (v) => typeof v === 'string' && propertyPattern.test(v)) &&
    list(o.protects, scopes.length, (v) => has(scopes, v)) &&
    list(o.protectedProperties, limits.affects, (v) => typeof v === 'string' && propertyPattern.test(v)) &&
    list(o.ink, limits.ink, validKey) &&
    (o.orphaned == null || typeof o.orphaned === 'boolean') &&
    [o.created, o.updated].every((n) => n == null || (typeof n === 'number' && n >= 0))
  )
}

/** Next redaction code number: past every code held, so a code is never reused. */
export function nextRedactionNumber(list: { code?: string }[]): number {
  let n = 0
  for (const r of list) {
    const m = /^RED-(\d{3,6})$/.exec(r.code || '')
    if (m && +m[1] > n) n = +m[1]
  }
  return n + 1
}

/** Type check for one stored redaction (M6). */
function redactionOk(o: Raw) {
  return (
    (o.id == null || validKey(o.id)) &&
    (o.screen == null || o.screen === '' || validKey(o.screen)) &&
    (o.region == null ||
      (Array.isArray(o.region) && o.region.length === 4 && o.region.every((n) => typeof n === 'number'))) &&
    (o.style == null || o.style === 'blur' || o.style === 'solid') &&
    (o.basis == null || (typeof o.basis === 'string' && basisPattern.test(o.basis))) &&
    [o.created, o.updated].every((n) => n == null || (typeof n === 'number' && n >= 0))
  )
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
  // Codes are re-spelled canonically, so an alias such as ANN-0001 collides with
  // ANN-001 and is reissued instead of shadowing it.
  const used = new Set<string>()
  const keep = (code: unknown, kind: Kind) => {
    const c = canonicalCode(code, kind)
    if (!c || used.has(c)) return ''
    used.add(c)
    out.seq[kind] = Math.max(out.seq[kind], codeNumber(c, kind))
    return c
  }
  const strip = ({ code, ...rest }: Raw): Entity => rest
  const frames = frameKeys(items)
  if (plain(src.screens))
    for (const [key, s] of Object.entries(src.screens).slice(0, limits.list)) {
      if (!plain(s) || !validKey(key)) continue
      const screen = cleanScreen(s)
      const c = keep(screen.code, 'SCR')
      if (c) screen.code = c
      else delete screen.code
      if (!screen.id) screen.id = ('screen-' + key).slice(0, 128)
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
  if (Array.isArray(src.annotations)) {
    const inkIds = items && new Set(items.map((o) => String(o?.id)))
    // IDs are identities: kept verbatim, and only a missing or repeated one is assigned.
    const raw = src.annotations.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'annotation',
    )
    const list = raw.map((o, n) => {
        const a = cleanAnnotation({ ...o, id: ids[n] }, frames)
        a.code = keep(a.code, 'ANN')
        if (inkIds) a.ink = a.ink.filter((k) => inkIds.has(k))
        return a
      })
    // Codes lost to damage or duplication are reissued above the highest in use.
    // Past capacity an annotation cannot be coded, so it is dropped.
    out.annotations = list.filter((a) => {
      if (a.code) return true
      if (out.seq.ANN >= limits.seq) return false
      a.code = pad('ANN', ++out.seq.ANN)
      return true
    })
  }
  // Redactions (M6)
  if (Array.isArray(src.redactions)) {
    const raw = src.redactions.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'redaction',
    )
    // Redaction codes are not in seq (not a Kind), so we use a simple counter.
    let redSeq = 0
    for (const o of raw) {
      if (typeof o.code === 'string' && /^RED-\d{3,6}$/.test(o.code)) {
        const n = +o.code.slice(4)
        if (n > redSeq) redSeq = n
      }
    }
    const seen = new Set<string>()
    out.redactions = raw.map((o, n) => {
      let code = typeof o.code === 'string' && /^RED-\d{3,6}$/.test(o.code) ? o.code : ''
      if (!code || seen.has(code)) code = 'RED-' + String(++redSeq).padStart(3, '0')
      seen.add(code)
      return cleanRedaction({ ...o, id: ids[n] }, frames, code)
    })
  }
  if (Array.isArray(src.references)) {
    const itemIds = items && new Set(items.map((o) => String(o?.id)))
    const held = new Set<string>()
    const raw = src.references.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'reference',
    )
    const list = raw.map((o, n) => {
      const r = cleanReference({ ...o, id: ids[n] }, itemIds)
      r.code = keep(r.code, 'REF')
      return r
    })
    // One live reference per layer: a repeat on the same item is detached.
    out.references = list.filter((r) => {
      if (!r.code) {
        if (out.seq.REF >= limits.seq) return false
        r.code = pad('REF', ++out.seq.REF)
      }
      if (r.item && !r.orphaned) {
        if (held.has(r.item)) {
          r.item = ''
          r.orphaned = true
        } else held.add(r.item)
      }
      return true
    })
  }
  // M9: components. Every one is kept under its ID, with a code reissued if damaged.
  if (Array.isArray(src.components)) {
    const raw = src.components.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'component',
    )
    out.components = raw
      .map((o, n) => {
        const c = cleanComponent(o, ids[n])
        c.code = keep(c.code, 'CMP')
        return c
      })
      .filter((c) => {
        if (c.code) return true
        if (out.seq.CMP >= limits.seq) return false
        c.code = pad('CMP', ++out.seq.CMP)
        return true
      })
  }
  if (Array.isArray(src.links)) {
    const refs = new Set(out.references.map((r) => r.id))
    const notes = new Set(out.annotations.map((a) => a.id))
    const pairs = new Map<string, Link>()
    const raw = src.links.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'link',
    )
    for (const [n, o] of raw.entries()) {
      const l = cleanLink({ ...o, id: ids[n] })
      if (!refs.has(l.ref) || !l.target.id) continue
      // Links to annotations that are gone, or to screens never recorded, are dropped.
      if (l.target.kind === 'annotation' && !notes.has(l.target.id)) continue
      if (l.target.kind === 'screen' && !out.screens[l.target.id] && !frames?.has(l.target.id)) continue
      const same = pairs.get(linkKey(l))
      if (same) {
        same.adopt = traitList([...same.adopt, ...l.adopt])
        continue
      }
      pairs.set(linkKey(l), l)
    }
    out.links = [...pairs.values()].sort(byLink)
  }
  // M7: revisions and verifications are cleaned records, keyed by ID and code.
  if (Array.isArray(src.revisions)) {
    const raw = src.revisions.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'revision',
    )
    const list = raw.map((o, n) => {
      const r = cleanRevision({ ...o, id: ids[n] })
      r.code = keep(r.code, 'REV')
      return r
    })
    out.revisions = list.filter((r) => {
      if (r.code) return true
      if (out.seq.REV >= limits.seq) return false
      r.code = pad('REV', ++out.seq.REV)
      return true
    })
  }
  if (Array.isArray(src.verifications)) {
    const raw = src.verifications.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'verification',
    )
    out.verifications = raw.map((o, n) => cleanVerification({ ...o, id: ids[n] }))
  }
  for (const [k, kind] of Object.entries(entityLists) as [keyof typeof entityLists, Kind][]) {
    if (k === 'revisions' || k === 'components') continue // M7 and M9: cleaned above
    const list = src[k]
    if (Array.isArray(list))
      out[k] = list
        .filter(plain)
        .slice(0, limits.list)
        .map((o) => {
          const c = keep(o.code, kind)
          return c ? ({ ...o, code: c } as Entity) : strip(o)
        })
  }
  // M12: reviews
  if (Array.isArray(src.reviews)) {
    const raw = src.reviews.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'review',
    )
    for (const [n, o] of raw.entries()) out.reviews.push(cleanReview({ ...o, id: ids[n] }))
  }
  for (const k of plainLists) {
    const list = src[k]
    if (Array.isArray(list)) out[k] = list.filter(plain).slice(0, limits.list) as Entity[]
  }
  if (Array.isArray(src.groups)) {
    const raw = src.groups.filter(plain).slice(0, limits.list) as Raw[]
    const ids = assignIds(
      raw.map((o) => o.id),
      'group',
    )
    for (const [n, o] of raw.entries()) out.groups.push({ ...cleanGroup(o), id: ids[n] })
  }
  if (plain(src.rules)) {
    // Rules are keyed by their ID and ordered by code, so the same rules always
    // serialize the same way. Codes lost to damage are reissued.
    const list: Rule[] = []
    const raw = Object.entries(src.rules)
      .slice(0, limits.list)
      .filter(([key, r]) => plain(r) && validKey(key)) as [string, Raw][]
    const ids = assignIds(
      raw.map(([key, r]) => (validKey(r.id) ? r.id : key)),
      'rule',
    )
    for (const [n, [key, r]] of raw.entries()) {
      const rule = cleanRule({ ...r, id: ids[n] }, key)
      rule.code = keep(rule.code, 'RUL')
      list.push(rule)
    }
    for (const r of list) if (!r.code && out.seq.RUL < limits.seq) r.code = pad('RUL', ++out.seq.RUL)
    list.sort((a, b) => codeNumber(a.code, 'RUL') - codeNumber(b.code, 'RUL'))
    for (const r of list) if (r.code) out.rules[r.id] = r
  }
  let extra = 0
  for (const [k, v] of Object.entries(src)) {
    if (known.has(k) || !validKey(k)) continue
    extra += 1 + entries(v, limits.extra)
    if (extra <= limits.extra) out[k] = v
  }
  const acks = cleanAcks(src.acks)
  if (acks.length) (out as Intent & { acks?: string[] }).acks = acks
  const reports = cleanAgentReports(src.agentReports)
  if (reports) out.agentReports = reports
  // M10 and M11: typed from v5. validIntent has checked them; before v5 they were
  // extension data, and opaqueReason keeps a file whose data does not fit opaque.
  if (capturesOk(src.extensionCaptures) && Object.keys(src.extensionCaptures as Raw).length)
    out.extensionCaptures = sortedRecord(src.extensionCaptures as Record<string, CaptureRecord>)
  if (voiceOk(src.voice) && Object.keys(src.voice as Raw).length) out.voice = sortedRecord(src.voice as Record<string, VoiceNote>)
  verified.add(out)
  verifiedWith.set(out, items)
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
    // Identity is the canonical number. A unique legacy spelling such as ANN-0007
    // is accepted and re-spelled at the boundary. Two spellings of one number collide.
    const c = canonicalCode(v, kind)
    if (!c || used.has(c)) return false
    used.add(c)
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
      if (s.alignment != null && !validAlignment(s.alignment)) return false
      if (s.aspect != null && !ratio(s.aspect)) return false
      if (frames && !frames.has(key) && s.deleted !== true) return false
      // A variant is a screen key. Whether it still resolves, or forms a cycle,
      // is the survival invariant's question (repair or opaque), not a refusal.
      if (s.variantOf != null && !validKey(s.variantOf)) return false
    }
  }
  if (raw.annotations != null) {
    const list = raw.annotations
    if (!Array.isArray(list) || list.length > limits.list) return false
    // Repeated IDs are left to the survival invariant, like every identity question.
    for (const o of list) {
      if (!plain(o) || !code(o.code, 'ANN') || !str(o.id, limits.id)) return false
      if ((v as number) >= 2 && !annotationOk(o)) return false
    }
  }
  if (raw.references != null) {
    const list = raw.references
    if (!Array.isArray(list) || list.length > limits.list) return false
    for (const o of list) {
      if (!plain(o) || !code(o.code, 'REF') || !str(o.id, limits.id)) return false
      if ((v as number) >= 3 && !referenceOk(o)) return false
    }
  }
  if (raw.links != null) {
    const list = raw.links
    if ((v as number) < 3) {
      // Before schema 3, `links` was an extension field. Migration moves it aside.
      if (entries(list, limits.extra) + 1 > limits.extra) return false
    } else if (!Array.isArray(list) || list.length > limits.list) return false
    else for (const o of list) if (!plain(o) || !linkOk(o)) return false
  }
  // M12: reviews carry their annotation ID and optional decision and comment
  if (raw.reviews != null) {
    const list = raw.reviews
    if (!Array.isArray(list) || list.length > limits.list) return false
    for (const o of list) if (!plain(o) || !reviewOk(o)) return false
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
      if (!plain(o) || (kind && !code(o.code, kind)) || !str(o.id, limits.id) || (k === 'components' && !componentOk(o))) return false
  }
  // M7: a revision holds a raster image and a screen; a verification names an annotation, a revision and a result.
  // Before v4 revisions were reserved loose records: the entity check above is all
  // they need, and reservedUpgrade keeps any that would not clean up opaque.
  if (raw.revisions != null && (v as number) >= 4) for (const o of raw.revisions as Raw[]) if (!revisionOk(o)) return false
  if (raw.verifications != null) {
    if (!Array.isArray(raw.verifications) || raw.verifications.length > limits.list) return false
    for (const o of raw.verifications) if (!plain(o) || !str(o.id, limits.id) || !verificationOk(o)) return false
  }
  if (raw.rules != null) {
    if (!plain(raw.rules)) return false
    const rules = Object.entries(raw.rules)
    if (rules.length > limits.list) return false
    // A malformed rule code (RUL-typo) is repaired, not refused. Two spellings
    // of one valid number still collide, as for every other kind.
    for (const [key, r] of rules) {
      if (!validKey(key) || !plain(r)) return false
      if (r.code != null && (typeof r.code !== 'string' || r.code.length > 32)) return false
      if (canonicalCode(r.code, 'RUL') && !code(r.code, 'RUL')) return false
    }
    // Before v4 rules were reserved loose records: anything an M3 reader took is
    // read, and upgradesCleanly decides whether it upgrades or stays opaque.
  }
  if (raw.acks != null && (!Array.isArray(raw.acks) || raw.acks.length > ackLimit || !raw.acks.every((k) => typeof k === 'string' && k.length <= 300)))
    return false
  // M8: agent reports are keyed by annotation code and hold a status, a note and a time.
  if (raw.agentReports != null) {
    if (!plain(raw.agentReports)) return false
    const reports = Object.entries(raw.agentReports)
    if (reports.length > agentReportLimits.entries) return false
    for (const [k, o] of reports) if (!agentReportKey.test(k) || !agentReportOk(o)) return false
  }
  // M10 and M11: typed from v5. Earlier they were extension data in the extra budget.
  for (const k of ['extensionCaptures', 'voice'] as const) {
    if (raw[k] == null) continue
    if ((v as number) >= 5) {
      if (!(k === 'voice' ? voiceOk(raw[k]) : capturesOk(raw[k]))) return false
    } else if (entries(raw[k], limits.extra) + 1 > limits.extra) return false
  }
  // M6: redactions are records keyed by ID. Before v4 they were reserved loose records.
  if (raw.redactions != null) {
    if (!Array.isArray(raw.redactions) || raw.redactions.length > limits.list) return false
    for (const o of raw.redactions) {
      if (!plain(o) || !str(o.id, limits.id) || ((v as number) >= 4 && !redactionOk(o))) return false
    }
  }
  if (raw.groups != null) {
    if (!Array.isArray(raw.groups) || raw.groups.length > limits.list) return false
    for (const g of raw.groups) {
      if (!plain(g) || !str(g.id, limits.id)) return false
      // Before v4 groups were reserved loose records, so the M3 reader's shape is
      // all that is required: odd fields make the file opaque below.
      if ((v as number) < 4) continue
      if (g.screens != null && (!Array.isArray(g.screens) || g.screens.length > limits.list)) return false
    }
  }
  let extra = 0
  for (const [k, v] of Object.entries(raw)) {
    if (known.has(k) || k === 'version') continue
    if (!validKey(k)) return false
    extra += 1 + entries(v, limits.extra)
    if (extra > limits.extra) return false
  }
  // An older document that cannot be upgraded without loss stays as it is,
  // readable and read-only (see isOpaqueIntent), within the raw budget.
  // Older intent that cannot upgrade without loss, and any intent whose records
  // could not all be coded, stays as it is: readable and read-only.
  const why = opaqueReason(raw, items)
  if (why === 'capacity' || why === 'lossy' || (why === 'older' && (v as number) < schemaVersion)) return true
  // The budget covers what the project becomes: defaults filled, screens coded
  // and annotations reconciled, so an accepted file always exports and syncs.
  try {
    const canonical = normalizeIntent(raw, items)
    return intentCost(items ? ensureScreens({ items, intent: canonical }) : canonical) <= limits.total
  } catch {
    return false
  }
}

/** Entries an intent may grow to without new records: every annotation counted
 * as orphaned and every screen as deleted. Deleting and restoring frames never
 * changes the cost, so a project at capacity can always do both. */
export function intentCost(intent: Intent) {
  const known = costs.get(intent)
  if (known != null) return known
  let n = entries(intent, limits.total + 1)
  for (const a of intent.annotations) if (!a?.orphaned) n++
  for (const r of intent.references) if (!r?.orphaned) n++
  for (const k in intent.screens) if (!intent.screens[k]?.deleted) n++
  // Verified intent is never mutated after canonicalization, so its cost can be kept.
  if (verified.has(intent)) costs.set(intent, n)
  return n
}

/** Cheap structural check that intent already has the canonical shape. */
export const isCanonical = (i: unknown): i is Intent =>
  plain(i) &&
  i.schemaVersion === schemaVersion &&
  plain(i.seq) &&
  kinds.every((k) => Number.isSafeInteger((i.seq as Raw)[k])) &&
  plain(i.screens) &&
  plain(i.rules) &&
  ['annotations', 'references', 'links', 'groups', 'verifications', 'redactions', 'reviews', ...Object.keys(entityLists), ...plainLists].every((k) =>
    Array.isArray(i[k]),
  )

/** Boundary repair for a validated project. Returns the same object when its
 * intent is absent, from a newer schema, or already canonical. */
export function canonicalProject<P extends ProjectLike>(p: P): P {
  if (p?.intent == null || isOpaqueIntent(p.intent, p.items)) return p
  const intent = normalizeIntent(p.intent, p.items)
  if (!equal(intent, p.intent)) return { ...p, intent }
  // Deep-equal to its own canonical form: as verified as the form itself.
  verified.add(p.intent)
  verifiedWith.set(p.intent, p.items)
  return p
}
// Deep equality of JSON data, ignoring key order.
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]))
  if (!plain(a) || !plain(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
}

const budget = () =>
  Object.assign(new Error('This sketch holds as much intent as it can. Remove some annotations first.'), {
    name: 'IntentCapacity',
  })
const capacity = (kind: Kind = 'SCR') =>
  Object.assign(
    new Error(
      kind === 'SCR'
        ? 'This sketch has issued every screen code it can hold. Add new frames to another sketch.'
        : 'This sketch has issued every ' + kind + ' code it can hold.',
    ),
    { name: 'IntentCapacity' },
  )

export function allocate(intent: Intent, kind: Kind): [string, Intent] {
  if (!has(kinds, kind)) throw new Error('Unknown intent kind ' + kind)
  const n = (intent.seq[kind] || 0) + 1
  if (n > limits.seq) throw capacity(kind)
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
// Remove up to `over` deleted screen records that nothing retained depends on,
// in key order. Every relationship holds its screen: annotations, links, rule
// scopes, group members, and variantOf from any screen, live or deleted. Holds
// are counted, so evicting a tombstone releases the one it was a variant of,
// and a chain of tombstones is freed from its loose end, never from the middle.
// Returns how many could not be removed. Mutates `screens`, a private copy.
function evictTombstones(screens: Record<string, Screen>, intent: Intent, over: number) {
  const holds = new Map<string, number>()
  const hold = (k: unknown) => typeof k === 'string' && holds.set(k, (holds.get(k) || 0) + 1)
  for (const s of Object.values(screens)) hold(s.variantOf)
  for (const a of intent.annotations) hold(a.screen)
  for (const l of intent.links) if (l.target.kind === 'screen') hold(l.target.id)
  for (const r of Object.values(intent.rules)) if (r.scope.level === 'screen') hold(r.scope.target)
  for (const g of intent.groups) for (const k of g.screens) hold(k)
  const free = Object.keys(screens).filter((k) => screens[k].deleted && !holds.get(k))
  let left = over
  for (let i = 0; i < free.length && left; i++) {
    const key = free[i],
      to = screens[key].variantOf
    delete screens[key]
    left--
    if (to != null) {
      const n = (holds.get(to) || 0) - 1
      holds.set(to, n)
      if (!n && screens[to]?.deleted) free.push(to)
    }
  }
  return left
}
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
      if (evictTombstones(screens, intent, over)) throw capacity()
    }
    edit()
    // Several frames without codes take them in reading order (top to bottom,
    // then left to right, then by ID), never in layer order.
    if (missing.length > 1) {
      const at = new Map(project.items.filter((o) => o.type === 'frame').map((o) => [String(o.id), o]))
      missing.sort((a, b) => {
        const fa = at.get(a)!,
          fb = at.get(b)!
        return fa.y - fb.y || fa.x - fb.x || (a < b ? -1 : a > b ? 1 : 0)
      })
    }
    for (const key of missing)
      screens[key] = { ...screens[key], id: screens[key]?.id || ('screen-' + key).slice(0, 128), code: pad('SCR', ++seq) }
  }
  // An annotation is orphaned exactly while its frame is missing, so deleting a
  // frame keeps its annotations and undoing the delete clears the flag.
  let annotations = intent.annotations
  for (let i = 0; i < annotations.length; i++) {
    const a = annotations[i],
      orphan = !live.has(a.screen)
    if (!!a.orphaned === orphan) continue
    if (annotations === intent.annotations) annotations = annotations.slice()
    if (orphan) annotations[i] = { ...a, orphaned: true }
    else {
      const { orphaned, ...rest } = a
      annotations[i] = rest
    }
  }
  // A reference is orphaned exactly while its layer is missing.
  let references = intent.references
  if (references.length) {
    const ids = new Set(project.items.map((o) => String(o.id)))
    for (let i = 0; i < references.length; i++) {
      const r = references[i],
        orphan = !r.item || !ids.has(r.item)
      if (!!r.orphaned === orphan) continue
      if (references === intent.references) references = references.slice()
      if (orphan) references[i] = { ...r, orphaned: true }
      else {
        const { orphaned, ...rest } = r
        references[i] = rest
      }
    }
  }
  if (!copied && annotations === intent.annotations && references === intent.references) return intent
  const next = { ...intent, seq: { ...intent.seq, SCR: seq }, screens, annotations, references }
  // New screen records are the only growth here, so only then check the budget.
  if (missing.length && intentCost(next) > limits.total) throw budget()
  return next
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
  return withinBudget({ ...intent, screens: { ...intent.screens, [key]: cleanScreen(next) } })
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
    : isOpaqueIntent(p.intent, p.items)
      ? normalizeIntent(p.intent)
      : normalizeIntent(p.intent, p.items)
const aims = (o: Entity | Annotation, id: Id) =>
  same((o as Entity).screen ?? (o as Entity).target, id) ||
  (Array.isArray((o as Entity).targets) && ((o as Entity).targets as unknown[]).some((t) => same(t, id)))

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
export const targets = (p: ProjectLike, id: Id) =>
  readView(p).annotations.filter((a) => aims(a, id)) as Annotation[]
/** References linked to a target (a screen or annotation ID), in link order. */
export const references = (p: ProjectLike, id: Id): Reference[] => {
  const v = readView(p)
  const refs = new Map(v.references.map((r) => [r.id, r]))
  const out: Reference[] = []
  for (const l of v.links)
    if (same(l.target.id, id) && refs.has(l.ref) && !out.includes(refs.get(l.ref)!))
      out.push(refs.get(l.ref)!)
  return out
}
export const effectiveScopes = (a: Annotation): Scope[] => (a.protects.length ? [...a.protects] : [...scopes])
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
  if (!isOpaqueIntent(p.intent, p.items))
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
  if (want('contains')) {
    // Each layer belongs to the smallest frame holding its centre as drawn,
    // rotation included. A nested frame belongs to its parent like any layer.
    const owners = ownership(p.items)
    for (const o of p.items) {
      const f = owners.get(o)
      if (f) push('contains', screen(f.id), layer(o.id))
    }
  }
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
    const roles = screenRole(p, intent)
    for (const [key, s] of Object.entries(intent.screens))
      if (s.variantOf && roles.screen(key) && roles.screen(s.variantOf) && !cyclic.has(key))
        push('variant_of', screen(key), screen(s.variantOf))
  }
  const roles = screenRole(p, intent)
  if (want('targets') || want('protects'))
    for (const a of intent.annotations) {
      // Annotations on a frame used as a reference are dormant, not deleted.
      if (!a || a.orphaned || !roles.screen(String(a.screen))) continue
      const from: End = a.code
        ? { kind: 'annotation', id: String(a.id), code: a.code }
        : { kind: 'annotation', id: String(a.id) }
      const region = clampRegion(a.region)
      if (want('targets'))
        push('targets', from, screen(a.screen), { action: a.action, region, strict: !!a.strict })
      if (want('protects') && a.action === 'Preserve')
        push('protects', from, screen(a.screen), {
          scopes: effectiveScopes({ ...a, protects: Array.isArray(a.protects) ? a.protects : [] }),
          // Empty means every property within those scopes.
          properties: Array.isArray(a.protectedProperties) ? [...a.protectedProperties].sort(cmp) : [],
          region,
        })
    }
  if (want('inherits') || want('overrides')) {
    // inherits: a screen or annotation → each rule it inherits from a less
    // specific scope. overrides: a winning rule → each rule it shadows.
    const index = ruleIndex(p, intent)
    const rule = (id: string): End => {
      const c = intent.rules[id]?.code
      return c ? { kind: 'rule', id, code: c } : { kind: 'rule', id }
    }
    const seenPair = new Set<string>()
    const visit = (t: RuleTarget, end: End, own: string) => {
      for (const r of effectiveRules(p, t, intent, index)) {
        const at = scopeKey(r.scope.level, r.scope.target)
        if (want('inherits') && at !== own)
          push('inherits', end, rule(r.rule), { category: r.category, key: r.key, level: r.scope.level })
        if (want('overrides'))
          for (const o of r.overrides) {
            const k = r.rule + '\n' + o
            if (seenPair.has(k)) continue
            seenPair.add(k)
            push('overrides', rule(r.rule), rule(o), { category: r.category, key: r.key })
          }
      }
    }
    for (const f of frames)
      if (index.roles.screen(String(f.id)))
        visit({ kind: 'screen', id: String(f.id) }, screen(f.id), scopeKey('screen', String(f.id)))
    for (const a of intent.annotations)
      if (!a.orphaned && index.roles.screen(a.screen))
        visit(
          { kind: 'annotation', id: a.id },
          a.code ? { kind: 'annotation', id: a.id, code: a.code } : { kind: 'annotation', id: a.id },
          scopeKey('region', a.id),
        )
  }
  // M9: components. instance_of: an instance → its component. overrides: an
  // instance → its component, for the props it sets itself. transitions_to: a
  // state → the state it moves to. navigates_to: a component → a screen.
  if (want('instance_of') || want('overrides') || want('transitions_to') || want('navigates_to')) {
    const croles = screenRole(p, intent)
    for (const c of intent.components) {
      const comp: End = c.code ? { kind: 'component', id: c.id, code: c.code } : { kind: 'component', id: c.id }
      for (const i of c.instances) {
        if (!croles.screen(i.screen)) continue
        const inst: End = { kind: 'instance', id: i.id }
        if (want('instance_of')) push('instance_of', inst, comp, { screen: i.screen, region: [...i.region] })
        const mine = instanceShadows(c, i.id)
        if (want('overrides') && mine.length) push('overrides', inst, comp, { props: mine })
      }
      const seenTo = new Set<string>()
      for (const m of c.motion) {
        const pair = m.from + '>' + m.to
        if (want('transitions_to') && !seenTo.has(pair)) {
          seenTo.add(pair)
          push('transitions_to', { kind: 'state', id: stateId(c.id, m.from) }, { kind: 'state', id: stateId(c.id, m.to) }, {
            trigger: m.trigger,
            animation: m.animation,
            durationMs: m.durationMs,
            easing: m.easing,
          })
        }
        const nav = 'n>' + m.navigatesTo
        if (want('navigates_to') && m.navigatesTo && croles.screen(m.navigatesTo) && !seenTo.has(nav)) {
          seenTo.add(nav)
          push('navigates_to', comp, screen(m.navigatesTo), { trigger: m.trigger, from: m.from })
        }
      }
    }
  }
  if (want('references')) {
    const refs = new Map(intent.references.map((r) => [r.id, r]))
    const notes = new Map(intent.annotations.map((a) => [a.id, a]))
    for (const e of effectiveLinks(p, intent)) {
      const r = refs.get(e.link.ref)!
      let to: End
      if (e.target.kind === 'screen') to = screen(e.target.id)
      else if (e.target.kind === 'annotation') {
        const a = notes.get(e.target.id)!
        to = a.code ? { kind: 'annotation', id: a.id, code: a.code } : { kind: 'annotation', id: a.id }
      } else to = { kind: e.target.kind, id: e.target.id }
      const from: End = r.code
        ? { kind: 'reference', id: r.id, code: r.code }
        : { kind: 'reference', id: r.id }
      const l = e.link
      const data: Record<string, unknown> = { link: l.id, item: r.item, adopt: [...l.adopt], scope: l.scope }
      if (e.via) data.via = e.via
      if (r.crop) data.crop = [...r.crop]
      push('references', from, to, data)
    }
  }
  // M7: supersedes edges from revisions to screens
  if (want('supersedes')) {
    for (const r of intent.revisions) {
      if (!r || !r.id || !r.code) continue
      const rev = r as Revision
      if (!rev.screen || !live.has(rev.screen)) continue
      const from: End = { kind: 'revision', id: rev.id, code: rev.code }
      push('supersedes', from, screen(rev.screen), { note: rev.note, created: rev.created })
    }
  }
  // M7: verifies edges from verifications to annotations
  if (want('verifies')) {
    const annots = new Map(intent.annotations.map((a) => [a.id, a]))
    const revs = new Map(intent.revisions.map((r) => [r.id, r]))
    for (const v of intent.verifications) {
      if (!v || !v.id || !v.annotation) continue
      const a = annots.get(v.annotation)
      const r = revs.get(v.revision)
      if (!a || a.orphaned || !r) continue
      const from: End = { kind: 'revision', id: r.id, code: r.code }
      const to: End = a.code
        ? { kind: 'annotation', id: a.id, code: a.code }
        : { kind: 'annotation', id: a.id }
      push('verifies', from, to, { result: v.result, note: v.note, created: v.created })
    }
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

// Annotation editing. Every helper returns a new intent and never mutates.

// Frame-local geometry. A frame may be rotated about its centre, and its
// annotations live in its unrotated box. These helpers are the one transform
// used for hit-testing, region projection, drag deltas and rendering.
type Turned = Rect & { rotation?: unknown }
const turn = (o: Turned) => (typeof o.rotation === 'number' && Number.isFinite(o.rotation) ? o.rotation : 0)
const spin = (p: Point, c: Point, deg: number): Point => {
  if (!deg) return p
  const r = (deg * Math.PI) / 180,
    cos = Math.cos(r),
    sin = Math.sin(r)
  const dx = p.x - c.x,
    dy = p.y - c.y
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}
const middle = (o: Rect): Point => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 })
/** A world point in the frame's unrotated coordinates. */
export const toLocal = (p: Point, f: Turned) => spin(p, middle(f), -turn(f))
/** A frame-local point in world coordinates. */
export const toWorld = (p: Point, f: Turned) => spin(p, middle(f), turn(f))
/** A world vector in the frame's unrotated axes. */
export const localDelta = (dx: number, dy: number, f: Turned) =>
  spin({ x: dx, y: dy }, { x: 0, y: 0 }, -turn(f))
const bounds = (ps: Point[]): Rect => {
  const xs = ps.map((p) => p.x),
    ys = ps.map((p) => p.y)
  const x = Math.min(...xs),
    y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
const corners = (r: Rect): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
]
/** World bounds of a possibly rotated layer, as drawn. */
export const worldBounds = (o: Turned): Rect =>
  turn(o) ? bounds(corners(o).map((p) => spin(p, middle(o), turn(o)))) : { x: o.x, y: o.y, w: o.w, h: o.h }
/** Bounds of world rect `r` in the frame's unrotated coordinates. */
export const localBounds = (r: Rect, f: Turned): Rect =>
  turn(f) ? bounds(corners(r).map((p) => toLocal(p, f))) : { x: r.x, y: r.y, w: r.w, h: r.h }

// Clip a polygon to an axis-aligned rect (Sutherland-Hodgman).
function clipTo(ps: Point[], r: Rect): Point[] {
  const edges: [(p: Point) => number, (a: Point, b: Point) => Point][] = []
  const at = (k: 'x' | 'y', v: number) => (a: Point, b: Point) => {
    const t = (v - a[k]) / (b[k] - a[k])
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  }
  edges.push([(p) => p.x - r.x, at('x', r.x)])
  edges.push([(p) => r.x + r.w - p.x, at('x', r.x + r.w)])
  edges.push([(p) => p.y - r.y, at('y', r.y)])
  edges.push([(p) => r.y + r.h - p.y, at('y', r.y + r.h)])
  let out = ps
  for (const [side, cross] of edges) {
    const input = out
    out = []
    for (let i = 0; i < input.length; i++) {
      const a = input[i],
        b = input[(i + 1) % input.length]
      const ia = side(a) >= 0,
        ib = side(b) >= 0
      if (ia) out.push(a)
      if (ia !== ib) out.push(cross(a, b))
    }
    if (!out.length) break
  }
  return out
}
const areaOf = (ps: Point[]) => {
  let n = 0
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i],
      b = ps[(i + 1) % ps.length]
    n += a.x * b.y - b.x * a.y
  }
  return Math.abs(n) / 2
}
// Points within this fraction of a frame's size of its edge count as inside, so
// floating-point drift at rotated corners never misses.
const edgeTolerance = 1e-6
/** The part of world rect `r` inside frame `f`, in the frame's own coordinates:
 * the drag polygon rotated into the frame and clipped to its box. */
export function localOverlap(r: Rect, f: Turned): Point[] {
  return clipTo(
    corners(r).map((p) => toLocal(p, f)),
    { x: f.x, y: f.y, w: f.w, h: f.h },
  )
}
const insideLocal = (p: Point, f: Rect) => {
  const e = edgeTolerance * Math.max(f.w, f.h, 1)
  return p.x >= f.x - e && p.x <= f.x + f.w + e && p.y >= f.y - e && p.y <= f.y + f.h + e
}
/** True when a layer's centre lies in the frame as drawn, rotation included. */
export const inScreen = (o: Rect & { type?: unknown }, f: Turned) =>
  o.type !== 'frame' && insideLocal(toLocal(middle(o), f), f)

/** Frame for a region drawn from `start`. Frames overlapping the region win by
 * overlap area (the drag polygon clipped to the frame in its own coordinates),
 * then by containing `start`, then by paint order (topmost). A pin (zero area)
 * takes the topmost frame under `start`. Returns null outside frames. */
export function pickScreen<F extends Turned>(frames: F[], start: Point, r: Rect): F | null {
  let best: F | null = null,
    score = -1,
    under = false
  for (const f of frames) {
    const overlap = r.w > 0 && r.h > 0 ? areaOf(localOverlap(r, f)) : 0
    const area = overlap > 0 ? overlap : -1
    const inside = insideLocal(toLocal(start, f), f)
    if (area < 0 && !inside) continue
    const s = Math.max(area, 0)
    if (s > score || (s === score && (inside || !under))) {
      best = f
      score = s
      under = inside
    }
  }
  return best
}

/** Region of world rect `r` relative to frame `f`: the bounds of the part that
 * lies inside the frame, clamped. A pin keeps its point, clamped to the edge. */
export function regionIn(r: Rect, f: Turned): NRect {
  if (!(r.w > 0 && r.h > 0)) return clampRegion(toNormalized(localBounds(r, f), f))
  const ps = localOverlap(r, f)
  return clampRegion(toNormalized(ps.length ? bounds(ps) : localBounds(r, f), f))
}

/** New annotation with defaults. Allocates the next ANN code. */
export function addAnnotation(
  intent: Intent,
  fields: Partial<Annotation> & { screen: string },
  now = Date.now(),
): [Annotation, Intent] {
  if (intent.annotations.length >= limits.list) throw capacity('ANN')
  const [code, next] = allocate(intent, 'ANN')
  const a = cleanAnnotation({ ...fields, id: fields.id || uid(), code, created: now, updated: now })
  if (a.action === 'Preserve' && !a.protects.length) a.protects = [...scopes]
  delete a.orphaned
  if (!validKey(fields.screen)) a.orphaned = true
  return [a, withinBudget({ ...next, annotations: [...intent.annotations, a] })]
}

// The importer refuses intent over limits.total entries, so edits must too.
function withinBudget(intent: Intent) {
  if (intentCost(intent) > limits.total) throw budget()
  return intent
}

/** Change one annotation. Codes, IDs and creation time are immutable. Setting
 * Preserve with no scopes protects every scope. Unchanged input returns `intent`. */
export function setAnnotation(intent: Intent, id: string, changes: Partial<Annotation>, now = Date.now()) {
  const i = intent.annotations.findIndex((a) => a.id === id)
  if (i < 0) return intent
  const old = intent.annotations[i]
  const { code, id: _, created, orphaned, ...rest } = changes
  const merged: Raw = { ...old, ...rest }
  if (rest.action === 'Preserve' && old.action !== 'Preserve' && !old.protects.length && !rest.protects)
    merged.protects = [...scopes]
  const a = cleanAnnotation(merged)
  if (old.orphaned && rest.screen == null) a.orphaned = true
  else delete a.orphaned
  a.updated = old.updated
  if (equal(a, old)) return intent
  a.updated = now
  const annotations = intent.annotations.slice()
  annotations[i] = a
  const next = { ...intent, annotations }
  // Only growing lists can cross the entry budget.
  return a.affects.length + a.protects.length + a.ink.length >
    old.affects.length + old.protects.length + old.ink.length
    ? withinBudget(next)
    : next
}

export function removeAnnotation(intent: Intent, id: string): Intent {
  const annotations = intent.annotations.filter((a) => a.id !== id)
  if (annotations.length === intent.annotations.length) return intent
  const links = intent.links.filter((l) => !(l.target.kind === 'annotation' && l.target.id === id))
  return { ...intent, annotations, links: links.length === intent.links.length ? intent.links : links }
}

/** World rect of an annotation on its frame. */
export const annotationRect = (a: Annotation, f: Rect): Rect => fromNormalized(clampRegion(a.region), f)

/** Warning for a replacement screenshot, or null when the aspect ratios
 * (width / height) differ by at most the threshold. */
export function alignmentWarning(previous: number, next: number, threshold = alignmentThreshold) {
  if (!ratio(previous) || !ratio(next)) return null
  return Math.abs(next / previous - 1) > threshold + 1e-9 ? { previous, next } : null
}

/** Record a replacement screenshot on a screen. `aspect` keeps the ratio the
 * annotations were placed on. Drift is measured from it, not from the previous
 * replacement, so small steps add up and returning to it clears the warning.
 * A screen without annotations simply adopts the new ratio. */
export function replaceShot(intent: Intent, frameId: Id, previous: number, next: number): Intent {
  const key = String(frameId)
  const s = intent.screens[key]
  if (!s || !ratio(next)) return intent
  const annotated = intent.annotations.some((a) => a.screen === key && !a.orphaned)
  const { alignment, aspect, ...rest } = s
  const base = annotated ? (aspect ?? (ratio(previous) ? previous : next)) : next
  const warning = alignmentWarning(base, next)
  const out: Screen = { ...rest, aspect: base }
  if (warning) out.alignment = { previous: base, next }
  return withinBudget({ ...intent, screens: { ...intent.screens, [key]: out } })
}

/** Hide a screen's alignment warning. The baseline and drift stay recorded. */
export function dismissAlignment(intent: Intent, frameId: Id): Intent {
  const key = String(frameId)
  const s = intent.screens[key]
  if (!s?.alignment || s.alignment.dismissed) return intent
  return withinBudget({
    ...intent,
    screens: { ...intent.screens, [key]: { ...s, alignment: { ...s.alignment, dismissed: true } } },
  })
}

/** Visible part of a layer: the crop rect of a cropped image, else its box.
 * Crop editing and frame anchors keep using the full box. */
export function visibleBox<O extends Rect & { type?: unknown; crop?: unknown; rotation?: unknown }>(
  o: O,
): Rect {
  const c = o.type === 'image' ? cropOf(o) : null
  if (!c) return o
  const r = { x: o.x + c[0] * o.w, y: o.y + c[1] * o.h, w: c[2] * o.w, h: c[3] * o.h }
  // A rotated crop turns about the image's own centre, as it is drawn.
  return turn(o) ? bounds(corners(r).map((p) => spin(p, middle(o), turn(o)))) : r
}

/** Crop of an image item, [x, y, w, h] of its box. Null when absent or empty. */
export function cropOf(o: { crop?: unknown }): NRect | null {
  if (!Array.isArray(o.crop)) return null
  const r = clampRegion(o.crop)
  return r[2] > 0 && r[3] > 0 ? r : null
}

/** Copy the annotations of duplicated screens onto their copies, with new IDs
 * and ANN codes. `screens` maps source frame IDs to copy IDs and `layers` maps
 * every copied layer ID, so promoted ink points at the copied strokes. */
export function cloneAnnotations(
  intent: Intent,
  screens: Map<string, string>,
  layers: Map<string, string>,
  now = Date.now(),
): Intent {
  let next = intent
  const notes = new Map<string, string>()
  // The copy shows the same screenshot, so it inherits the baseline and any
  // warning, including a dismissal: the decision applies to the same pixels.
  for (const [from, to] of screens) {
    const s = intent.screens[from]
    if (!s?.aspect) continue
    const copy: Screen = { ...next.screens[to], aspect: s.aspect }
    if (s.alignment) copy.alignment = { ...s.alignment }
    next = { ...next, screens: { ...next.screens, [to]: copy } }
  }
  for (const a of intent.annotations) {
    const to = screens.get(a.screen)
    if (to == null || a.orphaned) continue
    const { id, code, created, updated, orphaned, ...fields } = a
    let copy: Annotation
    ;[copy, next] = addAnnotation(
      next,
      { ...fields, screen: to, ink: a.ink.map((k) => layers.get(k)).filter((k): k is string => !!k) },
      now,
    )
    notes.set(a.id, copy.id)
  }
  // M6: a duplicated screen carries its masks, so the copy never exports unredacted.
  const masks = intent.redactions.filter((r) => screens.has(r.screen))
  if (masks.length) {
    let seq = nextRedactionNumber(next.redactions)
    const copies = masks.map((r) => ({
      ...r,
      id: uid(),
      code: 'RED-' + String(seq++).padStart(3, '0'),
      screen: screens.get(r.screen) as string,
      created: now,
      updated: now,
    }))
    next = { ...next, redactions: [...next.redactions, ...copies] }
  }
  // Links into the copied screen and its annotations follow the copy.
  const links: Link[] = []
  for (const l of intent.links) {
    const to =
      l.target.kind === 'screen'
        ? screens.get(l.target.id)
        : l.target.kind === 'annotation'
          ? notes.get(l.target.id)
          : null
    if (to) links.push({ ...l, id: uid(), target: { kind: l.target.kind, id: to } })
  }
  if (links.length) next = { ...next, links: [...next.links, ...links].sort(byLink) }
  return withinBudget(next)
}

/** Why an edited intent could not be saved and re-imported, or ''. Lifecycle
 * edits run this on the final canonical result before they commit. */
export function intentProblem(intent: Intent, items: Item[]): string {
  if (intentCost(intent) > limits.total)
    return 'This sketch holds as much intent as it can. Remove some annotations first.'
  if (!validIntent(intent, items))
    return 'This change would make the sketch unreadable, so it was not applied.'
  return ''
}

// References and links. Every helper returns a new intent, never mutates, and
// refuses growth past the budget with an IntentCapacity error.

/** The live reference for a layer, if any. */
export const referenceFor = (intent: Intent, item: Id) =>
  intent.references.find((r) => r.item === String(item) && !r.orphaned)

/** Mark a layer as a reference. Allocates the next REF code. A layer has at
 * most one live reference: marking it again returns the existing one. */
export function markReference(
  intent: Intent,
  item: Id,
  fields: Partial<Reference> = {},
  now = Date.now(),
): [Reference, Intent] {
  const existing = referenceFor(intent, item)
  if (existing) return [existing, intent]
  if (intent.references.length >= limits.list) throw capacity('REF')
  const [code, next] = allocate(intent, 'REF')
  const r = cleanReference({
    ...fields,
    id: fields.id || uid(),
    code,
    item: String(item),
    created: now,
    updated: now,
  })
  delete r.orphaned
  return [r, withinBudget({ ...next, references: [...intent.references, r] })]
}

/** Change a reference. Code, ID, item and creation time are immutable. An
 * invalid source is ignored (see sourceProblem). `crop: null` removes the crop. */
export function setReference(
  intent: Intent,
  id: string,
  changes: Partial<Reference> & { crop?: NRect | null },
  now = Date.now(),
) {
  const i = intent.references.findIndex((r) => r.id === id)
  if (i < 0) return intent
  const old = intent.references[i]
  const { code, id: _, item, created, orphaned, ...rest } = changes
  const merged: Raw = { ...old, ...rest }
  if (rest.source === '' || rest.source === null) {
    delete merged.source
    delete merged.sourceRemoved
  } else if (rest.source != null && sourceProblem(rest.source)) merged.source = old.source
  else if (rest.source != null) delete merged.sourceRemoved
  if (rest.crop === null) delete merged.crop
  const r = cleanReference(merged)
  if (old.orphaned) r.orphaned = true
  else delete r.orphaned
  r.updated = old.updated
  if (equal(r, old)) return intent
  r.updated = now
  const references = intent.references.slice()
  references[i] = r
  return withinBudget({ ...intent, references })
}

/** Remove a reference and every link from it. Its code stays retired. */
export function removeReference(intent: Intent, id: string): Intent {
  const references = intent.references.filter((r) => r.id !== id)
  if (references.length === intent.references.length) return intent
  return { ...intent, references, links: intent.links.filter((l) => l.ref !== id) }
}

/** Add a link, or return the existing one for the same reference and target. */
export function addLink(
  intent: Intent,
  fields: {
    ref: string
    target: { kind: LinkTarget; id: string }
    adopt?: Trait[]
    note?: string
    scope?: LinkScope
    id?: string
  },
): [Link, Intent] {
  if (!intent.references.some((r) => r.id === fields.ref && !r.orphaned))
    throw new Error('Unknown reference.')
  const l = cleanLink({ ...fields, id: fields.id || uid() })
  // The target must exist now: a live screen record or a live annotation.
  // M9: component and state targets must exist now.
  if (l.target.kind === 'component' && !intent.components.some((c) => c.id === l.target.id))
    throw new Error('That component no longer exists.')
  if (l.target.kind === 'state') {
    const st = parseStateId(l.target.id)
    if (!st || !intent.components.some((c) => c.id === st.component)) throw new Error('That component no longer exists.')
  }
  if (l.target.kind === 'screen' && (!intent.screens[l.target.id] || intent.screens[l.target.id].deleted))
    throw new Error('That screen no longer exists.')
  if (l.target.kind === 'annotation' && !intent.annotations.some((a) => a.id === l.target.id && !a.orphaned))
    throw new Error('That annotation no longer exists.')
  if (!l.target.id) throw new Error('Choose a target to link to.')
  const same = intent.links.find((o) => linkKey(o) === linkKey(l))
  if (same) return [same, intent]
  if (intent.links.length >= limits.list) throw capacity('REF')
  return [l, withinBudget({ ...intent, links: [...intent.links, l].sort(byLink) })]
}

/** Change a link's traits, note or scope. Its reference and target are fixed. */
export function setLink(
  intent: Intent,
  id: string,
  changes: Partial<Pick<Link, 'adopt' | 'note' | 'scope'>>,
) {
  const i = intent.links.findIndex((l) => l.id === id)
  if (i < 0) return intent
  const old = intent.links[i]
  const merged: Raw = { ...old, ...changes }
  if (changes.note === '') delete merged.note
  const l = cleanLink(merged)
  if (equal(l, old)) return intent
  const links = intent.links.slice()
  links[i] = l
  return withinBudget({ ...intent, links })
}

export function removeLink(intent: Intent, id: string): Intent {
  const links = intent.links.filter((l) => l.id !== id)
  return links.length === intent.links.length ? intent : { ...intent, links }
}

/** Result of the shared mutation guard. */
export type Applied =
  { ok: true; intent: Intent } | { ok: false; reason: 'budget' | 'invalid' | 'error'; message: string }

/** The one mutation guard for persisted intent. Canonicalizes `next` against
 * the project's items (codes, orphans), then checks that the result stays
 * within budget and would re-import. The editor's commit path, every lifecycle
 * helper's caller and later the MCP server and browser extension use it. */
const codesFull = 'This sketch has used every rule code, so the change was not applied.'
const unreadable = 'This change would make the sketch unreadable, so it was not applied.'
/** '' when a project's intent would re-import exactly as it is: valid, data
 * checked, and kept whole by canonicalization (the survival invariant). Else
 * why not. Every commit that changes intent outside applyIntent runs it, for
 * example screen reconciliation and tombstone compaction on an artwork edit. */
export function reimportProblem(project: ProjectLike): string {
  const i = project.intent
  if (i == null) return ''
  if (!validIntent(i, project.items)) return unreadable
  try {
    checkIntentData(i)
  } catch {
    return unreadable
  }
  return opaqueReason(i, project.items) ? unreadable : ''
}
// `raw` as compaction legitimately left it: deleted screen records that `after`
// no longer has are dropped, so evicting a tombstone is not a lost record. Any
// other missing screen is still compared, and caught.
function compacted(raw: Raw, after: Intent): Raw {
  if (!plain(raw.screens)) return raw
  let screens: Raw | null = null
  for (const [k, sc] of Object.entries(raw.screens))
    if (!after.screens[k] && plain(sc) && sc.deleted === true) {
      screens ??= { ...raw.screens }
      delete screens[k]
    }
  return screens ? { ...raw, screens } : raw
}
export function applyIntent(project: ProjectLike, next: Intent | ((i: Intent) => Intent)): Applied {
  const refuse = (message: string): Applied => ({ ok: false, reason: 'invalid', message })
  try {
    if (isOpaqueIntent(project.intent, project.items))
      return refuse('This sketch keeps intent from another version of Crackup, which is read-only here.')
    const current = isCanonical(project.intent)
      ? project.intent
      : normalizeIntent(project.intent, project.items)
    const proposed = typeof next === 'function' ? next(current) : next
    // A small edit to verified intent checks only the records it changed.
    const quick = localEdit(current, proposed, project)
    if (quick === 'budget') return { ok: false, reason: 'budget', message: budget().message }
    if (quick) return { ok: true, intent: quick }
    const intent = ensureScreens({ ...project, intent: proposed })
    if (intentCost(intent) > limits.total) return { ok: false, reason: 'budget', message: budget().message }
    // Exactly the import rule: the boundary validation, the generic data checks,
    // then canonicalization, which must not drop a record the edit kept.
    if (!validIntent(intent, project.items)) return refuse(unreadable)
    try {
      checkIntentData(intent)
    } catch {
      return refuse(unreadable)
    }
    // The survival invariant, as at every boundary: nothing lost, nothing moved.
    // validIntent ran it on `intent` already; only a proposal that was not in
    // canonical shape (so ensureScreens canonicalized it first) needs a second look.
    let why = opaqueReason(intent, project.items)
    const saved = normalizedFor(intent, project.items) ?? normalizeIntent(intent, project.items)
    if (!why && !isCanonical(proposed)) why = preserves(compacted(proposed as unknown as Raw, saved), saved, project.items)
    if (why === 'capacity') return { ok: false, reason: 'budget', message: codesFull }
    if (why) return refuse('Something this change refers to no longer exists, so it was not applied.')
    if (intentCost(saved) > limits.total) return { ok: false, reason: 'budget', message: budget().message }
    return { ok: true, intent: saved }
  } catch (error) {
    const e = error as Error
    return { ok: false, reason: e.name === 'IntentCapacity' ? 'budget' : 'error', message: e.message }
  }
}

// The incremental path for the guard. It applies only when every condition
// below holds, and then the full path (reconcile, validate, check data,
// canonicalize, preserve) would return `proposed` unchanged:
// - `current` was produced by canonicalization against these same items;
// - every top-level field other than the record collections is the same object;
// - at most a few records changed, in place: same positions and keys, same ID
//   and code, and the same relationship fields (so the survival invariant,
//   cross-record repairs and reconciliation have nothing new to do);
// - each changed record is already in its canonical form, and passes the
//   boundary's validation and data checks on its own.
// The budget is updated by the changed records' entries. Anything else returns
// null and takes the full path.
const localKinds: Record<string, { rel: string[]; clean: (o: Raw, key: string, items: Item[]) => unknown }> = {
  annotations: { rel: ['screen', 'ink', 'orphaned'], clean: (o, _k, items) => cleanAnnotation(o, frameKeys(items)) },
  references: { rel: ['item', 'orphaned'], clean: (o, _k, items) => cleanReference(o, new Set(items.map((i) => String(i?.id)))) },
  links: { rel: ['ref', 'target'], clean: (o) => cleanLink(o) },
  groups: { rel: ['screens'], clean: (o) => cleanGroup(o) },
  rules: { rel: ['scope'], clean: (o, k) => cleanRule(o, k) },
  screens: { rel: ['variantOf', 'deleted'], clean: (o) => cleanScreen(o) },
  redactions: { rel: ['screen'], clean: (o, _k, items) => cleanRedaction(o, frameKeys(items)) },
}
function localEdit(current: Intent, proposed: Intent, project: ProjectLike): Intent | 'budget' | null {
  if (!verified.has(current) || verifiedWith.get(current) !== project.items) return null
  if (!plain(proposed) || proposed === current || proposed.schemaVersion !== current.schemaVersion) return null
  const keys = Object.keys(proposed)
  if (keys.length !== Object.keys(current).length) return null
  const changed: [string, string, Raw, Raw][] = []
  for (const k of keys) {
    const a = (current as unknown as Raw)[k],
      b = (proposed as unknown as Raw)[k]
    if (a === b) continue
    if (!Object.hasOwn(localKinds, k)) return null
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || b.length !== a.length) return null
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed.push([k, String(i), a[i], b[i]])
    } else {
      if (!plain(a) || !plain(b)) return null
      const ka = Object.keys(a),
        kb = Object.keys(b)
      if (ka.length !== kb.length) return null
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i]) return null
        if (a[ka[i]] !== b[ka[i]]) changed.push([k, ka[i], a[ka[i]] as Raw, b[ka[i]] as Raw])
      }
    }
    if (changed.length > 8) return null
  }
  if (!changed.length) return null
  let cost = intentCost(current)
  for (const [k, key, old, nu] of changed) {
    if (!plain(nu) || nu.id !== old.id || nu.code !== old.code) return null
    // An own key set to undefined is not canonical: the full path drops it.
    if (Object.values(nu).some((v) => v === undefined)) return null
    const kind = localKinds[k]
    for (const f of kind.rel) if (!sameJson(nu[f], old[f])) return null
    if (!sameJson(kind.clean(nu, key, project.items), nu)) return null
    const alone = { schemaVersion: current.schemaVersion, [k]: Array.isArray((current as unknown as Raw)[k]) ? [nu] : { [key]: nu } }
    if (!validIntent(alone)) return null
    try {
      checkIntentData(alone)
    } catch {
      return null
    }
    cost += entries(nu) - entries(old)
  }
  if (cost > limits.total) return 'budget'
  // Nothing to reconcile: the same items, and no relationship changed.
  if (ensureScreens({ ...project, intent: proposed }) !== proposed) return null
  verified.add(proposed)
  verifiedWith.set(proposed, project.items)
  costs.set(proposed, cost)
  return proposed
}

/** Each layer's owner: the smallest frame holding its centre as drawn. Frames
 * can own frames, but never themselves or a frame at least as large. */
export function ownership(items: Item[]): Map<Item, Item> {
  // Smallest first; equal sizes by ID, so ownership never depends on layer order.
  const frames = items
    .filter((o) => o.type === 'frame')
    .sort((a, b) => a.w * a.h - b.w * b.h || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0))
  const out = new Map<Item, Item>()
  for (const o of items)
    for (const f of frames) {
      if (f === o || (o.type === 'frame' && f.w * f.h <= o.w * o.h)) continue
      if (insideLocal(toLocal(middle(o), f), f)) {
        out.set(o, f)
        break
      }
    }
  return out
}

/** Which frames are screens. A frame with a live reference is a reference, not
 * a screen: its annotations and inbound links stay stored but are dormant. */
export function screenRole(p: ProjectLike, intent: Intent) {
  const frames = new Set(p.items.filter((o) => o.type === 'frame').map((o) => String(o.id)))
  const refs = new Set(intent.references.filter((r) => !r.orphaned).map((r) => r.item))
  return { screen: (id: string) => frames.has(id) && !refs.has(id), frames, refs }
}

/** Variants of a screen, through variantOf, transitively and without cycles. */
export function variantsOf(p: ProjectLike, intent: Intent, screenId: string): string[] {
  const roles = screenRole(p, intent)
  const back = new Map<string, string[]>()
  for (const [k, s] of Object.entries(intent.screens))
    if (s.variantOf && roles.screen(k)) {
      if (!back.has(s.variantOf)) back.set(s.variantOf, [])
      back.get(s.variantOf)!.push(k)
    }
  const out: string[] = [],
    seen = new Set([screenId]),
    stack = [screenId]
  while (stack.length)
    for (const k of back.get(stack.pop()!) || [])
      if (!seen.has(k)) {
        seen.add(k)
        out.push(k)
        stack.push(k)
      }
  return out.sort()
}

export interface Effective {
  link: Link
  target: Link['target']
  /** Set when the link reaches this target through variant scope: the screen it names. */
  via?: string
}
/** Links as they apply: live references only, live screen and annotation
 * targets only (never reference frames), and variant scope expanded to every
 * variant screen. A direct link wins over an inherited one for the same pair. */
export function effectiveLinks(p: ProjectLike, intent: Intent): Effective[] {
  const roles = screenRole(p, intent)
  const live = new Set(intent.references.filter((r) => !r.orphaned).map((r) => r.id))
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  const out: Effective[] = [],
    direct = new Set<string>(),
    inherited: Effective[] = []
  const key = (ref: string, t: Link['target']) => ref + '\n' + t.kind + '\n' + t.id
  for (const l of intent.links) {
    if (!live.has(l.ref)) continue
    const t = l.target
    if (t.kind === 'screen') {
      if (!roles.screen(t.id)) continue
      if (l.scope === 'variants')
        for (const v of variantsOf(p, intent, t.id))
          inherited.push({ link: l, target: { kind: 'screen', id: v }, via: t.id })
    } else if (t.kind === 'annotation') {
      const a = notes.get(t.id)
      if (!a || a.orphaned || !roles.screen(a.screen)) continue
    }
    direct.add(key(l.ref, t))
    out.push({ link: l, target: t })
  }
  const added = new Set<string>()
  for (const e of inherited) {
    const k = key(e.link.ref, e.target)
    if (direct.has(k) || added.has(k)) continue
    added.add(k)
    out.push(e)
  }
  return out
}

// Design memory: resolution, conflicts and editing.
//
// Precedence, least to most specific:
//   project → group → base screens of a variant (farthest first) → screen →
//   component → instance → region (an annotation) → state.
// The most specific level that has a rule for a category and key wins. Within
// one level, rules with different values conflict: an explicit `overrides`
// rule wins if it is the only one, otherwise the earliest scope wins (groups in
// `groups` order, then the lowest code) and the conflict is reported.
// Only approved rules resolve. Rules on deleted or dormant targets are ignored.
// Component, instance and state rules are stored but resolve from M9 on.

export type RuleTarget =
  | { kind: 'screen' | 'annotation'; id: string }
  // M9: a component, or one of its instances (by instance ID), optionally in one state.
  | { kind: 'component' | 'instance'; id: string; state?: ComponentState }
export interface Resolved {
  category: RuleCategory
  key: string
  value: string
  rule: string
  scope: Rule['scope']
  /** Less specific rules for the same key that this one shadows. */
  overrides: string[]
  /** Same-level rules with a different value, when there is a conflict. */
  conflict?: string[]
}
const rank = (l: RuleLevel) => ruleLevels.indexOf(l)
const scopeKey = (level: string, target: string) => level + ':' + target

/** Rules by scope, approved only, with live targets only. Indexed once. */
export function ruleIndex(p: ProjectLike, intent: Intent) {
  const roles = screenRole(p, intent)
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  const groups = new Set(intent.groups.map((g) => g.id))
  const live = (r: Rule) => {
    const t = r.scope.target
    switch (r.scope.level) {
      case 'project':
        return true
      case 'group':
        return groups.has(t)
      case 'screen':
        return roles.screen(t)
      case 'region': {
        const a = notes.get(t)
        return !!a && !a.orphaned && roles.screen(a.screen)
      }
      // M9: component, instance and state rules resolve while their target is live.
      case 'component':
        return intent.components.some((c) => c.id === t)
      case 'instance':
        return intent.components.some((c) => c.instances.some((i) => i.id === t && roles.screen(i.screen)))
      case 'state': {
        const st = parseStateId(t)
        return !!st && intent.components.some((c) => c.id === st.component)
      }
      default:
        return false
    }
  }
  const by = new Map<string, Rule[]>()
  for (const r of Object.values(intent.rules)) {
    // Only live approved rules with a usable value resolve. A removed, empty or
    // invalid value never shadows an inherited rule.
    if (r.status !== 'approved' || r.valueRemoved || !ruleValueOk(r.category, r.value) || !live(r)) continue
    const k = scopeKey(r.scope.level, r.scope.target)
    if (!by.has(k)) by.set(k, [])
    by.get(k)!.push(r)
  }
  return { by, roles, notes }
}

/** The ordered scopes that apply to a target, least specific first. Each entry
 * is a tier: scopes in one tier are the same level (several groups, say). */
export function ruleChain(p: ProjectLike, intent: Intent, target: RuleTarget): string[][] {
  const roles = screenRole(p, intent)
  let screen = target.id,
    region = ''
  // M9: a component's chain is project → component → state. An instance adds its
  // screen's chain first, then the component, the instance and the state.
  if (target.kind === 'component' || target.kind === 'instance') {
    const c =
      target.kind === 'component'
        ? intent.components.find((o) => o.id === target.id)
        : intent.components.find((o) => o.instances.some((i) => i.id === target.id))
    const inst = target.kind === 'instance' ? c?.instances.find((i) => i.id === target.id) : undefined
    if (!c || (target.kind === 'instance' && (!inst || !roles.screen(inst.screen)))) return []
    const tiers = inst ? ruleChain(p, intent, { kind: 'screen', id: inst.screen }) : [[scopeKey('project', '')]]
    tiers.push([scopeKey('component', c.id)])
    if (inst) tiers.push([scopeKey('instance', inst.id)])
    if (target.state && has(componentStates, target.state)) tiers.push([scopeKey('state', stateId(c.id, target.state))])
    return tiers
  }
  if (target.kind === 'annotation') {
    const a = intent.annotations.find((o) => o.id === target.id)
    if (!a || a.orphaned) return []
    screen = a.screen
    region = a.id
  }
  if (!roles.screen(screen)) return []
  const tiers: string[][] = [[scopeKey('project', '')]]
  const gs = intent.groups.filter((g) => g.screens.includes(screen)).map((g) => scopeKey('group', g.id))
  if (gs.length) tiers.push(gs)
  // Variants inherit their base screens' rules, farthest base first.
  const bases: string[] = []
  const seen = new Set([screen])
  for (let at = intent.screens[screen]?.variantOf; at && !seen.has(at); at = intent.screens[at]?.variantOf) {
    seen.add(at)
    if (roles.screen(at)) bases.unshift(at)
  }
  for (const b of bases) tiers.push([scopeKey('screen', b)])
  tiers.push([scopeKey('screen', screen)])
  if (region) tiers.push([scopeKey('region', region)])
  return tiers
}

/** The rules in effect for a screen or annotation, sorted by category then
 * key, then every negative preference that applies. Pure and deterministic. */
export function effectiveRules(
  p: ProjectLike,
  target: RuleTarget,
  intent = readView(p),
  index = ruleIndex(p, intent),
): Resolved[] {
  const { by } = index
  const tiers = ruleChain(p, intent, target)
  const won = new Map<string, Resolved>()
  const negatives: Resolved[] = []
  for (const tier of tiers) {
    const here = new Map<string, Rule[]>()
    for (const sk of tier)
      for (const r of by.get(sk) || []) {
        if (r.category === 'negative') {
          negatives.push({
            category: r.category,
            key: '',
            value: r.value,
            rule: r.id,
            scope: r.scope,
            overrides: [],
          })
          continue
        }
        const k = r.category + '\n' + r.key
        if (!here.has(k)) here.set(k, [])
        here.get(k)!.push(r)
      }
    for (const [k, rs] of here) {
      const values = new Set(rs.map((r) => r.value))
      const forced = rs.filter((r) => r.overrides)
      const order = (a: Rule, b: Rule) =>
        tier.indexOf(scopeKey(a.scope.level, a.scope.target)) -
          tier.indexOf(scopeKey(b.scope.level, b.scope.target)) ||
        codeNumber(a.code, 'RUL') - codeNumber(b.code, 'RUL')
      const pick = (forced.length === 1 ? forced : [...rs].sort(order))[0]
      const prior = won.get(k)
      // An explicit override also defeats the other rules in its own tier.
      const beaten =
        forced.length === 1
          ? rs
              .filter((r) => r !== pick)
              .map((r) => r.id)
              .sort()
          : []
      const shadow = [...(prior ? [prior.rule, ...prior.overrides] : []), ...beaten]
      const res: Resolved = {
        category: pick.category,
        key: pick.key,
        value: pick.value,
        rule: pick.id,
        scope: pick.scope,
        overrides: shadow,
      }
      if (values.size > 1 && forced.length !== 1)
        res.conflict = rs
          .filter((r) => r !== pick)
          .map((r) => r.id)
          .sort()
      won.set(k, res)
    }
  }
  const cat = (c: RuleCategory) => ruleCategories.indexOf(c)
  return [
    ...[...won.values()].sort(
      (a, b) => cat(a.category) - cat(b.category) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    ),
    ...negatives,
  ]
}

export interface RuleConflict {
  /** 'scope': two rules on one scope with one key and different values.
   * 'groups': a screen in several groups whose rules disagree. */
  kind: 'scope' | 'groups'
  category: RuleCategory
  key: string
  /** The scope ('scope' kind) or the screen ('groups' kind). */
  at: { level: RuleLevel; target: string }
  rules: string[]
  values: string[]
}
/** Same-level disagreements, from live approved rules only. Linear: one pass
 * over the index, then one pass over screens in two or more groups. */
export function ruleConflicts(p: ProjectLike, intent = readView(p)): RuleConflict[] {
  const { by, roles } = ruleIndex(p, intent)
  const out: RuleConflict[] = []
  const split = (rs: Rule[], at: RuleConflict['at'], kind: RuleConflict['kind']) => {
    const keys = new Map<string, Rule[]>()
    for (const r of rs) {
      if (r.category === 'negative') continue
      const k = r.category + '\n' + r.key
      if (!keys.has(k)) keys.set(k, [])
      keys.get(k)!.push(r)
    }
    for (const list of keys.values()) {
      const values = [...new Set(list.map((r) => r.value))].sort()
      if (values.length < 2 || list.filter((r) => r.overrides).length === 1) continue
      out.push({
        kind,
        category: list[0].category,
        key: list[0].key,
        at,
        rules: list.map((r) => r.id).sort(),
        values,
      })
    }
  }
  for (const [sk, rs] of by) {
    const i = sk.indexOf(':')
    split(rs, { level: sk.slice(0, i) as RuleLevel, target: sk.slice(i + 1) }, 'scope')
  }
  const member = new Map<string, string[]>()
  for (const g of intent.groups)
    for (const s of g.screens) if (roles.screen(s)) (member.get(s) || member.set(s, []).get(s)!).push(g.id)
  for (const [screen, gs] of member) {
    if (gs.length < 2) continue
    const rs: Rule[] = []
    for (const g of gs) for (const r of by.get(scopeKey('group', g)) || []) rs.push(r)
    // Only disagreements between different groups; same-group ones are reported above.
    const keys = new Map<string, Rule[]>()
    for (const r of rs) {
      if (r.category === 'negative') continue
      const k = r.category + '\n' + r.key
      if (!keys.has(k)) keys.set(k, [])
      keys.get(k)!.push(r)
    }
    for (const list of keys.values()) {
      if (new Set(list.map((r) => r.scope.target)).size < 2) continue
      const values = [...new Set(list.map((r) => r.value))].sort()
      if (values.length < 2 || list.filter((r) => r.overrides).length === 1) continue
      out.push({
        kind: 'groups',
        category: list[0].category,
        key: list[0].key,
        at: { level: 'screen', target: screen },
        rules: list.map((r) => r.id).sort(),
        values,
      })
    }
  }
  const k = (c: RuleConflict) => [c.kind, c.at.level, c.at.target, c.category, c.key].join('\n')
  return out.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0))
}

/** Add a rule. Allocates the next RUL code. Approved by default. */
export function addRule(
  intent: Intent,
  fields: Partial<Rule> & Pick<Rule, 'category'>,
  now = Date.now(),
): [Rule, Intent] {
  if (Object.keys(intent.rules).length >= limits.list) throw capacity('RUL')
  const [code, next] = allocate(intent, 'RUL')
  const r = cleanRule({ ...fields, id: fields.id || uid(), code, version: 1, created: now, updated: now })
  if (intent.rules[r.id]) throw new Error('A rule with that ID exists.')
  return [r, withinBudget({ ...next, rules: { ...intent.rules, [r.id]: r } })]
}
/** Change a rule. Code, ID and creation time are immutable. Changing an
 * approved rule's value bumps its version and keeps the prior value. */
export function setRule(intent: Intent, id: string, changes: Partial<Rule>, now = Date.now()): Intent {
  const old = intent.rules[id]
  if (!old) return intent
  const { code, id: _, created, version, history, ...rest } = changes
  const r = cleanRule({ ...old, ...rest, id: old.id, code: old.code })
  r.updated = old.updated
  if (equal(r, old)) return intent
  // A new value or category must leave a usable value; a corrected value clears
  // an import warning whatever the status.
  if ((rest.value != null || rest.category != null) && r.value && !ruleValueOk(r.category, r.value))
    throw new Error('That value does not fit a ' + r.category + ' rule.')
  if (rest.value != null && ruleValueOk(r.category, r.value)) delete r.valueRemoved
  if (old.status === 'approved' && r.value !== old.value) {
    r.version = old.version + 1
    r.history = [
      ...(old.history || []),
      { version: old.version, value: old.value, updated: old.updated },
    ].slice(-limits.history)
  }
  r.updated = now
  return withinBudget({ ...intent, rules: { ...intent.rules, [id]: r } })
}
export function removeRule(intent: Intent, id: string): Intent {
  if (!intent.rules[id]) return intent
  const { [id]: _, ...rules } = intent.rules
  return { ...intent, rules }
}
/** Move a rule to another scope, such as promoting a local decision to the project. */
export const promoteRule = (intent: Intent, id: string, level: RuleLevel, target = '', now = Date.now()) =>
  setRule(intent, id, { scope: { level, target: level === 'project' ? '' : target } }, now)

export function addGroup(intent: Intent, name: string, screens: string[] = []): [Group, Intent] {
  if (intent.groups.length >= limits.list) throw capacity('SCR')
  const g = cleanGroup({ id: uid(), name, screens })
  return [g, withinBudget({ ...intent, groups: [...intent.groups, g] })]
}
export function setGroup(
  intent: Intent,
  id: string,
  changes: Partial<Pick<Group, 'name' | 'screens'>>,
): Intent {
  const i = intent.groups.findIndex((g) => g.id === id)
  if (i < 0) return intent
  const g = cleanGroup({ ...intent.groups[i], ...changes, id })
  if (equal(g, intent.groups[i])) return intent
  const groups = intent.groups.slice()
  groups[i] = g
  return withinBudget({ ...intent, groups })
}
/** Remove a group. Its group-level rules stay stored and become dormant. */
export function removeGroup(intent: Intent, id: string): Intent {
  const groups = intent.groups.filter((g) => g.id !== id)
  return groups.length === intent.groups.length ? intent : { ...intent, groups }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** True when pre-v4 rules and groups (already migrated) keep every field. */
function reservedUpgrade(m: Raw): boolean {
  if (m.rules != null) {
    if (!plain(m.rules)) return false
    for (const [k, r] of Object.entries(m.rules)) {
      if (!plain(r)) return false
      const c = cleanRule(r, k) as unknown as Raw
      for (const [f, v] of Object.entries(r)) {
        // A missing or malformed code is reissued, as in v4; only its form was ever wrong.
        if (f === 'code') {
          if (v != null && typeof v !== 'string') return false
          continue
        }
        if (!Object.hasOwn(c, f) || !sameJson(c[f], v)) return false
      }
    }
  }
  if (m.redactions != null) {
    if (!Array.isArray(m.redactions)) return false
    for (const r of m.redactions) {
      if (!plain(r)) return false
      const c = cleanRedaction(r) as unknown as Raw
      for (const [f, v] of Object.entries(r)) {
        if (f === 'code') continue // reissued when missing or malformed
        if (!Object.hasOwn(c, f) || !sameJson(c[f], v)) return false
      }
    }
  }
  // M7: a reserved revision upgrades only when it already has the M7 shape.
  if (m.revisions != null) {
    if (!Array.isArray(m.revisions)) return false
    for (const r of m.revisions) {
      if (!plain(r) || !revisionOk(r)) return false
      const c = cleanRevision(r) as unknown as Raw
      for (const [f, v] of Object.entries(r)) {
        if (f === 'code') continue // reissued when missing or malformed
        if (!Object.hasOwn(c, f) || !sameJson(c[f], v)) return false
      }
    }
  }
  if (m.groups != null) {
    if (!Array.isArray(m.groups)) return false
    for (const g of m.groups) {
      if (!plain(g)) return false
      const c = cleanGroup(g) as unknown as Raw
      for (const [f, v] of Object.entries(g)) if (!Object.hasOwn(c, f) || !sameJson(c[f], v)) return false
    }
  }
  return true
}

/** The project-level decision per category and key, as export should emit it:
 * live approved rules only, with the same tie and override policy as
 * resolution. With `proposed`, a proposed rule only fills a key that has no
 * approved rule. Unsettled same-level conflicts are returned as warnings. */
export function projectRules(intent: Intent, opts: { proposed?: boolean } = {}) {
  const byKey = new Map<string, Rule[]>()
  for (const r of Object.values(intent.rules)) {
    if (r.scope.level !== 'project' || r.category === 'negative' || !r.key) continue
    if (r.valueRemoved || !ruleValueOk(r.category, r.value)) continue
    if (r.status !== 'approved' && !(opts.proposed && r.status === 'proposed')) continue
    const k = r.category + '\n' + r.key
    if (!byKey.has(k)) byKey.set(k, [])
    byKey.get(k)!.push(r)
  }
  const rules: Rule[] = [],
    conflicts: { category: RuleCategory; key: string; chosen: string; values: string[]; rules: string[] }[] =
      []
  for (const list of byKey.values()) {
    const approved = list.filter((r) => r.status === 'approved')
    const pool = approved.length ? approved : list
    const forced = pool.filter((r) => r.overrides)
    const pick =
      forced.length === 1
        ? forced[0]
        : [...pool].sort((a, b) => codeNumber(a.code, 'RUL') - codeNumber(b.code, 'RUL'))[0]
    rules.push(pick)
    const values = [...new Set(pool.map((r) => r.value))]
    if (values.length > 1 && forced.length !== 1)
      conflicts.push({
        category: pick.category,
        key: pick.key,
        chosen: pick.code,
        values: values.sort(),
        rules: pool.map((r) => r.code).sort(),
      })
  }
  const cat = (c: RuleCategory) => ruleCategories.indexOf(c)
  const order = (a: { category: RuleCategory; key: string }, b: { category: RuleCategory; key: string }) =>
    cat(a.category) - cat(b.category) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  return { rules: rules.sort(order), conflicts: conflicts.sort(order) }
}

/** Apply imported tokens as project rules in one pass: existing project rules
 * with the same category and key are updated (versioned), the rest are added
 * with consecutive codes, and the budget is checked once at the end. */
export function applyTokens(
  intent: Intent,
  tokens: { category: RuleCategory; key: string; value: string; tokenType?: string; alias?: string }[],
  now = Date.now(),
): { intent: Intent; added: number; updated: number } {
  const rules = { ...intent.rules }
  const byKey = new Map<string, string>()
  for (const r of Object.values(intent.rules))
    if (r.scope.level === 'project' && r.category !== 'negative') byKey.set(r.category + '\n' + r.key, r.id)
  let seq = intent.seq.RUL,
    added = 0,
    updated = 0,
    count = Object.keys(rules).length
  for (const t of tokens) {
    const id = byKey.get(t.category + '\n' + t.key)
    if (id) {
      const old = rules[id]
      const r = cleanRule({ ...old, value: t.value, tokenType: t.tokenType ?? old.tokenType, alias: t.alias })
      if (!t.alias) delete r.alias
      r.updated = old.updated
      if (sameJson(r, old)) continue
      if (old.status === 'approved' && r.value !== old.value) {
        r.version = old.version + 1
        r.history = [
          ...(old.history || []),
          { version: old.version, value: old.value, updated: old.updated },
        ].slice(-limits.history)
      }
      if (ruleValueOk(r.category, r.value)) delete r.valueRemoved
      r.updated = now
      rules[id] = r
      updated++
      continue
    }
    if (seq + 1 > limits.seq || count >= limits.list) throw capacity('RUL')
    count++
    const r = cleanRule({ ...t, id: uid(), code: pad('RUL', ++seq), version: 1, created: now, updated: now })
    rules[r.id] = r
    byKey.set(t.category + '\n' + t.key, r.id)
    added++
  }
  const next = withinBudget({ ...intent, seq: { ...intent.seq, RUL: seq }, rules })
  return { intent: next, added, updated }
}

// M9: components, states, motion and instances. Pure helpers; every edit goes through applyIntent.
const PROP_KEYS = 40
const PROP_ITEMS = 24
const PROP_TEXT = 500
const MOTION_MAX = 40
const INSTANCE_MAX = 200
const propValue = (v: unknown): v is string | number | boolean =>
  (typeof v === 'string' && v.length <= PROP_TEXT) || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean'
/** Plain-data props: bounded keys, strings, finite numbers, booleans and short lists. Anything else is dropped. */
export function cleanProps(v: unknown): Props {
  const out: Props = {}
  if (!plain(v)) return out
  for (const [k, x] of Object.entries(v).slice(0, PROP_KEYS * 4)) {
    if (Object.keys(out).length >= PROP_KEYS) break
    if (!validKey(k)) continue
    if (propValue(x)) out[k] = x
    else if (Array.isArray(x)) out[k] = x.filter(propValue).slice(0, PROP_ITEMS)
  }
  return out
}
/** True when `v` is data cleanProps would keep whole (nothing dropped). */
export const propsOk = (v: unknown) => plain(v) && sameJson(cleanProps(v), v)
const stateHolds = (r: Raw) => (typeof r.instruction === 'string' && !!r.instruction.trim()) || Object.keys(cleanProps(r.props)).length > 0
const propEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** The one stable ID of a state, used by links and rules: `<componentId>.<state>`. */
export const stateId = (component: string, state: ComponentState) => component + '.' + state
export function parseStateId(id: string): { component: string; state: ComponentState } | null {
  const i = id.lastIndexOf('.')
  const state = id.slice(i + 1)
  return i > 0 && has(componentStates, state) ? { component: id.slice(0, i), state } : null
}
const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '')

function cleanMotion(o: Raw): MotionSpec {
  const m: MotionSpec = {
    trigger: has(motionTriggers, o.trigger) ? o.trigger : 'click',
    from: has(componentStates, o.from) ? o.from : 'default',
    to: has(componentStates, o.to) ? o.to : 'default',
    animation: oneLine(o.animation, limits.text) || 'fade',
    durationMs:
      typeof o.durationMs === 'number' && Number.isFinite(o.durationMs) ? Math.round(clamp(o.durationMs, 0, 10000) as number) : 200,
    easing: has(easingCurves, o.easing) ? o.easing : 'ease',
    interruption: has(interruptionBehaviors, o.interruption) ? o.interruption : 'jump',
    reducedMotion: o.reducedMotion !== false,
  }
  const key = oneLine(o.keyboard, 40)
  if (key) m.keyboard = key
  if (validKey(o.navigatesTo)) m.navigatesTo = o.navigatesTo
  return m
}
/** Canonical component fields in a fixed key order. `code` is left to the caller. */
export function cleanComponent(o: Raw, id: string): Component {
  const instRaw = (Array.isArray(o.instances) ? o.instances.filter(plain) : []).slice(0, INSTANCE_MAX) as Raw[]
  const instIds = assignIds(
    instRaw.map((i) => i.id),
    'instance',
  )
  const instances = instRaw
    .map((i, n) => ({ id: instIds[n], screen: validKey(i.screen) ? i.screen : '', region: clampRegion(i.region) }))
    .filter((i) => i.screen)
  const live = new Set(instances.map((i) => i.id))
  const instanceOverrides: Record<string, Props> = {}
  if (plain(o.instanceOverrides))
    for (const [k, v] of Object.entries(o.instanceOverrides).slice(0, INSTANCE_MAX)) {
      const p = cleanProps(v)
      if (live.has(k) && Object.keys(p).length) instanceOverrides[k] = p
    }
  const states: Partial<Record<ComponentState, StateSpec>> = {}
  if (plain(o.states))
    for (const s of componentStates) {
      const raw = o.states[s]
      if (!plain(raw)) continue
      const spec: StateSpec = {}
      const instruction = text(raw.instruction, limits.notes)?.trim()
      if (instruction) spec.instruction = instruction
      const props = cleanProps(raw.props)
      if (Object.keys(props).length) spec.props = props
      if (Object.keys(spec).length) states[s] = spec
    }
  const source = oneLine(o.source, limits.source)
  return {
    id,
    code: typeof o.code === 'string' ? o.code : '',
    source,
    category: has(componentCategories, o.category) ? o.category : 'display',
    name: oneLine(o.name, limits.text) || source || 'Component',
    props: cleanProps(o.props),
    overrides: cleanProps(o.overrides),
    states,
    motion: (Array.isArray(o.motion) ? o.motion.filter(plain) : []).slice(0, MOTION_MAX).map((m) => cleanMotion(m as Raw)),
    instances,
    instanceOverrides,
    created: finiteTime(o.created),
    updated: finiteTime(o.updated),
  }
}
/** Shape check for validIntent: a malformed component is repaired, only absurd sizes are refused. */
export function componentOk(o: Raw) {
  return (
    (o.id == null || validKey(o.id)) &&
    (o.states == null || plain(o.states)) &&
    (o.motion == null || (Array.isArray(o.motion) && o.motion.length <= MOTION_MAX * 4)) &&
    (o.instances == null || (Array.isArray(o.instances) && o.instances.length <= INSTANCE_MAX * 4))
  )
}

/** Add a component. Allocates the next CMP code. */
export function addComponent(
  intent: Intent,
  fields: Partial<Component> & Pick<Component, 'source' | 'category' | 'name'>,
  now = Date.now(),
): [Component, Intent] {
  if (intent.components.length >= limits.list) throw capacity('CMP')
  const [code, next] = allocate(intent, 'CMP')
  const props = cleanProps(fields.props)
  const raw = { ...fields, props, overrides: fields.overrides || {}, created: now, updated: now }
  const c = { ...cleanComponent(raw, fields.id && validKey(fields.id) ? fields.id : uid()), code }
  return [c, withinBudget({ ...next, components: [...next.components, c] })]
}
const getComponent = (intent: Intent, id: string) => intent.components.find((c) => c.id === id)
/** Replace one component through a function. Unchanged output returns `intent`. */
function editComponent(intent: Intent, id: string, fn: (c: Component) => Component, now = Date.now()): Intent {
  const i = intent.components.findIndex((c) => c.id === id)
  if (i < 0) return intent
  const old = intent.components[i]
  const next = cleanComponent({ ...fn(old) }, old.id)
  next.code = old.code
  next.created = old.created
  next.updated = old.updated
  if (equal(next, old)) return intent
  next.updated = now
  const components = intent.components.slice()
  components[i] = next
  return withinBudget({ ...intent, components })
}
/** Change a component's name or source. Code, ID and creation time are fixed. */
export function setComponent(intent: Intent, id: string, changes: Partial<Pick<Component, 'name' | 'source' | 'category'>>, now = Date.now()) {
  return editComponent(intent, id, (c) => ({ ...c, ...changes }), now)
}
/** Remove a component with its instances, and every link to it or its states. Its code stays retired. */
export function removeComponent(intent: Intent, id: string): Intent {
  const components = intent.components.filter((c) => c.id !== id)
  if (components.length === intent.components.length) return intent
  const gone = (l: Link) =>
    (l.target.kind === 'component' && l.target.id === id) || (l.target.kind === 'state' && parseStateId(l.target.id)?.component === id)
  return { ...intent, components, links: intent.links.filter((l) => !gone(l)) }
}
/** Set one prop of a component (instance: of that instance only). Setting it back to the original removes the override. */
export function setComponentProp(intent: Intent, id: string, key: string, value: PropValue, instance?: string, now = Date.now()) {
  if (!validKey(key) || !cleanProps({ [key]: value }).hasOwnProperty(key)) return intent
  return editComponent(
    intent,
    id,
    (c) => {
      if (instance) {
        if (!c.instances.some((i) => i.id === instance)) return c
        const mine = { ...(c.instanceOverrides[instance] || {}), [key]: value }
        return { ...c, instanceOverrides: { ...c.instanceOverrides, [instance]: mine } }
      }
      const overrides = { ...c.overrides, [key]: value }
      if (propEqual(c.props[key], value)) delete overrides[key]
      return { ...c, overrides }
    },
    now,
  )
}
/** Drop a modified prop, back to the original (instance: back to following the component). */
export function resetComponentProp(intent: Intent, id: string, key: string, instance?: string, now = Date.now()) {
  return editComponent(
    intent,
    id,
    (c) => {
      if (instance) {
        const mine = { ...(c.instanceOverrides[instance] || {}) }
        delete mine[key]
        return { ...c, instanceOverrides: { ...c.instanceOverrides, [instance]: mine } }
      }
      const overrides = { ...c.overrides }
      delete overrides[key]
      return { ...c, overrides }
    },
    now,
  )
}
/** Instruction text or prop diff for one state. Empty text and empty props clear the state. */
export function setStateSpec(intent: Intent, id: string, state: ComponentState, changes: StateSpec, now = Date.now()) {
  if (!has(componentStates, state)) return intent
  return editComponent(
    intent,
    id,
    (c) => ({ ...c, states: { ...c.states, [state]: { ...c.states[state], ...changes } } }),
    now,
  )
}
/** Add a transition. Returns the new index with the intent. */
export function addMotion(intent: Intent, id: string, fields: Partial<MotionSpec> = {}, now = Date.now()): [number, Intent] {
  const c = getComponent(intent, id)
  if (!c || c.motion.length >= MOTION_MAX) return [-1, intent]
  const next = editComponent(intent, id, (x) => ({ ...x, motion: [...x.motion, cleanMotion({ ...fields })] }), now)
  return [c.motion.length, next]
}
export function setMotion(intent: Intent, id: string, index: number, changes: Partial<MotionSpec>, now = Date.now()) {
  return editComponent(
    intent,
    id,
    (c) => {
      if (!c.motion[index]) return c
      const motion = c.motion.slice()
      const merged: Raw = { ...c.motion[index], ...changes }
      for (const k of ['keyboard', 'navigatesTo']) if (merged[k] === '' || merged[k] == null) delete merged[k]
      motion[index] = cleanMotion(merged)
      return { ...c, motion }
    },
    now,
  )
}
export function removeMotion(intent: Intent, id: string, index: number, now = Date.now()) {
  return editComponent(intent, id, (c) => ({ ...c, motion: c.motion.filter((_, i) => i !== index) }), now)
}
/** Place a component on a screen. The screen must be live. */
export function addInstance(
  intent: Intent,
  id: string,
  at: { screen: string; region?: NRect; id?: string },
  now = Date.now(),
): [ComponentInstance | null, Intent] {
  const c = getComponent(intent, id)
  const sc = intent.screens[at.screen]
  if (!c || !sc || sc.deleted) throw new Error('That screen no longer exists.')
  if (c.instances.length >= INSTANCE_MAX) throw new Error('This component is used as often as it can be.')
  const inst: ComponentInstance = {
    id: at.id && validKey(at.id) && !c.instances.some((i) => i.id === at.id) ? at.id : uid(),
    screen: at.screen,
    region: clampRegion(at.region || [0.1, 0.1, 0.4, 0.2]),
  }
  return [inst, editComponent(intent, id, (x) => ({ ...x, instances: [...x.instances, inst] }), now)]
}
export function setInstanceRegion(intent: Intent, id: string, instance: string, region: NRect, now = Date.now()) {
  return editComponent(
    intent,
    id,
    (c) => ({ ...c, instances: c.instances.map((i) => (i.id === instance ? { ...i, region: clampRegion(region) } : i)) }),
    now,
  )
}
export function removeInstance(intent: Intent, id: string, instance: string, now = Date.now()) {
  return editComponent(intent, id, (c) => ({ ...c, instances: c.instances.filter((i) => i.id !== instance) }), now)
}
/** The props in effect, least to most specific: original, the component's changes,
 * the state's, then (for an instance) its own. An instance keeps following the
 * component for every prop it has not set itself. */
export function resolveProps(c: Component, at: { instance?: string; state?: ComponentState } = {}): Props {
  return {
    ...c.props,
    ...c.overrides,
    ...(at.state ? c.states[at.state]?.props : undefined),
    ...(at.instance ? c.instanceOverrides[at.instance] : undefined),
  }
}
/** Original versus modified, only for props that differ: what the export carries. */
export function propDelta(c: Component): { key: string; from: PropValue | undefined; to: PropValue }[] {
  return Object.keys(c.overrides)
    .sort()
    .filter((k) => !propEqual(c.props[k], c.overrides[k]))
    .map((k) => ({ key: k, from: c.props[k], to: c.overrides[k] }))
}
/** Instances whose own changes shadow a prop of the component: the `overrides` edge. */
export const instanceShadows = (c: Component, instance: string) => Object.keys(c.instanceOverrides[instance] || {}).sort()
