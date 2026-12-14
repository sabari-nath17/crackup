// M12: guest review logic. A reviewer may add comments and decisions to annotations and nothing
// else. Every write goes through applyIntent (so the survival invariant runs) and is then checked
// to have changed only the append-only intent.reviews list. Pure, so tests can attack it directly.
import {
  applyIntent,
  limits,
  reviewStatuses,
  type Intent,
  type Review,
  type ReviewStatus,
} from './intent.ts'

type Project = { items: unknown[]; intent: unknown }
export type Entry = { annotation: string; guest: string; status?: ReviewStatus; comment?: string }
export type Added = { ok: true; intent: Intent; review: Review } | { ok: false; message: string }
export type Decision = 'pending' | 'approved' | 'changes'

const uid = () => crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2)
const rest = (i: Intent) => {
  const { reviews: _, ...others } = i
  return JSON.stringify(others)
}

/** True when `after` is `before` with reviews only appended. */
export function onlyReviewsGrew(before: Intent, after: Intent): boolean {
  if (rest(before) !== rest(after)) return false
  if (after.reviews.length < before.reviews.length) return false
  return before.reviews.every((r, i) => JSON.stringify(r) === JSON.stringify(after.reviews[i]))
}

/** Add one review entry. Refuses anything that is not a comment or decision on a live annotation. */
export function addReview(project: Project, entry: Entry, now = Date.now()): Added {
  const guest = typeof entry.guest === 'string' ? entry.guest.trim().replace(/\s+/g, ' ') : ''
  const comment = typeof entry.comment === 'string' ? entry.comment.trim() : ''
  const status = entry.status
  if (!guest) return { ok: false, message: 'Enter your name first.' }
  if (guest.length > limits.text) return { ok: false, message: 'That name is too long.' }
  if (status != null && !(reviewStatuses as readonly string[]).includes(status))
    return { ok: false, message: 'That is not a review decision.' }
  if (!status && !comment) return { ok: false, message: 'Write a comment or choose a decision.' }
  if (comment.length > limits.notes) return { ok: false, message: 'That comment is too long.' }
  const items = project.items as never[]
  // The baseline is the intent as the guard would store it unchanged (canonical, screens reconciled).
  // A review is then compared against that, so reconciling a sketch that was never edited is not
  // mistaken for the guest changing it.
  const same = applyIntent({ items, intent: project.intent } as never, (i) => i)
  if (!same.ok) return { ok: false, message: same.message }
  const before = same.intent
  const note = before.annotations.find((a) => a.id === entry.annotation)
  if (!note || note.orphaned) return { ok: false, message: 'That annotation is no longer here.' }
  const review: Review = { id: uid(), annotation: note.id, guest, created: now, updated: now }
  if (status) review.status = status
  if (comment) review.comment = comment
  const done = applyIntent({ items, intent: before } as never, { ...before, reviews: [...before.reviews, review] })
  if (!done.ok) return { ok: false, message: done.message }
  // The guard accepted it; now prove nothing but the review changed.
  if (!onlyReviewsGrew(before, done.intent) || done.intent.reviews.length !== before.reviews.length + 1)
    return { ok: false, message: 'A review can only add comments and decisions.' }
  return { ok: true, intent: done.intent, review }
}

/** The entries on one annotation, oldest first. */
export const threadOf = (intent: Intent, annotation: string) =>
  intent.reviews.filter((r) => r.annotation === annotation).sort((a, b) => a.created - b.created)

/** Where an annotation stands: each guest's latest decision counts. Any request for changes wins over approvals. */
export function decisionOf(intent: Intent, annotation: string): Decision {
  const latest = new Map<string, ReviewStatus>()
  for (const r of threadOf(intent, annotation)) if (r.status) latest.set(r.guest.toLowerCase(), r.status)
  const all = [...latest.values()]
  return all.includes('request_changes') ? 'changes' : all.includes('approved') ? 'approved' : 'pending'
}

export interface HistoryRow extends Review {
  code: string
  screen: string
  gone: boolean
}
/** Every decision and comment, newest first, with the annotation's code and screen. */
export function reviewHistory(intent: Intent): HistoryRow[] {
  const notes = new Map(intent.annotations.map((a) => [a.id, a]))
  return intent.reviews
    .map((r) => {
      const a = notes.get(r.annotation)
      return { ...r, code: a?.code || '', screen: a?.screen || '', gone: !a || !!a.orphaned }
    })
    .sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1))
}
