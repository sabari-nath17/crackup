// M7: Implementation review helpers. Pure functions for revisions, verifications,
// comparison, and status tracking. All mutations go through applyIntent.
import { uid } from './model.js'
import {
  type Intent,
  type Revision,
  type Verification,
  type Annotation,
  type VerificationResult,
  limits,
  verificationResults,
} from './intent.ts'
import { isRaster } from './safeData.js'

/** Add a new revision for a screen. The image must be a valid raster data URL.
 * Allocates the next REV code. Throws IntentCapacity if at limits. */
export function addRevision(
  intent: Intent,
  fields: Partial<Revision> & { screen: string; image: string },
  now = Date.now(),
): [Revision, Intent] {
  if (intent.revisions.length >= limits.list) throw capacity('REV')
  if (!isRaster(fields.image)) throw new Error('Revision image must be a valid raster data URL')

  const [code, next] = allocate(intent, 'REV')
  const r: Revision = {
    id: fields.id || uid(),
    code,
    screen: fields.screen,
    image: fields.image,
    created: now,
  }
  if (fields.note) r.note = String(fields.note).slice(0, limits.notes)

  return [r, withinBudget({ ...next, revisions: [...intent.revisions, r] })]
}

/** Update a revision. Codes, IDs, screen, and creation time are immutable.
 * Unchanged input returns `intent`. */
export function setRevision(
  intent: Intent,
  id: string,
  changes: Partial<Revision>,
): Intent {
  const i = intent.revisions.findIndex((r) => r && (r as Revision).id === id)
  if (i < 0) return intent

  const old = intent.revisions[i] as Revision
  const { code, id: _, screen, created, ...rest } = changes

  const updated: Revision = { ...old }
  if (rest.note !== undefined) updated.note = rest.note ? String(rest.note).slice(0, limits.notes) : undefined
  if (rest.image && isRaster(rest.image)) updated.image = rest.image

  if (equal(updated, old)) return intent

  const revisions = intent.revisions.slice()
  revisions[i] = updated
  return { ...intent, revisions }
}

/** Remove a revision and all its verifications. */
export function removeRevision(intent: Intent, id: string): Intent {
  const revisions = intent.revisions.filter((r) => !r || (r as Revision).id !== id)
  if (revisions.length === intent.revisions.length) return intent

  const verifications = intent.verifications.filter((v) => v.revision !== id)
  return { ...intent, revisions, verifications }
}

/** Add a verification for an annotation from a revision. */
export function addVerification(
  intent: Intent,
  fields: { annotation: string; revision: string; result: VerificationResult; note?: string },
  now = Date.now(),
): [Verification, Intent] {
  if (!verificationResults.includes(fields.result)) {
    throw new Error(`Invalid verification result: ${fields.result}`)
  }

  const v: Verification = {
    id: uid(),
    annotation: fields.annotation,
    revision: fields.revision,
    result: fields.result,
    created: now,
  }
  if (fields.note) v.note = String(fields.note).slice(0, limits.notes)

  return [v, withinBudget({ ...intent, verifications: [...intent.verifications, v] })]
}

/** Update a verification's result or note. */
export function setVerification(
  intent: Intent,
  id: string,
  changes: Partial<Verification>,
): Intent {
  const i = intent.verifications.findIndex((v) => v.id === id)
  if (i < 0) return intent

  const old = intent.verifications[i]
  const updated: Verification = { ...old }

  if (changes.result && verificationResults.includes(changes.result)) {
    updated.result = changes.result
  }
  if (changes.note !== undefined) {
    updated.note = changes.note ? String(changes.note).slice(0, limits.notes) : undefined
  }

  if (equal(updated, old)) return intent

  const verifications = intent.verifications.slice()
  verifications[i] = updated
  return { ...intent, verifications }
}

/** Remove a verification. */
export function removeVerification(intent: Intent, id: string): Intent {
  const verifications = intent.verifications.filter((v) => v.id !== id)
  if (verifications.length === intent.verifications.length) return intent
  return { ...intent, verifications }
}

