// References on the canvas and in the inspector: the world-space overlay (marks,
// handles, connectors and target halos), the link popover, the Style section
// and the References panel. References live in project.intent, never in items,
// so artwork export and Preview never see them.
import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import {
  refKinds,
  traitGroups,
  traits,
  limits,
  sourceProblem,
  sourceHost,
  effectiveLinks,
  setReference,
  removeReference,
  markReference,
  removeLink,
  setLink,
  toWorld,
  worldBounds,
  screenInfo,
} from './intent.ts'
import { describeLink, linkConflicts, referenceLabel, targetLabel } from './references.ts'
import { regionWorld } from './annotations'
import { Field, Pick, Row } from './panels'
import { B } from './ui'
import { Link2, Unlink, Trash2, Crop } from 'lucide-react'

export const refColor = '#0e7490'
const kindNames = {
  screenshot: 'Screenshot',
  image: 'Image',
  website: 'Website',
  component: 'Component',
  typography: 'Typography',
  palette: 'Palette',
  rule: 'Rule',
  code: 'Code',
}
// The host exactly as parsed from the stored, normalized source.
export const domainOf = (src) => sourceHost(src)

// Where a connector lands: the top centre of a screen, or an annotation's corner.
function endOf(e, t, frames) {
  if (t.kind === 'screen') {
    const f = frames.get(t.id)
    return f && toWorld({ x: f.x + f.w / 2, y: f.y }, f)
  }
  if (t.kind === 'annotation') {
    const a = e.intent.annotations.find((o) => o.id === t.id)
    const f = a && !a.orphaned && frames.get(a.screen)
    if (!f) return null
    const r = regionWorld(a.region, f)
    return { x: r.x, y: r.y }
  }
  return null
}

// Connector ends arrive as a fresh array each render; compare them by value.
const sameMark = (a, b) =>
  a.r === b.r &&
  a.o === b.o &&
  a.z === b.z &&
  a.interactive === b.interactive &&
  a.ends.join(';') === b.ends.join(';')
