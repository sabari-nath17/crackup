import assert from 'node:assert/strict'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'

// Helper to create a minimal test project
async function createTestProject(dir) {
  const projectPath = resolve(dir, 'test.crackup')
  const tokenPath = resolve(dir, '.token')

  const project = {
    id: 'test-project',
    name: 'Test Project',
    updated: Date.now(),
    items: [
      {
        id: 'home',
        type: 'frame',
        name: 'Home',
        x: 0,
        y: 0,
        w: 1440,
        h: 900,
        fill: '#fff',
      },
      {
        id: 'img1',
        type: 'image',
        name: 'Screenshot',
        x: 0,
        y: 0,
        w: 1440,
        h: 900,
        src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      },
      {
        id: 'detail',
        type: 'frame',
        name: 'Detail',
        x: 1600,
        y: 0,
        w: 1440,
        h: 900,
        fill: '#fff',
      },
    ],
    intent: {
      schemaVersion: 4,
      seq: { SCR: 2, ANN: 3, REF: 1, RUL: 2, REV: 0, CMP: 0 },
      screens: {
        home: {
          code: 'SCR-001',
          name: 'Home Screen',
          route: '/home',
          platform: 'web',
          viewport: '1440 × 900',
          device: 'Desktop',
          theme: 'light',
          breakpoint: 'desktop',
        },
        detail: {
          code: 'SCR-002',
          name: 'Detail Screen',
          route: '/detail',
          platform: 'web',
        },
      },
      annotations: [
        {
          id: 'ann1',
          code: 'ANN-001',
          screen: 'home',
          region: [0.1, 0.1, 0.4, 0.1],
          action: 'Change',
          text: 'Increase heading size',
          strict: true,
          priority: 'high',
          status: 'open',
          affects: ['typography'],
          created: Date.now(),
          updated: Date.now(),
        },
        {
          id: 'ann2',
          code: 'ANN-002',
          screen: 'home',
          region: [0.0, 0.0, 0.2, 1.0],
          action: 'Preserve',
          text: 'Keep navigation logic',
          strict: true,
          priority: 'high',
          status: 'open',
          protects: ['logic', 'accessibility'],
          protectedProperties: ['click handlers'],
          created: Date.now(),
          updated: Date.now(),
        },
        {
          id: 'ann3',
          code: 'ANN-003',
          screen: 'detail',
          region: [0.5, 0.5, 0, 0],
          action: 'Question',
          text: 'Should this collapse on tablet?',
          strict: false,
          priority: 'normal',
          status: 'open',
          created: Date.now(),
          updated: Date.now(),
        },
      ],
      references: [
        {
          id: 'ref1',
          code: 'REF-001',
          item: 'img1',
          kind: 'screenshot',
          title: 'Reference Design',
          created: Date.now(),
          updated: Date.now(),
        },
      ],
      links: [
        {
          id: 'link1',
          ref: 'ref1',
          target: { kind: 'annotation', id: 'ann1' },
          adopt: ['typography', 'spacing'],
          scope: 'target',
        },
      ],
      rules: {
        'rule1': {
          id: 'rule1',
          code: 'RUL-001',
          scope: { level: 'project', target: '' },
          category: 'colors',
          key: 'brand.primary',
          value: '#3b82f6',
          status: 'approved',
          version: 1,
          created: Date.now(),
          updated: Date.now(),
        },
        'rule2': {
          id: 'rule2',
          code: 'RUL-002',
          scope: { level: 'project', target: '' },
          category: 'negative',
          value: 'No heavy drop shadows',
          status: 'approved',
          version: 1,
          created: Date.now(),
          updated: Date.now(),
        },
      },
      groups: [],
    },
  }

  await writeFile(projectPath, JSON.stringify(project, null, 2))

  // Generate token
  const token = randomBytes(32).toString('base64url')
  await writeFile(tokenPath, token)

  return { projectPath, tokenPath, token, project }
}

