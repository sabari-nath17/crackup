// M8: drives the real MCP server over stdio (JSON-RPC, with the initialize handshake).
import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'
import { emptyIntent, applyIntent, canonicalIntent, addComponent } from '../src/intent.ts'
import { registry } from '../src/components/registry.ts'
import { applyReports, parseReportsFile, reportsFormat } from '../src/agentReports.ts'
import { compile } from '../src/compiler.ts'

const server = resolve(import.meta.dirname, '../mcp/server.mjs')
const cli = resolve(import.meta.dirname, '../mcp/cli.mjs')
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const pngBase64 = png.split(',')[1]
const sha = (b) => createHash('sha256').update(b).digest('hex')

const children = new Set()
after(() => {
  for (const c of children) c.kill('SIGKILL')
})

const frame = (id, x, extra = {}) => ({ id, type: 'frame', name: id, x, y: 0, w: 400, h: 800, fill: '#fff', ...extra })
const ann = (id, code, screen, region, extra = {}) => ({
  id, code, screen, region, action: 'Change', text: 'Note ' + code, strict: false, ...extra,
})
export function projectFixture({ redactions = [] } = {}) {
  return {
    id: 'mcp-proj',
    name: 'Shop <b>x</b>',
    updated: 1,
    items: [
      frame('home', 0),
      frame('detail', 600),
      { id: 'shot', type: 'image', name: 'shot', src: png, x: 10, y: 10, w: 100, h: 80 },
      { id: 'refimg', type: 'image', name: 'ref', src: png, x: 2000, y: 0, w: 100, h: 80 },
      { id: 'refcrop', type: 'image', name: 'refc', src: png, x: 2200, y: 0, w: 100, h: 80 },
    ],
    intent: {
      ...emptyIntent(),
      seq: { ...emptyIntent().seq, SCR: 2, ANN: 4, REF: 2, RUL: 2 },
      screens: { home: { code: 'SCR-001', route: '/home' }, detail: { code: 'SCR-002', route: '/detail' } },
      annotations: [
        ann('a1', 'ANN-001', 'home', [0.1, 0.1, 0.4, 0.2], { strict: true, text: 'Make the title bigger' }),
        ann('a2', 'ANN-002', 'home', [0.3, 0.2, 0.4, 0.3], { action: 'Preserve', text: 'Keep the navigation', protects: ['layout'], protectedProperties: ['order'] }),
        ann('a3', 'ANN-003', 'detail', [0.1, 0.1, 0.2, 0.2], { text: 'Done already', status: 'approved' }),
        ann('a4', 'ANN-004', 'detail', [0.5, 0.5, 0.2, 0.2], { text: 'Reopened', status: 'reopened' }),
      ],
      references: [
        { id: 'r1', code: 'REF-001', item: 'refimg', kind: 'image', title: 'Stripe' },
        { id: 'r2', code: 'REF-002', item: 'refcrop', kind: 'image', title: 'Cropped', crop: [0, 0, 0.5, 0.5] },
      ],
      links: [
        { id: 'l1', ref: 'r1', target: { kind: 'annotation', id: 'a1' }, adopt: ['spacing', 'colors'] },
        { id: 'l2', ref: 'r2', target: { kind: 'screen', id: 'detail' }, adopt: ['layout'] },
      ],
      rules: {
        u1: { id: 'u1', code: 'RUL-001', scope: { level: 'project', target: '' }, category: 'spacing', key: 'gap', value: '8px', status: 'approved', version: 1, created: 1, updated: 1 },
        u2: { id: 'u2', code: 'RUL-002', scope: { level: 'project', target: '' }, category: 'negative', key: '', value: 'No drop shadows', status: 'approved', version: 1, created: 1, updated: 1 },
      },
      redactions,
    },
  }
}

