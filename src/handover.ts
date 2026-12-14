// Handover package (Milestone 6): the spec's §15.2 layout as one ZIP, plus a PDF
// brief. Gated on `result.ready` (no errors, every warning acknowledged, the
// acknowledgements being persisted in intent.acks). Every raster that leaves is
// rendered with the screen's masks baked in; the only exception is an explicit,
// per-export `unredacted` confirmation, which affects "-original" files only.
// File names come from codes (SCR-001, REF-002) and never from free text.
import { strToU8, zipSync, type Zippable } from 'fflate'
import type { CompileResult } from './compiler.ts'
import { canonicalIntent, isOpaqueIntent, projectRules, type Item, type ProjectLike } from './intent.ts'
import { exportTokens } from './memory.ts'
import { redactionsForScreen, type Redaction } from './redact.ts'
import { renderLayer, renderScreen, type Rendered } from './screenRender.ts'

export interface PackageOptions {
  includeOriginal?: boolean
  includeAnnotated?: boolean
  includeReferences?: boolean
  includeTokens?: boolean
  includeComponents?: boolean
  /** Per-file exclusions by package path, from the panel's file list. */
  exclude?: string[]
  /** Explicit confirmation for CLEAN originals (no masks) as an internal copy. Default off. */
  unredacted?: boolean
  /** Longest side of exported screen images. */
  maxSide?: number
}

/** Rasterizers. Injectable so Node tests run without a canvas. */
export interface Rasterizer {
  screen(items: Item[], frame: Item, o: { masks: Redaction[]; annotations?: any[]; maxSide?: number }): Promise<Rendered | null>
  layer(item: Item): Promise<Uint8Array | null>
}
export const canvasRasterizer: Rasterizer = { screen: renderScreen, layer: renderLayer }

export interface PlanFile {
  path: string
  /** Included by the options. Excluded files stay listed so the panel can re-enable them. */
  included: boolean
  kind: 'doc' | 'data' | 'screen' | 'annotated' | 'reference' | 'folder'
  /** The SCR or REF code this file is about. */
  code?: string
}
export interface PlanScreen {
  code: string
  frame: string
  masks: number
}
export interface PackagePlan {
  files: PlanFile[]
  screens: PlanScreen[]
  /** Screens with masks, for the redaction check. */
  redacted: PlanScreen[]
  unredacted: boolean
}

const screenCode = /^SCR-\d{3,6}$/
const refCode = /^REF-\d{3,6}$/
/** A code is safe to put in a path only when it is exactly a stable code. */
export const safeCode = (code: unknown, kind: 'SCR' | 'REF'): string =>
  typeof code === 'string' && (kind === 'SCR' ? screenCode : refCode).test(code) ? code : ''

const withDefaults = (o: PackageOptions = {}) => ({
  includeOriginal: true,
  includeAnnotated: true,
  includeReferences: true,
  includeTokens: true,
  includeComponents: true,
  exclude: [] as string[],
  unredacted: false,
  ...o,
})

function frameOf(project: ProjectLike, code: string): Item | null {
  const intent = canonicalIntent(project)
  const key = Object.keys(intent.screens).find((k) => intent.screens[k].code === code)
  return (key && project.items.find((o) => o.type === 'frame' && String(o.id) === key)) || null
}

/** What the package will hold. Pure. */
const componentSpec = /^components\/CMP-\d{3,6}\.spec\.json$/

