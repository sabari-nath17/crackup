#!/usr/bin/env node
// Crackup MCP server (Milestone 8). A local stdio server over one project.
//
// - The schema and compiler are imported directly from src/ (erasable TS), so
//   nothing is duplicated. Every read of intent goes through `compile`.
// - Every tool call needs the per-project token (`<project>.token`, made by the
//   `token` command), as the `token` argument or the CRACKUP_TOKEN environment
//   variable of this process.
// - The server never writes the project file. Its only write is the staging file
//   `<project>.reports.json`, for implementation reports and review artifacts.
// - get_screen and reference images never return pixels that a redaction may
//   cover: M6's baking is a browser operation, so the server refuses instead.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { createHash, timingSafeEqual } from 'node:crypto'
import { basename, dirname, extname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'

import { compile } from '../src/compiler.ts'
import { canonicalIntent, canonicalProject } from '../src/intent.ts'
import {
  cleanNote,
  emptyReports,
  imageMime,
  parseReportsFile,
  reportLimits,
  reportStatuses,
} from '../src/agentReports.ts'

const maxProjectBytes = 100 * 1024 * 1024

export const tokenPathFor = (projectPath) => {
  const dir = dirname(projectPath)
  return resolve(dir, basename(projectPath, extname(projectPath)) + '.token')
}
export const reportsPathFor = (projectPath) => {
  const dir = dirname(projectPath)
  return resolve(dir, basename(projectPath, extname(projectPath)) + '.reports.json')
}

/** Read a project from a .crackup file or from a handover ZIP that carries one. */
export async function readProjectFile(path) {
  const bytes = await readFile(path)
  if (bytes.length > maxProjectBytes) throw new Error('Project file is larger than 100 MB.')
  let text
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(new Uint8Array(bytes), { filter: (f) => f.originalSize < maxProjectBytes })
    const name = Object.keys(files).find((n) => /(^|\/)[^/]*\.crackup$/i.test(n) && !n.includes('..'))
    if (!name) throw new Error('This ZIP does not contain a .crackup project file.')
    text = Buffer.from(files[name]).toString('utf8')
  } else text = bytes.toString('utf8')
  let project
  try {
    project = JSON.parse(text)
  } catch {
    throw new Error('This file is not a valid Crackup project.')
  }
  if (!project || typeof project !== 'object' || !Array.isArray(project.items) || typeof project.name !== 'string')
    throw new Error('This file is not a valid Crackup project.')
  return canonicalProject(project)
}

const hash = (s) => createHash('sha256').update(String(s)).digest()
const same = (a, b) => timingSafeEqual(hash(a), hash(b))
const ok = (data, extra = []) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }, ...extra] })
class Refusal extends Error {}
const refuse = (m) => {
  throw new Refusal(m)
}

const tokenProp = { type: 'string', description: 'Project token (or set CRACKUP_TOKEN for the server process).' }
const tool = (name, description, properties = {}, required = []) => ({
  name,
  description,
  inputSchema: { type: 'object', properties: { token: tokenProp, ...properties }, required },
})
const screenProp = { screenCode: { type: 'string', description: 'Screen code, such as SCR-001.' } }

export const tools = [
  tool('list_projects', 'List the project this server was started for.'),
  tool('get_project_context', 'Project summary, screens, scope and whether the handover is ready.'),
  tool('list_screens', 'Screens with route, platform, viewport and annotation counts.'),
  tool('get_screen', 'A screen image and its metadata. Refused while redaction masks may cover it.', {
    ...screenProp,
  }, ['screenCode']),
  tool('get_annotations', 'Annotations as compiled: codes, regions, actions, strictness, status.', {
    ...screenProp,
    status: { type: 'string', enum: ['open', 'in_review', 'approved', 'reopened'] },
    action: { type: 'string' },
  }),
  tool('get_references', 'References with the traits to adopt. Images only with referenceCode, and never when redacted or cropped.', {
    referenceCode: { type: 'string' },
  }),
  tool('get_component_spec', 'Component specifications: props changed from upstream, states, motion and instances.', { componentCode: { type: 'string' } }),
  tool('get_design_rules', 'Approved design rules and what to avoid.', { category: { type: 'string' } }),
  tool('get_protected_regions', 'Preserve regions: protections and protected properties.', { ...screenProp }),
  tool('get_pending_changes', 'Open and reopened annotations, with the Preserve regions that travel with them.', {
    ...screenProp,
  }),
  tool(
    'report_implementation',
    'Report status keyed by annotation code. Written to the staging file only; the user imports it.',
    {
      report: {
        type: 'object',
        description: 'Map of ANN code to { status: completed | blocked | skipped, note? }.',
        additionalProperties: {
          type: 'object',
          properties: { status: { type: 'string', enum: [...reportStatuses] }, note: { type: 'string' } },
          required: ['status'],
        },
      },
    },
    ['report'],
  ),
  tool(
    'submit_review_artifact',
    'Stage an updated screenshot (PNG, JPEG or WebP, base64) for Implementation Review. Staging file only.',
    {
      screenCode: screenProp.screenCode,
      image: { type: 'string', description: 'Base64 image data or a data: URL.' },
      note: { type: 'string' },
    },
    ['screenCode', 'image'],
  ),
]

