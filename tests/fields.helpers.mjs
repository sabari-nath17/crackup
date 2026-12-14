// One record of every intent field Milestones 6 to 12 added, built with each
// milestone's own helpers, for the v5 migration and pad sync tests.
import assert from 'node:assert/strict'
import { emptyIntent, ensureScreens, applyIntent, addAnnotation, addComponent, addInstance, setAcks } from '../src/intent.ts'
import { addRedaction, redactionBasis } from '../src/redact.ts'
import { addRevision, verify } from '../src/review.ts'
import { addReview } from '../src/reviews.ts'
import { applyReports } from '../src/agentReports.ts'
import { setVoice } from '../src/voice.js'
import { registry } from '../src/components/registry.ts'

export const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
export const items = [
  { id: 'home', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
  { id: 'shot', type: 'image', name: 'Shot', src: png, x: 0, y: 0, w: 400, h: 800 },
  { id: 'detail', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
]
export const capture = {
  source: 'extension', mode: 'viewport', captured: 7, url: 'https://example.test/app', route: '/app', title: 'App',
  viewport: { width: 1280, height: 800 }, dpr: 2, theme: 'light',
  elements: [{ sel: '#go', tag: 'button', role: 'button', box: [0.1, 0.1, 0.2, 0.05], styles: { color: 'rgb(0, 0, 0)' }, text: 'Go', attrs: [['aria-label', 'Go']] }],
  image: { w: 2560, h: 1600 },
}
const guard = (before, after) => {
  const out = applyIntent({ items, intent: before }, after)
  assert.ok(out.ok, out.message)
  return out.intent
}
/** Canonical intent with one annotation on Home. */
export function annotated() {
  const start = ensureScreens({ items, intent: emptyIntent() })
  const [, intent] = addAnnotation(start, { screen: 'home', region: [0.1, 0.1, 0.3, 0.2], text: 'Bigger title' }, 1)
  return guard(start, intent)
}
const first = (i) => i.annotations[0]
/** Each adds one record of its field to canonical intent, through the guard. */
export const adders = {
  redactions: (i) => addRedaction(i, 'home', [0.5, 0.5, 0.2, 0.1], 'solid', 1, redactionBasis(items, items[0])),
  revisions: (i) => addRevision(i, { screen: 'home', image: png, note: 'Built' }, 2)[1],
  verifications: (i) => {
    const [r, j] = addRevision(i, { screen: 'home', image: png }, 2)
    return verify(j, { annotation: first(j).id, revision: r.id, result: 'needs_adjustment' }, 3)[1]
  },
  reviews: (i) => {
    const g = addReview({ items, intent: i }, { annotation: first(i).id, guest: 'Client', status: 'approved', comment: 'Nice' }, 4)
    assert.ok(g.ok, g.message)
    return g.intent
  },
  components: (i) => {
    const tabs = registry.find((x) => x.id === 'nav-tabs-01')
    const [c, j] = addComponent(i, { source: tabs.id, category: 'navigation', name: 'Tabs', props: tabs.defaultProps }, 5)
    return addInstance(j, c.id, { screen: 'home', region: [0, 0.9, 1, 0.1] }, 5)[1]
  },
  agentReports: (i) =>
    applyReports(i, { format: 'crackup.reports/1', project: 'p', reports: { [first(i).code]: { status: 'blocked', note: 'Which size?', at: 't' } }, artifacts: [] }, 6).intent,
  extensionCaptures: (i) => ({ ...i, extensionCaptures: { ...(i.extensionCaptures || {}), detail: capture } }),
  voice: (i) => {
    const v = setVoice(i, first(i).id, { mime: 'audio/webm', data: 'data:audio/webm;base64,AAAA', ms: 900 })
    assert.ok(v.intent, v.error)
    return v.intent
  },
  acks: (i) => setAcks(i, ['W-OPEN-QUESTION:ANN-001']),
}
/** A hostile copy of one record of each field: what a forged peer might send. */
export const hostile = {
  redactions: (r) => ({ ...r, style: 'none', region: 'everything' }),
  revisions: (r) => ({ ...r, image: 'data:image/svg+xml;base64,PHN2Zy8+' }),
  verifications: (r) => ({ ...r, result: 'approved!' }),
  reviews: (r) => ({ ...r, status: 'owner' }),
  // Unknown enums are repaired (tolerant import); hostile structure is refused.
  components: (r) => ({ ...r, instances: 'every screen' }),
  agentReports: (r) => ({ ...r, status: 'merged' }),
  extensionCaptures: (r) => ({ ...r, cookies: 'session=1' }),
  voice: (r) => ({ ...r, data: 'data:text/html;base64,PHNjcmlwdD4=' }),
}
/** Canonical intent with a record of every field. */
export function everyField() {
  let intent = annotated()
  for (const add of Object.values(adders)) intent = guard(intent, add(intent))
  return intent
}
export const fields = Object.keys(adders)
export const keysOf = (v) => (Array.isArray(v) ? v.map((r) => (typeof r === 'string' ? r : r.id)) : Object.keys(v || {}))