export function planPackage(project: ProjectLike, result: CompileResult, options: PackageOptions = {}): PackagePlan {
  const o = withDefaults(options)
  const intent = canonicalIntent(project)
  const files: PlanFile[] = []
  const add = (path: string, kind: PlanFile['kind'], on = true, code?: string) =>
    files.push({ path, kind, included: on && !o.exclude.includes(path), ...(code ? { code } : {}) })
  add('README.md', 'doc')
  add('instructions.md', 'doc')
  add('intent.json', 'data')
  add('acceptance-criteria.md', 'doc')
  add('design-tokens.json', 'data', o.includeTokens)
  const screens: PlanScreen[] = []
  for (const t of result.intent.targets || []) {
    const code = safeCode(t.screenId, 'SCR')
    const frame = code && frameOf(project, code)
    if (!frame) continue
    screens.push({ code, frame: String(frame.id), masks: redactionsForScreen(intent, String(frame.id)).length })
    add(`screens/${code}-original.png`, 'screen', o.includeOriginal, code)
    add(`screens/${code}-annotated.png`, 'annotated', o.includeAnnotated, code)
  }
  for (const r of result.intent.references || []) {
    const code = safeCode(r.code, 'REF')
    if (code) add(`references/${code}.png`, 'reference', o.includeReferences, code)
  }
  // M9: the compiler's component specifications, exactly as compiled. Paths come
  // from codes only; anything else the compiler might name is never packaged.
  const specs = Object.keys(result.files || {}).filter((k) => componentSpec.test(k)).sort()
  if (specs.length) for (const path of specs) add(path, 'data', o.includeComponents, path.slice(11, -10))
  else add('components/', 'folder', o.includeComponents)
  return { files, screens, redacted: screens.filter((s) => s.masks > 0), unredacted: o.unredacted }
}

/** Build the ZIP. Pure apart from rasterization (`raster`). Throws when the
 * compile result is not ready, so no caller can export around the gate. */
export async function buildPackage(
  project: ProjectLike,
  result: CompileResult,
  options: PackageOptions = {},
  raster: Rasterizer = canvasRasterizer,
): Promise<Uint8Array> {
  if (!result?.ready) throw new Error('Not ready to hand over: fix the errors and acknowledge the warnings first.')
  if (isOpaqueIntent(project.intent, project.items)) throw new Error('This sketch is read-only here, so it cannot be handed over.')
  const o = withDefaults(options)
  const intent = canonicalIntent(project)
  const plan = planPackage(project, result, options)
  const on = new Set(plan.files.filter((f) => f.included).map((f) => f.path))
  const mtime = new Date('2000-01-01T00:00:00Z')
  const files: Zippable = {}
  const put = (path: string, data: Uint8Array) => {
    if (on.has(path)) files[path] = [data, { mtime, level: path.endsWith('.png') ? 0 : 6 }]
  }
  put('README.md', strToU8(readme(project, result, plan)))
  put('instructions.md', strToU8(result.files['instructions.md']))
  put('intent.json', strToU8(result.files['intent.json']))
  put('acceptance-criteria.md', strToU8(result.files['acceptance-criteria.md']))
  if (o.includeTokens) {
    const rules = projectRules(intent, { proposed: false })
    put('design-tokens.json', strToU8(JSON.stringify(exportTokens(rules.rules, rules.conflicts), null, 2) + '\n'))
  }
  // Annotations the compiled spec speaks about, by code.
  const inSpec = new Set<string>([
    ...(result.intent.changes || []).map((c) => c.code),
    ...(result.intent.preserve || []).map((p) => (p as { code?: string }).code || ''),
  ])
  for (const s of plan.screens) {
    const frame = project.items.find((i) => String(i.id) === s.frame)!
    const masks = redactionsForScreen(intent, s.frame)
    const wantOriginal = on.has(`screens/${s.code}-original.png`)
    const wantAnnotated = on.has(`screens/${s.code}-annotated.png`)
    if (wantOriginal) {
      // Masks are baked unless this export was explicitly confirmed as a clean internal copy.
      const r = await raster.screen(project.items, frame, { masks: o.unredacted ? [] : masks, maxSide: o.maxSide })
      if (r) put(`screens/${s.code}-original.png`, r.png)
    }
    if (wantAnnotated) {
      const notes = intent.annotations.filter((a) => a.screen === s.frame && inSpec.has(a.code))
      // The annotated image never opts out of masks.
      const r = await raster.screen(project.items, frame, { masks, annotations: notes, maxSide: o.maxSide })
      if (r) put(`screens/${s.code}-annotated.png`, r.png)
    }
  }
  for (const f of plan.files) {
    if (f.kind !== 'reference' || !f.included) continue
    const ref = intent.references.find((r) => r.code === f.code)
    const layer = ref && project.items.find((i) => String(i.id) === ref.item)
    if (!layer) continue
    if (layer.type === 'frame') {
      const r = await raster.screen(project.items, layer, { masks: redactionsForScreen(intent, String(layer.id)), maxSide: o.maxSide })
      if (r) put(f.path, r.png)
    } else {
      const png = await raster.layer(layer)
      if (png) put(f.path, png)
    }
  }
  for (const f of plan.files) if (f.kind === 'data' && componentSpec.test(f.path)) put(f.path, strToU8(result.files[f.path]))
  // An empty folder when the sketch has no components.
  if (on.has('components/')) files['components/'] = [new Uint8Array(0), { mtime }]
  return zipSync(files)
}

