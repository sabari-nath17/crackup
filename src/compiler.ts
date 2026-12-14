// The design intent compiler (Milestone 5). A pure, deterministic pipeline from
// a project to an agent handover: ingest → resolve → validate → scope-filter →
// generate → result. No DOM, network or LLM. The same input always gives
// byte-identical output: every list is ordered by human code, keys are written
// in a fixed order, and a timestamp appears only when `now` is passed.
// Erasable TypeScript only, so Node, Vite and the compile worker share it.
import {
  edges,
  effectiveLinks,
  effectiveRules,
  effectiveScopes,
  emptyIntent,
  ensureScreens,
  canonicalIntent,
  normalizeIntent,
  opaqueReason,
  regionIn,
  ruleConflicts,
  ruleIndex,
  screenInfo,
  screenRole,
  traits,
  variantsOf,
  type Annotation,
  type Intent,
  type Item,
  type Link,
  type ProjectLike,
  type Reference,
  type Resolved,
  type Rule,
} from './intent.ts'
import { describeLink, linkConflicts } from './references.ts'
import { isRaster } from './safeData.js'

export const modes = ['quick', 'screen', 'component', 'project', 'responsive', 'motion', 'revision', 'rules'] as const
export type Mode = (typeof modes)[number]
export const modeNames: Record<Mode, string> = {
  quick: 'Quick feedback',
  screen: 'Screen specification',
  component: 'Component specification',
  project: 'Project specification',
  responsive: 'Responsive specification',
  motion: 'Motion specification',
  revision: 'Revision request',
  rules: 'Persistent rules',
}
/** Modes whose inputs arrive in later milestones. They compile to one clear error. */
export const reservedModes: Partial<Record<Mode, string>> = {
  component: 'Component specifications need the component library, which arrives in Milestone 9.',
  motion: 'Motion specifications need the motion storyboard, which arrives in Milestone 9.',
}
export const schemaName = 'crackup.intent/1'
/** Largest generated file. Past it the file is replaced by a notice and an error is raised. */
export const maxFileBytes = 8_000_000

export interface CompileOptions {
  mode: Mode
  /** Annotation IDs for quick feedback. `annotations` is accepted as a synonym. */
  selection?: string[]
  annotations?: string[]
  /** Frame IDs for screen and responsive modes, or to narrow revision mode. */
  screens?: string[]
  /** Epoch milliseconds. Only then does the output carry a timestamp. */
  now?: number
  /** Keys of warnings the user has acknowledged. */
  acknowledged?: string[]
  maxFileBytes?: number
}
export type Severity = 'error' | 'warning'
export interface Issue {
  /** Stable issue code, such as E-MISSING-TARGET. */
  code: string
  severity: Severity
  /** Human codes of the objects involved (SCR, ANN, REF, RUL), sorted. */
  refs: string[]
  /** User-facing text. It names objects by code only, never by internal ID. */
  message: string
  /** Stable key for acknowledgement: the issue code and its refs. */
  key: string
  acknowledged?: boolean
  /** Where the editor can take the user. Internal, never written to the files. */
  target?: { kind: 'screen' | 'annotation' | 'reference' | 'rule'; id: string }
}
export interface CompileResult {
  mode: Mode
  /** True when there are no errors and every warning is acknowledged. */
  ready: boolean
  errors: Issue[]
  warnings: Issue[]
  intent: Spec
  files: { 'intent.json': string; 'instructions.md': string; 'acceptance-criteria.md': string }
}
export interface Spec {
  schema: string
  mode: Mode
  task: string
  generated?: string
  project: { name: string }
  targets: SpecScreen[]
  changes: SpecChange[]
  references: SpecReference[]
  designRules: { rules: SpecRule[]; avoid: SpecAvoid[] }
  responsive: { base: string; screens: { screenId: string; breakpoint: string; viewport: string; platform: string }[] }[]
  preserve: SpecPreserve[]
  acceptanceCriteria: { id: string; source: string; kind: string; text: string }[]
  issues: { code: string; severity: Severity; refs: string[]; message: string; acknowledged: boolean }[]
}
interface SpecScreen {
  screenId: string
  name: string
  route: string
  platform: string
  viewport: string
  device: string
  theme: string
  breakpoint: string
  variantOf: string | null
  notes: string
  size: { width: number; height: number }
  outdatedScreenshot: boolean
}
interface Region {
  normalized: [number, number, number, number]
  pixels: { x: number; y: number; width: number; height: number }
}
interface SpecChange {
  code: string
  screenId: string
  action: string
  instruction: string
  strictness: 'strict' | 'flexible'
  priority: string
  status: string
  region: Region
  affects: string[]
  references: string[]
  interaction: { navigatesTo: string[] } | null
  protectedBy: string[]
}
interface SpecReference {
  code: string
  kind: string
  title: string
  source: string | null
  cropped: boolean
  links: { target: string; adopt: string[]; preserveOthers: boolean; scope: string; via: string | null; sentence: string }[]
}
interface SpecRule {
  code: string
  category: string
  key: string
  value: string
  level: string
  target: string
  appliesTo: string[]
}
interface SpecAvoid {
  code: string
  value: string
  level: string
  target: string
}
interface SpecPreserve {
  code: string
  screenId: string
  scopes: string[]
  protectedProperties: string[]
  region: Region
  instruction: string
}

