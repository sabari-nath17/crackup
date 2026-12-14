// Pure queries over references and links: sentences, conflicts and focus sets.
// Deterministic and DOM-free, so the editor, the compiler (M5) and the MCP
// server (M8) share them. Erasable TypeScript only.
import {
  edges,
  ensureScreens,
  isCanonical,
  isOpaqueIntent,
  normalizeIntent,
  screenInfo,
  traits,
  effectiveLinks,
  effectiveRules,
  ruleIndex,
  screenRole,
  variantsOf,
  type Annotation,
  type Intent,
  type Item,
  type Link,
  type ProjectLike,
  type Reference,
  type Trait,
} from './intent.ts'

const view = (p: ProjectLike): Intent => {
  if (isOpaqueIntent(p.intent, p.items)) return normalizeIntent(p.intent)
  const i = isCanonical(p.intent) ? p.intent : normalizeIntent(p.intent, p.items)
  try {
    return ensureScreens({ ...p, intent: i })
  } catch {
    return i
  }
}
const listOf = (words: string[]) =>
  words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1)

/** Display label of a reference: its code, then its title or item name. */
export function referenceLabel(p: ProjectLike, r: Reference | undefined, intent = view(p)) {
  if (!r) return 'a missing reference'
  const item = p.items.find((o) => String(o.id) === r.item)
  const name = r.title || item?.name || ''
  return (r.code || 'REF') + (name ? ' ' + name : '') + (r.orphaned ? ' (missing)' : '')
}

/** Display label of a link target, with its code. */
export function targetLabel(p: ProjectLike, target: Link['target'], intent = view(p)): string {
  if (target.kind === 'screen') {
    const f = p.items.find((o) => o.type === 'frame' && String(o.id) === target.id)
    const s = intent.screens[target.id]
    if (!f) return (s?.code || 'a screen') + ' (deleted)'
    const info = screenInfo(intent, f)
    return [info.code, info.name].filter(Boolean).join(' ')
  }
  if (target.kind === 'annotation') {
    const a = intent.annotations.find((o) => o.id === target.id)
    if (!a) return 'a deleted annotation'
    const f = p.items.find((o) => o.type === 'frame' && String(o.id) === a.screen)
    return a.code + (f ? ' on ' + targetLabel(p, { kind: 'screen', id: a.screen }, intent) : '')
  }
  return (target.kind === 'component' ? 'component ' : 'state ') + target.id
}

/** The sentence a link stands for, for people and for agents. Traits appear in
 * canonical order, so the same link always reads the same. A variant-scoped
 * link names the variants it reaches, exactly as edges() applies it. */
export function describeLink(p: ProjectLike, link: Link): string {
  const intent = view(p)
  const r = intent.references.find((o) => o.id === link.ref)
  const from = (r?.crop ? 'the cropped part of ' : '') + referenceLabel(p, r, intent)
  const to = targetLabel(p, link.target, intent)
  const adopt = traits.filter((t) => link.adopt.includes(t))
  let out: string
  if (!adopt.length) out = 'Use ' + from + ' as context for ' + to + '. Adopt no properties from it.'
  else if (adopt.length === traits.length)
    out = 'Adopt every listed property from ' + from + ' for ' + to + '.'
  else out = 'Adopt ' + listOf(adopt) + ' from ' + from + '. Preserve all other properties of ' + to + '.'
  if (link.scope === 'variants' && link.target.kind === 'screen') {
    const vs = variantsOf(p, intent, link.target.id)
      .map((id) => targetLabel(p, { kind: 'screen', id }, intent))
      .sort()
    out += vs.length
      ? ' This also applies to its variant' + (vs.length > 1 ? 's ' : ' ') + listOf(vs) + '.'
      : ' This will also apply to its variants, which it has none of yet.'
  }
  if (link.note) out += ' Note: ' + link.note
  return out
}

export interface Conflict {
  /** The target where the conflict shows: the more specific one for containment. */
  target: Link['target']
  trait: Trait
  /** Reference IDs adopting the trait there, sorted. */
  refs: string[]
  /** The links involved, sorted. */
  links: string[]
  /** 'same' when the links reach one target (directly or through variants).
   * 'contained' when one reaches a screen and another an annotation on it. */
  kind: 'same' | 'contained'
  /** For 'contained': the more specific (annotation-level) links. */
  specific?: string[]
}

const tkey = (t: Link['target']) => t.kind + ':' + t.id
/** Targets where two different references adopt the same trait, from the
 * effective links (live targets only, variant scope applied). One entry per
 * target and trait, built from an index: linear in effective links. */