const Mark = memo(function Mark({ r, o, z, interactive, ends }) {
  const b = worldBounds(o)
  // Clear of the selection's resize handles, which reach about 15 px out.
  const hx = b.x + b.w + 36 / z,
    hy = b.y + b.h / 2
  const s = 1 / z
  const label = r.code
  const w = 12 + label.length * 8.2
  const c = o.rotation ? `rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined
  return (
    <g data-ref-mark={r.id} className="ref-mark">
      <rect
        x={b.x - 3 / z}
        y={b.y - 3 / z}
        width={b.w + 6 / z}
        height={b.h + 6 / z}
        fill="none"
        stroke={refColor}
        strokeWidth={1.5 / z}
        strokeDasharray={`${8 / z} ${5 / z}`}
        pointerEvents="none"
        className="ref-outline"
      />
      {r.crop && (
        <rect
          transform={c}
          x={o.x + r.crop[0] * o.w}
          y={o.y + r.crop[1] * o.h}
          width={r.crop[2] * o.w}
          height={r.crop[3] * o.h}
          fill={refColor}
          fillOpacity=".08"
          stroke={refColor}
          strokeWidth={2 / z}
          pointerEvents="none"
          data-ref-crop={r.id}
        />
      )}
      {ends.map(([id, to, x, y, inherited]) => (
        <g
          key={id}
          data-link={id.split('@')[0]}
          data-link-ref={r.id}
          data-link-to={to}
          data-inherited={inherited ? '' : undefined}
          className="ref-link"
        >
          <path
            d={`M${hx} ${hy} C${(hx + x) / 2} ${hy} ${(hx + x) / 2} ${y} ${x} ${y}`}
            fill="none"
            stroke={refColor}
            strokeOpacity=".45"
            strokeWidth={1.6 / z}
            strokeDasharray={`${5 / z} ${4 / z}`}
            pointerEvents="none"
          />
          <path
            d={`M${hx} ${hy} C${(hx + x) / 2} ${hy} ${(hx + x) / 2} ${y} ${x} ${y}`}
            fill="none"
            stroke="transparent"
            strokeWidth={12 / z}
            pointerEvents={interactive ? 'stroke' : 'none'}
          />
          <circle cx={x} cy={y} r={3.5 / z} fill={refColor} pointerEvents="none" />
        </g>
      ))}
      {/* The badge selects the reference's layer. */}
      <g data-id={o.id} transform={`translate(${b.x} ${b.y - 15 / z}) scale(${s})`} cursor="pointer">
        <rect x={-8} y={-20} width={w + 16} height={40} fill="transparent" />
        <rect x={0} y={-11} width={w} height={22} rx={6} fill={refColor} stroke="white" strokeWidth="1.5" />
        <text
          x={w / 2}
          y={4.5}
          textAnchor="middle"
          fontSize="12.5"
          fontWeight="650"
          fill="white"
          fontFamily="Inter Variable"
        >
          {label}
        </text>
      </g>
      {/* Drag the handle onto a screen or annotation to link it. */}
      <g transform={`translate(${hx} ${hy}) scale(${s})`} className="ref-handle">
        <circle r={7} fill="white" stroke={refColor} strokeWidth="2" pointerEvents="none" />
        <circle r={2.5} fill={refColor} pointerEvents="none" />
        <circle
          r={19}
          fill="transparent"
          data-ref-handle={r.id}
          data-ref-item={r.item}
          cursor="crosshair"
          aria-label={'Link ' + r.code}
        />
      </g>
    </g>
  )
}, sameMark)

/** Reference marks, handles and connectors, plus halos on linked screens that
 * hover highlighting lights up. Interactive only in Design with Select or
 * Annotate; inert everywhere else through the same CSS rule as annotations. */
export function RefLayer({ E: e, display }) {
  if (!e.intent || !e.showNotes || !e.intent.references.length) return null
  const { x: cx, y: cy, z } = e.cam
  const interactive = e.mode === 'Design' && ['select', 'annotate'].includes(e.tool)
  const layers = new Map(display.map((o) => [String(o.id), o]))
  const frames = new Map(display.filter((o) => o.type === 'frame' && !o.hidden).map((f) => [String(f.id), f]))
  const el = e.canvas.current
  const pad = 80 / z
  const view = {
    x: -cx / z - pad,
    y: -cy / z - pad,
    w: (el?.clientWidth || innerWidth) / z + 2 * pad,
    h: (el?.clientHeight || innerHeight) / z + 2 * pad,
  }
  const seen = (r) =>
    r.x <= view.x + view.w && r.x + r.w >= view.x && r.y <= view.y + view.h && r.y + r.h >= view.y
  const halos = new Set()
  const marks = []
  // Effective links: live targets only, variant scope applied. Each connector
  // carries its own link ID and a typed target key ('screen:a', 'annotation:a').
  const byRef = new Map()
  for (const x of effectiveLinks({ ...e.project, intent: e.intent }, e.intent)) {
    if (!byRef.has(x.link.ref)) byRef.set(x.link.ref, [])
    byRef.get(x.link.ref).push(x)
  }
  for (const r of e.intent.references) {
    const o = !r.orphaned && layers.get(r.item)
    if (!o || o.hidden) continue
    const ends = []
    for (const x of byRef.get(r.id) || []) {
      const p = endOf(e, x.target, frames)
      if (!p) continue
      if (x.target.kind === 'screen') halos.add(x.target.id)
      ends.push([
        x.link.id + (x.via ? '@' + x.target.id : ''),
        x.target.kind + ':' + x.target.id,
        p.x,
        p.y,
        x.via ? 1 : 0,
      ])
    }
    const b = worldBounds(o)
    if (!seen(b) && !ends.some(([, , x, y]) => seen({ x, y, w: 0, h: 0 }))) continue
    marks.push(<Mark key={r.id} r={r} o={o} z={z} interactive={interactive} ends={ends} />)
  }
  return (
    <g className={'refs' + (interactive ? '' : ' inert')} data-refs="">
      {[...halos].map((id) => {
        const f = frames.get(id)
        return (
          <rect
            key={id}
            data-hl-screen={id}
            className="ref-halo"
            transform={f.rotation ? `rotate(${f.rotation} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined}
            x={f.x - 6 / z}
            y={f.y - 6 / z}
            width={f.w + 12 / z}
            height={f.h + 12 / z}
            rx={10 / z}
            fill="none"
            stroke={refColor}
            strokeWidth={4 / z}
            pointerEvents="none"
          />
        )
      })}
      {marks}
    </g>
  )
}

