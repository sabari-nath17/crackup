// Redaction UI (Milestone 6): the canvas overlay, the Redact tool's style bar,
// the Redactions panel, and the export-SVG twin that bakes every mask into the
// Export panel's PNG, ZIP and PDF. Masks live in intent.redactions, never in
// items, so the overlay is non-destructive and undo/redo is the project history.
import React, { memo } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Trash2, Crosshair } from 'lucide-react'
import { fromNormalized } from './intent.ts'
import { Scene } from './art.jsx'

const handles = ['nw', 'ne', 'se', 'sw']
const turnOf = (f) => (f.rotation ? `rotate(${f.rotation} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined)
export const maskLabel = (s) => (s === 'blur' ? 'Mosaic' : 'Solid')

const Mask = memo(function Mask({ m, f, z, region, selected, interactive }) {
  const r = fromNormalized(region || m.region, f)
  const solid = m.style === 'solid'
  return (
    <g data-mask={m.id} data-code={m.code} data-style={m.style} transform={turnOf(f)}>
      <title>{m.code + ' · ' + maskLabel(m.style) + ' redaction'}</title>
      <rect
        className="mask-body"
        x={r.x}
        y={r.y}
        width={r.w}
        height={r.h}
        fill={solid ? '#000' : 'url(#mask-blur)'}
        fillOpacity={solid ? 0.72 : 1}
        stroke="#be123c"
        strokeWidth={(selected ? 2.6 : 1.6) / z}
        strokeDasharray={solid ? undefined : `${6 / z} ${4 / z}`}
        pointerEvents={selected && interactive ? 'all' : 'none'}
      />
      {/* A wide invisible outline selects without blocking the artwork inside. */}
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="transparent" strokeWidth={14 / z} pointerEvents={interactive ? 'stroke' : 'none'} />
      <g transform={`translate(${r.x} ${r.y}) scale(${1 / z})`} pointerEvents="none">
        <rect x={0} y={-18} width={58} height={18} rx={4} fill="#be123c" />
        <text x={29} y={-5.5} textAnchor="middle" fontSize="11" fontWeight="650" fill="#fff" fontFamily="Inter Variable">
          {m.code}
        </text>
      </g>
      {selected &&
        interactive &&
        handles.map((h) => (
          <g key={h} transform={`translate(${h.includes('w') ? r.x : r.x + r.w} ${h.includes('n') ? r.y : r.y + r.h})`}>
            <circle r={5 / z} fill="white" stroke="#be123c" strokeWidth={1.7 / z} pointerEvents="none" />
            <circle data-mask-handle={h} r={18 / z} fill="transparent" cursor={h + '-resize'} />
          </g>
        ))}
    </g>
  )
})

/** The mask overlay inside the camera <g>. It follows each frame's box and
 * rotation because regions are normalized to the frame. Inert unless Select or
 * Redact is active, and hidden by the "Show redactions" toggle. */
export function MaskLayer({ E: e, display, ghost }) {
  if (!e.intent || !e.showMasks || !e.intent.redactions.length) return null
  const z = e.cam.z
  const interactive = e.mode === 'Design' && ['select', 'redact'].includes(e.tool)
  const frames = new Map(
    (display === e.items ? e.frames : display.filter((o) => o.type === 'frame' && !o.hidden)).map((f) => [String(f.id), f]),
  )
  const shapes = []
  for (const m of e.intent.redactions) {
    const f = frames.get(m.screen)
    if (!f) continue
    const live = ghost?.mask?.id === m.id ? ghost.mask.region : null
    shapes.push(<Mask key={m.id} m={m} f={f} z={z} region={live} selected={e.mask === m.id} interactive={interactive} />)
  }
  return (
    <g className={'masks' + (interactive ? '' : ' inert')} data-masks="">
      <defs>
        <pattern id="mask-blur" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform={`rotate(45) scale(${1 / z})`}>
          <rect width="10" height="10" fill="#fff" fillOpacity=".62" />
          <line x1="0" y1="0" x2="0" y2="10" stroke="#be123c" strokeWidth="2.5" strokeOpacity=".35" />
        </pattern>
      </defs>
      {shapes}
    </g>
  )
}

/** Export twin: draws every mask over the export SVG in world space. Solid
 * masks are opaque rectangles. Blur masks show a second, heavily blurred copy of
 * the scene clipped to the mask. This renders ALWAYS, whatever the canvas
 * overlay toggle says, so no Export panel path can skip a mask. */
export function MaskExport({ items, intent, mask }) {
  const list = intent?.redactions || []
  if (!list.length) return null
  const frames = new Map(items.filter((o) => o.type === 'frame' && !o.hidden).map((f) => [String(f.id), f]))
  const shown = list.map((m) => ({ m, f: frames.get(m.screen) })).filter((x) => x.f)
  const blurs = shown.filter((x) => x.m.style !== 'solid')
  const solids = shown.filter((x) => x.m.style === 'solid')
  // One blur strength per export: coarse relative to the widest masked frame.
  const sigma = (f, r) => Math.max(6, f.w / 40, Math.min(r.w, r.h) / 6)
  return (
    <g data-redactions="">
      {blurs.length > 0 && (
        <>
          <defs>
            {blurs.map(({ m, f }) => {
              const r = fromNormalized(m.region, f)
              return (
                <clipPath key={m.id} id={'maskclip-' + m.id.replace(/[^\w-]/g, '_')}>
                  <rect x={r.x} y={r.y} width={r.w} height={r.h} transform={turnOf(f)} />
                </clipPath>
              )
            })}
          </defs>
          {blurs.map(({ m, f }) => {
            const r = fromNormalized(m.region, f)
            const s = sigma(f, r)
            const id = m.id.replace(/[^\w-]/g, '_')
            return (
              <g key={m.id} clipPath={`url(#maskclip-${id})`}>
                <defs>
                  <filter id={'maskblur-' + id} filterUnits="userSpaceOnUse" x={f.x - f.w} y={f.y - f.h} width={f.w * 3} height={f.h * 3} colorInterpolationFilters="sRGB">
                    <feGaussianBlur stdDeviation={s} edgeMode="duplicate" />
                  </filter>
                </defs>
                <g filter={`url(#maskblur-${id})`}>
                  <Scene items={items} mask={mask} scope={'red' + id} />
                </g>
              </g>
            )
          })}
        </>
      )}
      {solids.map(({ m, f }) => {
        const r = fromNormalized(m.region, f)
        return <rect key={m.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="#000" transform={turnOf(f)} />
      })}
    </g>
  )
}

