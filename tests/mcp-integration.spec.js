// M8: a real agent report, staged by the real MCP server, imported in the app.
import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { btn, upload, download } from './annotate.helpers.js'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const sketch = () => ({
  id: 'agent',
  name: 'Agent',
  updated: 1,
  items: [
    { id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Shot', src: png, x: 10, y: 10, w: 100, h: 80 },
  ],
  intent: {
    schemaVersion: 4,
    screens: { home: { code: 'SCR-001', route: '/home' } },
    annotations: [
      { id: 'a1', code: 'ANN-001', screen: 'home', region: [0.1, 0.1, 0.4, 0.2], action: 'Change', text: 'Bigger title', strict: true },
      { id: 'a2', code: 'ANN-002', screen: 'home', region: [0.5, 0.5, 0.2, 0.2], action: 'Change', text: 'Rounder card' },
      { id: 'a3', code: 'ANN-003', screen: 'home', region: [0.6, 0.6, 0, 0], action: 'Question', text: 'Collapse?' },
    ],
  },
})

// Stage a report through the real server over stdio.
async function stage(dir) {
  const file = join(dir, 'agent.crackup')
  await writeFile(file, JSON.stringify(sketch()))
  await writeFile(join(dir, 'agent.token'), 'secret')
  const child = spawn(process.execPath, [resolve('mcp/server.mjs'), file], { stdio: ['pipe', 'pipe', 'inherit'] })
  try {
    let buffer = ''
    const waiting = new Map()
    child.stdout.on('data', (d) => {
      buffer += d
      for (let i; (i = buffer.indexOf('\n')) >= 0; ) {
        const m = JSON.parse(buffer.slice(0, i))
        buffer = buffer.slice(i + 1)
        waiting.get(m.id)?.(m)
      }
    })
    let id = 0
    const rpc = (method, params) =>
      new Promise((res) => {
        waiting.set(++id, res)
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
      })
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'pw', version: '1' } })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    const r = await rpc('tools/call', {
      name: 'report_implementation',
      arguments: { token: 'secret', report: { 'ANN-001': { status: 'completed', note: 'Title is 32px <img src=x onerror=alert(1)>' }, 'ANN-002': { status: 'blocked', note: 'Which radius?' } } },
    })
    expect(r.result.isError).toBeUndefined()
  } finally {
    child.kill('SIGKILL')
  }
}

test('import an agent report: preview, apply, undo/redo, reload and file round trip', async ({ page: p }) => {
  test.setTimeout(120000)
  const dir = await mkdtemp(join(tmpdir(), 'crackup-agent-'))
  try {
    // The real server stages the report; the hostile entry is added by hand below.
    await stage(dir)
    const reportsPath = join(dir, 'agent.reports.json')
    const staging = JSON.parse(await readFile(reportsPath, 'utf8'))
    staging.reports['ANN-099'] = { status: 'completed', note: 'no such annotation' }
    // A review artifact, as submit_review_artifact stages it, becomes an M7 revision.
    staging.artifacts.push({ screen: 'SCR-001', mime: 'image/png', data: png.split(',')[1], note: 'built', at: '' })
    await writeFile(reportsPath, JSON.stringify(staging))

    p.on('pageerror', (err) => {
      throw err
    })
    let dialogs = 0
    p.on('dialog', (d) => (dialogs++, d.dismiss()))
    await p.goto('/')
    await upload(p, sketch())
    const open = async () => {
      if (await btn(p, 'Close panel').isVisible()) await btn(p, 'Close panel').click()
      await btn(p, 'Sketch menu').click()
      await p.locator('.panel').getByRole('button', { name: 'Import agent report' }).click()
      await expect(p.getByLabel('Agent report', { exact: true }).first()).toBeVisible()
    }
    const status = async () => Object.fromEntries((await download(p)).intent.annotations.map((a) => [a.code, a.status]))
    await open()

    // A hostile file is refused with a message and changes nothing.
    const input = p.getByTestId('agent-report-file')
    await input.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"x"}') })
    await expect(p.getByRole('alert')).toContainText('not a Crackup agent report')
    await input.setInputFiles({ name: 'bad2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'crackup.reports/1', reports: { 'ANN-001': { status: 'done' } } })) })
    await expect(p.getByRole('alert')).toContainText('Invalid report entry')
    expect(await status()).toEqual({ 'ANN-001': 'open', 'ANN-002': 'open', 'ANN-003': 'open' })

    // The real staged file: a preview first, nothing applied yet.
    await open()
    await p.getByTestId('agent-report-file').setInputFiles(reportsPath)
    await expect(p.getByRole('status').filter({ hasText: 'agent.reports.json' })).toContainText('2 annotations, 1 unknown')
    await expect(p.locator('[data-report="ANN-001"]')).toContainText('completed')
    await expect(p.locator('[data-report="ANN-002"]')).toContainText('blocked: Which radius?')
    // The note is text, never markup.
    await expect(p.locator('[data-report="ANN-001"] img')).toHaveCount(0)
    expect(await status()).toEqual({ 'ANN-001': 'open', 'ANN-002': 'open', 'ANN-003': 'open' })
    await open()
    await p.getByTestId('agent-report-file').setInputFiles(reportsPath)
    await p.getByRole('button', { name: 'Apply to 2 annotations and 1 artifact' }).click()
    await expect(p.getByText('1 annotation moved to review')).toContainText('Added REV-001')
    expect(await status()).toEqual({ 'ANN-001': 'in_review', 'ANN-002': 'open', 'ANN-003': 'open' })
    const saved = await download(p)
    expect(saved.intent.agentReports['ANN-002']).toMatchObject({ status: 'blocked', note: 'Which radius?' })
    expect(saved.intent.annotations.find((a) => a.code === 'ANN-001').text).toBe('Bigger title')
    expect(saved.intent.revisions.map((r) => [r.code, r.note, r.image])).toEqual([['REV-001', 'built', png]])

    // One undo step, then redo.
    await btn(p, 'Undo').click()
    expect(await status()).toEqual({ 'ANN-001': 'open', 'ANN-002': 'open', 'ANN-003': 'open' })
    expect((await download(p)).intent.agentReports).toBeUndefined()
    expect((await download(p)).intent.revisions).toEqual([])
    await btn(p, 'Redo').click()
    expect(await status()).toEqual({ 'ANN-001': 'in_review', 'ANN-002': 'open', 'ANN-003': 'open' })

    // Reload keeps it, and the .crackup round trip carries it.
    await p.reload()
    await expect(btn(p, 'Preview')).toBeVisible()
    expect(await status()).toEqual({ 'ANN-001': 'in_review', 'ANN-002': 'open', 'ANN-003': 'open' })
    const again = await download(p)
    await upload(p, again)
    expect((await download(p)).intent.agentReports['ANN-001'].status).toBe('completed')
    await open()
    await expect(p.locator('[data-imported="ANN-002"]')).toContainText('blocked: Which radius?')
    expect(dialogs).toBe(0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
