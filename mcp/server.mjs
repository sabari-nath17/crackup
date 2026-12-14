#!/usr/bin/env node
// Crackup MCP Server - stdio JSON-RPC 2.0 server for AI agent connectivity
// Imports intent.ts and compiler.ts directly (erasable TypeScript)
// Never writes to project files - only to staging files

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, basename } from 'node:path'
import { ungzip } from 'pako'

// Import intent and compiler directly (erasable TS)
import { compile } from '../src/compiler.ts'
import {
  canonicalIntent,
  canonicalProject,
  ensureScreens,
  emptyIntent,
} from '../src/intent.ts'

class CrackupMCPServer {
  constructor() {
    this.server = new Server(
      {
        name: 'crackup-mcp-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    )

    this.projectPath = null
    this.project = null
    this.projectToken = null
    this.reportsPath = null
    this.stagingDir = null

    this.setupToolHandlers()
    this.setupErrorHandling()
  }

  async loadProject(path) {
    const content = await readFile(path, 'utf8')
    const data = JSON.parse(content)

    // Handle .crackup file format (may be compressed)
    if (data.compressed) {
      const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0))
      const uncompressed = ungzip(bytes, { to: 'string' })
      this.project = JSON.parse(uncompressed)
    } else {
      this.project = data
    }

    // Canonicalize the project
    this.project = canonicalProject(this.project)

    // Set up paths
    const dir = dirname(path)
    const name = basename(path, '.crackup')
    this.reportsPath = resolve(dir, `${name}.reports.json`)
    this.stagingDir = resolve(dir, `${name}.staging`)

    return this.project
  }

  async loadToken(path) {
    if (!existsSync(path)) {
      throw new Error(`Token file not found: ${path}. Run 'npm run token' to generate one.`)
    }
    const content = await readFile(path, 'utf8')
    this.projectToken = content.trim()
  }

  verifyToken(providedToken) {
    if (!this.projectToken) {
      throw new Error('No project token configured')
    }
    if (providedToken !== this.projectToken) {
      throw new Error('Invalid token')
    }
  }

  setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'list_projects',
          description: 'List authorized projects',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_project_context',
          description: 'Retrieve high-level project summary and scope',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
            },
            required: ['token'],
          },
        },
        {
          name: 'list_screens',
          description: 'List captured screens with metadata',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_screen',
          description: 'Fetch screen image (with redactions baked) and metadata',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              screenCode: { type: 'string', description: 'Screen code (e.g., SCR-001)' },
              format: { type: 'string', enum: ['png', 'jpeg', 'webp'], default: 'png' },
            },
            required: ['token', 'screenCode'],
          },
        },
        {
          name: 'get_annotations',
          description: 'Fetch semantic annotations and coordinates',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              screenCode: { type: 'string', description: 'Filter to one screen (optional)' },
              status: {
                type: 'string',
                enum: ['open', 'in_review', 'approved', 'reopened'],
                description: 'Filter by status (optional)',
              },
              action: {
                type: 'string',
                description: 'Filter by action type (optional)',
              },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_references',
          description: 'Fetch reference assets and property adoption lists',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              referenceCode: { type: 'string', description: 'Fetch specific reference (optional)' },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_component_spec',
          description: 'Fetch component props, states, and dependencies (M9)',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              componentCode: { type: 'string', description: 'Component code (e.g., CMP-001)' },
            },
            required: ['token', 'componentCode'],
          },
        },
        {
          name: 'get_design_rules',
          description: 'Fetch approved design memory tokens and constraints',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              category: { type: 'string', description: 'Filter by category (optional)' },
              scope: {
                type: 'object',
                description: 'Filter by scope (optional)',
                properties: {
                  level: { type: 'string' },
                  target: { type: 'string' },
                },
              },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_protected_regions',
          description: 'Fetch explicit Preserve constraints',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              screenCode: { type: 'string', description: 'Filter to one screen (optional)' },
            },
            required: ['token'],
          },
        },
        {
          name: 'get_pending_changes',
          description: 'Fetch only open or reopened annotations',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              screenCode: { type: 'string', description: 'Filter to one screen (optional)' },
            },
            required: ['token'],
          },
        },
        {
          name: 'report_implementation',
          description: 'Submit structured status keyed by annotation code',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              report: {
                type: 'object',
                description: 'Status map keyed by annotation code',
                additionalProperties: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', enum: ['completed', 'blocked', 'skipped'] },
                    note: { type: 'string' },
                  },
                  required: ['status'],
                },
              },
            },
            required: ['token', 'report'],
          },
        },
        {
          name: 'submit_review_artifact',
          description: 'Upload updated screenshot for Implementation Review',
          inputSchema: {
            type: 'object',
            properties: {
              token: { type: 'string', description: 'Authentication token' },
              screenCode: { type: 'string', description: 'Screen code being revised' },
              image: { type: 'string', description: 'Base64-encoded image data or data URL' },
              format: { type: 'string', enum: ['png', 'jpeg', 'webp'], default: 'png' },
              note: { type: 'string', description: 'Implementation note (optional)' },
            },
            required: ['token', 'screenCode', 'image'],
          },
        },
      ],
    }))

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        const { name, arguments: args } = request.params

        // Verify token for all tools
        this.verifyToken(args.token)

        switch (name) {
          case 'list_projects':
            return await this.listProjects(args)
          case 'get_project_context':
            return await this.getProjectContext(args)
          case 'list_screens':
            return await this.listScreens(args)
          case 'get_screen':
            return await this.getScreen(args)
          case 'get_annotations':
            return await this.getAnnotations(args)
          case 'get_references':
            return await this.getReferences(args)
          case 'get_component_spec':
            return await this.getComponentSpec(args)
          case 'get_design_rules':
            return await this.getDesignRules(args)
          case 'get_protected_regions':
            return await this.getProtectedRegions(args)
          case 'get_pending_changes':
            return await this.getPendingChanges(args)
          case 'report_implementation':
            return await this.reportImplementation(args)
          case 'submit_review_artifact':
            return await this.submitReviewArtifact(args)
          default:
            throw new Error(`Unknown tool: ${name}`)
        }
      } catch (error) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: error.message }, null, 2),
            },
          ],
          isError: true,
        }
      }
    })
  }

  async listProjects() {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              projects: [
                {
                  id: this.project.id,
                  name: this.project.name,
                  path: this.projectPath,
                },
              ],
            },
            null,
            2
          ),
        },
      ],
    }
  }

  async getProjectContext() {
    const intent = this.project.intent || emptyIntent()
    const screens = Object.keys(intent.screens || {})
    const annotations = intent.annotations || []
    const references = intent.references || []

    const screenList = screens.map((frameId) => {
      const screen = intent.screens[frameId]
      const frame = this.project.items.find((it) => it.id === frameId)
      return {
        code: screen.code,
        name: screen.name || (frame ? frame.name : frameId),
        route: screen.route,
      }
    })

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              project: {
                name: this.project.name,
                screenCount: screens.length,
                annotationCount: annotations.length,
                referenceCount: references.length,
              },
              screens: screenList,
              scope: 'Full project',
            },
            null,
            2
          ),
        },
      ],
    }
  }

  async listScreens() {
    const intent = this.project.intent || emptyIntent()
    const screens = []

    for (const [frameId, screenData] of Object.entries(intent.screens || {})) {
      const frame = this.project.items.find((it) => it.id === frameId)
      if (!frame) continue

      const annotationCount = (intent.annotations || []).filter((ann) => ann.screen === frameId)
        .length

      screens.push({
        code: screenData.code,
        name: screenData.name || frame.name,
        route: screenData.route,
        platform: screenData.platform,
        viewport: screenData.viewport,
        device: screenData.device,
        theme: screenData.theme,
        breakpoint: screenData.breakpoint,
        annotationCount,
        hasRevisions: false, // M7
      })
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ screens }, null, 2),
        },
      ],
    }
  }

  async getScreen(args) {
    const { screenCode, format = 'png' } = args
    const intent = this.project.intent || emptyIntent()

    // Find screen by code
    const screenEntry = Object.entries(intent.screens || {}).find(
      ([_, s]) => s.code === screenCode
    )
    if (!screenEntry) {
      throw new Error(`Screen ${screenCode} not found`)
    }

    const [frameId, screenData] = screenEntry
    const frame = this.project.items.find((it) => it.id === frameId)
    if (!frame) {
      throw new Error(`Frame ${frameId} not found`)
    }

    // Find the image inside the frame
    const image = this.project.items.find(
      (it) => it.type === 'image' && it.x >= frame.x && it.y >= frame.y && it.x + it.w <= frame.x + frame.w
    )

    // Check for redactions
    const redactions = (intent.redactions || []).filter((r) => r.screen === frameId)
    const hasRedactions = redactions.length > 0

    if (hasRedactions) {
      // M6 would bake redactions here. For now, return error if redactions exist
      throw new Error('Redaction baking not yet implemented (requires M6)')
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              code: screenCode,
              name: screenData.name || frame.name,
              route: screenData.route,
              platform: screenData.platform,
              viewport: screenData.viewport,
              device: screenData.device,
              theme: screenData.theme,
              breakpoint: screenData.breakpoint,
              size: { width: frame.w, height: frame.h },
              image: {
                data: image ? image.src : null,
                format: format,
                width: frame.w,
                height: frame.h,
                redacted: hasRedactions,
              },
              metadata: {
                captured: new Date(this.project.updated || Date.now()).toISOString(),
                source: 'crackup',
              },
              domContext: {
                selectors: {},
              },
            },
            null,
            2
          ),
        },
      ],
    }
  }

  async getAnnotations(args) {
    const { screenCode, status, action } = args
    const intent = this.project.intent || emptyIntent()
    let annotations = intent.annotations || []

    // Filter by screen if specified
    if (screenCode) {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([_, s]) => s.code === screenCode
      )
      if (!screenEntry) {
        throw new Error(`Screen ${screenCode} not found`)
      }
      const [frameId] = screenEntry
      annotations = annotations.filter((ann) => ann.screen === frameId)
    }

    // Filter by status if specified
    if (status) {
      annotations = annotations.filter((ann) => ann.status === status)
    }

    // Filter by action if specified
    if (action) {
      annotations = annotations.filter((ann) => ann.action === action)
    }

    // Transform to output format
    const result = annotations.map((ann) => {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([frameId]) => frameId === ann.screen
      )
      const screenCode = screenEntry ? screenEntry[1].code : null
      const frame = this.project.items.find((it) => it.id === ann.screen)

      const pixels = frame
        ? {
            x: Math.round(ann.region[0] * frame.w),
            y: Math.round(ann.region[1] * frame.h),
            width: Math.round(ann.region[2] * frame.w),
            height: Math.round(ann.region[3] * frame.h),
          }
        : { x: 0, y: 0, width: 0, height: 0 }

      return {
        code: ann.code,
        screenCode,
        action: ann.action,
        instruction: ann.text,
        strictness: ann.strict ? 'strict requirement' : 'flexible suggestion',
        priority: ann.priority,
        status: ann.status,
        region: {
          normalized: ann.region,
          pixels,
        },
        affects: ann.affects || [],
        protects: ann.protects || [],
        protectedProperties: ann.protectedProperties || [],
        references:
          (intent.links || [])
            .filter((link) => link.target.kind === 'annotation' && link.target.id === ann.id)
            .map((link) => {
              const ref = intent.references.find((r) => r.id === link.ref)
              return ref ? ref.code : null
            })
            .filter(Boolean) || [],
        protectedBy: [],
      }
    })

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ annotations: result }, null, 2),
        },
      ],
    }
  }

  async getReferences(args) {
    const { referenceCode } = args
    const intent = this.project.intent || emptyIntent()
    let references = intent.references || []

    // Filter by code if specified
    if (referenceCode) {
      references = references.filter((ref) => ref.code === referenceCode)
    }

    // Transform to output format
    const result = references.map((ref) => {
      const links = (intent.links || [])
        .filter((link) => link.ref === ref.id)
        .map((link) => {
          let targetCode = null
          if (link.target.kind === 'screen') {
            const screenEntry = Object.entries(intent.screens || {}).find(
              ([frameId]) => frameId === link.target.id
            )
            targetCode = screenEntry ? screenEntry[1].code : null
          } else if (link.target.kind === 'annotation') {
            const ann = (intent.annotations || []).find((a) => a.id === link.target.id)
            targetCode = ann ? ann.code : null
          }

          return {
            targetCode,
            targetType: link.target.kind,
            adopt: link.adopt || [],
            scope: link.scope,
            sentence: `Adopt ${link.adopt.join(', ')} from ${ref.code}. Preserve all other properties of ${targetCode}.`,
          }
        })

      // Get reference image if it's an item
      const item = this.project.items.find((it) => it.id === ref.item)
      let imageData = null
      if (item && item.type === 'image') {
        imageData = {
          data: item.src,
          format: 'png',
          width: item.w,
          height: item.h,
        }
      }

      return {
        code: ref.code,
        kind: ref.kind,
        title: ref.title,
        source: ref.source,
        cropped: !!ref.crop,
        image: imageData,
        links,
      }
    })

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ references: result }, null, 2),
        },
      ],
    }
  }

  async getComponentSpec() {
    // M9 feature
    throw new Error('Component specifications are not available until Milestone 9')
  }

  async getDesignRules(args) {
    const { category, scope } = args
    const intent = this.project.intent || emptyIntent()
    let rules = Object.values(intent.rules || {})

    // Filter by category if specified
    if (category) {
      rules = rules.filter((rule) => rule.category === category)
    }

    // Filter by scope if specified
    if (scope) {
      rules = rules.filter(
        (rule) => rule.scope.level === scope.level && rule.scope.target === scope.target
      )
    }

    // Separate negative rules
    const negativeRules = rules.filter((rule) => rule.category === 'negative')
    const regularRules = rules.filter((rule) => rule.category !== 'negative')

    // Transform to output format
    const result = {
      rules: regularRules
        .filter((rule) => rule.status === 'approved' && !rule.valueRemoved)
        .map((rule) => ({
          code: rule.code,
          category: rule.category,
          key: rule.key,
          value: rule.value,
          level: rule.scope.level,
          target: rule.scope.target,
          appliesTo: [], // Would be computed from effective rules
          status: rule.status,
        })),
      avoid: negativeRules.map((rule) => ({
        code: rule.code,
        value: rule.value,
        level: rule.scope.level,
        target: rule.scope.target,
      })),
      conflicts: [], // Would be computed from ruleConflicts
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    }
  }

  async getProtectedRegions(args) {
    const { screenCode } = args
    const intent = this.project.intent || emptyIntent()
    let annotations = (intent.annotations || []).filter((ann) => ann.action === 'Preserve')

    // Filter by screen if specified
    if (screenCode) {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([_, s]) => s.code === screenCode
      )
      if (!screenEntry) {
        throw new Error(`Screen ${screenCode} not found`)
      }
      const [frameId] = screenEntry
      annotations = annotations.filter((ann) => ann.screen === frameId)
    }

    // Transform to output format
    const result = annotations.map((ann) => {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([frameId]) => frameId === ann.screen
      )
      const screenCode = screenEntry ? screenEntry[1].code : null
      const frame = this.project.items.find((it) => it.id === ann.screen)

      const pixels = frame
        ? {
            x: Math.round(ann.region[0] * frame.w),
            y: Math.round(ann.region[1] * frame.h),
            width: Math.round(ann.region[2] * frame.w),
            height: Math.round(ann.region[3] * frame.h),
          }
        : { x: 0, y: 0, width: 0, height: 0 }

      return {
        code: ann.code,
        screenCode,
        instruction: ann.text,
        scopes: ann.protects || [],
        protectedProperties: ann.protectedProperties || [],
        region: {
          normalized: ann.region,
          pixels,
        },
      }
    })

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ protected: result }, null, 2),
        },
      ],
    }
  }

  async getPendingChanges(args) {
    const { screenCode } = args
    const intent = this.project.intent || emptyIntent()
    let annotations = (intent.annotations || []).filter(
      (ann) => ann.status === 'open' || ann.status === 'reopened'
    )

    // Filter by screen if specified
    if (screenCode) {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([_, s]) => s.code === screenCode
      )
      if (!screenEntry) {
        throw new Error(`Screen ${screenCode} not found`)
      }
      const [frameId] = screenEntry
      annotations = annotations.filter((ann) => ann.screen === frameId)
    }

    // Transform to output format (same as get_annotations)
    const result = annotations.map((ann) => {
      const screenEntry = Object.entries(intent.screens || {}).find(
        ([frameId]) => frameId === ann.screen
      )
      const screenCode = screenEntry ? screenEntry[1].code : null
      const frame = this.project.items.find((it) => it.id === ann.screen)

      const pixels = frame
        ? {
            x: Math.round(ann.region[0] * frame.w),
            y: Math.round(ann.region[1] * frame.h),
            width: Math.round(ann.region[2] * frame.w),
            height: Math.round(ann.region[3] * frame.h),
          }
        : { x: 0, y: 0, width: 0, height: 0 }

      return {
        code: ann.code,
        screenCode,
        action: ann.action,
        instruction: ann.text,
        status: ann.status,
        priority: ann.priority,
        strictness: ann.strict ? 'strict requirement' : 'flexible suggestion',
        region: {
          normalized: ann.region,
          pixels,
        },
        affects: ann.affects || [],
        references:
          (intent.links || [])
            .filter((link) => link.target.kind === 'annotation' && link.target.id === ann.id)
            .map((link) => {
              const ref = intent.references.find((r) => r.id === link.ref)
              return ref ? ref.code : null
            })
            .filter(Boolean) || [],
      }
    })

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ pending: result, count: result.length }, null, 2),
        },
      ],
    }
  }

  async reportImplementation(args) {
    const { report } = args

    // Write to staging file, never modify project file
    const reportData = {
      timestamp: new Date().toISOString(),
      report,
    }

    await writeFile(this.reportsPath, JSON.stringify(reportData, null, 2))

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              reportFile: this.reportsPath,
              annotationsReported: Object.keys(report).length,
            },
            null,
            2
          ),
        },
      ],
    }
  }

  async submitReviewArtifact(args) {
    const { screenCode, image, format = 'png', note } = args

    // Ensure staging directory exists
    if (!existsSync(this.stagingDir)) {
      await mkdir(this.stagingDir, { recursive: true })
    }

    // Generate revision code (would be more sophisticated in M7)
    const revisionCode = `REV-${String(Date.now()).slice(-6)}`

    // Write image to staging directory
    const imagePath = resolve(this.stagingDir, `${screenCode}-${revisionCode}.${format}`)

    // Handle data URL or raw base64
    const imageData = image.startsWith('data:')
      ? image.split(',')[1]
      : image

    await writeFile(imagePath, Buffer.from(imageData, 'base64'))

    // Write metadata
    const metadataPath = resolve(this.stagingDir, `${screenCode}-${revisionCode}.json`)
    await writeFile(
      metadataPath,
      JSON.stringify(
        {
          screenCode,
          revisionCode,
          format,
          note,
          timestamp: new Date().toISOString(),
        },
        null,
        2
      )
    )

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: true,
              revisionCode,
              staged: true,
              note: 'Review artifact staged for user import',
            },
            null,
            2
          ),
        },
      ],
    }
  }

  setupErrorHandling() {
    this.server.onerror = (error) => {
      console.error('[MCP Error]', error)
    }

    process.on('SIGINT', async () => {
      await this.server.close()
      process.exit(0)
    })
  }

  async run() {
    // Load project path from first CLI argument
    const projectPath = process.argv[2]
    if (!projectPath) {
      console.error('Usage: node server.mjs <path-to-project.crackup>')
      process.exit(1)
    }

    this.projectPath = resolve(projectPath)

    // Load project
    await this.loadProject(this.projectPath)

    // Load token from .token file in same directory
    const tokenPath = resolve(dirname(this.projectPath), '.token')
    await this.loadToken(tokenPath)

    const transport = new StdioServerTransport()
    await this.server.connect(transport)

    console.error('Crackup MCP server running on stdio')
  }
}

// Run server
const server = new CrackupMCPServer()
server.run().catch(console.error)
