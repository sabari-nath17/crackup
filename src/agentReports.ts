// M8: the staging file an agent writes through the MCP server, and how the app
// imports it. Pure and erasable, shared by the server (validation) and the app.
// Reports are keyed by annotation code. They land in the extension field
// `intent.agentReports` (kept by canonicalization and `preserves`) and move an
// annotation to in_review through `applyIntent` only. Review artifacts are
// listed, not applied, until M7's revisions exist.
import type { Intent } from './intent.ts'

export const reportsFormat = 'crackup.reports/1'
export const reportStatuses = ['completed', 'blocked', 'skipped'] as const
export type ReportStatus = (typeof reportStatuses)[number]
export const artifactMimes = ['image/png', 'image/jpeg', 'image/webp'] as const
export const reportLimits = { note: 4000, codes: 500, artifacts: 20, artifactBytes: 6_000_000, file: 40_000_000 }

export interface ReportEntry {
  status: ReportStatus
  note: string
  at: string
}
export interface Artifact {
  screen: string
  mime: string
  /** Base64, without a data: prefix. */
  data: string
  note: string
  at: string
}
export interface ReportsFile {
  format: typeof reportsFormat
  project: string
  reports: Record<string, ReportEntry>
  artifacts: Artifact[]
}
export type Parsed = { ok: true; file: ReportsFile } | { ok: false; message: string }

const annCode = /^ANN-\d{3,6}$/
const scrCode = /^SCR-\d{3,6}$/
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g
export const cleanNote = (v: unknown) =>
  typeof v === 'string' ? v.replace(control, '').slice(0, reportLimits.note) : ''
const safeNum = (b64: string) => Math.floor((b64.length * 3) / 4)
const b64 = /^[A-Za-z0-9+/]*={0,2}$/

export function emptyReports(project: string): ReportsFile {
  return { format: reportsFormat, project, reports: {}, artifacts: [] }
}

/** Magic bytes of a decoded image, so a mislabelled payload is refused. */
export function imageMime(bytes: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, k) => bytes[i + k] === c.charCodeAt(0))
  if (bytes[0] === 0x89 && at(1, 'PNG')) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp'
  return null
}

/** Validate hostile input into the one accepted shape. Never throws. */
export function parseReportsFile(text: unknown): Parsed {
  const bad = (message: string): Parsed => ({ ok: false, message })
  if (typeof text !== 'string' || text.length > reportLimits.file) return bad('This agent report is missing or too large.')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return bad('This file is not a valid agent report.')
  }
  if (!plain(raw) || raw.format !== reportsFormat) return bad('This file is not a Crackup agent report.')
  const file = emptyReports(typeof raw.project === 'string' ? raw.project.slice(0, 128) : '')
  const entries = plain(raw.reports) ? Object.entries(raw.reports) : []
  if (entries.length > reportLimits.codes) return bad('This agent report has too many entries.')
  for (const [code, e] of entries) {
    if (!annCode.test(code) || !plain(e) || !(reportStatuses as readonly unknown[]).includes(e.status))
      return bad('Invalid report entry ' + code.slice(0, 20) + '.')
    file.reports[code] = {
      status: e.status as ReportStatus,
      note: cleanNote(e.note),
      at: typeof e.at === 'string' ? e.at.slice(0, 40) : '',
    }
  }
  const artifacts = Array.isArray(raw.artifacts) ? raw.artifacts : []
  if (artifacts.length > reportLimits.artifacts) return bad('This agent report has too many artifacts.')
  for (const a of artifacts) {
    if (
      !plain(a) ||
      typeof a.screen !== 'string' ||
      !scrCode.test(a.screen) ||
      !(artifactMimes as readonly unknown[]).includes(a.mime) ||
      typeof a.data !== 'string' ||
      !b64.test(a.data) ||
      safeNum(a.data) > reportLimits.artifactBytes
    )
      return bad('Invalid review artifact.')
    file.artifacts.push({
      screen: a.screen,
      mime: a.mime as string,
      data: a.data,
      note: cleanNote(a.note),
      at: typeof a.at === 'string' ? a.at.slice(0, 40) : '',
    })
  }
  return { ok: true, file }
}

export interface Applied {
  intent: Intent
  /** Codes whose annotation moved to in_review. */
  inReview: string[]
  /** Codes recorded as blocked or skipped. */
  flagged: string[]
  /** Codes with no annotation in this sketch. */
  unknown: string[]
}

/** Pure: the intent after the reports. Only `completed` moves an annotation, and
 * only from open or reopened, so a user's approval is never overturned. */
export function applyReports(intent: Intent, file: ReportsFile, now: number): Applied {
  const byCode = new Map(intent.annotations.map((a) => [a.code, a]))
  const out: Applied = { intent, inReview: [], flagged: [], unknown: [] }
  const moved = new Set<string>()
  const memory: Record<string, ReportEntry> = { ...((intent as { agentReports?: Record<string, ReportEntry> }).agentReports || {}) }
  for (const [code, e] of Object.entries(file.reports)) {
    const a = byCode.get(code)
    if (!a) {
      out.unknown.push(code)
      continue
    }
    memory[code] = e
    if (e.status === 'completed' && (a.status === 'open' || a.status === 'reopened')) {
      moved.add(a.id)
      out.inReview.push(code)
    } else if (e.status !== 'completed') out.flagged.push(code)
  }
  out.intent = {
    ...intent,
    annotations: intent.annotations.map((a) => (moved.has(a.id) ? { ...a, status: 'in_review', updated: now } : a)),
    agentReports: memory,
  }
  return out
}