/** The Redact tool's bar: the style for new masks and the overlay toggle. */
export function MaskBar({ E: e }) {
  const style = e.maskStyle
  // The style for new masks. An existing mask changes style in the Redactions panel.
  const set = (s) => e.prefs({ maskStyle: s })
  return (
    <div className="mask-bar float" role="group" aria-label="Redaction style" onPointerDown={(ev) => ev.stopPropagation()}>
      <span>Drag over a screen to hide an area</span>
      {['solid', 'blur'].map((s) => (
        <button key={s} type="button" aria-pressed={style === s} className={style === s ? 'on' : ''} onClick={() => set(s)}>
          {maskLabel(s)}
        </button>
      ))}
      <button type="button" onClick={() => e.prefs({ masks: !e.showMasks })}>
        {e.showMasks ? 'Hide overlay' : 'Show overlay'}
      </button>
      <button type="button" onClick={() => e.setPanel('masks')}>
        List
      </button>
    </div>
  )
}

/** The Redactions panel: every mask by screen, with style, jump and delete. */
export function MaskPanel({ E: e }) {
  const list = e.intent?.redactions || []
  const code = (id) => e.intent?.screens[id]?.code || ''
  const stale = new Set((e.staleMasks || []).map((m) => m.id))
  const staleScreens = [...new Set((e.staleMasks || []).map((m) => m.screen))]
  return (
    <section className="mask-panel" aria-label="Redactions">
      <label className="mask-toggle">
        <input type="checkbox" checked={e.showMasks} onChange={(ev) => e.prefs({ masks: ev.target.checked })} />
        Show redaction overlay
      </label>
      <p className="compile-note">
        Redactions are always baked into every export (PNG, ZIP, PDF and the handover package). Hiding the overlay only
        changes what you see here.
      </p>
      <p className="compile-note">
        Solid masks are the default. A mosaic averages blocks of pixels, which can be partly reversible for large text, so
        use it only where that is acceptable.
      </p>
      {staleScreens.map((id) => (
        <div key={id} className="mask-stale" role="alert" data-stale-screen={code(id)}>
          <span>
            The screenshot on {code(id) || 'a screen'} moved, was cropped or replaced after its redactions were drawn. Exports
            wait until you check them.
          </span>
          <Button className="row" onClick={() => e.confirmMasks(id)}>
            Masks still cover it
          </Button>
        </div>
      ))}
      {!list.length && <p className="compile-note">No redactions yet. Choose the Redact tool and drag over a screen.</p>}
      <ul className="mask-list">
        {list.map((m) => (
          <li key={m.id} className={e.mask === m.id ? 'on' : ''} data-mask-row={m.id} data-stale={stale.has(m.id) ? '' : undefined}>
            <Button className="row" onClick={() => e.jumpMask(m)}>
              <Crosshair size={14} aria-hidden="true" />
              <span>
                {m.code} on {code(m.screen) || 'a screen'}
                {stale.has(m.id) ? ' · check' : ''}
              </span>
            </Button>
            <select
              aria-label={m.code + ' style'}
              value={m.style}
              onChange={(ev) => e.editMask(m.id, { style: ev.target.value })}
            >
              <option value="solid">Solid</option>
              <option value="blur">Mosaic</option>
            </select>
            <Button className="row" aria-label={'Delete ' + m.code} onClick={() => e.deleteMask(m.id)}>
              <Trash2 size={14} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
