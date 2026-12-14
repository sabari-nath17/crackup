// M7: Implementation review. Pure intent helpers for revisions, verifications,
// checklists and promotion. Every helper maps intent to intent, so callers run
// them through `change(fn)` (the latest committed intent, then the shared
// guard `applyIntent`). Nothing here touches the DOM.
import { uid } from './model.js'
import {
  type Intent,
  type Revision,
  type Verification,
  type Annotation,
  type VerificationResult,
  type Rule,
  allocate,
  intentCost,
  limits,
  revisionImageLimit,
  verificationResults,
  checkKey,
  inScreen,
  addRule,
  promoteRule,
} from './intent.ts'
import { isRaster } from './safeData.js'

const budget = (): Error => Object.assign(new Error('Intent entry budget exhausted'), { name: 'IntentBudget' })
function within(intent: Intent): Intent {
  if (intentCost(intent) > limits.total) throw budget()
  return intent
}

/** Statuses that still need work: they feed the revision request. */
export const unresolvedStatuses = ['open', 'reopened', 'needs_adjustment'] as const
/** The annotation status each verification result writes. */
export const statusOf: Record<VerificationResult, Annotation['status']> = {
  approved: 'approved',
  needs_adjustment: 'needs_adjustment',
  reopened: 'reopened',
}

/** Add a revision to a screen. The image must be a raster data URL within the
 * size limit and the screen must exist. Allocates the next REV code. */
export function addRevision(
  intent: Intent,
  fields: { screen: string; image: string; note?: string; id?: string },
  now = Date.now(),
): [Revision, Intent] {
  if (intent.revisions.length >= limits.list) throw Object.assign(new Error('REV capacity exhausted'), { name: 'IntentCapacity' })
  if (!isRaster(fields.image)) throw new Error('A revision must be a PNG, JPEG, WebP, GIF, BMP or AVIF image.')
  if (fields.image.length > revisionImageLimit) throw new Error('That revision image is too large (the limit is about 9 MB).')
  const screen = intent.screens[fields.screen]
  if (!screen || screen.deleted) throw new Error('Pick a screen that is still in the sketch.')
  const id = fields.id && !intent.revisions.some((r) => r.id === fields.id) ? fields.id : uid()
  const [code, next] = allocate(intent, 'REV')
  const r: Revision = { id, code, screen: fields.screen, image: fields.image, created: now }
  if (fields.note) r.note = String(fields.note).slice(0, limits.notes)
  return [r, within({ ...next, revisions: [...next.revisions, r] })]
}

/** M8: turn an agent's review artifacts (from the MCP staging file) into
 * revisions of the screens they name by code. An artifact whose screen is gone,
 * or whose image is already a revision of that screen, is skipped, so importing
 * the same file twice adds nothing. Errors other than capacity skip the artifact. */
export function addArtifactRevisions(
  intent: Intent,
  artifacts: { screen: string; mime: string; data: string; note: string }[],
  now = Date.now(),
): { intent: Intent; added: string[]; skipped: string[] } {
  const byCode = new Map<string, string>()
  for (const [id, s] of Object.entries(intent.screens)) if (s.code && !s.deleted) byCode.set(s.code, id)
  const out = { intent, added: [] as string[], skipped: [] as string[] }
  for (const a of artifacts) {
    const screen = byCode.get(a.screen)
    const image = 'data:' + a.mime + ';base64,' + a.data
    if (!screen || out.intent.revisions.some((r) => r.screen === screen && r.image === image)) {
      out.skipped.push(a.screen)
      continue
    }
    try {
      const [r, next] = addRevision(out.intent, { screen, image, note: a.note || undefined }, now)
      out.intent = next
      out.added.push(r.code)
    } catch (error) {
      if ((error as Error).name === 'IntentCapacity' || (error as Error).name === 'IntentBudget') throw error
      out.skipped.push(a.screen)
    }
  }
  return out
}

/** Change a revision's note or ticked checklist keys. ID, code, screen, image
 * and creation time are immutable. Unchanged input returns `intent`. */
export function setRevision(intent: Intent, id: string, changes: { note?: string; checked?: string[] }): Intent {
  const i = intent.revisions.findIndex((r) => r.id === id)
  if (i < 0) return intent
  const old = intent.revisions[i]
  const next: Revision = { ...old }
  if (changes.note !== undefined) {
    if (changes.note) next.note = String(changes.note).slice(0, limits.notes)
    else delete next.note
  }
  if (changes.checked !== undefined) {
    const keys = [...new Set(changes.checked.filter((k) => checkKey.test(k)))].slice(0, 500)
    if (keys.length) next.checked = keys
    else delete next.checked
  }
  if (JSON.stringify(next) === JSON.stringify(old)) return intent
  const revisions = intent.revisions.slice()
  revisions[i] = next
  return { ...intent, revisions }
}

/** Tick or untick one checklist item on a revision. */
export function setChecked(intent: Intent, revision: string, key: string, on: boolean): Intent {
  const r = intent.revisions.find((x) => x.id === revision)
  if (!r) return intent
  const set = new Set(r.checked || [])
  if (on) set.add(key)
  else set.delete(key)
  return setRevision(intent, revision, { checked: [...set] })
}

/** Remove a revision and the verifications that cite it. Annotation statuses
 * are history, so they stay as they were last set. */
export function removeRevision(intent: Intent, id: string): Intent {
  const revisions = intent.revisions.filter((r) => r.id !== id)
  if (revisions.length === intent.revisions.length) return intent
  return { ...intent, revisions, verifications: intent.verifications.filter((v) => v.revision !== id) }
}