// Codes order by kind, then number: SCR-002 before SCR-010.
const codeOrder = (a: string, b: string) => {
  const [ka, na] = split(a),
    [kb, nb] = split(b)
  return ka < kb ? -1 : ka > kb ? 1 : na - nb || (a < b ? -1 : a > b ? 1 : 0)
}
const split = (c: string): [string, number] => {
  const m = /^([A-Z]+)-(\d+)$/.exec(c)
  return m ? [m[1], +m[2]] : [c, 0]
}
const byCode = <T extends { code: string }>(a: T, b: T) => codeOrder(a.code, b.code)
const uniqSorted = (xs: Iterable<string>) => [...new Set(xs)].filter(Boolean).sort(codeOrder)
const round = (n: number) => Math.round(n * 100) / 100
const textOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Free-form intent written into Markdown, escaped at output (the sink
 * contract): no raw HTML, no link or image syntax, no heading, list, table or
 * emphasis injection, and one line, whatever the user typed. */
export function md(s: unknown): string {
  return String(s ?? '')
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]#!|~])/g, '\\$1')
    .replace(/ {2,}/g, ' ')
    .trim()
}
/** `md` for text that starts a line: also no list, numbered-list or heading start. */
export function mdLine(s: unknown): string {
  return md(s).replace(/^([-+=])/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2')
}

/** Stage 1: ingest. The readable intent of a project, without changing it. */
function ingest(p: ProjectLike): { intent: Intent; opaque: string } {
  const opaque = p.intent == null ? '' : opaqueReason(p.intent, p.items)
  if (opaque) {
    try {
      return { intent: normalizeIntent(p.intent), opaque }
    } catch {
      return { intent: emptyIntent(), opaque }
    }
  }
  // Never trusted for its shape alone: canonicalized unless this build verified it.
  const intent = canonicalIntent(p)
  try {
    return { intent: ensureScreens({ ...p, intent }), opaque }
  } catch {
    return { intent, opaque }
  }
}

/** Compile a project in one mode. Pure: the project is never modified. */
export function compile(project: ProjectLike, options: CompileOptions): CompileResult {
  const mode: Mode = (modes as readonly string[]).includes(options?.mode) ? options.mode : 'project'
  const issues: Issue[] = []
  const issue = (
    code: string,
    severity: Severity,
    refs: string[],
    message: string,
    target?: Issue['target'],
  ) => {
    const r = uniqSorted(refs)
    issues.push({ code, severity, refs: r, message, key: code + ':' + r.join(','), ...(target ? { target } : {}) })
  }

  // Stage 1: ingest.
  const p = project
  const { intent, opaque } = ingest(p)
  if (opaque)
    issue(
      'W-READ-ONLY-INTENT',
      'warning',
      [],
      opaque === 'newer'
        ? 'This sketch was saved by a newer version of Crackup. Only what this version can read is compiled.'
        : 'Some design intent in this sketch is kept read-only, so only what can be read safely is compiled.',
    )
  const items = p.items || []
  const frames = new Map<string, Item>()
  for (const o of items) if (o.type === 'frame') frames.set(String(o.id), o)
  const itemById = new Map(items.map((o) => [String(o.id), o]))
  const roles = screenRole(p, intent)
  const isScreen = (id: string) => roles.screen(id)
  const code = (id: string) => intent.screens[id]?.code || ''
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  const refs = new Map(intent.references.map((r) => [r.id, r]))

  // Stage 2 (part): the scope this mode asks for.
  const scopeScreens = new Set<string>()
  const scopeNotes = new Set<string>()
  const reserved = reservedModes[mode]
  if (reserved) issue('E-MODE-UNAVAILABLE', 'error', [], reserved)
  const pickScreens = (ids: string[] | undefined) => (ids || []).map(String).filter(isScreen)
  const rootOf = (id: string) => {
    let at = id
    const seen = new Set([at])
    while (intent.screens[at]?.variantOf && isScreen(intent.screens[at].variantOf!) && !seen.has(intent.screens[at].variantOf!)) {
      at = intent.screens[at].variantOf!
      seen.add(at)
    }
    return at
  }
  if (!reserved) {
    if (mode === 'quick') {
      for (const id of options.selection || options.annotations || []) {
        const a = notes.get(String(id))
        if (!a) continue
        scopeNotes.add(a.id)
        if (isScreen(a.screen)) scopeScreens.add(a.screen)
      }
      if (!scopeNotes.size) issue('E-NO-SCOPE', 'error', [], 'Select one or more annotations for quick feedback.')
    } else if (mode === 'screen' || mode === 'responsive') {
      for (const id of pickScreens(options.screens)) {
        if (mode === 'screen') scopeScreens.add(id)
        else {
          const root = rootOf(id)
          scopeScreens.add(root)
          for (const v of variantsOf(p, intent, root)) scopeScreens.add(v)
        }
      }
      if (!scopeScreens.size) issue('E-NO-SCOPE', 'error', [], 'Choose a screen to compile.')
    } else if (mode === 'project' || mode === 'revision') {
      const only = pickScreens(options.screens)
      for (const id of frames.keys()) if (isScreen(id) && (!only.length || only.includes(id))) scopeScreens.add(id)
    }
    if (mode !== 'quick' && mode !== 'rules')
      for (const a of intent.annotations)
        if (scopeScreens.has(a.screen) || ((mode === 'project' || mode === 'revision') && !options.screens?.length && !isScreen(a.screen)))
          if (mode !== 'revision' || a.action === 'Preserve' || a.status === 'open' || a.status === 'reopened')
            scopeNotes.add(a.id)
  }
  if (mode === 'revision')
    issue(
      'W-REVISION-PREVIEW',
      'warning',
      [],
      'Revision requests come from Implementation Review, which arrives in Milestone 7. Until then this lists open and reopened annotations.',
    )

  // Stage 2: resolve targets, actions and protections.
  const inScope = [...scopeNotes].map((id) => notes.get(id)!).sort(byCode)
  // Protections always travel with edits: every Preserve annotation on a screen in scope.
  const protections = new Map<string, Annotation>()
  for (const a of inScope) if (a.action === 'Preserve') protections.set(a.id, a)
  for (const a of intent.annotations) if (a.action === 'Preserve' && scopeScreens.has(a.screen) && !a.orphaned) protections.set(a.id, a)
  const edits = inScope.filter((a) => a.action !== 'Preserve')
  const preserved = [...protections.values()].sort(byCode)
  const allNotes = new Set([...edits.map((a) => a.id), ...preserved.map((a) => a.id)])
  const region = (a: Annotation): Region => {
    const f = frames.get(a.screen)
    const [x, y, w, h] = a.region
    const W = f?.w || 0,
      H = f?.h || 0
    const n4 = (n: number) => Math.round(n * 10000) / 10000
    return {
      normalized: [n4(x), n4(y), n4(w), n4(h)],
      pixels: { x: round(x * W), y: round(y * H), width: round(w * W), height: round(h * H) },
    }
  }

  // Missing targets: an annotation whose screen is gone.
  for (const a of inScope)
    if (a.orphaned || !isScreen(a.screen))
      issue(
        'E-MISSING-TARGET',
        'error',
        [a.code],
        a.code + ' has no target: the screen it was placed on no longer exists. Move it to a screen or delete it.',
        { kind: 'annotation', id: a.id },
      )

  // References: the effective links that reach a target in scope.
  const reaches = (t: Link['target']) =>
    (t.kind === 'screen' && scopeScreens.has(t.id)) || (t.kind === 'annotation' && allNotes.has(t.id))
  const live = effectiveLinks(p, intent).filter((e) => reaches(e.target))
  // Raw links into the scope whose reference is missing or has lost its layer.
  for (const l of intent.links) {
    if (!reaches(l.target)) continue
    const r = refs.get(l.ref)
    const where = l.target.kind === 'screen' ? code(l.target.id) : notes.get(l.target.id)?.code || ''
    if (!r)
      issue('E-BROKEN-REFERENCE', 'error', [where], 'A reference linked to ' + where + ' no longer exists.', l.target.kind === 'screen' ? { kind: 'screen', id: l.target.id } : { kind: 'annotation', id: l.target.id })
    else if (r.orphaned)
      issue(
        'E-BROKEN-REFERENCE',
        'error',
        [r.code, where],
        r.code + ' is linked to ' + where + ' but its image or frame was deleted. Restore it or remove the link.',
        { kind: 'reference', id: r.id },
      )
  }
  // Missing component dependencies: links to components or states the sketch does not have.
  const components = new Set(intent.components.map((c) => String(c.id)))
  for (const l of intent.links) {
    if (l.target.kind !== 'component' && l.target.kind !== 'state') continue
    if (mode !== 'project') continue
    if (components.has(l.target.id)) continue
    const r = refs.get(l.ref)
    issue(
      'E-MISSING-DEPENDENCY',
      'error',
      [r?.code || ''],
      (r?.code || 'A reference') + ' is linked to a ' + l.target.kind + ' that is not in this sketch. Components arrive in Milestone 9.',
      r ? { kind: 'reference', id: r.id } : undefined,
    )
  }
  const usedRefs = new Map<string, Reference>()
  for (const e of live) {
    const r = refs.get(e.link.ref)
    if (r) usedRefs.set(r.id, r)
  }
  for (const r of usedRefs.values()) {
    const item = itemById.get(r.item)
    if (r.sourceRemoved && r.kind === 'website')
      issue(
        'E-BROKEN-REFERENCE',
        'error',
        [r.code],
        r.code + ' is a website reference whose address could not be used and was removed. Add its address again.',
        { kind: 'reference', id: r.id },
      )
    if (item && item.type === 'image' && !isRaster(item.src))
      issue('E-BROKEN-REFERENCE', 'error', [r.code], r.code + ' has no readable image. Replace its image.', { kind: 'reference', id: r.id })
  }
  // A slim project for sentences: frames and the referenced layers, so a link
  // reads exactly as on the canvas without scanning every layer per link.
  const slim: ProjectLike = {
    items: items.filter((o) => o.type === 'frame' || [...usedRefs.values()].some((r) => r.item === String(o.id))),
    intent,
  }
  const targetCode = (t: Link['target']) =>
    t.kind === 'screen' ? code(t.id) : t.kind === 'annotation' ? notes.get(t.id)?.code || '' : t.kind + ' ' + t.id
  const specRefs: SpecReference[] = [...usedRefs.values()].sort(byCode).map((r) => ({
    code: r.code,
    kind: r.kind,
    title: r.title || itemById.get(r.item)?.name || '',
    source: r.source || null,
    cropped: !!r.crop,
    links: live
      .filter((e) => e.link.ref === r.id)
      .map((e) => ({
        target: targetCode(e.target),
        adopt: traits.filter((t) => e.link.adopt.includes(t)),
        preserveOthers: e.link.adopt.length < traits.length,
        scope: e.link.scope,
        via: e.via ? code(e.via) : null,
        sentence: describeLink(slim, e.via ? { ...e.link, target: e.target, scope: 'target' } : e.link, intent),
      }))
      .sort((a, b) => codeOrder(a.target, b.target) || textOrder(a.sentence, b.sentence)),
  }))
  const refsFor = (t: Link['target']) =>
    uniqSorted(live.filter((e) => e.target.kind === t.kind && e.target.id === t.id).map((e) => refs.get(e.link.ref)?.code || ''))

  // Unlinked references sitting on the canvas, within the scope's screens.
  const linked = new Set(intent.links.map((l) => l.ref))
  const unlinked = intent.references.filter((r) => !r.orphaned && !linked.has(r.id))
  if (unlinked.length && mode !== 'rules' && !reserved) {
    const owned = new Map<string, string>()
    for (const r of unlinked) {
      const o = itemById.get(r.item)
      if (!o) continue
      const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 }
      for (const f of frames.values())
        if (String(f.id) !== r.item && isScreen(String(f.id))) {
          const [nx, ny] = regionIn({ x: c.x, y: c.y, w: 0, h: 0 }, f)
          if (nx > 0 && nx < 1 && ny > 0 && ny < 1) owned.set(r.id, String(f.id))
        }
    }
    for (const r of unlinked.sort(byCode)) {
      const on = owned.get(r.id)
      if (mode === 'project' ? true : on != null && scopeScreens.has(on))
        issue('W-UNLINKED-REFERENCE', 'warning', [r.code], r.code + ' is on the canvas but not linked to anything, so agents will not see it.', {
          kind: 'reference',
          id: r.id,
        })
    }
  }

  // Open questions.
  for (const a of edits)
    if (a.action === 'Question' && a.status !== 'approved')
      issue('W-OPEN-QUESTION', 'warning', [a.code], a.code + ' is an open question. Answer it before handing over.', { kind: 'annotation', id: a.id })

  // Edits overlapping a Protected Region, in the screen's normalized space,
  // which already accounts for rotation.
  const protectedBy = new Map<string, string[]>()
  for (const a of edits) {
    if (a.orphaned) continue
    for (const q of preserved)
      if (q.screen === a.screen && !q.orphaned && overlaps(a.region, q.region)) {
        if (!protectedBy.has(a.id)) protectedBy.set(a.id, [])
        protectedBy.get(a.id)!.push(q.code)
        issue(
          'W-PROTECTED-OVERLAP',
          'warning',
          [a.code, q.code],
          a.code + ' overlaps the protected region ' + q.code + '. Make sure the edit leaves what ' + q.code + ' protects unchanged.',
          { kind: 'annotation', id: a.id },
        )
      }
  }

  // Outdated screenshots: the M2 alignment warning, while not dismissed.
  for (const id of [...scopeScreens].sort((a, b) => codeOrder(code(a), code(b)))) {
    const al = intent.screens[id]?.alignment
    if (al && !al.dismissed)
      issue(
        'W-OUTDATED-SCREENSHOT',
        'warning',
        [code(id)],
        code(id) + ' has a replacement screenshot with a different shape (' + round(al.previous) + ' → ' + round(al.next) + '), so its annotations may be misplaced.',
        { kind: 'screen', id },
      )
  }

  // Interaction triggers: a Connect annotation needs a prototype link from its region.
  const connects = edits.filter((a) => a.action === 'Connect' && !a.orphaned)
  const navFrom = new Map<string, { to: string; items: string[] }[]>()
  if (connects.length)
    for (const e of edges(p, { type: 'navigates_to' })) {
      if (e.fromKind !== 'screen') continue
      if (!navFrom.has(e.from)) navFrom.set(e.from, [])
      navFrom.get(e.from)!.push({ to: e.to, items: ((e.data?.items as string[]) || []).map(String) })
    }
  const triggers = new Map<string, string[]>()
  for (const a of connects) {
    const f = frames.get(a.screen)
    const [x, y, w, h] = a.region
    const pin = !w && !h
    const to: string[] = []
    for (const n of navFrom.get(a.screen) || []) {
      const hit =
        pin ||
        n.items.some((id) => {
          if (id === a.screen) return true
          const o = itemById.get(id)
          if (!o || !f) return false
          const [nx, ny, nw, nh] = regionIn({ x: o.x, y: o.y, w: o.w, h: o.h }, f)
          return overlaps([nx, ny, nw, nh], [x, y, w, h])
        })
      if (hit) to.push(code(n.to))
    }
    triggers.set(a.id, uniqSorted(to))
    if (!to.length)
      issue(
        'W-UNDEFINED-TRIGGER',
        'warning',
        [a.code],
        a.code + ' asks for navigation, but nothing in its region links to another screen. Add a prototype link or describe the trigger.',
        { kind: 'annotation', id: a.id },
      )
  }

  // Design rules: effective rules for every target in scope (inherited plus
  // local overrides), or the whole of design memory in rules mode.
  const index = ruleIndex(p, intent)
  const rulesById = intent.rules
  const groupName = (id: string) => intent.groups.find((g) => g.id === id)?.name || ''
  const targetOf = (r: Rule) =>
    r.scope.level === 'project'
      ? ''
      : r.scope.level === 'group'
        ? 'group ' + groupName(r.scope.target)
        : r.scope.level === 'screen'
          ? code(r.scope.target)
          : r.scope.level === 'region'
            ? notes.get(r.scope.target)?.code || ''
            : r.scope.level + ' ' + r.scope.target
  const applied = new Map<string, Set<string>>()
  const apply = (rule: string, where: string) => {
    if (!applied.has(rule)) applied.set(rule, new Set())
    if (where) applied.get(rule)!.add(where)
  }
  if (mode === 'rules') {
    for (const r of Object.values(rulesById)) if (r.status === 'approved' && !r.valueRemoved) apply(r.id, '')
  } else if (!reserved) {
    const add = (res: Resolved[], where: string) => {
      for (const x of res) apply(x.rule, where)
    }
    for (const id of scopeScreens) add(effectiveRules(p, { kind: 'screen', id }, intent, index), code(id))
    // An annotation inherits its screen's rules, so only its own region tier is
    // added here, resolved exactly as effectiveRules resolves that tier: one
    // explicit override wins, otherwise the lowest code; negatives accumulate.
    for (const id of allNotes) {
      const a = notes.get(id)!
      if (a.orphaned || !isScreen(a.screen)) continue
      const local = index.by.get('region:' + id) || []
      const keys = new Map<string, Rule[]>()
      for (const r of local) {
        if (r.category === 'negative') {
          apply(r.id, a.code)
          continue
        }
        const k = r.category + '\n' + r.key
        if (!keys.has(k)) keys.set(k, [])
        keys.get(k)!.push(r)
      }
      for (const rs of keys.values()) {
        const forced = rs.filter((r) => r.overrides)
        const pick = forced.length === 1 ? forced[0] : [...rs].sort(byCode)[0]
        apply(pick.id, a.code)
      }
    }
  }
  const specRules: SpecRule[] = [],
    avoid: SpecAvoid[] = []
  for (const [id, where] of applied) {
    const r = rulesById[id]
    if (!r) continue
    if (r.category === 'negative') avoid.push({ code: r.code, value: r.value, level: r.scope.level, target: targetOf(r) })
    else
      specRules.push({
        code: r.code,
        category: r.category,
        key: r.key,
        value: r.value,
        level: r.scope.level,
        target: targetOf(r),
        appliesTo: uniqSorted(where),
      })
  }
  specRules.sort(byCode)
  avoid.sort(byCode)
  // Rules that are not in effect but sit on the scope: proposed, or with a removed value.
  const touches = (r: Rule) =>
    mode === 'rules' ||
    r.scope.level === 'project' ||
    (r.scope.level === 'group' && intent.groups.some((g) => g.id === r.scope.target && g.screens.some((s) => scopeScreens.has(s)))) ||
    (r.scope.level === 'screen' && scopeScreens.has(r.scope.target)) ||
    (r.scope.level === 'region' && allNotes.has(r.scope.target))
  if (!reserved)
    for (const r of Object.values(rulesById).sort(byCode)) {
      if (!touches(r)) continue
      if (r.status === 'proposed')
        issue('W-RULE-PROPOSED', 'warning', [r.code], r.code + ' is only proposed, so it is not applied. Approve it to include it.', { kind: 'rule', id: r.id })
      if (r.valueRemoved)
        issue('W-RULE-VALUE-REMOVED', 'warning', [r.code], r.code + ' lost an unsafe value on import and is not applied. Give it a new value.', {
          kind: 'rule',
          id: r.id,
        })
    }
  if (!reserved && (mode === 'rules' || scopeScreens.size || allNotes.size))
    for (const c of ruleConflicts(p, intent)) {
      const at = c.at
      const relevant =
        mode === 'rules' ||
        at.level === 'project' ||
        (c.kind === 'groups' && scopeScreens.has(at.target)) ||
        (at.level === 'group' && intent.groups.some((g) => g.id === at.target && g.screens.some((s) => scopeScreens.has(s)))) ||
        (at.level === 'screen' && scopeScreens.has(at.target)) ||
        (at.level === 'region' && allNotes.has(at.target))
      if (!relevant) continue
      const codes = c.rules.map((id) => rulesById[id]?.code || '').filter(Boolean)
      const where = c.kind === 'groups' ? code(at.target) : at.level === 'project' ? 'the project' : targetOf({ scope: at } as Rule)
      issue(
        'W-RULE-CONFLICT',
        'warning',
        codes,
        codes.join(' and ') + ' set ' + c.category + ' ' + c.key + ' to different values for ' + (where || 'the same scope') + '. Mark one as overriding.',
        c.rules[0] ? { kind: 'rule', id: c.rules[0] } : undefined,
      )
    }
  if (!reserved && mode !== 'rules' && live.length)
    for (const c of linkConflicts(p)) {
      if (!reaches(c.target)) continue
      const codes = c.refs.map((id) => refs.get(id)?.code || '').filter(Boolean)
      const where = targetCode(c.target)
      issue(
        'W-LINK-CONFLICT',
        'warning',
        [...codes, where],
        codes.join(' and ') + ' both set ' + c.trait + ' for ' + where + '. Keep one, or say which wins in a note.',
        c.target.kind === 'screen' ? { kind: 'screen', id: c.target.id } : { kind: 'annotation', id: c.target.id },
      )
    }

  // Stage 4: the scoped result, ordered by code.
  const screenList = [...scopeScreens].sort((a, b) => codeOrder(code(a), code(b)))
  const targetsOut: SpecScreen[] = screenList.map((id) => {
    const f = frames.get(id)!
    const info = screenInfo(intent, f)
    const al = intent.screens[id]?.alignment
    return {
      screenId: info.code,
      name: info.name,
      route: info.route,
      platform: info.platform,
      viewport: info.viewport,
      device: info.device,
      theme: info.theme,
      breakpoint: info.breakpoint,
      variantOf: info.variantOf && isScreen(info.variantOf) ? code(info.variantOf) : null,
      notes: info.notes,
      size: { width: round(f.w), height: round(f.h) },
      outdatedScreenshot: !!(al && !al.dismissed),
    }
  })
  const changes: SpecChange[] = edits.map((a) => ({
    code: a.code,
    screenId: code(a.screen),
    action: a.action,
    instruction: a.text,
    strictness: a.strict ? 'strict' : 'flexible',
    priority: a.priority,
    status: a.status,
    region: region(a),
    affects: [...a.affects].sort(textOrder),
    references: refsFor({ kind: 'annotation', id: a.id }),
    interaction: a.action === 'Connect' ? { navigatesTo: triggers.get(a.id) || [] } : null,
    protectedBy: uniqSorted(protectedBy.get(a.id) || []),
  }))
  const preserveOut: SpecPreserve[] = preserved.map((a) => ({
    code: a.code,
    screenId: code(a.screen),
    scopes: effectiveScopes(a),
    protectedProperties: [...a.protectedProperties].sort(textOrder),
    region: region(a),
    instruction: a.text,
  }))
  const responsive: Spec['responsive'] = []
  const roots = new Set(screenList.map(rootOf))
  for (const root of [...roots].sort((a, b) => codeOrder(code(a), code(b)))) {
    const members = [root, ...variantsOf(p, intent, root)].filter((id) => frames.has(id))
    if (members.length < 2) continue
    responsive.push({
      base: code(root),
      screens: members
        .sort((a, b) => codeOrder(code(a), code(b)))
        .map((id) => {
          const info = screenInfo(intent, frames.get(id)!)
          return { screenId: info.code, breakpoint: info.breakpoint, viewport: info.viewport, platform: info.platform }
        }),
    })
  }

  // Acceptance criteria, each carrying the code it came from.
  const criteria: { source: string; kind: string; text: string }[] = []
  for (const a of edits) {
    const where = code(a.screen) || 'its screen'
    const text = a.text || a.action
    if (a.action === 'Question') criteria.push({ source: a.code, kind: 'question', text: 'Resolve the open question ' + a.code + ' on ' + where + ': ' + text })
    else if (a.action === 'Explain') criteria.push({ source: a.code, kind: 'context', text: 'Stay consistent with the context in ' + a.code + ' on ' + where + ': ' + text })
    else
      criteria.push({
        source: a.code,
        kind: a.strict ? 'required' : 'suggested',
        text: (a.strict ? 'Must: ' : 'Should: ') + a.action + ' in ' + a.code + ' on ' + where + ': ' + text,
      })
  }
  for (const a of preserved) {
    const props = a.protectedProperties.length ? a.protectedProperties.join(', ') : 'any property'
    criteria.push({
      source: a.code,
      kind: 'preserve',
      text: 'Do not modify ' + props + ' in ' + a.code + ' on ' + (code(a.screen) || 'its screen') + ' (' + effectiveScopes(a).join(', ') + ').' + (a.text ? ' ' + a.text : ''),
    })
  }
  for (const r of specRefs)
    for (const l of r.links)
      criteria.push({
        source: r.code,
        kind: 'reference',
        text: l.adopt.length ? 'Adopt ' + l.adopt.join(', ') + ' from ' + r.code + ' for ' + l.target + ', and nothing else from it.' : 'Use ' + r.code + ' for ' + l.target + ' as context only.',
      })
  const scoped = (r: { code: string; level: string; target: string }) => r.code + (r.level === 'project' ? '' : ', ' + r.level + (r.target ? ' ' + r.target : ''))
  for (const r of specRules)
    criteria.push({ source: r.code, kind: 'rule', text: 'Use ' + r.category + ' ' + r.key + ' = ' + r.value + ' (' + scoped(r) + ').' })
  for (const r of avoid) criteria.push({ source: r.code, kind: 'avoid', text: 'Avoid: ' + r.value + ' (' + scoped(r) + ').' })
  for (const g of responsive)
    criteria.push({
      source: g.base,
      kind: 'responsive',
      text: 'Keep ' + g.base + ' consistent across ' + g.screens.map((x) => x.screenId + ' (' + x.breakpoint + ')').join(', ') + '.',
    })
  // Numbered in the order the criteria file lists them.
  const rank = (k: string) => criteriaKinds.findIndex(([x]) => x === k)
  const acceptance = criteria
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c.kind) - rank(b.c.kind) || a.i - b.i)
    .map(({ c }, i) => ({ id: 'AC-' + String(i + 1).padStart(3, '0'), ...c }))

  // Stage 3 result: issues, ordered, with acknowledgements.
  const ack = new Set(options.acknowledged || [])
  const sev = (s: Severity) => (s === 'error' ? 0 : 1)
  const seen = new Set<string>()
  const ordered = issues
    .filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true)))
    .sort((a, b) => sev(a.severity) - sev(b.severity) || textOrder(a.code, b.code) || textOrder(a.refs.join(','), b.refs.join(',')))
    .map((i) => (i.severity === 'warning' ? { ...i, acknowledged: ack.has(i.key) } : i))
  const errors = ordered.filter((i) => i.severity === 'error')
  const warnings = ordered.filter((i) => i.severity === 'warning')

  // Stage 5: generate.
  const name = String((project as { name?: unknown }).name ?? '')
  const task = taskOf(mode, name, screenList.map(code), edits.length)
  const spec: Spec = {
    schema: schemaName,
    mode,
    task,
    ...(options.now != null ? { generated: new Date(options.now).toISOString() } : {}),
    project: { name },
    targets: targetsOut,
    changes,
    references: specRefs,
    designRules: { rules: specRules, avoid },
    responsive,
    preserve: preserveOut,
    acceptanceCriteria: acceptance,
    issues: ordered.map((i) => ({ code: i.code, severity: i.severity, refs: i.refs, message: i.message, acknowledged: !!i.acknowledged })),
  }
  const limit = options.maxFileBytes ?? maxFileBytes
  const files = {
    'intent.json': JSON.stringify(spec, null, 2) + '\n',
    'instructions.md': instructions(spec),
    'acceptance-criteria.md': acceptanceMd(spec),
  }
  for (const k of Object.keys(files) as (keyof typeof files)[])
    if (files[k].length > limit) {
      errors.push({
        code: 'E-OUTPUT-TOO-LARGE',
        severity: 'error',
        refs: [],
        message: k + ' would be larger than ' + Math.round(limit / 1e6) + ' MB. Compile a screen or a selection instead.',
        key: 'E-OUTPUT-TOO-LARGE:' + k,
      })
      files[k] = k === 'intent.json' ? '{"schema":"' + schemaName + '","error":"E-OUTPUT-TOO-LARGE"}\n' : '# Output too large\n\nCompile a screen or a selection instead.\n'
    }

  // Stage 6: the handover-ready result.
  return {
    mode,
    ready: !errors.length && warnings.every((w) => w.acknowledged),
    errors,
    warnings,
    intent: spec,
    files,
  }
}

