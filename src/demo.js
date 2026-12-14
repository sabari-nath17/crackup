// The Visual direction demo: a fictional billing app that shows every visual
// direction feature on first open. It is built only with the canonical helpers
// (the same ones the editor commits through) and passes `applyIntent` at every
// step, so it re-imports exactly and opening it never counts as an edit.
import { uid, regular, black } from './model.js'
import {
  emptyIntent,
  ensureScreens,
  applyIntent,
  addAnnotation,
  setScreen,
  markReference,
  addLink,
  addRule,
  addGroup,
  addComponent,
  addInstance,
  setComponentProp,
  setStateSpec,
  addMotion,
  setAcks,
  toNormalized,
} from './intent.ts'
import { addRedaction, redactionBasis } from './redact.ts'
import { addRevision, verify } from './review.ts'
import { addReview } from './reviews.ts'
import { desktopBoxes, demoImages } from './demoArt.js'

export const demoName = 'Visual direction demo'
/** Frame and record IDs are fixed, so the tour can find them in any copy. */
export const demoIds = {
  desktop: 'demo-billing',
  phone: 'demo-billing-phone',
  moodboard: 'demo-moodboard',
  tableRef: 'demo-table-ref',
  upgrade: 'demo-ann-upgrade',
  chart: 'demo-ann-chart',
  filters: 'demo-ann-filters',
  sidebar: 'demo-ann-sidebar',
  headers: 'demo-ann-headers',
  question: 'demo-ann-question',
  phoneCards: 'demo-ann-phone-cards',
  component: 'demo-cmp-pricing',
  revision: 'demo-rev-billing',
  mask: 'demo-red-people',
}
/** The warnings the demo shows on purpose. Each is acknowledged, so Compile is Ready. */
export const demoAcks = ['W-LINK-CONFLICT:ANN-003,REF-001,REF-002:spacing.contained', 'W-OPEN-QUESTION:ANN-006']

/** True for a library record that is a live copy of the demo. */
export const isDemo = (p) => !!p && !p.deleted && !p.isFolder && p.items?.some((o) => o.id === demoIds.desktop)

/**
 * Build the demo project from its rasterized images
 * ({ desktop, phone, moodboard, tableRef, built }, PNG data URLs).
 * `now` fixes every timestamp, so a test can rebuild the same records.
 */