/** Record a review result: appends a verification (the `verifies` edge, with
 * the revision, result, note and time) and writes the annotation's status in
 * the same step, so the two can never disagree. */
export function verify(
  intent: Intent,
  fields: { annotation: string; revision: string; result: VerificationResult; note?: string },
  now = Date.now(),
): [Verification, Intent] {
  if (!(verificationResults as readonly string[]).includes(fields.result)) throw new Error('Unknown review result: ' + fields.result)
  const ai = intent.annotations.findIndex((a) => a.id === fields.annotation)
  if (ai < 0 || intent.annotations[ai].orphaned) throw new Error('That annotation is no longer on a screen.')
  if (!intent.revisions.some((r) => r.id === fields.revision)) throw new Error('That revision no longer exists.')
  if (intent.verifications.length >= limits.list) throw new Error('Too many review records.')
  const v: Verification = {
    id: uid(),
    annotation: fields.annotation,
    revision: fields.revision,
    result: fields.result,
    created: now,
  }
  if (fields.note) v.note = String(fields.note).slice(0, limits.notes)
  const annotations = intent.annotations.slice()
  annotations[ai] = { ...annotations[ai], status: statusOf[fields.result], updated: now }
  return [v, within({ ...intent, annotations, verifications: [...intent.verifications, v] })]
}

/** Verifications for an annotation, newest first. */
export function verificationsOf(intent: Intent, annotation: string): Verification[] {
  return intent.verifications.filter((v) => v.annotation === annotation).sort((a, b) => b.created - a.created)
}

/** A screen's revisions, oldest first (ties by code). */
export function getRevisionTimeline(intent: Intent, screen: string): Revision[] {
  return intent.revisions
    .filter((r) => r.screen === screen)
    .sort((a, b) => a.created - b.created || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
}

export function getLatestRevision(intent: Intent, screen: string): Revision | null {
  const t = getRevisionTimeline(intent, screen)
  return t.length ? t[t.length - 1] : null
}

/** Annotations still to resolve: open, reopened or needs adjustment. Preserve
 * regions are constraints, not work, so they are never unresolved. */
export function getUnresolvedAnnotations(intent: Intent): Annotation[] {
  return intent.annotations.filter((a) => !a.orphaned && a.action !== 'Preserve' && (unresolvedStatuses as readonly string[]).includes(a.status))
}

/** Preserve annotations on a screen: the protected-region checklist. */
export function getProtectedRegions(intent: Intent, screen: string): Annotation[] {
  return intent.annotations.filter((a) => a.screen === screen && !a.orphaned && a.action === 'Preserve')
}

/** Progress for partial approval: how many of a screen's annotations are approved. */
export function approvalProgress(intent: Intent, screen: string) {
  const list = intent.annotations.filter((a) => a.screen === screen && !a.orphaned && a.action !== 'Preserve')
  const approved = list.filter((a) => a.status === 'approved').length
  return { approved, total: list.length, partial: approved > 0 && approved < list.length }
}

const hash = (s: string) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
/** Stable checklist keys. An acceptance item is keyed by the code it came from,
 * its kind and a short digest of its text, so it keeps its tick when others change. */
export const protectKey = (code: string) => 'protect:' + code
export const acceptKey = (c: { source: string; kind: string; text: string }) => 'accept:' + c.source + ':' + c.kind + ':' + hash(c.text)

/** A rule key for an annotation: dotted lowercase, e.g. `review.ann001`. */
export const promotedKey = (code: string) => 'review.' + code.toLowerCase().replace(/[^a-z0-9]/g, '')
export const promotedRule = (intent: Intent, annotation: Annotation): Rule | undefined =>
  Object.values(intent.rules).find((r) => r.key === promotedKey(annotation.code) && r.note === 'Approved in review: ' + annotation.code)

/** Promote an approved annotation to an approved design-memory rule through the
 * M4 helpers: a region rule, then moved up to `level` with promoteRule. Idempotent. */
export function promoteAnnotation(
  intent: Intent,
  id: string,
  level: 'region' | 'screen' | 'project' = 'region',
  now = Date.now(),
): [Rule | null, Intent] {
  const a = intent.annotations.find((x) => x.id === id)
  if (!a || a.orphaned) throw new Error('That annotation is no longer on a screen.')
  if (a.status !== 'approved') throw new Error('Approve ' + a.code + ' before promoting it.')
  const text = (a.text || a.action).slice(0, limits.ruleValue)
  const old = promotedRule(intent, a)
  let [rule, next]: [Rule | undefined, Intent] = old ? [old, intent] : [undefined, intent]
  if (!rule) {
    ;[rule, next] = addRule(
      intent,
      {
        category: 'component',
        key: promotedKey(a.code),
        value: text,
        note: 'Approved in review: ' + a.code,
        status: 'approved',
        scope: { level: 'region', target: a.id },
      },
      now,
    )
  }
  if (level !== 'region') next = promoteRule(next, rule.id, level, level === 'screen' ? a.screen : '', now)
  return [next.rules[rule.id] || rule, next]
}

/** The image that is a screen's design: its largest visible image covering at least half of it (as the editor's screenImage). */
export function screenshotOf(
  items: { id: unknown; type?: string; src?: string; hidden?: boolean; x: number; y: number; w: number; h: number; rotation?: number }[],
  frame: { id: unknown; x: number; y: number; w: number; h: number; rotation?: number },
): string {
  let best: string = '',
    area = 0
  for (const o of items) {
    if (o.type !== 'image' || o.hidden || !o.src || !inScreen(o as never, frame as never)) continue
    if (o.w * o.h >= (frame.w * frame.h) / 2 && o.w * o.h > area) {
      area = o.w * o.h
      best = o.src
    }
  }
  return best
}
