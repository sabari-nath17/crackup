// M9: the Components panel. Browse the curated library with a live sandboxed
// preview, add a component to the sketch (and onto the selected screen), then
// work on it: targeted properties with original-versus-modified deltas, the state
// matrix, the motion storyboard, instances and reference links. Every edit is one
// `change(fn)` against the latest intent, so each is one undo entry.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Plus, Trash2, Play, RotateCcw, ChevronLeft } from 'lucide-react'
import { Field, Pick, Row, Toggle } from '../panels'
import { SandboxHost } from './SandboxHost'
import { registry, getComponent } from './registry'
import { describeMotion } from './spec'
import { focusComponent, useFocusedComponent } from './focus'
import './components.css'
import {
  addComponent,
  addInstance,
  addLink,
  addMotion,
  componentCategories,
  componentStates,
  easingCurves,
  interruptionBehaviors,
  motionTriggers,
  propDelta,
  removeComponent,
  removeInstance,
  removeLink,
  removeMotion,
  resetComponentProp,
  resolveProps,
  setComponent,
  setComponentProp,
  setInstanceRegion,
  setMotion,
  setStateSpec,
  stateId,
} from '../intent.ts'

const show = (v) => (Array.isArray(v) ? v.join(', ') : v === undefined ? '—' : String(v))
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

export function ComponentsPanel({ E: e }) {
  const focused = useFocusedComponent()
  const comps = e.intent?.components || []
  const c = comps.find((x) => x.id === focused)
  if (!e.intent) return <p className="compile-note">This sketch is read-only here, so components can't be edited.</p>
  return c ? <Inspector E={e} c={c} /> : <Browser E={e} comps={comps} />
}

