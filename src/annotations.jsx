// Semantic annotations on the canvas: the world-space overlay inside the camera
// <g> and the inline action bar for a new annotation. Annotations live in
// project.intent, never in items, so ink tools, export and Preview never see them.
import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DictateButton } from './voiceNote'
import { actions, fromNormalized, limits, toWorld } from './intent.ts'

export const noteColors = { base: '#7c3aed', preserve: '#15803d', question: '#c2410c' }
export const noteColor = (action) =>
  action === 'Preserve' ? noteColors.preserve : action === 'Question' ? noteColors.question : noteColors.base
export const noteNumber = (code) => String(+String(code).split('-')[1] || '')
const handles = ['nw', 'ne', 'se', 'sw']

function Badge({ x, y, z, label, color, action, selected }) {
  const s = 1 / z,
    w = Math.max(22, 12 + label.length * 8.2)
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className="note-badge">
      {/* At least 36 screen pixels to hit with a finger. */}
      <rect x={-8} y={-20} width={w + 40} height={40} fill="transparent" />
      <rect
        x={0}
        y={-11}
        width={w}
        height={22}
        rx={11}
        fill={color}
        stroke="white"
        strokeWidth={selected ? 2.5 : 1.5}
      />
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
      {action === 'Preserve' && (
        // Lock glyph beside the number.
        <g transform={`translate(${w + 3} -9)`} fill="none" stroke={color} strokeWidth="1.8">
          <rect x="0" y="7" width="12" height="9" rx="2" fill="white" />
          <path d="M3 7V5a3 3 0 0 1 6 0v2" />
        </g>
      )}
      {action === 'Question' && (
        <g transform={`translate(${w + 3} -9)`}>
          <circle cx="8" cy="9" r="8" fill="white" stroke={color} strokeWidth="1.6" />
          <text x="8" y="13.3" textAnchor="middle" fontSize="12" fontWeight="700" fill={color}>
            ?
          </text>
        </g>
      )}
    </g>
  )
}

// World bounds of a region on a possibly rotated frame.
export function regionWorld(region, f) {
  const r = fromNormalized(region, f)
  if (!f.rotation) return r
  const ps = [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ].map(([x, y]) => toWorld({ x, y }, f))
  const xs = ps.map((p) => p.x),
    ys = ps.map((p) => p.y)
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  }
}