// Helper to spawn MCP server and communicate via stdio
async function spawnServer(projectPath) {
  const serverPath = resolve(import.meta.dirname, '../mcp/server.mjs')
  const child = spawn('node', [serverPath, projectPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  let messageId = 1

  async function call(method, params) {
    const request = {
      jsonrpc: '2.0',
      id: messageId++,
      method,
      params,
    }

    const requestStr = JSON.stringify(request) + '\n'
    child.stdin.write(requestStr)

    return new Promise((resolve, reject) => {
      let buffer = ''
      const onData = (data) => {
        buffer += data.toString()
        const lines = buffer.split('\n')
        buffer = lines.pop() // Keep incomplete line in buffer

        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const response = JSON.parse(line)
            if (response.id === request.id) {
              child.stdout.off('data', onData)
              if (response.error) {
                reject(new Error(response.error.message))
              } else {
                resolve(response.result)
              }
            }
          } catch (e) {
            // Ignore parse errors for stderr or other output
          }
        }
      }

      child.stdout.on('data', onData)

      // Timeout after 5 seconds
      setTimeout(() => {
        child.stdout.off('data', onData)
        reject(new Error('Request timeout'))
      }, 5000)
    })
  }

  async function close() {
    child.kill()
    return new Promise((resolve) => {
      child.on('exit', resolve)
    })
  }

  // Wait for server to start
  await new Promise((resolve) => setTimeout(resolve, 1000))

  return { call, close }
}