function Browser({ E: e, comps }) {
  const [tab, setTab] = useState(comps.length ? 'sketch' : 'library')
  const [cat, setCat] = useState('navigation')
  const list = registry.filter((r) => r.category === cat)
  const [pick, setPick] = useState(list[0]?.id)
  const r = getComponent(pick) || list[0]
  useEffect(() => {
    if (!list.some((x) => x.id === pick)) setPick(list[0]?.id)
  }, [cat])
  const frame = e.first?.type === 'frame' && e.screenFrames.some((f) => f.id === e.first.id) ? String(e.first.id) : ''
  const add = () => {
    const made = e.change((i) => {
      const [c, n] = addComponent(i, { source: r.id, category: r.category, name: r.name, props: r.defaultProps })
      const placed = frame && n.screens[frame] ? addInstance(n, c.id, { screen: frame })[1] : n
      return [c, placed]
    })
    if (made?.id) {
      focusComponent(made.id)
      e.notify('Added ' + made.code + (frame ? ' to the selected screen.' : '. Select a screen to place it.'))
    }
  }
  return (
    <section className="cmp" aria-label="Components">
      <div className="cmp-tabs" role="tablist">
        {[
          ['library', 'Library'],
          ['sketch', 'In this sketch (' + comps.length + ')'],
        ].map(([k, t]) => (
          <Button key={k} role="tab" aria-selected={tab === k} className={'row' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
            {t}
          </Button>
        ))}
      </div>
      {tab === 'library' && r && (
        <>
          <Pick label="Category" values={componentCategories} labels={Object.fromEntries(componentCategories.map((k) => [k, cap(k)]))} value={cat} change={setCat} />
          <ul className="cmp-list" aria-label="Library components">
            {list.map((x) => (
              <li key={x.id}>
                <Button className={'row' + (x.id === r.id ? ' on' : '')} data-registry={x.id} onClick={() => setPick(x.id)}>
                  <span>{x.name}</span>
                </Button>
              </li>
            ))}
          </ul>
          <p className="compile-note">{r.description}</p>
          <SandboxHost registryId={r.id} props={r.defaultProps} height={200} label={'Live preview of ' + r.name} />
          <Row icon={Plus} onClick={add}>
            Add to sketch{frame ? ' and the selected screen' : ''}
          </Row>
        </>
      )}
      {tab === 'sketch' &&
        (comps.length ? (
          <ul className="cmp-list" aria-label="Components in this sketch">
            {comps.map((c) => (
              <li key={c.id}>
                <Button className="row" data-component={c.id} onClick={() => focusComponent(c.id)}>
                  <span>
                    <code>{c.code}</code> {c.name}
                  </span>
                  <small>
                    {c.instances.length} placed · {Object.keys(c.overrides).length} changed
                  </small>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="compile-note">No components yet. Pick one in the Library and add it.</p>
        ))}
    </section>
  )
}

// A control for one prop. Commits on blur or change, never per keystroke.
function PropControl({ spec, value, onSet }) {
  const k = 'p-' + spec.key
  if (spec.type === 'boolean') return <Toggle label={spec.label} value={!!value} change={onSet} />
  if (spec.type === 'select') return <Pick label={spec.label} values={spec.options} value={String(value)} change={onSet} />
  if (spec.type === 'number')
    return <Field label={spec.label} value={Number(value ?? spec.default)} min={spec.min ?? 0} max={spec.max ?? 1e4} change={onSet} />
  if (spec.type === 'json')
    return (
      <label>
        {spec.label} (one per line)
        <textarea
          key={JSON.stringify(value)}
          data-prop={spec.key}
          rows={Math.min(6, Math.max(2, (Array.isArray(value) ? value : []).length))}
          defaultValue={(Array.isArray(value) ? value : []).join('\n')}
          onBlur={(ev) => {
            const next = ev.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 24)
            if (JSON.stringify(next) !== JSON.stringify(value)) onSet(next)
          }}
        />
      </label>
    )
  return <Field type="text" label={spec.label} value={String(value ?? '')} limit={200} empty change={onSet} key={k} />
}

function Links({ E: e, kind, id, label }) {
  const intent = e.intent
  const mine = intent.links.filter((l) => l.target.kind === kind && l.target.id === id)
  const refs = new Map(intent.references.map((r) => [r.id, r]))
  const free = intent.references.filter((r) => !r.orphaned && !mine.some((l) => l.ref === r.id))
  const [ref, setRef] = useState('')
  const chosen = free.some((r) => r.id === ref) ? ref : free[0]?.id || ''
  return (
    <div className="cmp-links" data-links={kind}>
      <h5>{label}</h5>
      {mine.length === 0 && <small>No references linked.</small>}
      <ul>
        {mine.map((l) => (
          <li key={l.id}>
            <code>{refs.get(l.ref)?.code}</code> {refs.get(l.ref)?.title || ''}
            <Button className="row" aria-label={'Unlink ' + (refs.get(l.ref)?.code || 'reference')} onClick={() => e.change((i) => removeLink(i, l.id))}>
              <Trash2 size={14} />
            </Button>
          </li>
        ))}
      </ul>
      {free.length > 0 && (
        <div className="cmp-inline">
          <Pick label="Reference" values={free.map((r) => r.id)} labels={Object.fromEntries(free.map((r) => [r.id, r.code + ' ' + (r.title || '')]))} value={chosen} change={setRef} />
          <Button className="row" onClick={() => e.change((i) => addLink(i, { ref: chosen, target: { kind, id } }))}>
            Link
          </Button>
        </div>
      )}
    </div>
  )
}

function Inspector({ E: e, c }) {
  const meta = getComponent(c.source)
  const [state, setState] = useState('default')
  const [scope, setScope] = useState('')
  const [section, setSection] = useState('properties')
  const inst = c.instances.find((i) => i.id === scope)
  const frameName = (id) => e.intent.screens[id]?.code || id
  const props = resolveProps(c, { instance: inst?.id, state })
  const delta = propDelta(c)
  const sections = [
    ['properties', 'Properties'],
    ['states', 'States'],
    ['motion', 'Motion'],
    ['instances', 'Instances'],
  ]
  return (
    <section className="cmp inspector" aria-label={'Component ' + c.code} data-component-open={c.id}>
      <Button className="row" onClick={() => focusComponent('')}>
        <ChevronLeft size={16} /> <span>All components</span>
      </Button>
      <h4>
        <code>{c.code}</code> {c.name}
      </h4>
      <SandboxHost registryId={meta ? c.source : ''} props={props} state={state} height={200} label={'Live preview of ' + c.code} />
      <Pick label="Show state" values={componentStates} value={state} change={setState} />
      <div className="cmp-tabs" role="tablist">
        {sections.map(([k, t]) => (
          <Button key={k} role="tab" aria-selected={section === k} className={'row' + (section === k ? ' on' : '')} onClick={() => setSection(k)}>
            {t}
          </Button>
        ))}
      </div>
      {section === 'properties' && (
        <>
          <Field type="text" label="Name" value={c.name} limit={80} change={(name) => e.change((i) => setComponent(i, c.id, { name }))} />
          {c.instances.length > 0 && (
            <Pick
              label="Edit for"
              values={['', ...c.instances.map((i) => i.id)]}
              labels={{ '': 'All instances', ...Object.fromEntries(c.instances.map((i, n) => [i.id, frameName(i.screen) + ' #' + (n + 1)])) }}
              value={scope}
              change={setScope}
            />
          )}
          {meta ? (
            meta.propSchema.map((spec) => {
              const own = inst ? spec.key in (c.instanceOverrides[inst.id] || {}) : spec.key in c.overrides
              return (
                <div key={spec.key} className={'cmp-prop' + (own ? ' modified' : '')} data-prop-row={spec.key}>
                  <PropControl spec={spec} value={props[spec.key] ?? spec.default} onSet={(v) => e.change((i) => setComponentProp(i, c.id, spec.key, v, inst?.id))} />
                  {own && (
                    <small>
                      {inst ? 'Own to this instance' : 'Changed'} · was {show(inst ? resolveProps(c)[spec.key] : c.props[spec.key])}
                      <Button className="row" aria-label={'Reset ' + spec.label} onClick={() => e.change((i) => resetComponentProp(i, c.id, spec.key, inst?.id))}>
                        <RotateCcw size={14} />
                      </Button>
                    </small>
                  )}
                  {!inst && !own && c.instances.some((i) => spec.key in (c.instanceOverrides[i.id] || {})) && (
                    <small>Some instances use their own value.</small>
                  )}
                </div>
              )
            })
          ) : (
            <p className="compile-note">This is an external reference, so there are no live properties.</p>
          )}
          <h5>Exported changes</h5>
          {delta.length ? (
            <ul className="cmp-delta" data-delta="">
              {delta.map((d) => (
                <li key={d.key}>
                  <code>{d.key}</code>: {show(d.from)} → {show(d.to)}
                </li>
              ))}
            </ul>
          ) : (
            <small>Nothing changed from the original, so the export carries no property changes.</small>
          )}
          <Links E={e} kind="component" id={c.id} label="Component references" />
        </>
      )}
      {section === 'states' && <States E={e} c={c} state={state} setState={setState} meta={meta} />}
      {section === 'motion' && <Motion E={e} c={c} />}
      {section === 'instances' && (
        <>
          {c.instances.length === 0 && <p className="compile-note">Not placed yet. Select a screen on the canvas, then place it.</p>}
          {c.instances.map((i, n) => (
            <fieldset key={i.id} className="cmp-instance" data-instance={i.id}>
              <legend>
                {frameName(i.screen)} #{n + 1}
                {Object.keys(c.instanceOverrides[i.id] || {}).length ? ' · own ' + Object.keys(c.instanceOverrides[i.id]).join(', ') : ' · follows the component'}
              </legend>
              {['x', 'y', 'w', 'h'].map((k, j) => (
                <Field
                  key={k}
                  label={k.toUpperCase() + ' %'}
                  value={Math.round(i.region[j] * 100)}
                  min={0}
                  max={100}
                  change={(v) => e.change((x) => setInstanceRegion(x, c.id, i.id, i.region.map((r, q) => (q === j ? v / 100 : r))))}
                />
              ))}
              <Row icon={Trash2} onClick={() => e.change((x) => removeInstance(x, c.id, i.id))}>
                Remove from screen
              </Row>
            </fieldset>
          ))}
          <Place E={e} c={c} />
        </>
      )}
      <Row
        icon={Trash2}
        onClick={() => {
          focusComponent('')
          e.change((i) => removeComponent(i, c.id))
        }}
      >
        Delete component
      </Row>
    </section>
  )
}

function Place({ E: e, c }) {
  const screens = e.screenFrames.map((f) => String(f.id)).filter((id) => e.intent.screens[id])
  const [at, setAt] = useState('')
  const pick = screens.includes(at) ? at : e.first?.type === 'frame' && screens.includes(String(e.first.id)) ? String(e.first.id) : screens[0] || ''
  if (!screens.length) return <small>Add a screen to place components on.</small>
  return (
    <>
      <Pick label="Screen" values={screens} labels={Object.fromEntries(screens.map((id) => [id, e.intent.screens[id].code + ' ' + (e.screenFrames.find((f) => String(f.id) === id)?.name || '')]))} value={pick} change={setAt} />
      <Row icon={Plus} onClick={() => e.change((i) => [null, addInstance(i, c.id, { screen: pick })[1]])}>
        Place on this screen
      </Row>
    </>
  )
}

function States({ E: e, c, state, setState, meta }) {
  const spec = c.states[state] || {}
  const [key, setKey] = useState(meta?.propSchema[0]?.key || '')
  const stateProps = spec.props || {}
  const schema = meta?.propSchema.find((p) => p.key === key)
  return (
    <>
      <div className="cmp-matrix" role="group" aria-label="State matrix" data-matrix="">
        {componentStates.map((s) => {
          const filled = !!(c.states[s]?.instruction || Object.keys(c.states[s]?.props || {}).length) || e.intent.links.some((l) => l.target.kind === 'state' && l.target.id === stateId(c.id, s))
          return (
            <button key={s} type="button" data-state={s} className={'chip' + (s === state ? ' on' : '')} aria-pressed={s === state} onClick={() => setState(s)}>
              {s}
              {filled && <i aria-label="has details" />}
            </button>
          )
        })}
      </div>
      <h5>{cap(state)} state</h5>
      <label>
        Instruction
        <textarea
          key={state + (spec.instruction || '')}
          data-state-instruction=""
          rows={3}
          maxLength={4000}
          defaultValue={spec.instruction || ''}
          placeholder={'What should this look like or do when ' + state + '?'}
          onBlur={(ev) => {
            const v = ev.target.value.trim()
            if (v !== (spec.instruction || '')) e.change((i) => setStateSpec(i, c.id, state, { instruction: v }))
          }}
        />
      </label>
      {meta && (
        <>
          <small>Props in this state</small>
          <ul className="cmp-delta">
            {Object.entries(stateProps).map(([k, v]) => (
              <li key={k}>
                <code>{k}</code> = {show(v)}
                <Button
                  className="row"
                  aria-label={'Remove ' + k}
                  onClick={() => {
                    const { [k]: _, ...rest } = stateProps
                    e.change((i) => setStateSpec(i, c.id, state, { props: rest }))
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </li>
            ))}
          </ul>
          <div className="cmp-inline">
            <Pick label="Prop" values={meta.propSchema.map((p) => p.key)} value={key} change={setKey} />
            {schema && schema.type !== 'json' && (
              <Field
                type={schema.type === 'number' ? 'number' : 'text'}
                label="Value"
                value={schema.type === 'number' ? Number(stateProps[key] ?? c.props[key] ?? 0) : String(stateProps[key] ?? '')}
                empty
                min={schema.min ?? 0}
                max={schema.max ?? 1e4}
                change={(v) => e.change((i) => setStateSpec(i, c.id, state, { props: { ...stateProps, [key]: v } }))}
              />
            )}
          </div>
        </>
      )}
      <Links E={e} kind="state" id={stateId(c.id, state)} label={cap(state) + ' references'} />
    </>
  )
}

function Motion({ E: e, c }) {
  const [ix, setIx] = useState(0)
  const m = c.motion[ix]
  const meta = getComponent(c.source)
  const [draft, setDraft] = useState(null)
  useEffect(() => setDraft(null), [ix, m])
  const live = m && draft != null ? { ...m, durationMs: draft } : m
  const host = useRef(null)
  const screens = e.screenFrames.map((f) => [String(f.id), e.intent.screens[String(f.id)]?.code || String(f.id)])
  const set = (changes) => e.change((i) => setMotion(i, c.id, ix, changes))
  const motion = useMemo(
    () => live && { from: live.from, to: live.to, durationMs: live.durationMs, easing: live.easing, reducedMotion: live.reducedMotion },
    [live?.from, live?.to, live?.durationMs, live?.easing, live?.reducedMotion],
  )
  const target = m?.navigatesTo ? e.intent.screens[m.navigatesTo]?.code || '' : ''
  return (
    <>
      <ul className="cmp-list" aria-label="Transitions">
        {c.motion.map((t, n) => (
          <li key={n}>
            <Button className={'row' + (n === ix ? ' on' : '')} data-motion={n} onClick={() => setIx(n)}>
              <span>
                {t.from} → {t.to}
              </span>
              <small>{t.trigger}</small>
            </Button>
          </li>
        ))}
      </ul>
      <Row
        icon={Plus}
        onClick={() => {
          const at = c.motion.length
          e.change((i) => [null, addMotion(i, c.id, { from: 'default', to: 'hover', trigger: 'hover' })[1]])
          setIx(at)
        }}
      >
        Add a transition
      </Row>
      {m && (
        <div className="cmp-motion" data-storyboard="">
          <div className="cmp-inline">
            <Pick label="From" values={componentStates} value={m.from} change={(from) => set({ from })} />
            <Pick label="To" values={componentStates} value={m.to} change={(to) => set({ to })} />
          </div>
          <Pick label="Trigger" values={motionTriggers} value={m.trigger} change={(trigger) => set({ trigger })} />
          <Field type="text" label="Animation" value={m.animation} limit={200} change={(animation) => set({ animation })} />
          <label>
            Duration {live.durationMs} ms
            <input
              type="range"
              min={0}
              max={2000}
              step={10}
              data-duration=""
              value={live.durationMs}
              onChange={(ev) => setDraft(+ev.target.value)}
              onPointerUp={() => draft != null && (set({ durationMs: draft }), setDraft(null))}
              onKeyUp={() => draft != null && (set({ durationMs: draft }), setDraft(null))}
              onBlur={() => draft != null && (set({ durationMs: draft }), setDraft(null))}
            />
          </label>
          <Pick label="Easing" values={easingCurves} value={m.easing} change={(easing) => set({ easing })} />
          <Pick label="If interrupted" values={interruptionBehaviors} value={m.interruption} change={(interruption) => set({ interruption })} />
          <Field type="text" label="Keyboard trigger" value={m.keyboard || ''} limit={40} empty change={(keyboard) => set({ keyboard })} />
          <Toggle label="Honor reduced motion" value={m.reducedMotion} change={(reducedMotion) => set({ reducedMotion })} />
          <Pick
            label="Navigates to"
            values={['', ...screens.map(([id]) => id)]}
            labels={{ '': 'Nowhere', ...Object.fromEntries(screens) }}
            value={m.navigatesTo || ''}
            change={(navigatesTo) => set({ navigatesTo })}
          />
          {meta && (
            <>
              <SandboxHost ref={host} registryId={c.source} props={resolveProps(c)} motion={motion} height={160} label={'Motion preview of ' + c.code} />
              <Row icon={Play} onClick={() => host.current?.replay()}>
                Replay
              </Row>
            </>
          )}
          <p className="cmp-spec" data-motion-spec="">
            {describeMotion(live, target)}
          </p>
          <Row icon={Trash2} onClick={() => (e.change((i) => removeMotion(i, c.id, ix)), setIx(Math.max(0, ix - 1)))}>
            Remove this transition
          </Row>
        </div>
      )}
    </>
  )
}