/** The trait chips, three labelled groups of toggle buttons. */
export function TraitChips({ adopt, change, compact }) {
  return (
    <div className={'trait-chips' + (compact ? ' compact' : '')}>
      {traitGroups.map((g) => (
        <div role="group" aria-label={g.name} key={g.name} className="trait-group">
          <span>{g.name}</span>
          <div>
            {g.traits.map((t) => {
              const on = adopt.includes(t)
              return (
                <button
                  key={t}
                  type="button"
                  className={'chip' + (on ? ' on' : '')}
                  aria-pressed={on}
                  data-trait={t}
                  onClick={(ev) => {
                    // WebKit does not focus a clicked button, and Enter must still reach the popover.
                    ev.currentTarget.focus()
                    change(
                      on ? adopt.filter((x) => x !== t) : traits.filter((x) => adopt.includes(x) || x === t),
                    )
                  }}
                >
                  {t}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Compact popover for a new or existing link, next to its target. Enter or
 * clicking away keeps it, Escape cancels a new link or closes an existing one
 * unchanged. Focus returns where it was. */
export function LinkBar({ E: e }) {
  const d = e.linkDraft
  const bar = useRef(),
    before = useRef(null),
    keep = useRef(),
    dirty = useRef(false)
  const [pos, setPos] = useState(null)
  keep.current = () => (d.id && !dirty.current ? e.cancelLink() : e.keepLink(d))
  useEffect(() => {
    before.current = document.activeElement
    bar.current?.querySelector('button.chip')?.focus({ preventScroll: true })
    const away = (ev) => {
      if (bar.current && !bar.current.contains(ev.target)) keep.current()
    }
    document.addEventListener('pointerdown', away, true)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      // Back to the control that opened the popover, even where a click did not focus it.
      const prior = d.opener?.isConnected ? d.opener : before.current
      if (prior && prior !== document.body && prior.isConnected) prior.focus?.({ preventScroll: true })
    }
  }, [])
  const frames = new Map(e.frames.map((f) => [String(f.id), f]))
  const end = endOf(e, d.target, frames)
  useLayoutEffect(() => {
    if (!bar.current) return
    const stage = bar.current.offsetParent
    const W = stage?.clientWidth || innerWidth,
      H = stage?.clientHeight || innerHeight
    const c = e.cam,
      p = end || { x: 0, y: 0 }
    const bw = bar.current.offsetWidth,
      bh = bar.current.offsetHeight
    let left = c.x + p.x * c.z + 14,
      top = c.y + p.y * c.z + 10
    if (left + bw > W - 8) left = c.x + p.x * c.z - bw - 14
    if (top + bh > H - 8) top = H - bh - 8
    setPos({ left: Math.round(Math.max(8, Math.min(left, W - bw - 8))), top: Math.round(Math.max(8, top)) })
  }, [e.cam, d.target.id, !!end])
  const link = {
    id: d.id || 'draft',
    ref: d.ref,
    target: d.target,
    adopt: d.adopt,
    scope: d.scope,
    ...(d.note ? { note: d.note } : {}),
  }
  const sentence = describeLink({ ...e.project, intent: e.intent }, link)
  const r = e.intent.references.find((o) => o.id === d.ref)
  const set = (changes) => {
    dirty.current = true
    e.setLinkDraft({ ...d, ...changes })
  }
  return (
    <div
      ref={bar}
      className="link-bar float"
      role="dialog"
      aria-label={(d.id ? 'Edit link from ' : 'New link from ') + (r?.code || 'reference')}
      style={pos || { opacity: 0, left: 0, top: 0 }}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault()
          ev.stopPropagation()
          e.cancelLink()
        } else if (
          ev.key === 'Enter' &&
          !ev.nativeEvent.isComposing &&
          ev.target.tagName !== 'SELECT' &&
          // Other buttons, such as Cancel, keep their own activation.
          !(ev.target.tagName === 'BUTTON' && !ev.target.classList.contains('chip'))
        ) {
          ev.preventDefault()
          ev.stopPropagation()
          dirty.current = true
          keep.current()
        }
      }}
    >
      <b className="link-title">
        {r?.code} → {targetLabel({ ...e.project, intent: e.intent }, d.target)}
      </b>
      <TraitChips adopt={d.adopt} change={(adopt) => set({ adopt })} />
      <p className="link-sentence" aria-live="polite">
        {sentence}
      </p>
      <div className="link-bar-row">
        {d.target.kind === 'screen' ? (
          <label>
            Apply to
            <select value={d.scope} onChange={(ev) => set({ scope: ev.target.value })}>
              <option value="target">This screen</option>
              <option value="variants">It and its variants</option>
            </select>
          </label>
        ) : (
          <span className="link-bar-spacer" />
        )}
        <button
          type="button"
          className="note-keep"
          onClick={() => {
            dirty.current = true
            keep.current()
          }}
        >
          {d.id ? 'Done' : 'Link'}
        </button>
        <button type="button" className="note-cancel" aria-label="Cancel link" onClick={() => e.cancelLink()}>
          ✕
        </button>
      </div>
    </div>
  )
}

// All link targets for a reference: screens (not reference frames) and annotations.
function targetsFor(e, r) {
  const p = { ...e.project, intent: e.intent }
  const out = []
  for (const f of e.screenFrames) {
    if (String(f.id) === r.item) continue
    out.push({
      target: { kind: 'screen', id: String(f.id) },
      label: targetLabel(p, { kind: 'screen', id: String(f.id) }, e.intent),
    })
    for (const a of e.intent.annotations)
      if (!a.orphaned && a.screen === String(f.id))
        out.push({
          target: { kind: 'annotation', id: a.id },
          label: targetLabel(p, { kind: 'annotation', id: a.id }, e.intent),
        })
  }
  return out
}

function LinkTo({ E: e, r }) {
  const [q, setQ] = useState('')
  const all = useMemo(() => targetsFor(e, r), [e.intent, e.screenFrames, r.id])
  const needle = q.trim().toLowerCase()
  const shown = all.filter((t) => !needle || t.label.toLowerCase().includes(needle)).slice(0, 40)
  return (
    <details className="link-to">
      <summary>Link to…</summary>
      <input
        type="search"
        aria-label={'Find a target for ' + r.code}
        placeholder="Search screens and annotations"
        value={q}
        onChange={(ev) => setQ(ev.target.value)}
      />
      <ul>
        {shown.map((t) => (
          <li key={t.target.kind + t.target.id}>
            <Button className="row" onClick={(ev) => e.openLink(r.id, t.target, undefined, ev.currentTarget)}>
              <span>{t.label}</span>
            </Button>
          </li>
        ))}
        {!shown.length && <li className="empty">No matching screens or annotations</li>}
      </ul>
    </details>
  )
}

function CropFields({ E: e, r }) {
  const c = r.crop || [0, 0, 1, 1]
  const inset = { left: c[0], top: c[1], right: 1 - c[0] - c[2], bottom: 1 - c[1] - c[3] }
  const pct = (n) => Math.round(n * 1000) / 10
  const set = (k) => (v) => {
    const r4 = (n) => Math.round(n * 1e4) / 1e4
    const next = Object.fromEntries(
      Object.entries({ ...inset, [k]: Math.min(99, Math.max(0, v)) / 100 }).map(([k, n]) => [k, r4(n)]),
    )
    const w = r4(1 - next.left - next.right),
      h = r4(1 - next.top - next.bottom)
    if (w < 0.01 || h < 0.01) return e.notify('Leave at least 1% of the reference visible.')
    const crop = [next.left, next.top, Math.min(w, 1 - next.left), Math.min(h, 1 - next.top)]
    e.change((i) => setReference(i, r.id, { crop: crop.join() === '0,0,1,1' ? null : crop }))
  }
  return (
    <>
      <h4>
        <Crop size={15} aria-hidden="true" /> Reference crop
      </h4>
      <p>Only this part of the layer is the reference. The artwork is not cropped.</p>
      <div className="fields">
        {['left', 'top', 'right', 'bottom'].map((k) => (
          <Field key={k} label={'Reference ' + k + ' %'} value={pct(inset[k])} max={99} change={set(k)} />
        ))}
      </div>
      {r.crop && (
        <Row onClick={() => e.change((i) => setReference(i, r.id, { crop: null }))}>
          Remove reference crop
        </Row>
      )}
    </>
  )
}

/** Style section for an image or frame: mark it as a reference, or edit it. */
export function ReferenceSection({ E: e, o }) {
  if (!e.intent) return null
  const r = e.refByItem.get(String(o.id))
  if (!r)
    return (
      <section className="ref-meta" aria-label="Reference">
        <Row
          icon={Link2}
          onClick={() =>
            e.change((i) =>
              markReference(i, o.id, { kind: o.type === 'frame' ? 'screenshot' : 'image', title: '' }),
            )
          }
        >
          Mark as reference
        </Row>
        {o.type === 'frame' && <p>A reference frame is not a screen. It keeps its screen code for later.</p>}
      </section>
    )
  const p = { ...e.project, intent: e.intent }
  const links = e.intent.links.filter((l) => l.ref === r.id)
  const conflicts = linkConflicts(p).filter((c) => c.refs.includes(r.id))
  const domain = r.source && domainOf(r.source)
  return (
    <section className="ref-meta" aria-label="Reference">
      <h4>
        Reference <code>{r.code}</code>
        {conflicts.length > 0 && (
          <span className="warn-chip" role="status">
            {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}
          </span>
        )}
      </h4>
      <Pick
        label="Kind"
        values={refKinds}
        labels={kindNames}
        value={r.kind}
        change={(kind) => e.change((i) => setReference(i, r.id, { kind }))}
      />
      <Field
        label="Reference title"
        type="text"
        empty
        limit={limits.text}
        value={r.title}
        change={(title) => e.change((i) => setReference(i, r.id, { title }))}
      />
      <Field
        label="Source URL"
        type="text"
        empty
        limit={limits.source}
        value={r.source || ''}
        check={(v) => (v ? sourceProblem(v) : '')}
        change={(source) => e.change((i) => setReference(i, r.id, { source }))}
      />
      {r.sourceRemoved && (
        <p className="warn-chip" role="status">
          Source removed: the saved address could not be used. Enter it again to restore it.
        </p>
      )}
      {domain && (
        <p>
          <a className="kit-reference" href={r.source} target="_blank" rel="noopener noreferrer">
            {domain} ↗
          </a>
        </p>
      )}
      <CropFields E={e} r={r} />
      <h4>Links ({links.length})</h4>
      {links.map((l) => (
        <div className="ref-link-row" key={l.id}>
          <b>{targetLabel(p, l.target, e.intent)}</b>
          <TraitChips
            compact
            adopt={l.adopt}
            change={(adopt) => e.change((i) => setLink(i, l.id, { adopt }))}
          />
          <p className="link-sentence">{describeLink(p, l)}</p>
          {conflicts
            .filter((c) => c.links.includes(l.id))
            .map((c) => (
              <span className="warn-chip" key={c.kind + c.trait + c.target.id}>
                {c.trait}: also from{' '}
                {c.refs
                  .filter((x) => x !== r.id)
                  .map((x) => e.intent.references.find((o) => o.id === x)?.code)
                  .join(', ')}
                {c.kind === 'contained' &&
                  (c.specific?.includes(l.id)
                    ? ' (this link is more specific)'
                    : ' (the annotation link is more specific)')}
              </span>
            ))}
          <div className="inline">
            <Row onClick={() => e.openLink(r.id, l.target, l)}>Edit</Row>
            <B
              name={'Unlink ' + targetLabel(p, l.target, e.intent)}
              icon={Unlink}
              onClick={() => e.change((i) => removeLink(i, l.id))}
            />
          </div>
        </div>
      ))}
      <LinkTo E={e} r={r} />
      <Row icon={Trash2} onClick={() => e.change((i) => removeReference(i, r.id))}>
        Stop using as reference
      </Row>
    </section>
  )
}

/** References linked to a screen or annotation, with conflicts, for inspectors. */
export function LinkedReferences({ E: e, target }) {
  if (!e.intent) return null
  const p = { ...e.project, intent: e.intent }
  const reach = effectiveLinks(p, e.intent).filter(
    (x) => x.target.kind === target.kind && x.target.id === target.id,
  )
  const links = reach.map((x) => x.link)
  if (!links.length) return null
  const via = new Map(reach.filter((x) => x.via).map((x) => [x.link.id, x.via]))
  const conflicts = linkConflicts(p).filter((c) => c.target.kind === target.kind && c.target.id === target.id)
  return (
    <div className="linked-refs">
      <h4>
        References
        {conflicts.length > 0 && (
          <span className="warn-chip" role="status">
            {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}
          </span>
        )}
      </h4>
      {links.map((l) => (
        <p
          key={l.id}
          onPointerEnter={() => e.highlight('ref', l.ref)}
          onPointerLeave={() => e.highlight(null)}
        >
          {via.has(l.id) && (
            <>Inherited from {targetLabel(p, { kind: 'screen', id: via.get(l.id) }, e.intent)}: </>
          )}
          {describeLink(p, l)}
        </p>
      ))}
      {conflicts.map((c) => (
        <span className="warn-chip" key={c.kind + c.trait + c.links.join()}>
          {c.trait} comes from{' '}
          {c.refs.map((x) => e.intent.references.find((o) => o.id === x)?.code).join(' and ')}
          {c.kind === 'contained' ? '. The annotation link is more specific.' : ''}
        </span>
      ))}
    </div>
  )
}

/** Tabs shared by the Annotations and References panels. */
export function ListTabs({ E: e }) {
  return (
    <div className="tabs" role="tablist" aria-label="Lists">
      {[
        ['annotations', 'Annotations'],
        ['references', 'References'],
      ].map(([k, name]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={e.panel === k}
          className={e.panel === k ? 'on' : ''}
          onClick={() => e.setPanel(k)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/** Every reference with its code, kind, source domain, links and conflicts. */
export function ReferencesPanel({ E: e }) {
  const [q, setQ] = useState(''),
    [kind, setKind] = useState(''),
    [only, setOnly] = useState('')
  if (!e.intent) return <p>References from a newer version of Crackup are read-only.</p>
  const p = { ...e.project, intent: e.intent }
  const conflicts = linkConflicts(p)
  const count = new Map()
  for (const c of conflicts) for (const r of c.refs) count.set(r, (count.get(r) || 0) + 1)
  const linkCount = new Map()
  for (const l of e.intent.links) linkCount.set(l.ref, (linkCount.get(l.ref) || 0) + 1)
  const needle = q.trim().toLowerCase()
  const all = e.intent.references
  const shown = all.filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!only || (only === 'conflicts' ? count.has(r.id) : only === 'orphaned' ? r.orphaned : !r.orphaned)) &&
      (!needle ||
        (referenceLabel(p, r, e.intent) + ' ' + r.kind + ' ' + (r.source || ''))
          .toLowerCase()
          .includes(needle)),
  )
  const jump = (r) => {
    const o = e.items.find((x) => String(x.id) === r.item)
    if (!o) return
    e.selectTool('select')
    e.select([o.id])
    if (!e.locked) e.jump(o)
    e.setPanel('style')
  }
  return (
    <section className="notes-panel refs-panel" aria-label="References list">
      <div className="search">
        <input
          type="search"
          aria-label="Search references"
          placeholder="Search references"
          value={q}
          onChange={(ev) => setQ(ev.target.value)}
        />
      </div>
      <div className="note-filters">
        <Pick
          label="Kind"
          values={['', ...refKinds]}
          labels={{ '': 'All', ...kindNames }}
          value={kind}
          change={setKind}
        />
        <Pick
          label="Show"
          values={['', 'conflicts', 'attached', 'orphaned']}
          labels={{ '': 'All', conflicts: 'With conflicts', attached: 'Attached', orphaned: 'Orphaned' }}
          value={only}
          change={setOnly}
        />
      </div>
      <p className="note-count" role="status">
        {shown.length === all.length
          ? all.length + ' reference' + (all.length === 1 ? '' : 's')
          : shown.length + ' of ' + all.length + ' references'}
        {conflicts.length > 0 && ' · ' + conflicts.length + ' conflict' + (conflicts.length > 1 ? 's' : '')}
      </p>
      {!all.length && <p>Select an image or frame, open Style and choose Mark as reference.</p>}
      <ul>
        {shown.map((r) => (
          <li
            key={r.id}
            onPointerEnter={() => e.highlight('ref', r.id)}
            onPointerLeave={() => e.highlight(null)}
          >
            <Button
              className="note-row"
              disabled={r.orphaned}
              onFocus={() => e.highlight('ref', r.id)}
              onBlur={() => e.highlight(null)}
              onClick={() => jump(r)}
            >
              <b className="note-num ref-num">{r.code.replace('REF-', '')}</b>
              <span>
                <strong>
                  {r.code} · {kindNames[r.kind]}
                  {r.orphaned ? ' · Orphaned' : ''}
                  {r.sourceRemoved ? ' · Source removed' : ''}
                </strong>
                <small>
                  {[
                    r.title || e.items.find((x) => String(x.id) === r.item)?.name,
                    r.source && domainOf(r.source),
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Untitled'}
                </small>
              </span>
              <em>
                {linkCount.get(r.id) || 0} link{linkCount.get(r.id) === 1 ? '' : 's'}
                {count.has(r.id) && <span className="warn-chip"> {count.get(r.id)} conflict</span>}
              </em>
            </Button>
            {r.orphaned && (
              <div className="inline">
                <span>Its layer was deleted.</span>
                <B
                  name={'Delete ' + r.code}
                  icon={Trash2}
                  onClick={() => e.change((i) => removeReference(i, r.id))}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export { screenInfo }

/** A hidden halo on every screen, lit by rule highlighting. */
export function ScreenHalos({ E: e, display }) {
  if (!e.intent || !Object.keys(e.intent.rules).length) return null
  const z = e.cam.z
  const ids = new Set(e.screenFrames.map((f) => String(f.id)))
  return (
    <g className="screen-halos" pointerEvents="none">
      {display
        .filter((f) => f.type === 'frame' && !f.hidden && ids.has(String(f.id)))
        .map((f) => (
          <rect
            key={f.id}
            data-hl-screen={f.id}
            className="ref-halo"
            transform={f.rotation ? `rotate(${f.rotation} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined}
            x={f.x - 9 / z}
            y={f.y - 9 / z}
            width={f.w + 18 / z}
            height={f.h + 18 / z}
            rx={12 / z}
            fill="none"
            stroke={refColor}
            strokeWidth={4 / z}
          />
        ))}
    </g>
  )
}