async function workspace(project = projectFixture(), name = 'p.crackup') {
  const dir = await mkdtemp(join(tmpdir(), 'crackup-mcp-'))
  const file = join(dir, name)
  await writeFile(file, JSON.stringify(project))
  const token = 'tok-' + sha(dir).slice(0, 24)
  await writeFile(join(dir, name.replace(/\.\w+$/, '') + '.token'), token)
  return { dir, file, token, cleanup: () => rm(dir, { recursive: true, force: true }) }
}

// A line-delimited JSON-RPC client with the MCP handshake, request timeouts and a hard kill.
async function connect(file, env = {}) {
  const child = spawn(process.execPath, [server, file], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, CRACKUP_TOKEN: '', ...env } })
  children.add(child)
  let buffer = '',
    id = 0,
    stderr = ''
  const waiting = new Map()
  child.stderr.on('data', (d) => (stderr += d))
  child.stdout.on('data', (d) => {
    buffer += d
    let i
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i)
      buffer = buffer.slice(i + 1)
      if (!line.trim()) continue
      const msg = JSON.parse(line)
      waiting.get(msg.id)?.(msg)
      waiting.delete(msg.id)
    }
  })
  const exited = new Promise((r) => child.once('exit', r))
  const rpc = (method, params) =>
    new Promise((res, rej) => {
      const n = ++id
      const timer = setTimeout(() => rej(new Error(`timeout: ${method}\n${stderr}`)), method === 'initialize' ? 45000 : 20000)
      waiting.set(n, (m) => (clearTimeout(timer), res(m)))
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n')
    })
  const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.ok(init.result, 'initialize answered: ' + JSON.stringify(init))
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  return {
    rpc,
    async call(name, args) {
      const m = await rpc('tools/call', { name, arguments: args })
      assert.ok(m.result, JSON.stringify(m))
      const r = m.result
      const text = r.content.find((c) => c.type === 'text')
      return { ...r, data: text ? JSON.parse(text.text) : null, images: r.content.filter((c) => c.type === 'image') }
    },
    async close() {
      child.stdin.end()
      child.kill('SIGTERM')
      await Promise.race([exited, new Promise((r) => setTimeout(r, 2000)).then(() => child.kill('SIGKILL'))])
      await exited
      children.delete(child)
    },
    child,
  }
}
async function session(t, project, env) {
  const ws = await workspace(project)
  const c = await connect(ws.file, env)
  t.after(async () => {
    await c.close()
    await ws.cleanup()
  })
  return { ...ws, c }
}

test('lists exactly the spec §16.1 tools', async (t) => {
  const { c } = await session(t)
  const { result } = await c.rpc('tools/list', {})
  assert.deepEqual(
    result.tools.map((x) => x.name).sort(),
    ['get_annotations', 'get_component_spec', 'get_design_rules', 'get_pending_changes', 'get_project_context', 'get_protected_regions', 'get_references', 'get_screen', 'list_projects', 'list_screens', 'report_implementation', 'submit_review_artifact'],
  )
})