const taskOf = (mode: Mode, name: string, screens: string[], edits: number) => {
  const list = screens.join(', ')
  switch (mode) {
    case 'quick':
      return 'Apply ' + edits + ' annotation' + (edits === 1 ? '' : 's') + (list ? ' on ' + list : '')
    case 'screen':
      return 'Implement the design intent for ' + (list || 'the chosen screen')
    case 'responsive':
      return 'Implement responsive behaviour across ' + (list || 'the chosen screens')
    case 'revision':
      return 'Resolve the open and reopened items' + (list ? ' on ' + list : '')
    case 'rules':
      return 'Apply the persistent design rules' + (name ? ' of ' + name : '')
    case 'component':
    case 'motion':
      return modeNames[mode] + ' (not available yet)'
    default:
      return 'Implement the design direction' + (name ? ' for ' + name : '')
  }
}

/** Whether two normalized regions overlap. A pin (no size) overlaps a region
 * it lies in. Touching edges do not count as overlap. */
export function overlaps(a: number[], b: number[]) {
  const [ax, ay, aw, ah] = a,
    [bx, by, bw, bh] = b
  const e = 1e-9
  const inside = (px: number, py: number, x: number, y: number, w: number, h: number) =>
    px >= x - e && px <= x + w + e && py >= y - e && py <= y + h + e
  if (!aw && !ah) return inside(ax, ay, bx, by, bw, bh)
  if (!bw && !bh) return inside(bx, by, ax, ay, aw, ah)
  return Math.min(ax + aw, bx + bw) - Math.max(ax, bx) > e && Math.min(ay + ah, by + bh) - Math.max(ay, by) > e
}

