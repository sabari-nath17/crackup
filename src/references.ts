// Pure queries over references and links: sentences, conflicts and focus sets.
// Deterministic and DOM-free, so the editor, the compiler (M5) and the MCP
// server (M8) share them. Erasable TypeScript only.
import {
  edges,
  ensureScreens,
  isCanonical,
  isFutureIntent,
  normalizeIntent,
  screenInfo,
  traits,
  type Annotation,
  type Intent,
  type Item,
  type Link,
  type ProjectLike,
  type Reference,
  type Trait,
} from './intent.ts'
import { inFrame } from './model.js'

const view = (p: ProjectLike): Intent => {
  if (isFutureIntent(p.intent)) return normalizeIntent(p.intent)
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
 * canonical order, so the same link always reads the same. */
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
  if (link.scope === 'variants') out += ' Apply this to its variants too.'
  if (link.note) out += ' Note: ' + link.note
  return out
}

export interface Conflict {
  /** The more specific target, where the conflict shows. */
  target: Link['target']
  trait: Trait
  /** Reference IDs adopting the trait, sorted. */
  refs: string[]
  /** The links involved, sorted. */
  links: string[]
  /** 'same' when both links aim at one target. 'contained' when one aims at a
   * screen and the other at an annotation on it, which is more specific. */
  kind: 'same' | 'contained'
  /** For 'contained': the more specific (annotation) link. */
  specific?: string
}

/** Targets where two different references adopt the same trait, including a
 * screen-level link against an annotation-level link on that screen. */
export function linkConflicts(p: ProjectLike): Conflict[] {
  const intent = view(p)
  const live = new Set(intent.references.filter((r) => !r.orphaned).map((r) => r.id))
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  const groups = new Map<string, Link[]>()
  const key = (t: Link['target']) => t.kind + '\n' + t.id
  for (const l of intent.links) {
    if (!live.has(l.ref) || !l.adopt.length) continue
    const k = key(l.target)
    if (groups.has(k)) groups.get(k)!.push(l)
    else groups.set(k, [l])
  }
  const out: Conflict[] = []
  const add = (c: Conflict) => out.push(c)
  for (const list of groups.values())
    for (const trait of traits) {
      const using = list.filter((l) => l.adopt.includes(trait))
      const refs = [...new Set(using.map((l) => l.ref))].sort()
      if (refs.length > 1)
        add({ target: using[0].target, trait, refs, links: using.map((l) => l.id).sort(), kind: 'same' })
    }
  // Containment: an annotation link is more specific than its screen's link.
  for (const list of groups.values()) {
    const t = list[0].target
    if (t.kind !== 'annotation') continue
    const a = notes.get(t.id) as Annotation | undefined
    if (!a || a.orphaned) continue
    const outer = groups.get(key({ kind: 'screen', id: a.screen })) || []
    for (const trait of traits)
      for (const inner of list.filter((l) => l.adopt.includes(trait)))
        for (const o of outer.filter((l) => l.adopt.includes(trait) && l.ref !== inner.ref))
          add({
            target: t,
            trait,
            refs: [inner.ref, o.ref].sort(),
            links: [inner.id, o.id].sort(),
            kind: 'contained',
            specific: inner.id,
          })
  }
  const k = (c: Conflict) =>
    [c.target.kind, c.target.id, traits.indexOf(c.trait), c.kind, c.links.join()].join('\n')
  return out.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0))
}

export interface FocusSet {
  screen: string
  /** Layer IDs to keep visible: the frame, its contents, linked reference
   * layers and their contents. */
  items: Set<string>
  annotations: Set<string>
  references: Set<string>
}

/** What Focus Mode keeps for one screen, derived from edges(): its contents,
 * its annotations and every reference linked to it or to its annotations.
 * Works for plain frames without intent. Later relations (components, rules)
 * join through the same edges. */
export function focusSet(p: ProjectLike, screenId: string): FocusSet {
  const items = new Set<string>(),
    annotations = new Set<string>(),
    references = new Set<string>()
  const f = p.items.find((o) => o.type === 'frame' && String(o.id) === String(screenId))
  const out = { screen: String(screenId), items, annotations, references }
  if (!f) return out
  items.add(String(f.id))
  for (const e of edges(p, { type: 'contains', from: f.id, fromKind: 'screen' })) items.add(e.to)
  for (const e of edges(p, { type: 'targets', to: f.id, toKind: 'screen' })) annotations.add(e.from)
  const reached = edges(p, { type: 'references' }).filter(
    (e) =>
      (e.toKind === 'screen' && e.to === String(f.id)) ||
      (e.toKind === 'annotation' && annotations.has(e.to)),
  )
  const intent = view(p)
  for (const e of reached) {
    references.add(e.from)
    const r = intent.references.find((o) => o.id === e.from)
    if (!r) continue
    items.add(r.item)
    const layer = p.items.find((o) => String(o.id) === r.item)
    if (layer?.type === 'frame') for (const o of p.items) if (inFrame(o, layer)) items.add(String(o.id))
  }
  return out
}

/** Which targets each reference reaches and which references reach each
 * target, for hover highlighting. Keys are reference IDs and target IDs. */
export function linkIndex(intent: Intent) {
  const byRef = new Map<string, Link['target'][]>(),
    byTarget = new Map<string, string[]>()
  for (const l of intent.links) {
    if (!byRef.has(l.ref)) byRef.set(l.ref, [])
    byRef.get(l.ref)!.push(l.target)
    if (!byTarget.has(l.target.id)) byTarget.set(l.target.id, [])
    byTarget.get(l.target.id)!.push(l.ref)
  }
  return { byRef, byTarget }
}

export type { Item }