test('every tool call needs the project token; auth failures are refused and nothing leaks', async (t) => {
  const { c, token } = await session(t)
  const names = ['list_projects', 'get_project_context', 'list_screens', 'get_screen', 'get_annotations', 'get_references', 'get_component_spec', 'get_design_rules', 'get_protected_regions', 'get_pending_changes', 'report_implementation', 'submit_review_artifact']
  for (const name of names)
    for (const args of [{}, { token: '' }, { token: 'wrong' }, { token: token + 'x' }, { token: 7 }, { token: [token] }, { token: null }]) {
      const r = await c.call(name, { screenCode: 'SCR-001', report: { 'ANN-001': { status: 'completed' } }, image: pngBase64, ...args })
      assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}`)
      assert.match(r.data.error, /Unauthorized/)
      assert.ok(!JSON.stringify(r.data).includes('Shop'), 'no project data on failure')
    }
  const good = await c.call('list_projects', { token })
  assert.equal(good.isError, undefined)
  // Hostile argument containers and tool names.
  const m = await c.rpc('tools/call', { name: 'list_projects' })
  assert.equal(m.result.isError, true)
  for (const name of ['__proto__', 'constructor', 'toString', 'nope'])
    assert.match((await c.call(name, { token })).data.error, /Unknown tool/)
})

test('the token may come from the CRACKUP_TOKEN environment of the server', async (t) => {
  const ws = await workspace()
  const c = await connect(ws.file, { CRACKUP_TOKEN: 'wrong-env' })
  t.after(async () => (await c.close(), await ws.cleanup()))
  assert.equal((await c.call('list_projects', {})).isError, true)
  await c.close()
  const d = await connect(ws.file, { CRACKUP_TOKEN: ws.token })
  t.after(() => d.close())
  assert.equal((await d.call('list_projects', {})).isError, undefined)
  // An explicit wrong token still wins over a good environment.
  assert.equal((await d.call('list_projects', { token: 'bad' })).isError, true)
})

test('refuses to start without a token file, or with a broken project', async () => {
  const ws = await workspace()
  await rm(join(ws.dir, 'p.token'))
  const run = (file) =>
    new Promise((res) => {
      const ch = spawn(process.execPath, [server, file], { stdio: ['pipe', 'pipe', 'pipe'] })
      children.add(ch)
      const timer = setTimeout(() => ch.kill('SIGKILL'), 30000)
      let err = ''
      ch.stderr.on('data', (d) => (err += d))
      ch.on('exit', (code) => (clearTimeout(timer), children.delete(ch), res({ code, err })))
    })
  const noToken = await run(ws.file)
  assert.equal(noToken.code, 2)
  assert.match(noToken.err, /token/i)
  await writeFile(join(ws.dir, 'p.token'), 'x')
  await writeFile(ws.file, '{"nope":1}')
  const broken = await run(ws.file)
  assert.equal(broken.code, 2)
  await ws.cleanup()
})

test('reads are served from compile(): annotations, pending, protected regions, rules, references', async (t) => {
  const { c, token } = await session(t)
  const direct = compile(projectFixture(), { mode: 'project' })
  const ctx = (await c.call('get_project_context', { token })).data
  assert.equal(ctx.counts.screens, 2)
  assert.equal(ctx.counts.annotations, direct.intent.changes.length)
  assert.equal(ctx.ready, direct.ready)
  assert.ok(!JSON.stringify(ctx).includes('"target"'), 'no internal ids in issues')

  const screens = (await c.call('list_screens', { token })).data.screens
  assert.deepEqual(screens.map((s) => [s.code, s.annotationCount]), [['SCR-001', 2], ['SCR-002', 2]])

  const all = (await c.call('get_annotations', { token })).data
  assert.deepEqual(all.annotations, direct.intent.changes, 'compiled changes, unchanged')
  const one = all.annotations.find((a) => a.code === 'ANN-001')
  assert.equal(one.strictness, 'strict')
  assert.deepEqual(one.references, ['REF-001'])
  assert.deepEqual(one.region.normalized, [0.1, 0.1, 0.4, 0.2])
  assert.deepEqual(one.region.pixels, { x: 40, y: 80, width: 160, height: 160 })
  assert.deepEqual((await c.call('get_annotations', { token, screenCode: 'SCR-002' })).data.annotations.map((a) => a.code), ['ANN-003', 'ANN-004'])
  assert.deepEqual((await c.call('get_annotations', { token, status: 'approved' })).data.annotations.map((a) => a.code), ['ANN-003'])
  const pres = (await c.call('get_annotations', { token, action: 'Preserve' })).data
  assert.deepEqual(pres.annotations, [])
  assert.deepEqual(pres.preserve.map((a) => a.code), ['ANN-002'])
  assert.deepEqual((await c.call('get_annotations', { token, status: 'approved' })).data.preserve, [])
  assert.match((await c.call('get_annotations', { token, screenCode: 'SCR-099' })).data.error, /not found/)

  const pending = (await c.call('get_pending_changes', { token })).data
  assert.deepEqual(pending.pending.map((a) => a.code), ['ANN-001', 'ANN-004'])
  assert.equal(pending.preserve[0].code, 'ANN-002')
  assert.deepEqual((await c.call('get_pending_changes', { token, screenCode: 'SCR-002' })).data.pending.map((a) => a.code), ['ANN-004'])

  const prot = (await c.call('get_protected_regions', { token })).data.protected
  assert.deepEqual(prot.map((p) => [p.code, p.scopes, p.protectedProperties]), [['ANN-002', ['layout'], ['order']]])

  const rules = (await c.call('get_design_rules', { token })).data
  assert.deepEqual(rules.rules.map((r) => r.code), ['RUL-001'])
  assert.deepEqual(rules.avoid.map((r) => [r.code, r.value]), [['RUL-002', 'No drop shadows']])

  const refs = (await c.call('get_references', { token })).data.references
  assert.deepEqual(refs.map((r) => r.code), ['REF-001', 'REF-002'])
  assert.deepEqual(refs[0].links.map((l) => l.adopt), [['spacing', 'colors']])
  assert.ok(refs[0].links[0].sentence.includes('REF-001'))
})

test('get_component_spec serves the compiled M9 component specification by code', async (t) => {
  const p = projectFixture()
  const tabs = registry.find((r) => r.id === 'nav-tabs-01')
  const [cmp, intent] = addComponent(p.intent, { source: tabs.id, category: 'navigation', name: 'Tabs', props: tabs.defaultProps }, 1)
  const { c, token } = await session(t, { ...p, intent })
  const all = (await c.call('get_component_spec', { token })).data
  assert.deepEqual(all.components.map((x) => x.code), [cmp.code])
  const one = (await c.call('get_component_spec', { token, componentCode: cmp.code })).data
  assert.deepEqual(one.components, compile({ ...p, intent }, { mode: 'component', components: [cmp.id] }).intent.components)
  assert.ok(!JSON.stringify(one).includes(cmp.id), 'codes only, never internal IDs')
  const missing = await c.call('get_component_spec', { token, componentCode: 'CMP-099' })
  assert.equal(missing.isError, true)
  assert.match(missing.data.error, /not found/)
})

test('get_screen returns the image, and reference images obey crop and redaction', async (t) => {
  const { c, token } = await session(t)
  const s = await c.call('get_screen', { token, screenCode: 'SCR-001' })
  assert.equal(s.images.length, 1)
  assert.equal(s.images[0].mimeType, 'image/png')
  assert.equal(s.images[0].data, pngBase64)
  assert.equal(s.data.redacted, false)
  assert.equal((await c.call('get_screen', { token, screenCode: 'SCR-002' })).images.length, 0, 'no image on that screen')
  assert.match((await c.call('get_screen', { token, screenCode: 'SCR-9' })).data.error, /not found/)
  assert.equal((await c.call('get_references', { token, referenceCode: 'REF-001' })).images.length, 1)
  const cropped = await c.call('get_references', { token, referenceCode: 'REF-002' })
  assert.equal(cropped.images.length, 0)
  assert.match(cropped.data.imageWithheld, /cropped/)
})

test('redaction: no pixels are returned for a screen a mask may cover', async (t) => {
  for (const redaction of [
    { id: 'x1', screen: 'home', region: [0, 0, 0.5, 0.5], style: 'solid' },
    { id: 'x2', frame: 'home', region: [0, 0, 1, 1] },
    { id: 'x3', screen: 'SCR-001' },
    { id: 'x4', region: [0, 0, 0.5, 0.5] }, // names no screen: assume it may cover this one
  ]) {
    const ws = await workspace(projectFixture({ redactions: [redaction] }))
    const c = await connect(ws.file)
    try {
      const r = await c.call('get_screen', { token: ws.token, screenCode: 'SCR-001' })
      assert.equal(r.isError, true, JSON.stringify(redaction))
      assert.match(r.data.error, /Redaction is required/)
      assert.equal(r.images.length, 0)
      assert.ok(!JSON.stringify(r).includes(pngBase64), 'no pixels anywhere in the reply')
      const ref = await c.call('get_references', { token: ws.token, referenceCode: 'REF-001' })
      assert.equal(ref.images.length, 0)
      assert.match(ref.data.imageWithheld, /redaction/)
    } finally {
      await c.close()
      await ws.cleanup()
    }
  }
  // A mask on another screen leaves this one's reply intact.
  const ws = await workspace(projectFixture({ redactions: [{ id: 'x', screen: 'detail', region: [0, 0, 1, 1] }] }))
  const c = await connect(ws.file)
  try {
    assert.equal((await c.call('get_screen', { token: ws.token, screenCode: 'SCR-001' })).images.length, 1)
  } finally {
    await c.close()
    await ws.cleanup()
  }
})

test('writes go only to <project>.reports.json: the project file is byte-identical', async (t) => {
  const { c, token, dir, file } = await session(t)
  const before = sha(await readFile(file))
  const listing = (await readdir(dir)).sort()
  const mtime = (await stat(file)).mtimeMs

  const rep = await c.call('report_implementation', { token, report: { 'ANN-001': { status: 'completed', note: 'Done <script>x</script>' }, 'ANN-004': { status: 'blocked', note: 'Needs a decision' } } })
  assert.equal(rep.data.staged, true)
  assert.deepEqual(rep.data.reported, ['ANN-001', 'ANN-004'])
  const art = await c.call('submit_review_artifact', { token, screenCode: 'SCR-001', image: png, note: 'after' })
  assert.equal(art.data.artifactsStaged, 1)
  for (const name of ['get_project_context', 'list_screens', 'get_annotations', 'get_references', 'get_design_rules', 'get_protected_regions', 'get_pending_changes', 'get_component_spec', 'get_screen'])
    await c.call(name, { token, screenCode: 'SCR-001' })

  assert.equal(sha(await readFile(file)), before, 'project file hash unchanged')
  assert.equal((await stat(file)).mtimeMs, mtime)
  assert.deepEqual((await readdir(dir)).sort(), [...listing, 'p.reports.json'].sort(), 'the staging file is the only new file')

  const parsed = parseReportsFile(await readFile(join(dir, 'p.reports.json'), 'utf8'))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.file.reports['ANN-001'].status, 'completed')
  assert.equal(parsed.file.reports['ANN-004'].status, 'blocked')
  assert.equal(parsed.file.artifacts.length, 1)
  assert.equal(parsed.file.artifacts[0].screen, 'SCR-001')
  assert.equal(parsed.file.artifacts[0].mime, 'image/png')

  // A second report merges; concurrent reports do not lose each other.
  await Promise.all([
    c.call('report_implementation', { token, report: { 'ANN-002': { status: 'skipped' } } }),
    c.call('report_implementation', { token, report: { 'ANN-003': { status: 'completed' } } }),
  ])
  const merged = parseReportsFile(await readFile(join(dir, 'p.reports.json'), 'utf8')).file
  assert.deepEqual(Object.keys(merged.reports).sort(), ['ANN-001', 'ANN-002', 'ANN-003', 'ANN-004'])
  assert.equal(sha(await readFile(file)), before)
})

test('hostile reports and artifacts are refused and write nothing', async (t) => {
  const { c, token, dir } = await session(t)
  const bad = async (name, args, re) => {
    const r = await c.call(name, { token, ...args })
    assert.equal(r.isError, true, JSON.stringify(args).slice(0, 80))
    assert.match(r.data.error, re)
  }
  await bad('report_implementation', { report: { 'ANN-099': { status: 'completed' } } }, /Unknown annotation/)
  await bad('report_implementation', { report: { 'ANN-001': { status: 'approved' } } }, /Invalid status/)
  await bad('report_implementation', { report: { 'ANN-001': 'completed' } }, /Invalid status/)
  await bad('report_implementation', { report: {} }, /between 1/)
  await bad('report_implementation', { report: [1] }, /map annotation codes/)
  await bad('report_implementation', { report: { __proto__x: 1 } }, /Unknown annotation/)
  await bad('submit_review_artifact', { screenCode: 'SCR-009', image: pngBase64 }, /not found/)
  await bad('submit_review_artifact', { screenCode: 'SCR-001', image: 'not base64 !!' }, /base64/)
  await bad('submit_review_artifact', { screenCode: 'SCR-001', image: Buffer.from('<svg onload=alert(1)>').toString('base64') }, /PNG, JPEG or WebP/)
  await bad('submit_review_artifact', { screenCode: 'SCR-001', image: 'A'.repeat(9_000_000) }, /too large/)
  await bad('submit_review_artifact', { screenCode: 'SCR-001', image: 12 }, /base64/)
  assert.ok(!(await readdir(dir)).includes('p.reports.json'), 'nothing staged')
  // Paths cannot be steered: screenCode is validated against the project, never used as a path.
  await bad('submit_review_artifact', { screenCode: '../../etc/x', image: pngBase64 }, /not found/)
})

test('a handover ZIP that carries the project is read the same way; a ZIP without one is refused', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'crackup-mcp-zip-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const zip = join(dir, 'handover.zip')
  await writeFile(zip, zipSync({ 'intent.json': new TextEncoder().encode('{}'), 'project/shop.crackup': new TextEncoder().encode(JSON.stringify(projectFixture())) }))
  await writeFile(join(dir, 'handover.token'), 'ziptoken')
  const c = await connect(zip)
  t.after(() => c.close())
  const r = await c.call('list_screens', { token: 'ziptoken' })
  assert.equal(r.data.screens.length, 2)
  await c.call('report_implementation', { token: 'ziptoken', report: { 'ANN-001': { status: 'completed' } } })
  assert.ok((await readdir(dir)).includes('handover.reports.json'))
  const empty = join(dir, 'empty.zip')
  await writeFile(empty, zipSync({ 'a.txt': new Uint8Array([1]) }))
  await writeFile(join(dir, 'empty.token'), 'x')
  const code = await new Promise((res) => {
    const ch = spawn(process.execPath, [server, empty], { stdio: 'ignore' })
    children.add(ch)
    ch.on('exit', res)
  })
  assert.equal(code, 2)
})

test('the token command makes a private per-project token and will not overwrite it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'crackup-mcp-tok-'))
  try {
    const file = join(dir, 'a.crackup')
    await writeFile(file, '{}')
    const run = (...a) =>
      new Promise((res) => {
        const ch = spawn(process.execPath, [cli, 'token', file, ...a], { stdio: ['ignore', 'pipe', 'pipe'] })
        children.add(ch)
        let out = ''
        ch.stdout.on('data', (d) => (out += d))
        ch.stderr.on('data', (d) => (out += d))
        ch.on('exit', (code) => (children.delete(ch), res({ code, out })))
      })
    const first = await run()
    assert.equal(first.code, 0)
    const token = (await readFile(join(dir, 'a.token'), 'utf8')).trim()
    assert.ok(token.length >= 40)
    assert.ok(first.out.includes(token))
    assert.equal((await stat(join(dir, 'a.token'))).mode & 0o077, 0, 'owner-only')
    assert.equal((await run()).code, 1)
    assert.equal((await readFile(join(dir, 'a.token'), 'utf8')).trim(), token)
    assert.equal((await run('--rotate')).code, 0)
    assert.notEqual((await readFile(join(dir, 'a.token'), 'utf8')).trim(), token)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

// App side: the same file, imported through applyIntent.
test('report import moves completed annotations to in_review through applyIntent, and survives the invariant', async (t) => {
  const { c, token, dir } = await session(t)
  await c.call('report_implementation', { token, report: { 'ANN-001': { status: 'completed', note: 'Title is 32px' }, 'ANN-004': { status: 'blocked', note: 'Which breakpoint?' }, 'ANN-003': { status: 'completed' } } })
  const parsed = parseReportsFile(await readFile(join(dir, 'p.reports.json'), 'utf8'))
  assert.equal(parsed.ok, true)
  const project = projectFixture()
  const planned = applyReports(canonicalIntent(project), parsed.file, 5)
  assert.deepEqual(planned.inReview, ['ANN-001'])
  assert.deepEqual(planned.flagged, ['ANN-004'])
  const result = applyIntent(project, planned.intent)
  assert.equal(result.ok, true, JSON.stringify(result))
  const byCode = Object.fromEntries(result.intent.annotations.map((a) => [a.code, a]))
  assert.equal(byCode['ANN-001'].status, 'in_review')
  assert.equal(byCode['ANN-001'].text, 'Note ANN-001'.replace('Note ANN-001', 'Make the title bigger'), 'the user text is untouched')
  assert.equal(byCode['ANN-003'].status, 'approved', 'an approval is never overturned')
  assert.equal(byCode['ANN-004'].status, 'reopened')
  assert.equal(result.intent.agentReports['ANN-001'].note, 'Title is 32px')
  assert.equal(result.intent.agentReports['ANN-004'].status, 'blocked')
  assert.equal(result.intent.annotations.length, 4)
  // Applying twice is idempotent.
  assert.deepEqual(applyReports(result.intent, parsed.file, 5).inReview, [])
})

test('parseReportsFile refuses hostile and legacy input', () => {
  const ok = { format: reportsFormat, project: 'p', reports: { 'ANN-001': { status: 'completed', note: 'a\u0000b‮evil' } }, artifacts: [] }
  const p = parseReportsFile(JSON.stringify(ok))
  assert.equal(p.ok, true)
  assert.equal(p.file.reports['ANN-001'].note, 'abevil', 'control and bidi characters are stripped')
  for (const bad of [
    '', 'null', '[]', '{', JSON.stringify({ ...ok, format: 'old' }),
    JSON.stringify({ ...ok, reports: { 'ANN-1': { status: 'completed' } } }),
    JSON.stringify({ ...ok, reports: { 'ANN-001': { status: 'done' } } }),
    '{"format":"crackup.reports/1","reports":{"__proto__":{"status":"completed"}}}',
    JSON.stringify({ ...ok, artifacts: [{ screen: 'SCR-001', mime: 'image/svg+xml', data: 'AAAA' }] }),
    JSON.stringify({ ...ok, artifacts: [{ screen: '../x', mime: 'image/png', data: 'AAAA' }] }),
    JSON.stringify({ ...ok, artifacts: [{ screen: 'SCR-001', mime: 'image/png', data: '<x>' }] }),
  ])
    assert.equal(parseReportsFile(bad).ok, false, String(bad).slice(0, 60))
  assert.equal(parseReportsFile({}).ok, false)
  // The old, unversioned shape is not accepted.
  assert.equal(parseReportsFile(JSON.stringify({ timestamp: 'x', report: { 'ANN-001': { status: 'completed' } } })).ok, false)
  // Unknown codes are reported, not applied.
  const project = projectFixture()
  const out = applyReports(canonicalIntent(project), parseReportsFile(JSON.stringify({ ...ok, reports: { 'ANN-077': { status: 'completed' } } })).file, 1)
  assert.deepEqual(out.unknown, ['ANN-077'])
  assert.deepEqual(out.inReview, [])
})