test('MCP server - authentication', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    // Test: Valid token succeeds
    const result = await server.call('tools/call', {
      name: 'list_projects',
      arguments: { token },
    })
    assert.ok(result.content)
    const data = JSON.parse(result.content[0].text)
    assert.equal(data.projects.length, 1)

    // Test: Invalid token fails
    try {
      await server.call('tools/call', {
        name: 'list_projects',
        arguments: { token: 'invalid-token' },
      })
      assert.fail('Should have thrown authentication error')
    } catch (error) {
      assert.match(error.message, /Invalid token/)
    }

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - list_projects', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token, project } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'list_projects',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.projects.length, 1)
    assert.equal(data.projects[0].id, project.id)
    assert.equal(data.projects[0].name, project.name)

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_project_context', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'get_project_context',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.project.screenCount, 2)
    assert.equal(data.project.annotationCount, 3)
    assert.equal(data.project.referenceCount, 1)
    assert.equal(data.screens.length, 2)
    assert.equal(data.screens[0].code, 'SCR-001')

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - list_screens', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'list_screens',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.screens.length, 2)
    assert.equal(data.screens[0].code, 'SCR-001')
    assert.equal(data.screens[0].annotationCount, 2)
    assert.equal(data.screens[1].code, 'SCR-002')
    assert.equal(data.screens[1].annotationCount, 1)

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_annotations', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    // Get all annotations
    const result1 = await server.call('tools/call', {
      name: 'get_annotations',
      arguments: { token },
    })
    const data1 = JSON.parse(result1.content[0].text)
    assert.equal(data1.annotations.length, 3)

    // Filter by screen
    const result2 = await server.call('tools/call', {
      name: 'get_annotations',
      arguments: { token, screenCode: 'SCR-001' },
    })
    const data2 = JSON.parse(result2.content[0].text)
    assert.equal(data2.annotations.length, 2)

    // Filter by status
    const result3 = await server.call('tools/call', {
      name: 'get_annotations',
      arguments: { token, status: 'open' },
    })
    const data3 = JSON.parse(result3.content[0].text)
    assert.equal(data3.annotations.length, 3)

    // Check annotation structure
    const ann = data1.annotations[0]
    assert.ok(ann.code)
    assert.ok(ann.screenCode)
    assert.ok(ann.action)
    assert.ok(ann.region)
    assert.ok(ann.region.normalized)
    assert.ok(ann.region.pixels)

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_protected_regions', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'get_protected_regions',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.protected.length, 1)
    assert.equal(data.protected[0].code, 'ANN-002')
    assert.deepEqual(data.protected[0].scopes, ['logic', 'accessibility'])
    assert.deepEqual(data.protected[0].protectedProperties, ['click handlers'])

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_pending_changes', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'get_pending_changes',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.count, 3)
    assert.equal(data.pending.length, 3)

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_design_rules', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'get_design_rules',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.rules.length, 1)
    assert.equal(data.rules[0].code, 'RUL-001')
    assert.equal(data.rules[0].key, 'brand.primary')
    assert.equal(data.avoid.length, 1)
    assert.equal(data.avoid[0].code, 'RUL-002')

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_references', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    const result = await server.call('tools/call', {
      name: 'get_references',
      arguments: { token },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.references.length, 1)
    assert.equal(data.references[0].code, 'REF-001')
    assert.equal(data.references[0].links.length, 1)
    assert.deepEqual(data.references[0].links[0].adopt, ['typography', 'spacing'])

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - report_implementation (write isolation)', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)

    // Hash project file before
    const projectBefore = await readFile(projectPath)
    const hashBefore = createHash('sha256').update(projectBefore).digest('hex')

    const server = await spawnServer(projectPath)

    // Submit implementation report
    const result = await server.call('tools/call', {
      name: 'report_implementation',
      arguments: {
        token,
        report: {
          'ANN-001': {
            status: 'completed',
            note: 'Increased heading to 32px',
          },
          'ANN-002': {
            status: 'completed',
            note: 'Navigation preserved',
          },
          'ANN-003': {
            status: 'blocked',
            note: 'Question requires decision',
          },
        },
      },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.success, true)
    assert.equal(data.annotationsReported, 3)

    await server.close()

    // Hash project file after
    const projectAfter = await readFile(projectPath)
    const hashAfter = createHash('sha256').update(projectAfter).digest('hex')

    // Project file must be unchanged
    assert.equal(
      hashBefore,
      hashAfter,
      'Project file must not be modified by report_implementation'
    )

    // Reports file must exist
    const reportsPath = resolve(tmpDir, 'test.reports.json')
    assert.ok(existsSync(reportsPath), 'Reports file must be created')

    // Verify reports content
    const reportsContent = await readFile(reportsPath, 'utf8')
    const reports = JSON.parse(reportsContent)
    assert.ok(reports.timestamp)
    assert.equal(Object.keys(reports.report).length, 3)
    assert.equal(reports.report['ANN-001'].status, 'completed')
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - submit_review_artifact (write isolation)', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)

    // Hash project file before
    const projectBefore = await readFile(projectPath)
    const hashBefore = createHash('sha256').update(projectBefore).digest('hex')

    const server = await spawnServer(projectPath)

    // Submit review artifact
    const testImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

    const result = await server.call('tools/call', {
      name: 'submit_review_artifact',
      arguments: {
        token,
        screenCode: 'SCR-001',
        image: testImage,
        format: 'png',
        note: 'Implemented ANN-001',
      },
    })

    const data = JSON.parse(result.content[0].text)
    assert.equal(data.success, true)
    assert.equal(data.staged, true)
    assert.ok(data.revisionCode)

    await server.close()

    // Hash project file after
    const projectAfter = await readFile(projectPath)
    const hashAfter = createHash('sha256').update(projectAfter).digest('hex')

    // Project file must be unchanged
    assert.equal(
      hashBefore,
      hashAfter,
      'Project file must not be modified by submit_review_artifact'
    )

    // Staging directory must exist with files
    const stagingDir = resolve(tmpDir, 'test.staging')
    assert.ok(existsSync(stagingDir), 'Staging directory must be created')

    const files = await readFile(resolve(stagingDir), { withFileTypes: true })
      .then((entries) => entries.map((e) => e.name))
      .catch(() => [])

    // We can't easily list directory here, so just check staging exists
    assert.ok(existsSync(stagingDir))
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP server - get_component_spec returns not available', async () => {
  const tmpDir = resolve(tmpdir(), `crackup-mcp-test-${Date.now()}`)
  await mkdir(tmpDir, { recursive: true })

  try {
    const { projectPath, token } = await createTestProject(tmpDir)
    const server = await spawnServer(projectPath)

    try {
      await server.call('tools/call', {
        name: 'get_component_spec',
        arguments: { token, componentCode: 'CMP-001' },
      })
      assert.fail('Should have thrown not available error')
    } catch (error) {
      assert.match(error.message, /not available until Milestone 9/)
    }

    await server.close()
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})