export function visualDemo(images, now = Date.now()) {
  const D = demoIds
  const desktop = { id: D.desktop, type: 'frame', name: 'Billing', kind: 'web', unit: 'px', x: 0, y: 0, w: 1280, h: 800, radius: 12, fill: '#ffffff' }
  const phone = {
    id: D.phone,
    type: 'frame',
    name: 'Billing (phone)',
    kind: 'phone',
    device: 'iPhone 12 / 12 Pro',
    x: 1360,
    y: 0,
    w: 390,
    h: 844,
    radius: 47,
    fill: '#ffffff',
  }
  const text = (s, x, y, fontSize, w, opts = {}) => ({
    id: uid(),
    type: 'text',
    x,
    y,
    w,
    h: fontSize * 1.3,
    text: s,
    fontSize,
    font: regular,
    fill: black,
    ...opts,
  })
  const image = (id, name, src, x, y, w, h) => ({ id, type: 'image', name, src, x, y, w, h })
  const items = [
    text(demoName, 0, -150, 44, 900, { bold: true }),
    text('A fictional billing app. Every name, email and card number is fake sample data.', 0, -84, 22, 1100, { fill: '#5d5a6b' }),
    desktop,
    image('demo-shot-billing', 'Billing screenshot', images.desktop, 0, 0, 1280, 800),
    phone,
    image('demo-shot-phone', 'Billing phone screenshot', images.phone, 1360, 0, 390, 844),
    text('References', 1830, -56, 22, 400, { bold: true }),
    image(D.moodboard, 'Calm finance moodboard', images.moodboard, 1830, 0, 520, 360),
    image(D.tableRef, 'Dense table pattern', images.tableRef, 1830, 420, 520, 320),
  ]
  const project = { id: uid(), name: demoName, items, updated: now, start: D.desktop }
  // Every step goes through the shared guard, exactly as an editor commit does.
  let intent = ensureScreens({ items, intent: emptyIntent() })
  const step = (next) => {
    const out = applyIntent({ items, intent }, next)
    if (!out.ok) throw new Error('Demo intent refused: ' + out.message)
    intent = out.intent
  }
  const region = (key) => {
    const [x, y, w, h] = desktopBoxes[key]
    return toNormalized({ x, y, w, h }, desktop)
  }

  // Screens: codes come from ensureScreens; describe both and pair them as variants.
  step(setScreen(intent, D.desktop, { route: '/billing', platform: 'web', breakpoint: 'desktop', notes: 'Owner-only page. Sample data throughout.' }))
  step(setScreen(intent, D.phone, { route: '/billing', platform: 'ios', breakpoint: 'mobile', variantOf: D.desktop }))

  // Annotations: several actions, strict and flexible, Preserve with scopes, an open Question.
  const note = (fields) => step(addAnnotation(intent, { screen: D.desktop, ...fields }, now)[1])
  note({ id: D.upgrade, region: region('upgrade'), action: 'Change', text: 'Make Upgrade plan the primary action: filled brand purple with a white label.', priority: 'high', affects: ['color', 'state'] })
  note({ id: D.chart, region: region('chart'), action: 'Replace', strict: true, text: 'Replace the line chart with a 30-day bar chart of seats used.', affects: ['layout', 'data'] })
  note({ id: D.filters, region: region('filters'), action: 'Move', text: 'Move the status filters to the left, under the Invoices title.', priority: 'low', affects: ['position'] })
  note({ id: D.sidebar, region: region('sidebar'), action: 'Preserve', strict: true, text: 'Keep the sidebar order, labels and routes exactly as they are.', protects: ['layout', 'logic'], protectedProperties: ['position', 'behavior'] })
  note({ id: D.headers, region: region('tableHead'), action: 'Preserve', text: 'Keep these as real table headers so screen readers announce columns.', protects: ['accessibility'] })
  note({ id: D.question, region: region('price'), action: 'Question', text: 'Should annual billing show the 20% discount next to the price?' })
  step(
    addAnnotation(
      intent,
      { id: D.phoneCards, screen: D.phone, region: [0.04, 0.55, 0.92, 0.36], action: 'Change', text: 'Show invoices as stacked cards, amount right-aligned, as drawn here.', affects: ['layout'] },
      now,
    )[1],
  )

  // References: a moodboard linked to the screen and its variants with traits, and a
  // table pattern on one annotation. Both adopt spacing, which is the deliberate conflict.
  let mood, table
  ;[mood, intent] = markReference(intent, D.moodboard, { id: 'demo-ref-mood', kind: 'palette', title: 'Calm finance moodboard' }, now)
  step(intent)
  ;[table, intent] = markReference(intent, D.tableRef, { id: 'demo-ref-table', kind: 'screenshot', title: 'Dense table pattern' }, now)
  step(intent)
  step(addLink(intent, { id: 'demo-link-mood', ref: mood.id, target: { kind: 'screen', id: D.desktop }, adopt: ['spacing', 'typography', 'colors', 'radius'], scope: 'variants' })[1])
  step(addLink(intent, { id: 'demo-link-table', ref: table.id, target: { kind: 'annotation', id: D.filters }, adopt: ['spacing', 'density'] })[1])

  // Design memory: colour, type, spacing and radius rules, a negative preference and a screen group.
  const rule = (fields) => step(addRule(intent, { status: 'approved', scope: { level: 'project', target: '' }, ...fields }, now)[1])
  rule({ id: 'demo-rule-primary', category: 'colors', key: 'color.primary', value: '#5b3fd1', note: 'Brand purple for primary actions.' })
  rule({ id: 'demo-rule-surface', category: 'colors', key: 'color.surface', value: '#ffffff' })
  rule({ id: 'demo-rule-text', category: 'colors', key: 'color.text', value: '#1f1d2b' })
  rule({ id: 'demo-rule-font', category: 'typography', key: 'font.family', value: 'Inter' })
  rule({ id: 'demo-rule-body', category: 'typography', key: 'font.size.body', value: '16px' })
  rule({ id: 'demo-rule-space', category: 'spacing', key: 'spacing.base', value: '8px' })
  rule({ id: 'demo-rule-radius', category: 'geometry', key: 'radius.card', value: '12px' })
  rule({ id: 'demo-rule-negative', category: 'negative', value: 'No gradients or drop shadows on buttons.' })
  let group
  ;[group, intent] = addGroup(intent, 'Billing flow', [D.desktop, D.phone])
  step(intent)
  rule({ id: 'demo-rule-section', category: 'spacing', key: 'spacing.section', value: '24px', scope: { level: 'group', target: group.id } })

  // One interactive component, with a changed prop, states and motion, placed on the plan card.
  let card
  ;[card, intent] = addComponent(
    intent,
    {
      id: D.component,
      source: 'commerce-pricing-01',
      category: 'commerce',
      name: 'Plan card',
      props: { plan: 'Team', price: '$29', features: ['10 seats', 'Invoices and receipts', 'Priority support'] },
    },
    now,
  )
  step(intent)
  step(setComponentProp(intent, card.id, 'price', '$24', undefined, now))
  step(setStateSpec(intent, card.id, 'hover', { instruction: 'Lift the card 2 px and tint the border brand purple.' }, now))
  step(setStateSpec(intent, card.id, 'focused', { instruction: 'Show a 2 px focus ring in color.primary.' }, now))
  step(setStateSpec(intent, card.id, 'selected', { instruction: 'Fill the header with color.primary at 8% and show a check.', props: { plan: 'Team (current)' } }, now))
  step(addMotion(intent, card.id, { trigger: 'hover', from: 'default', to: 'hover', animation: 'lift', durationMs: 160, easing: 'ease-out', interruption: 'reverse', reducedMotion: true }, now)[1])
  step(addMotion(intent, card.id, { trigger: 'click', from: 'hover', to: 'selected', animation: 'fade', durationMs: 220, easing: 'ease-in-out', interruption: 'complete', keyboard: 'Enter or Space', reducedMotion: true }, now)[1])
  step(addInstance(intent, card.id, { id: 'demo-cmp-instance', screen: D.desktop, region: region('planCard') }, now)[1])

  // Redaction over the fake people, recorded against the current screenshot, so it is confirmed.
  step(addRedaction(intent, D.desktop, region('people'), 'solid', now, redactionBasis(items, desktop)))

  // A revision of the Billing screen: one change approved, one reopened.
  let rev
  ;[rev, intent] = addRevision(intent, { id: D.revision, screen: D.desktop, image: images.built, note: 'First build from the handover.' }, now)
  step(intent)
  step(verify(intent, { annotation: D.upgrade, revision: rev.id, result: 'approved', note: 'Primary button matches.' }, now)[1])
  step(verify(intent, { annotation: D.chart, revision: rev.id, result: 'reopened', note: 'Bars must use color.primary, not grey.' }, now)[1])

  // One guest review comment on the open question.
  const guest = addReview({ items, intent }, { annotation: D.question, guest: 'Sample client', comment: 'Yes, show the annual price too. Most teams pay yearly.' }, now)
  if (!guest.ok) throw new Error('Demo review refused: ' + guest.message)
  intent = guest.intent

  // The deliberate warnings are acknowledged, so Compile and Handover are Ready.
  step(setAcks(intent, demoAcks))
  return { ...project, intent }
}

/** Build the demo with its artwork rasterized in this browser. */
export async function createDemo() {
  return visualDemo(await demoImages())
}
