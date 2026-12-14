// The Visual direction demo and the production setup it needs. The browser
// flow (tour, sandbox, handover pixels) is tests/showcase.spec.js.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { visualDemo, demoIds, demoAcks, isDemo, demoName } from '../src/demo.js'
import { isCanonical, ensureScreens, applyIntent, canonicalProject, edges, effectiveRules, actions } from '../src/intent.ts'
import { compile } from '../src/compiler.ts'
import { staleRedactions } from '../src/redact.ts'
import { linkConflicts, describeLink } from '../src/references.ts'
import { readProject } from '../src/io.js'
import { png } from './fields.helpers.mjs'

const images = { desktop: png, phone: png, moodboard: png, tableRef: png, built: png }
const demo = () => visualDemo(images, 1_700_000_000_000)

test('the demo is canonical, passes the guard and re-imports unchanged', async () => {
  const p = demo()
  assert.equal(p.name, demoName)
  assert.ok(isCanonical(p.intent))
  // Opening never writes: reconciling and guarding the stored intent change nothing.
  assert.equal(ensureScreens(p), p.intent)
  const same = applyIntent(p, (i) => i)
  assert.ok(same.ok)
  assert.deepEqual(same.intent, p.intent)
  const json = JSON.parse(JSON.stringify(p))
  assert.deepEqual(canonicalProject(json).intent, p.intent)
  assert.deepEqual(await readProject(new Blob([JSON.stringify(p)])), json)
  assert.ok(isDemo(p))
  assert.ok(!isDemo({ ...p, deleted: true }))
})

test('the demo holds every visual direction feature', () => {
  const p = demo()
  const i = p.intent
  const d = i.screens[demoIds.desktop],
    m = i.screens[demoIds.phone]
  assert.deepEqual([d.code, d.route, d.platform, d.breakpoint], ['SCR-001', '/billing', 'web', 'desktop'])
  assert.deepEqual([m.code, m.breakpoint, m.variantOf], ['SCR-002', 'mobile', demoIds.desktop])
  const used = new Set(i.annotations.map((a) => a.action))
  for (const a of ['Change', 'Replace', 'Move', 'Preserve', 'Question']) assert.ok(used.has(a), a)
  assert.ok(i.annotations.every((a) => actions.includes(a.action)))
  assert.ok(i.annotations.some((a) => a.strict) && i.annotations.some((a) => !a.strict))
  const preserve = i.annotations.filter((a) => a.action === 'Preserve')
  assert.deepEqual(preserve.map((a) => a.protects), [['layout', 'logic'], ['accessibility']])
  assert.equal(i.annotations.find((a) => a.action === 'Question').status, 'open')
  // References: a trait-mapped link with its sentence, and one deliberate conflict.
  assert.equal(i.references.length, 2)
  assert.match(describeLink(p, i.links.find((l) => l.target.kind === 'screen')), /^Adopt spacing, typography, colors and radius from REF-001/)
  assert.deepEqual(linkConflicts(p).map((c) => [c.trait, c.kind]), [['spacing', 'contained']])
  // Design memory: colour, type, spacing, radius, a negative preference and a group.
  const cats = new Set(Object.values(i.rules).map((r) => r.category))
  for (const c of ['colors', 'typography', 'spacing', 'geometry', 'negative']) assert.ok(cats.has(c), c)
  assert.ok(Object.values(i.rules).every((r) => r.status === 'approved'))
  assert.deepEqual(i.groups.map((g) => g.screens), [[demoIds.desktop, demoIds.phone]])
  assert.ok(effectiveRules(p, { kind: 'screen', id: demoIds.phone }).some((r) => r.key === 'spacing.section'))
  // One component with states, motion and an instance.
  const [c] = i.components
  assert.equal(c.source, 'commerce-pricing-01')
  assert.deepEqual(Object.keys(c.states).sort(), ['focused', 'hover', 'selected'])
  assert.equal(c.motion.length, 2)
  assert.equal(c.instances[0].screen, demoIds.desktop)
  // A confirmed redaction, a revision with an approval and a reopen, a guest comment.
  assert.equal(i.redactions.length, 1)
  assert.deepEqual(staleRedactions(i, p.items), [])
  assert.equal(i.revisions.length, 1)
  assert.deepEqual(i.verifications.map((v) => v.result), ['approved', 'reopened'])
  assert.equal(i.annotations.find((a) => a.id === demoIds.upgrade).status, 'approved')
  assert.equal(i.annotations.find((a) => a.id === demoIds.chart).status, 'reopened')
  assert.equal(i.reviews.length, 1)
  assert.ok(!i.reviews[0].status && i.reviews[0].comment)
  for (const rel of ['targets', 'protects', 'references', 'inherits', 'variant_of', 'instance_of', 'transitions_to', 'supersedes', 'verifies'])
    assert.ok(edges(p, { type: rel }).length, rel)
})

test('the demo compiles Ready with only its two intended warnings', () => {
  const p = demo()
  for (const opts of [{ mode: 'project' }, { mode: 'screen', screens: [demoIds.desktop] }, { mode: 'revision' }]) {
    const r = compile(p, opts)
    assert.deepEqual(r.errors, [], opts.mode)
    assert.deepEqual(r.warnings.map((w) => w.key).sort(), [...demoAcks].sort(), opts.mode)
    assert.ok(r.ready, opts.mode)
  }
})

test('the site-wide policy admits the sandbox runtime if Netlify combines header rules', () => {
  const html = fs.readFileSync('public/sandbox/runtime.html', 'utf8')
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  assert.equal(scripts.length, 1)
  const hash = "'sha256-" + createHash('sha256').update(scripts[0]).digest('base64') + "'"
  const toml = fs.readFileSync('netlify.toml', 'utf8')
  const site = toml.split(/\n(?=\[\[)/).find((b) => /for = "\/\*"/.test(b))
  assert.ok(site.includes(hash), 'add ' + hash + ' to the /* script-src in netlify.toml')
  assert.match(site, /frame-ancestors 'self'/)
  assert.match(site, /X-Frame-Options = "SAMEORIGIN"/)
  const sandbox = toml.split(/\n(?=\[\[)/).find((b) => /for = "\/sandbox\/\*"/.test(b))
  assert.match(sandbox, /frame-ancestors 'self'/)
  assert.match(sandbox, /connect-src 'none'/)
})
