// M9: the compiler's view of components. Pure data out of intent; the compiler
// renders Markdown from it (escaping every free-text field at that sink) and
// writes one `components/<CMP-code>.spec.json` per component.
import { effectiveRules, ruleIndex, propDelta, stateId, componentStates } from '../intent.ts'
import type { Intent, Component, ComponentState, MotionSpec, Props, ProjectLike, NRect } from '../intent.ts'

export const componentSchemaName = 'crackup.component/1'
export interface SpecComponentRule {
  code: string
  category: string
  key: string
  value: string
  level: string
}
export interface SpecComponentRef {
  code: string
  adopt: string[]
  note?: string
}
export interface SpecComponent {
  code: string
  name: string
  category: string
  source: string
  /** The upstream props. */
  props: Props
  /** Only what the user changed: prop, original and new value. */
  changes: { prop: string; from: unknown; to: unknown }[]
  states: { state: ComponentState; instruction: string; props: Props; references: SpecComponentRef[]; rules: SpecComponentRule[] }[]
  motion: (Omit<MotionSpec, 'navigatesTo'> & { navigatesTo?: string; description: string })[]
  instances: { screen: string; region: NRect; overrides: Props }[]
  references: SpecComponentRef[]
  rules: SpecComponentRule[]
}

const sec = (ms: number) => (ms >= 1000 ? +(ms / 1000).toFixed(2) + ' s' : ms + ' ms')
/** One plain-English sentence for a transition. Used by the compiler and the storyboard. */
export function describeMotion(m: MotionSpec, target = ''): string {
  const when: Record<string, string> = {
    click: 'On click or tap',
    hover: 'On hover',
    focus: 'On focus',
    scroll: 'On scroll',
    swipe: 'On swipe',
  }
  const how: Record<string, string> = {
    jump: 'jumps straight to the new state',
    reverse: 'reverses from where it is',
    complete: 'finishes the current transition first',
  }
  const parts = [
    `${when[m.trigger] || 'On ' + m.trigger}, the component goes from ${m.from} to ${m.to}`,
    m.animation ? ` with a ${m.animation} animation` : '',
    ` over ${sec(m.durationMs)}`,
    m.durationMs ? ` using ${m.easing === 'spring' ? 'a spring curve' : m.easing + ' easing'}` : '',
    '.',
    ` If it is interrupted, it ${how[m.interruption] || how.jump}.`,
    m.keyboard ? ` Keyboard: ${m.keyboard}.` : ' It has no keyboard trigger.',
    m.reducedMotion ? ' With reduced motion it changes instantly.' : ' It keeps animating under reduced motion.',
    target ? ` It then navigates to ${target}.` : '',
  ]
  return parts.join('')
}

export interface ComponentContext {
  project: ProjectLike
  intent: Intent
  /** Screen code by ID. */
  screenCode: (id: string) => string
  /** Whether a screen ID is a live screen. */
  screen: (id: string) => boolean
}
/** Component specs, in code order. `ids` narrows; `motionOnly` keeps components with transitions. */
export function buildComponents(ctx: ComponentContext, ids?: string[], motionOnly = false): SpecComponent[] {
  const { intent } = ctx
  const refs = new Map(intent.references.map((r) => [r.id, r]))
  const refsOf = (kind: 'component' | 'state', id: string): SpecComponentRef[] =>
    intent.links
      .filter((l) => l.target.kind === kind && l.target.id === id)
      .map((l) => ({ link: l, r: refs.get(l.ref) }))
      .filter((x) => x.r && !x.r.orphaned)
      .map(({ link, r }) => ({ code: r!.code, adopt: [...link.adopt], ...(link.note ? { note: link.note } : {}) }))
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
  const index = ruleIndex(ctx.project, intent)
  const stateRuled = new Set(
    Object.values(intent.rules)
      .filter((r) => r.scope.level === 'state')
      .map((r) => r.scope.target),
  )
  const rulesFor = (target: Parameters<typeof effectiveRules>[1]): SpecComponentRule[] =>
    effectiveRules(ctx.project, target, intent, index)
      .filter((x) => x.category !== 'negative')
      .map((x) => ({ code: intent.rules[x.rule]?.code || '', category: x.category, key: x.key, value: x.value, level: x.scope.level }))
  const list = intent.components
    .filter((c) => (!ids || ids.includes(c.id)) && (!motionOnly || c.motion.length))
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
  return list.map((c: Component) => {
    const states = componentStates
      .map((s) => {
        const spec = c.states[s]
        const references = refsOf('state', stateId(c.id, s))
        const rules = stateRuled.has(stateId(c.id, s)) ? rulesFor({ kind: 'component', id: c.id, state: s }).filter((r) => r.level === 'state') : []
        return { state: s, instruction: spec?.instruction || '', props: spec?.props || {}, references, rules }
      })
      .filter((s) => s.instruction || Object.keys(s.props).length || s.references.length || s.rules.length)
    return {
      code: c.code,
      name: c.name,
      category: c.category,
      source: c.source,
      props: c.props,
      changes: propDelta(c).map((d) => ({ prop: d.key, from: d.from, to: d.to })),
      states,
      motion: c.motion.map((m) => {
        const { navigatesTo, ...rest } = m
        const code = navigatesTo && ctx.screen(navigatesTo) ? ctx.screenCode(navigatesTo) : ''
        return { ...rest, ...(code ? { navigatesTo: code } : {}), description: describeMotion(m, code) }
      }),
      instances: c.instances
        .filter((i) => ctx.screen(i.screen))
        .map((i) => ({ screen: ctx.screenCode(i.screen), region: i.region, overrides: c.instanceOverrides[i.id] || {} })),
      references: refsOf('component', c.id),
      rules: rulesFor({ kind: 'component', id: c.id }),
    }
  })
}
