// Handover package builder (Milestone 6): pure ZIP packaging of compiled specs,
// screens with redactions baked, references, tokens and components. Gates on
// result.ready. No React or DOM, so Node and MCP can share it.
// Uses fflate for ZIP generation.
import { strToU8, zipSync, strFromU8 } from 'fflate'
import type { CompileResult } from './compiler.ts'
import type { Intent, Item, ProjectLike } from './intent.ts'
import { projectRules, ruleConflicts, canonicalIntent } from './intent.ts'
import { bakeRedactions, redactionsForScreen } from './redact.ts'
import { exportTokens } from './memory.ts'
import { isRaster } from './safeData.js'

export interface PackageOptions {
  /** Include original (clean) screen PNGs. */
  includeOriginal?: boolean
  /** Include annotated screen PNGs. */
  includeAnnotated?: boolean
  /** Include reference PNGs. */
  includeReferences?: boolean
  /** Include design tokens JSON. */
  includeTokens?: boolean
  /** Include components (empty directory for now, M9 will fill it). */
  includeComponents?: boolean
  /** Explicit confirmation for clean exports when redactions exist. */
  confirmUnredacted?: boolean
}

export interface PackageFile {
  path: string
  included: boolean
}

export interface PackagePlan {
  files: PackageFile[]
  redactionStatus: {
    screensWithRedactions: { screenId: string; code: string; count: number }[]
    needsConfirmation: boolean
  }
}

/** Sanitize a code like "SCR-001" into a safe filename component. Never use free text. */
function sanitizeCode(code: string): string {
  return code.replace(/[^A-Za-z0-9-]/g, '_')
}

/** Build the package plan showing what files will be included. */
export function buildPackagePlan(
  project: ProjectLike,
  result: CompileResult,
  options: PackageOptions = {}
): PackagePlan {
  const opts = {
    includeOriginal: true,
    includeAnnotated: true,
    includeReferences: true,
    includeTokens: true,
    includeComponents: false,
    ...options,
  }

  const files: PackageFile[] = []

  // Core files (always included)
  files.push({ path: 'README.md', included: true })
  files.push({ path: 'instructions.md', included: true })
  files.push({ path: 'intent.json', included: true })
  files.push({ path: 'acceptance-criteria.md', included: true })

  // Design tokens
  if (opts.includeTokens) {
    files.push({ path: 'design-tokens.json', included: true })
  }

  // Screen files
  const screens = result.intent.targets || []
  for (const screen of screens) {
    const code = sanitizeCode(screen.screenId)
    if (opts.includeOriginal) {
      files.push({ path: `screens/${code}-original.png`, included: true })
    }
    if (opts.includeAnnotated) {
      files.push({ path: `screens/${code}-annotated.png`, included: true })
    }
  }

  // Reference files
  const references = result.intent.references || []
  for (const ref of references) {
    if (opts.includeReferences) {
      const code = sanitizeCode(ref.code)
      files.push({ path: `references/${code}.png`, included: true })
    }
  }

  // Components directory (placeholder for M9)
  if (opts.includeComponents) {
    files.push({ path: 'components/.gitkeep', included: true })
  }

  // Check redaction status
  const projectIntent = canonicalIntent(project)
  const screensWithRedactions = screens
    .map((s) => {
      const redactions = redactionsForScreen(projectIntent, s.screenId)
      return { screenId: s.screenId, code: s.screenId, count: redactions.length }
    })
    .filter((s) => s.count > 0)

  const needsConfirmation = screensWithRedactions.length > 0 && opts.includeOriginal && !opts.confirmUnredacted

  return {
    files,
    redactionStatus: {
      screensWithRedactions,
      needsConfirmation,
    },
  }
}

/** Build the complete handover package as a ZIP file. Pure apart from rasterization.
 * Gates on result.ready. */