export class CrackupServer {
  constructor(projectPath, token, env = process.env) {
    this.projectPath = resolve(projectPath)
    this.reportsPath = reportsPathFor(this.projectPath)
    this.token = token
    this.env = env
    this.server = new Server({ name: 'crackup', version: '1.0.0' }, { capabilities: { tools: {} } })
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
    this.server.setRequestHandler(CallToolRequestSchema, (req) => this.call(req.params.name, req.params.arguments))
    this.queue = Promise.resolve()
  }

  authorize(args) {
    const given = typeof args?.token === 'string' && args.token ? args.token : this.env.CRACKUP_TOKEN
    if (typeof given !== 'string' || !given || !same(given, this.token))
      refuse('Unauthorized: a valid project token is required. Run `crackup-mcp token <project>` and pass it as `token` or CRACKUP_TOKEN.')
  }

  async call(name, rawArgs) {
    try {
      const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
      this.authorize(args)
      const handler = Object.hasOwn(this.handlers, name) ? this.handlers[name] : null
      if (!handler) refuse(`Unknown tool: ${name}`)
      return await handler.call(this, args)
    } catch (e) {
      const message = e instanceof Refusal ? e.message : 'Internal error: ' + (e?.message || e)
      return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: message }, null, 2) }] }
    }
  }

  async load() {
    const project = await readProjectFile(this.projectPath)
    return { project, intent: canonicalIntent(project) }
  }

  frameOf(intent, project, code) {
    const entry = Object.entries(intent.screens).find(([, s]) => s.code === code)
    if (!entry) refuse(`Screen ${code} not found.`)
    const frame = project.items.find((it) => String(it.id) === entry[0])
    if (!frame) refuse(`Screen ${code} has no frame.`)
    return { id: entry[0], frame, meta: entry[1] }
  }

  /** The compiled view every read is served from. */
  async compiled(options, extra = {}) {
    const { project, intent } = await this.load()
    const result = compile(project, options)
    const issues = (list) => list.map(({ target, ...rest }) => rest)
    return {
      project,
      intent,
      result,
      status: {
        ready: result.ready,
        errors: issues(result.errors),
        warnings: issues(result.warnings),
        ...extra,
      },
    }
  }

  /** A redaction that may cover this frame: it names the frame or its code, or
   * names nothing at all. Both the stored and the canonical records count, since
   * canonicalization drops a field it does not know (an empty screen names nothing). */
  covered(intent, frameId, code, raw) {
    const list = [...(Array.isArray(raw?.redactions) ? raw.redactions : []), ...(intent.redactions || [])]
    return list.some((r) => {
      const where = r?.screen || r?.frame || r?.target
      return !where || String(where) === String(frameId) || where === code
    })
  }

  handlers = {
    async list_projects() {
      const { project } = await this.load()
      return ok({ projects: [{ id: String(project.id), name: project.name, file: basename(this.projectPath) }] })
    },

    async get_project_context() {
      const { result, status, intent } = await this.compiled({ mode: 'project' })
      const s = result.intent
      return ok({
        project: s.project,
        scope: 'Full project',
        counts: {
          screens: s.targets.length,
          annotations: s.changes.length,
          preserve: s.preserve.length,
          references: s.references.length,
          rules: s.designRules.rules.length,
          avoid: s.designRules.avoid.length,
          acceptanceCriteria: s.acceptanceCriteria.length,
          redactions: (intent.redactions || []).length,
        },
        screens: s.targets.map((t) => ({ code: t.screenId, name: t.name, route: t.route, platform: t.platform })),
        task: s.task,
        ...status,
      })
    },

    async list_screens() {
      const { result, status } = await this.compiled({ mode: 'project' })
      const count = new Map()
      for (const c of [...result.intent.changes, ...result.intent.preserve]) count.set(c.screenId, (count.get(c.screenId) || 0) + 1)
      return ok({
        screens: result.intent.targets.map((t) => ({ ...t, code: t.screenId, annotationCount: count.get(t.screenId) || 0 })),
        ...status,
      })
    },

    async get_screen({ screenCode }) {
      const { project, intent, result } = await this.compiled({ mode: 'project' })
      const { id, frame, meta } = this.frameOf(intent, project, screenCode)
      if (this.covered(intent, id, screenCode, project.intent))
        refuse(`Redaction is required for ${screenCode}: this server cannot bake masks, so it returns no pixels. Export the handover from Crackup instead.`)
      const cx = (o) => o.x + o.w / 2,
        cy = (o) => o.y + o.h / 2
      const images = project.items.filter(
        (it) => it.type === 'image' && cx(it) >= frame.x && cx(it) <= frame.x + frame.w && cy(it) >= frame.y && cy(it) <= frame.y + frame.h,
      )
      const data = images.find((i) => typeof i.src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(i.src))
      const target = result.intent.targets.find((t) => t.screenId === screenCode)
      const info = {
        code: screenCode,
        target,
        redacted: false,
        imageLayers: images.length,
        hasImage: !!data,
        note: images.length > 1 ? 'Several images sit on this screen; the first is returned.' : undefined,
      }
      if (!data) return ok({ ...info, note: 'This screen has no embedded raster image.' })
      const [head, body] = data.src.split(',')
      return ok(info, [{ type: 'image', data: body, mimeType: head.slice(5, head.indexOf(';')) }])
    },

    async get_annotations({ screenCode, status, action }) {
      const { result, status: st } = await this.compiled({ mode: 'project' })
      let list = result.intent.changes
      if (screenCode) {
        if (!result.intent.targets.some((t) => t.screenId === screenCode)) refuse(`Screen ${screenCode} not found.`)
        list = list.filter((c) => c.screenId === screenCode)
      }
      if (status) list = list.filter((c) => c.status === status)
      if (action) list = list.filter((c) => c.action === action)
      // Preserve annotations compile into `preserve`, not `changes`.
      let preserve = result.intent.preserve
      if (screenCode) preserve = preserve.filter((p) => p.screenId === screenCode)
      if (status || (action && action !== 'Preserve')) preserve = []
      return ok({ annotations: list, preserve, ...st })
    },

    async get_references({ referenceCode }) {
      const { project, intent, result, status } = await this.compiled({ mode: 'project' })
      let refs = result.intent.references
      if (referenceCode) {
        refs = refs.filter((r) => r.code === referenceCode)
        if (!refs.length) refuse(`Reference ${referenceCode} not found.`)
      }
      const images = []
      let withheld
      if (referenceCode) {
        const rec = intent.references.find((r) => r.code === referenceCode)
        const item = project.items.find((it) => String(it.id) === String(rec?.item))
        if (rec?.crop) withheld = 'cropped: the full image is withheld so the excluded area stays private'
        else if ((intent.redactions || []).length || (Array.isArray(project.intent?.redactions) && project.intent.redactions.length)) withheld = 'redactions exist, and this server cannot bake them'
        else if (typeof item?.src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(item.src)) {
          const [head, body] = item.src.split(',')
          images.push({ type: 'image', data: body, mimeType: head.slice(5, head.indexOf(';')) })
        }
      }
      return ok({ references: refs, imageWithheld: withheld, ...status }, images)
    },

    // M9: the compiler's component mode, served unchanged (codes only, never internal IDs).
    async get_component_spec({ componentCode }) {
      let components
      if (componentCode != null) {
        const { intent } = await this.load()
        const c = typeof componentCode === 'string' ? intent.components.find((x) => x.code === componentCode) : null
        if (!c) refuse(`Component ${String(componentCode).slice(0, 20)} not found.`)
        components = [c.id]
      }
      const { result, status } = await this.compiled({ mode: 'component', ...(components ? { components } : {}) })
      return ok({ components: result.intent.components || [], ...status })
    },

    async get_design_rules({ category }) {
      const { result, status } = await this.compiled({ mode: 'rules' })
      let rules = result.intent.designRules.rules
      if (category) rules = rules.filter((r) => r.category === category)
      return ok({ rules, avoid: category ? [] : result.intent.designRules.avoid, ...status })
    },

    async get_protected_regions({ screenCode }) {
      const { result, status } = await this.compiled({ mode: 'project' })
      let list = result.intent.preserve
      if (screenCode) {
        if (!result.intent.targets.some((t) => t.screenId === screenCode)) refuse(`Screen ${screenCode} not found.`)
        list = list.filter((p) => p.screenId === screenCode)
      }
      return ok({ protected: list, ...status })
    },

    async get_pending_changes({ screenCode }) {
      const { project, intent } = await this.load()
      let screens
      if (screenCode) screens = [this.frameOf(intent, project, screenCode).id]
      const { result, status } = await this.compiled({ mode: 'revision', ...(screens ? { screens } : {}) })
      const pending = result.intent.changes.filter((c) => c.status === 'open' || c.status === 'reopened')
      return ok({ pending, count: pending.length, preserve: result.intent.preserve, ...status })
    },

    async report_implementation({ report }) {
      if (!report || typeof report !== 'object' || Array.isArray(report)) refuse('`report` must map annotation codes to statuses.')
      const { intent, project } = await this.load()
      const known = new Set(intent.annotations.map((a) => a.code))
      const entries = Object.entries(report)
      if (!entries.length || entries.length > reportLimits.codes) refuse('Report between 1 and 500 annotation codes.')
      const now = new Date().toISOString()
      const next = {}
      for (const [code, e] of entries) {
        if (!known.has(code)) refuse(`Unknown annotation code: ${String(code).slice(0, 20)}`)
        if (!e || typeof e !== 'object' || !reportStatuses.includes(e.status)) refuse(`Invalid status for ${code}. Use completed, blocked or skipped.`)
        next[code] = { status: e.status, note: cleanNote(e.note), at: now }
      }
      return this.stage(project, (file) => {
        Object.assign(file.reports, next)
      }, { reported: Object.keys(next).sort() })
    },

    async submit_review_artifact({ screenCode, image, note }) {
      const { project, intent } = await this.load()
      this.frameOf(intent, project, screenCode)
      if (typeof image !== 'string') refuse('`image` must be base64 or a data URL.')
      const body = image.startsWith('data:') ? image.slice(image.indexOf(',') + 1) : image
      if (body.length > (reportLimits.artifactBytes * 4) / 3 + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) refuse('The image is not valid base64 or is too large (6 MB limit).')
      const mime = imageMime(Buffer.from(body, 'base64').subarray(0, 16))
      if (!mime) refuse('The image must be a PNG, JPEG or WebP.')
      return this.stage(project, (file) => {
        if (file.artifacts.length >= reportLimits.artifacts) refuse('The staging file already holds 20 review artifacts. Import them in Crackup first.')
        file.artifacts.push({ screen: screenCode, mime, data: body, note: cleanNote(note), at: new Date().toISOString() })
      }, { artifactsStaged: 1, screen: screenCode })
    },
  }

  /** The only write: merge into `<project>.reports.json`, atomically, one at a time. */
  stage(project, mutate, summary) {
    const run = async () => {
      let file = emptyReports(String(project.id))
      try {
        const parsed = parseReportsFile(await readFile(this.reportsPath, 'utf8'))
        if (parsed.ok) file = { ...parsed.file, project: String(project.id) }
      } catch {}
      mutate(file)
      const text = JSON.stringify(file)
      if (text.length > reportLimits.file) refuse('The staging file is full. Import it in Crackup first.')
      const tmp = this.reportsPath + '.tmp'
      await writeFile(tmp, text)
      await rename(tmp, this.reportsPath)
      return ok({ staged: true, file: basename(this.reportsPath), ...summary, note: 'Staged for the user to import in Crackup. The project file is not modified.' })
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }
}

export async function main(argv = process.argv.slice(2)) {
  const path = argv[0]
  if (!path) {
    console.error('Usage: node mcp/server.mjs <project.crackup | handover.zip>')
    process.exit(2)
  }
  const projectPath = resolve(path)
  let token
  try {
    token = (await readFile(tokenPathFor(projectPath), 'utf8')).trim()
  } catch {
    console.error(`No token for this project. Run: node mcp/cli.mjs token ${path}`)
    process.exit(2)
  }
  if (!token) process.exit(2)
  try {
    await readProjectFile(projectPath)
  } catch (e) {
    console.error(e.message)
    process.exit(2)
  }
  const crackup = new CrackupServer(projectPath, token)
  await crackup.server.connect(new StdioServerTransport())
  console.error('Crackup MCP server on stdio for', basename(projectPath))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