const regionText = (r: Region) =>
  'x ' + r.pixels.x + ', y ' + r.pixels.y + ', ' + r.pixels.width + ' × ' + r.pixels.height + ' px' + (!r.pixels.width && !r.pixels.height ? ' (pin)' : '')

function instructions(s: Spec): string {
  const out: string[] = []
  out.push('# ' + md(s.task), '')
  out.push('Mode: ' + md(modeNames[s.mode]) + (s.generated ? ' · Generated ' + md(s.generated) : ''), '')
  if (s.issues.length) {
    out.push('## Issues', '')
    for (const i of s.issues)
      out.push('- **' + i.code + '** ' + (i.severity === 'warning' && i.acknowledged ? '(acknowledged) ' : '') + md(i.message))
    out.push('')
  }
  if (s.designRules.rules.length || s.designRules.avoid.length) {
    out.push('## Design rules', '')
    for (const r of s.designRules.rules)
      out.push('- ' + r.code + ' · ' + md(r.category) + ' ' + md(r.key) + ' = ' + md(r.value) + ' (' + md(r.level) + (r.target ? ' ' + md(r.target) : '') + ')' + (r.appliesTo.length ? ' · applies to ' + r.appliesTo.join(', ') : ''))
    for (const r of s.designRules.avoid) out.push('- ' + r.code + ' · Avoid: ' + md(r.value))
    out.push('')
  }
  const byScreen = new Map<string, { changes: SpecChange[]; preserve: SpecPreserve[] }>()
  for (const t of s.targets) byScreen.set(t.screenId, { changes: [], preserve: [] })
  const slot = (id: string) => {
    if (!byScreen.has(id)) byScreen.set(id, { changes: [], preserve: [] })
    return byScreen.get(id)!
  }
  for (const c of s.changes) slot(c.screenId).changes.push(c)
  for (const p of s.preserve) slot(p.screenId).preserve.push(p)
  const refSentences = new Map<string, string[]>()
  for (const r of s.references) for (const l of r.links) {
    if (!refSentences.has(l.target)) refSentences.set(l.target, [])
    refSentences.get(l.target)!.push(r.code + ': ' + md(l.sentence))
  }
  for (const [id, group] of [...byScreen].sort((a, b) => codeOrder(a[0], b[0]))) {
    const t = s.targets.find((x) => x.screenId === id)
    out.push('## ' + (id ? id : 'Without a screen') + (t?.name ? ' ' + md(t.name) : ''), '')
    if (t) {
      const facts = [
        t.route && 'Route ' + md(t.route),
        md(t.platform),
        md(t.breakpoint),
        md(t.viewport),
        t.device && md(t.device),
        md(t.theme) + ' theme',
        t.variantOf && 'Variant of ' + t.variantOf,
      ].filter(Boolean)
      out.push(facts.join(' · '), '')
      if (t.notes) out.push('Notes: ' + md(t.notes), '')
      if (t.outdatedScreenshot) out.push('The screenshot was replaced with a different shape, so check where its annotations sit.', '')
      for (const line of refSentences.get(id) || []) out.push('- Reference ' + line)
      if (refSentences.get(id)?.length) out.push('')
    }
    for (const c of group.changes) {
      out.push('### ' + c.code + ' · ' + c.action + ' · ' + c.strictness + (c.priority !== 'normal' ? ' · ' + c.priority + ' priority' : ''), '')
      out.push(c.instruction ? mdLine(c.instruction) : '(No instruction.)', '')
      out.push('- Region: ' + regionText(c.region))
      if (c.affects.length) out.push('- Affects: ' + c.affects.map(md).join(', '))
      for (const line of refSentences.get(c.code) || []) out.push('- Reference ' + line)
      if (c.interaction) out.push('- Navigates to: ' + (c.interaction.navigatesTo.join(', ') || 'not defined yet'))
      if (c.protectedBy.length) out.push('- Protected by: ' + c.protectedBy.join(', ') + '. Leave what they protect unchanged.')
      if (c.status !== 'open') out.push('- Status: ' + md(c.status))
      out.push('')
    }
    for (const p of group.preserve) {
      out.push('### ' + p.code + ' · Preserve', '')
      if (p.instruction) out.push(mdLine(p.instruction), '')
      out.push('- Region: ' + regionText(p.region))
      out.push('- Protects: ' + p.scopes.map(md).join(', '))
      out.push('- Properties: ' + (p.protectedProperties.length ? p.protectedProperties.map(md).join(', ') : 'every property'))
      for (const line of refSentences.get(p.code) || []) out.push('- Reference ' + line)
      out.push('')
    }
  }
  if (s.responsive.length) {
    out.push('## Responsive', '')
    for (const g of s.responsive)
      out.push('- ' + g.base + ': ' + g.screens.map((x) => x.screenId + ' (' + md(x.breakpoint) + ', ' + md(x.viewport) + ')').join(', '))
    out.push('')
  }
  if (s.references.length) {
    out.push('## References', '')
    for (const r of s.references)
      out.push('- ' + r.code + ' · ' + md(r.kind) + (r.title ? ' · ' + md(r.title) : '') + (r.source ? ' · ' + md(r.source) : '') + (r.cropped ? ' · cropped' : ''))
    out.push('')
  }
  return out.join('\n').replace(/\n+$/, '') + '\n'
}