// One annotation. Memoized: panning, other annotations and unrelated edits do
// not re-render it. Geometry is frame-local inside the frame's rotation.
const Note = memo(function Note({ a, f, z, selected, interactive, region }) {
  const r = fromNormalized(region || a.region, f)
  const pin = a.region[2] === 0 && a.region[3] === 0
  const color = noteColor(a.action)
  return (
    <g
      data-note={a.id}
      data-code={a.code}
      cursor={interactive ? 'pointer' : undefined}
      transform={f.rotation ? `rotate(${f.rotation} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined}
    >
      <title>{a.code + ' · ' + a.action + (a.text ? ': ' + a.text : '')}</title>
      {!pin && (
        <>
          <rect
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            rx={4 / z}
            fill={a.action === 'Preserve' ? 'url(#note-hatch)' : color}
            fillOpacity={a.action === 'Preserve' ? 1 : selected ? 0.12 : 0.06}
            stroke={color}
            strokeWidth={(selected ? 2.6 : 1.8) / z}
            strokeDasharray={a.action === 'Question' ? `${6 / z} ${4 / z}` : undefined}
            pointerEvents={selected ? 'all' : 'none'}
            data-note-body=""
          />
          {/* A wide invisible outline selects without blocking the artwork inside. */}
          <rect
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill="none"
            stroke="transparent"
            strokeWidth={12 / z}
            pointerEvents="stroke"
          />
        </>
      )}
      {pin && <circle cx={r.x} cy={r.y} r={3 / z} fill={color} pointerEvents="none" />}
      <Badge
        x={pin ? r.x - 11 / z : r.x}
        y={pin ? r.y - 16 / z : r.y - 15 / z}
        z={z}
        label={selected ? a.code : noteNumber(a.code)}
        color={color}
        action={a.action}
        selected={selected}
      />
      {selected &&
        interactive &&
        !pin &&
        handles.map((h) => (
          <g
            key={h}
            transform={`translate(${h.includes('w') ? r.x : r.x + r.w} ${h.includes('n') ? r.y : r.y + r.h})`}
          >
            <circle r={5 / z} fill="white" stroke={color} strokeWidth={1.7 / z} pointerEvents="none" />
            <circle data-note-handle={h} r={18 / z} fill="transparent" cursor={h + '-resize'} />
          </g>
        ))}
    </g>
  )
})

/** Numbered regions and pins, derived from normalized coordinates so they
 * follow their frame. Interactive only in Design with Select or Annotate; in
 * every other mode the whole layer is inert through one CSS rule, so nothing in
 * it can take a pointer from the artwork or a hotspot. Off-screen annotations
 * are not rendered. */
export function NoteLayer({ E: e, display, ghost }) {
  if (!e.intent || !e.showNotes) return null
  const { x: cx, y: cy, z } = e.cam,
    interactive = e.mode === 'Design' && ['select', 'annotate'].includes(e.tool)
  const frames = new Map(
    (display === e.items ? e.frames : display.filter((o) => o.type === 'frame' && !o.hidden)).map((f) => [
      String(f.id),
      f,
    ]),
  )
  const el = e.canvas.current
  const pad = 60 / z
  const view = {
    x: -cx / z - pad,
    y: -cy / z - pad,
    w: (el?.clientWidth || innerWidth) / z + 2 * pad,
    h: (el?.clientHeight || innerHeight) / z + 2 * pad,
  }
  const seen = (r) =>
    r.x <= view.x + view.w && r.x + r.w >= view.x && r.y <= view.y + view.h && r.y + r.h >= view.y
  const draft = e.draft && frames.get(e.draft.screen)
  const shapes = []
  for (const a of e.intent.annotations) {
    // Annotations on a frame used as a reference are dormant and not drawn.
    const f = !a.orphaned && !e.refByItem?.has(a.screen) && frames.get(a.screen)
    if (!f) continue
    const selected = e.note === a.id
    const live = ghost?.note?.id === a.id ? ghost.note.region : null
    if (!selected && !seen(regionWorld(live || a.region, f))) continue
    shapes.push(
      <Note key={a.id} a={a} f={f} z={z} selected={selected} interactive={interactive} region={live} />,
    )
  }
  return (
    <g className={'notes' + (interactive ? '' : ' inert')} data-notes="">
      <defs>
        <pattern
          id="note-hatch"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform={`rotate(45) scale(${1 / z})`}
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="8"
            stroke={noteColors.preserve}
            strokeWidth="2"
            strokeOpacity=".35"
          />
        </pattern>
      </defs>
      {shapes}
      {draft && (
        <g
          pointerEvents="none"
          data-note-draft=""
          transform={
            draft.rotation
              ? `rotate(${draft.rotation} ${draft.x + draft.w / 2} ${draft.y + draft.h / 2})`
              : undefined
          }
        >
          {(() => {
            const r = fromNormalized(e.draft.region, draft)
            const color = noteColor(e.draft.action)
            const pin = e.draft.region[2] === 0 && e.draft.region[3] === 0
            return (
              <>
                {pin ? (
                  <circle cx={r.x} cy={r.y} r={3 / z} fill={color} />
                ) : (
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    rx={4 / z}
                    fill={color}
                    fillOpacity=".08"
                    stroke={color}
                    strokeWidth={2 / z}
                    strokeDasharray={`${5 / z} ${4 / z}`}
                  />
                )}
                <Badge
                  x={pin ? r.x - 11 / z : r.x}
                  y={pin ? r.y - 16 / z : r.y - 15 / z}
                  z={z}
                  label="New"
                  color={color}
                  action={e.draft.action}
                />
              </>
            )
          })()}
        </g>
      )}
    </g>
  )
}

const actionLabels = { in_review: 'In review' }
export const label = (v) => actionLabels[v] || v[0].toUpperCase() + v.slice(1)

/** Compact non-modal bar for a new annotation: 12 action pills (a radio group
 * with arrow-key navigation) and a one-line instruction. Enter or clicking
 * away keeps it, Escape discards it. Focus returns where it was. */
export function ActionBar({ E: e }) {
  const d = e.draft
  const bar = useRef(),
    input = useRef(),
    before = useRef(null)
  const [pos, setPos] = useState(null)
  const pills = useRef([])
  const keep = useRef()
  keep.current = () => e.keepDraft({ text: input.current?.value ?? '' })
  useEffect(() => {
    before.current = document.activeElement
    input.current?.focus({ preventScroll: true })
    const away = (ev) => {
      if (bar.current && !bar.current.contains(ev.target)) keep.current()
    }
    // A touch that opened the bar is followed by compatibility mouse events,
    // which would move focus to the page. Keep focus on the instruction.
    const opened = Date.now()
    const settle = (ev) => {
      if (Date.now() - opened > 1000 || bar.current?.contains(ev.target)) return
      if (ev.type === 'mousedown') ev.preventDefault()
      else if (!bar.current?.contains(document.activeElement)) input.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('mousedown', settle, true)
    document.addEventListener('click', settle, true)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('mousedown', settle, true)
      document.removeEventListener('click', settle, true)
      const prior = before.current
      if (prior && prior !== document.body && prior.isConnected && !bar.current?.isConnected)
        prior.focus?.({ preventScroll: true })
    }
  }, [])
  const frame = e.items.find((o) => String(o.id) === d.screen)
  // Place next to the region, clamped inside the stage.
  useLayoutEffect(() => {
    if (!frame || !bar.current) return
    const stage = bar.current.offsetParent
    const W = stage?.clientWidth || innerWidth,
      H = stage?.clientHeight || innerHeight
    const r = regionWorld(d.region, frame),
      c = e.cam
    const bw = bar.current.offsetWidth,
      bh = bar.current.offsetHeight
    let left = c.x + (r.x + r.w) * c.z + 12,
      top = c.y + r.y * c.z
    if (left + bw > W - 8) left = c.x + r.x * c.z - bw - 12
    if (left < 8) {
      left = c.x + r.x * c.z
      top = c.y + (r.y + r.h) * c.z + 12
    }
    if (top + bh > H - 8) top = c.y + r.y * c.z - bh - 12
    setPos({
      left: Math.round(Math.max(8, Math.min(left, W - bw - 8))),
      top: Math.round(Math.max(8, Math.min(top, H - bh - 8))),
    })
  }, [d.region, d.screen, e.cam, frame])
  if (!frame) return null
  function onPills(ev) {
    const i = actions.indexOf(d.action)
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key]
    let next =
      step != null
        ? (i + step + actions.length) % actions.length
        : ev.key === 'Home'
          ? 0
          : ev.key === 'End'
            ? actions.length - 1
            : -1
    if (next < 0) return
    ev.preventDefault()
    e.setDraft({ ...d, action: actions[next] })
    pills.current[next]?.focus()
  }
  return (
    <div
      ref={bar}
      className="note-bar float"
      role="dialog"
      aria-label="New annotation"
      style={pos ? pos : { opacity: 0, left: 0, top: 0 }}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault()
          ev.stopPropagation()
          e.cancelDraft()
        } else if (ev.key === 'Enter' && ev.target === input.current && !ev.nativeEvent.isComposing) {
          ev.preventDefault()
          ev.stopPropagation()
          keep.current()
        }
      }}
    >
      <div role="radiogroup" aria-label="Action" className="note-pills" onKeyDown={onPills}>
        {actions.map((a, i) => (
          <button
            key={a}
            ref={(el) => (pills.current[i] = el)}
            type="button"
            role="radio"
            aria-checked={d.action === a}
            tabIndex={d.action === a ? 0 : -1}
            className={'note-pill ' + a.toLowerCase() + (d.action === a ? ' on' : '')}
            onClick={() => {
              e.setDraft({ ...d, action: a })
              input.current?.focus()
            }}
          >
            {a}
          </button>
        ))}
      </div>
      <div className="note-bar-row">
        <input
          ref={input}
          aria-label="Instruction"
          placeholder={d.action === 'Question' ? 'Ask a question' : 'Describe the ' + d.action.toLowerCase()}
          maxLength={limits.notes}
          defaultValue={d.text || ''}
        />
        {/* M11 */}
        <DictateButton
          notify={e.notify}
          onText={(heard) => {
            const el = input.current
            if (el) el.value = (el.value ? el.value + ' ' : '') + heard
          }}
        />
        <button type="button" className="note-keep" onClick={() => keep.current()}>
          Add
        </button>
        <button
          type="button"
          className="note-cancel"
          aria-label="Discard annotation"
          onClick={() => e.cancelDraft()}
        >
          ✕
        </button>
      </div>
      {d.ink?.length > 0 && (
        <small>
          Keeps {d.ink.length} ink stroke{d.ink.length > 1 ? 's' : ''} as artwork
        </small>
      )}
    </div>
  )
}