/** Get all revisions for a screen, ordered by creation time (oldest first). */
export function getRevisionTimeline(intent: Intent, screenId: string): Revision[] {
  return intent.revisions
    .filter((r): r is Revision => !!r && !!(r as Revision).screen && (r as Revision).screen === screenId)
    .sort((a, b) => a.created - b.created)
}

/** Get the latest revision for a screen, or null if none exist. */
export function getLatestRevision(intent: Intent, screenId: string): Revision | null {
  const timeline = getRevisionTimeline(intent, screenId)
  return timeline.length > 0 ? timeline[timeline.length - 1] : null
}

/** Get all verifications for an annotation, ordered by creation time (newest first). */
export function getAnnotationVerifications(intent: Intent, annotationId: string): Verification[] {
  return intent.verifications
    .filter((v) => v.annotation === annotationId)
    .sort((a, b) => b.created - a.created)
}

/** Get the latest verification result for an annotation, or null if none exist. */
export function getLatestVerification(intent: Intent, annotationId: string): Verification | null {
  const verifs = getAnnotationVerifications(intent, annotationId)
  return verifs.length > 0 ? verifs[0] : null
}

/** Get the effective status of an annotation, considering verifications.
 * Returns the annotation's status or the latest verification result if approved/needs_adjustment/reopened. */
export function getEffectiveStatus(
  intent: Intent,
  annotation: Annotation,
): 'open' | 'in_review' | 'approved' | 'reopened' | 'needs_adjustment' {
  const latest = getLatestVerification(intent, annotation.id)
  if (latest && ['approved', 'needs_adjustment', 'reopened'].includes(latest.result)) {
    return latest.result as 'approved' | 'needs_adjustment' | 'reopened'
  }
  return annotation.status
}

/** Get annotations that are unresolved: open, reopened, or needs_adjustment. */
export function getUnresolvedAnnotations(intent: Intent): Annotation[] {
  return intent.annotations.filter((a) => {
    const status = getEffectiveStatus(intent, a)
    return status === 'open' || status === 'reopened' || status === 'needs_adjustment'
  })
}

/** Get protected regions (Preserve annotations) for a screen. */
export function getProtectedRegions(intent: Intent, screenId: string): Annotation[] {
  return intent.annotations.filter(
    (a) => a.screen === screenId && !a.orphaned && a.action === 'Preserve'
  )
}

// Helper functions

function allocate(intent: Intent, kind: 'REV'): [string, Intent] {
  const next = intent.seq[kind] + 1
  if (next > limits.seq) throw capacity(kind)
  const code = `${kind}-${String(next).padStart(3, '0')}`
  return [code, { ...intent, seq: { ...intent.seq, [kind]: next } }]
}

function capacity(kind: string): Error {
  const e = new Error(`${kind} capacity exhausted`)
  e.name = 'IntentCapacity'
  return e
}

function budget(): Error {
  const e = new Error('Intent entry budget exhausted')
  e.name = 'IntentBudget'
  return e
}

function withinBudget(intent: Intent): Intent {
  if (intentCost(intent) > limits.total) throw budget()
  return intent
}

function intentCost(intent: Intent): number {
  let n = 0
  n += Object.keys(intent.screens).length
  n += intent.annotations.length
  n += intent.references.length
  n += intent.links.length
  n += Object.keys(intent.rules).length
  n += intent.revisions.length
  n += intent.components.length
  n += intent.groups.length
  n += intent.redactions.length
  n += intent.verifications.length
  for (const a of intent.annotations) {
    n += a.affects.length + a.protects.length + a.protectedProperties.length + a.ink.length
  }
  for (const l of intent.links) n += l.adopt.length
  for (const r of Object.values(intent.rules)) {
    if (r.history) n += r.history.length
  }
  return n
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const ka = Object.keys(a).sort()
  const kb = Object.keys(b).sort()
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return false
    const va = (a as Record<string, unknown>)[ka[i]]
    const vb = (b as Record<string, unknown>)[ka[i]]
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.length !== vb.length) return false
      for (let j = 0; j < va.length; j++) {
        if (!equal(va[j], vb[j])) return false
      }
    } else if (!equal(va, vb)) return false
  }
  return true
}