const criteriaKinds: [string, string][] = [
  ['required', 'Required'],
  ['preserve', 'Protected, do not modify'],
  ['reference', 'References'],
  ['rule', 'Design rules'],
  ['avoid', 'Avoid'],
  ['responsive', 'Responsive'],
  ['suggested', 'Suggested'],
  ['question', 'Open questions'],
  ['context', 'Context'],
]
function acceptanceMd(s: Spec): string {
  const out: string[] = ['# Acceptance criteria: ' + md(s.task), '']
  if (s.targets.length) {
    out.push('## Scope', '')
    for (const t of s.targets) out.push('- ' + t.screenId + (t.name ? ' ' + md(t.name) : '') + (t.route ? ' · ' + md(t.route) : ''))
    out.push('')
  }
  for (const [k, title] of criteriaKinds) {
    const list = s.acceptanceCriteria.filter((c) => c.kind === k)
    if (!list.length) continue
    out.push('## ' + title, '')
    for (const c of list) out.push('- [ ] ' + c.id + ' (' + c.source + ') ' + md(c.text))
    out.push('')
  }
  if (!s.acceptanceCriteria.length) out.push('No criteria: nothing in scope.', '')
  const blocking = s.issues.filter((i) => i.severity === 'error')
  if (blocking.length) {
    out.push('## Blocking issues', '')
    for (const i of blocking) out.push('- **' + i.code + '** ' + md(i.message))
    out.push('')
  }
  return out.join('\n').replace(/\n+$/, '') + '\n'
}