/** The PDF brief: the instructions, then each screen's annotated image, masks baked. */
export async function buildBrief(
  project: ProjectLike,
  result: CompileResult,
  options: PackageOptions = {},
  raster: Rasterizer = canvasRasterizer,
): Promise<Blob> {
  if (!result?.ready) throw new Error('Not ready to hand over: fix the errors and acknowledge the warnings first.')
  const intent = canonicalIntent(project)
  const plan = planPackage(project, result, options)
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  const W = pdf.internal.pageSize.getWidth(),
    H = pdf.internal.pageSize.getHeight(),
    M = 40
  // The built-in PDF fonts hold Latin-1 only, so anything else becomes "?".
  const latin = (s: string) => s.replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?')
  let y = M
  const line = (text: string, size = 10, bold = false) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    for (const l of pdf.splitTextToSize(latin(text), W - 2 * M) as string[]) {
      if (y > H - M) {
        pdf.addPage()
        y = M
      }
      pdf.text(l, M, y)
      y += size * 1.4
    }
  }
  line('Handover brief', 18, true)
  line(`Mode: ${result.mode}`, 10)
  y += 8
  for (const l of result.files['instructions.md'].split('\n').slice(0, 800)) line(l.replace(/^#+\s*/, ''), /^#/.test(l) ? 12 : 10, /^#/.test(l))
  const inSpec = new Set<string>([
    ...(result.intent.changes || []).map((c) => c.code),
    ...(result.intent.preserve || []).map((p) => (p as { code?: string }).code || ''),
  ])
  for (const s of plan.screens) {
    const frame = project.items.find((i) => String(i.id) === s.frame)!
    const notes = intent.annotations.filter((a) => a.screen === s.frame && inSpec.has(a.code))
    const r = await raster.screen(project.items, frame, {
      masks: redactionsForScreen(intent, s.frame),
      annotations: notes,
      maxSide: 1600,
    })
    if (!r) continue
    pdf.addPage()
    y = M
    line(s.code + ' annotated', 14, true)
    const k = Math.min((W - 2 * M) / r.width, (H - y - M) / r.height)
    pdf.addImage(r.png, 'PNG', M, y, r.width * k, r.height * k, s.code, 'FAST')
  }
  return pdf.output('blob')
}

/** README for the package. Free text is escaped; codes and counts are plain. */
function readme(project: ProjectLike, result: CompileResult, plan: PackagePlan): string {
  const name = md((project as { name?: unknown }).name || 'Untitled')
  const list = plan.files.filter((f) => f.included).map((f) => '- `' + f.path + '`')
  const masks = plan.redacted.map((s) => `- ${s.code}: ${s.masks} redaction${s.masks > 1 ? 's' : ''}`)
  return [
    `# ${name}`,
    '',
    `Visual direction handover, compiled in ${result.mode} mode.`,
    '',
    '## Contents',
    '',
    ...list,
    '',
    '## Redaction',
    '',
    plan.unredacted
      ? '**Internal copy.** The `-original.png` files in this package are NOT redacted. Do not share it outside the team. The `-annotated.png` files are redacted.'
      : 'Every screen image in this package has its redactions baked in.',
    ...(masks.length ? ['', ...masks] : []),
    '',
    '## Codes',
    '',
    'Codes such as SCR-001, ANN-004 and REF-002 mean the same in every file and on the canvas.',
    '',
  ].join('\n')
}

/** Escape free text for a Markdown line (the M4 sink contract). */
function md(text: unknown): string {
  return String(text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\\`*_{}[\]()#+\-!<>|&]/g, '\\$&')
    .slice(0, 200)
}

/** Download bytes or a blob in the browser. */
export function download(name: string, data: Uint8Array | Blob, type = 'application/zip'): void {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