export function linkConflicts(p: ProjectLike): Conflict[] {
  const intent = view(p)
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  // target -> trait -> ref -> link IDs
  const index = new Map<string, { target: Link['target']; traits: Map<Trait, Map<string, string[]>> }>()
  for (const e of effectiveLinks(p, intent)) {
    if (!e.link.adopt.length) continue
    const k = tkey(e.target)
    let slot = index.get(k)
    if (!slot) index.set(k, (slot = { target: e.target, traits: new Map() }))
    for (const t of e.link.adopt) {
      let refs = slot.traits.get(t)
      if (!refs) slot.traits.set(t, (refs = new Map()))
      if (!refs.has(e.link.ref)) refs.set(e.link.ref, [])
      refs.get(e.link.ref)!.push(e.link.id)
    }
  }
  const out: Conflict[] = []
  const flat = (m: Map<string, string[]>) => [...m.values()].flat()
  for (const slot of index.values()) {
    for (const [trait, refs] of slot.traits)
      if (refs.size > 1)
        out.push({
          target: slot.target,
          trait,
          refs: [...refs.keys()].sort(),
          links: flat(refs).sort(),
          kind: 'same',
        })
    // An annotation-level link is more specific than its screen's.
    if (slot.target.kind !== 'annotation') continue
    const a = notes.get(slot.target.id)
    const outer = a && index.get('screen:' + a.screen)
    if (!outer) continue
    for (const [trait, refs] of slot.traits) {
      const above = outer.traits.get(trait)
      if (!above) continue
      const all = new Set([...refs.keys(), ...above.keys()])
      if (all.size < 2) continue
      out.push({
        target: slot.target,
        trait,
        refs: [...all].sort(),
        links: [...flat(refs), ...flat(above)].sort(),
        kind: 'contained',
        specific: flat(refs).sort(),
      })
    }
  }
  const k = (c: Conflict) =>
    [c.target.kind, c.target.id, String(traits.indexOf(c.trait)).padStart(2, '0'), c.kind].join('\n')
  return out.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0))
}

export interface FocusSet {
  screen: string
  /** Layer IDs to keep visible: the frame, everything it owns (nested frames
   * included, rotation aware), linked reference layers and what they own. */
  items: Set<string>
  annotations: Set<string>
  references: Set<string>
  /** Rules in effect for the screen or any of its annotations. */
  rules: Set<string>
}

/** What Focus Mode keeps for one screen, derived from edges(). A frame used as
 * a reference is not a screen and gives an empty set. Works for plain frames. */
export function focusSet(p: ProjectLike, screenId: string): FocusSet {
  const items = new Set<string>(),
    annotations = new Set<string>(),
    references = new Set<string>(),
    rules = new Set<string>()
  const out = { screen: String(screenId), items, annotations, references, rules }
  const intent = view(p)
  const f = p.items.find((o) => o.type === 'frame' && String(o.id) === String(screenId))
  if (!f || !screenRole(p, intent).screen(String(f.id))) return out
  // Ownership, so nested frames come with their contents.
  const kids = new Map<string, string[]>()
  for (const e of edges(p, { type: 'contains' })) {
    if (!kids.has(e.from)) kids.set(e.from, [])
    kids.get(e.from)!.push(e.to)
  }
  const own = (id: string) => {
    const stack = [id]
    while (stack.length) {
      const k = stack.pop()!
      if (items.has(k)) continue
      items.add(k)
      stack.push(...(kids.get(k) || []))
    }
  }
  own(String(f.id))
  for (const e of edges(p, { type: 'targets', to: f.id, toKind: 'screen' })) annotations.add(e.from)
  for (const e of edges(p, { type: 'references' })) {
    if (!(
      (e.toKind === 'screen' && e.to === String(f.id)) ||
      (e.toKind === 'annotation' && annotations.has(e.to))
    ))
      continue
    references.add(e.from)
    const r = intent.references.find((o) => o.id === e.from)
    if (r) own(r.item)
  }
  const index = ruleIndex(p, intent)
  for (const t of [
    { kind: 'screen' as const, id: String(f.id) },
    ...[...annotations].map((id) => ({ kind: 'annotation' as const, id })),
  ])
    for (const x of effectiveRules(p, t, intent, index)) rules.add(x.rule)
  return out
}

/** Which targets each reference reaches and which references reach each
 * target, for hover highlighting, from the effective links. Targets are keyed
 * by kind and ID ('screen:a', 'annotation:a'), never by ID alone. */
export function linkIndex(p: ProjectLike, intent: Intent) {
  const byRef = new Map<string, Link['target'][]>(),
    byTarget = new Map<string, string[]>()
  for (const e of effectiveLinks(p, intent)) {
    if (!byRef.has(e.link.ref)) byRef.set(e.link.ref, [])
    if (!byRef.get(e.link.ref)!.some((t) => tkey(t) === tkey(e.target))) byRef.get(e.link.ref)!.push(e.target)
    const k = tkey(e.target)
    if (!byTarget.has(k)) byTarget.set(k, [])
    if (!byTarget.get(k)!.includes(e.link.ref)) byTarget.get(k)!.push(e.link.ref)
  }
  return { byRef, byTarget }
}
export const targetKey = tkey

export type { Item }