export async function buildPackage(
  project: ProjectLike,
  result: CompileResult,
  options: PackageOptions = {}
): Promise<Uint8Array> {
  if (!result.ready) {
    throw new Error('Cannot build package: compilation has unacknowledged errors or warnings.')
  }

  const opts = {
    includeOriginal: true,
    includeAnnotated: true,
    includeReferences: true,
    includeTokens: true,
    includeComponents: false,
    ...options,
  }

  const intent = canonicalIntent(project)
  const items = project.items || []

  // Check redaction confirmation requirement
  const plan = buildPackagePlan(project, result, options)
  if (plan.redactionStatus.needsConfirmation) {
    throw new Error(
      'Screens have redactions. Confirm exporting clean originals or disable includeOriginal.'
    )
  }

  // Build file map for ZIP
  const files: Record<string, Uint8Array> = {}

  // Add README
  files['README.md'] = strToU8(buildReadme(project, result))

  // Add compiled files
  files['instructions.md'] = strToU8(result.files['instructions.md'])
  files['intent.json'] = strToU8(result.files['intent.json'])
  files['acceptance-criteria.md'] = strToU8(result.files['acceptance-criteria.md'])

  // Add design tokens if requested
  if (opts.includeTokens) {
    const rulesOut = projectRules(intent, { proposed: false })
    const tokens = exportTokens(rulesOut.rules, rulesOut.conflicts)
    files['design-tokens.json'] = strToU8(JSON.stringify(tokens, null, 2))
  }

  // Add screen images
  const screens = result.intent.targets || []
  for (const screen of screens) {
    const frameId = screen.screenId
    const frame = items.find((item) => String(item.id) === frameId && item.type === 'frame')
    if (!frame) continue

    const image = items.find((item) => item.parent === frame.id && isRaster(item))
    if (!image || !image.data) continue

    const code = sanitizeCode(screen.screenId)
    const redactions = redactionsForScreen(intent, frameId)

    // Original (clean or redacted)
    if (opts.includeOriginal) {
      const originalData = redactions.length > 0
        ? await bakeRedactions(image.data as string, redactions, frame.w, frame.h)
        : (image.data as string)
      files[`screens/${code}-original.png`] = dataURLToUint8Array(originalData)
    }

    // Annotated (with annotation overlays and redactions)
    if (opts.includeAnnotated) {
      // For now, same as original since we don't render annotation overlays yet
      // M6 contract says "annotation overlay rendered for the annotated version only"
      // This would need canvas overlay rendering logic from the main app
      const annotatedData = redactions.length > 0
        ? await bakeRedactions(image.data as string, redactions, frame.w, frame.h)
        : (image.data as string)
      files[`screens/${code}-annotated.png`] = dataURLToUint8Array(annotatedData)
    }
  }

  // Add reference images
  if (opts.includeReferences) {
    const references = result.intent.references || []
    for (const ref of references) {
      const refItem = intent.references?.find((r: any) => r.code === ref.code)
      if (!refItem) continue

      const layer = items.find((item) => String(item.id) === refItem.item)
      if (!layer) continue

      const image = isRaster(layer) ? layer : items.find((item) => item.parent === layer.id && isRaster(item))
      if (!image || !image.data) continue

      const code = sanitizeCode(ref.code)
      files[`references/${code}.png`] = dataURLToUint8Array(image.data as string)
    }
  }

  // Add components placeholder
  if (opts.includeComponents) {
    files['components/.gitkeep'] = strToU8('')
  }

  // Create ZIP
  return zipSync(files, { level: 6 })
}

/** Convert data URL to Uint8Array. */
function dataURLToUint8Array(dataURL: string): Uint8Array {
  const base64 = dataURL.split(',')[1]
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/** Build README content for the package. Escapes free text per sink contract. */
function buildReadme(project: ProjectLike, result: CompileResult): string {
  const projectName = mdLine((project as any).name || 'Untitled')
  const mode = result.mode

  return `# ${projectName}

Visual direction handover package, compiled in ${mode} mode.

## Contents

- \`instructions.md\` — Implementation instructions grouped by screen and annotation
- \`intent.json\` — Machine-readable design intent graph
- \`acceptance-criteria.md\` — Verification checklist
- \`design-tokens.json\` — W3C design tokens
- \`screens/\` — Screen images (original and annotated with redactions applied)
- \`references/\` — Visual reference images
- \`components/\` — Component specifications (placeholder for Milestone 9)

## Notes

- All screen exports have redactions baked in (no opt-out).
- Codes like SCR-001, ANN-004, REF-002 appear identically in all files and on the canvas.
- For responsive specifications, see the \`responsive\` section in intent.json.

## Usage

Share this package with AI coding agents via:
- Direct file upload to Claude Code, Cursor, or similar tools
- MCP server connectivity (see Milestone 8)
- Copy instructions.md and acceptance-criteria.md into a chat prompt

Generated by Crackup visual direction workspace.
`
}

/** Escape text for Markdown output per M4 sink contract. */
function mdLine(text: string): string {
  return String(text || '')
    .replace(/[\\`*_{}[\]()#+\-!<>|]/g, '\\$&')
    .replace(/\n/g, ' ')
    .slice(0, 500)
}

/** Download a ZIP file in the browser. */
export function downloadZIP(filename: string, data: Uint8Array): void {
  const blob = new Blob([data as any], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
