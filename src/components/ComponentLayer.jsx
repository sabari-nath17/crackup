// M9: component cards on the canvas. Each instance is an outlined card on its
// screen, labelled with the component code, name and (when it follows or breaks
// from the component) its own changes. Tapping a card opens it in the Components panel.
import React from 'react'
import { focusComponent } from './focus'

const color = '#7c3aed'
export function ComponentLayer({ E: e, display }) {
  const comps = e.intent?.components
  if (!comps?.length || !e.showNotes) return null
  const z = e.cam.z
  const interactive = e.mode === 'Design' && ['select', 'annotate'].includes(e.tool)
  const frames = new Map(display.filter((o) => o.type === 'frame' && !o.hidden).map((f) => [String(f.id), f]))
  const cards = []
  for (const c of comps)
    for (const i of c.instances) {
      const f = frames.get(i.screen)
      if (!f) continue
      const [x, y, w, h] = i.region
      cards.push({ c, i, f, r: { x: f.x + x * f.w, y: f.y + y * f.h, w: Math.max(w * f.w, 24 / z), h: Math.max(h * f.h, 18 / z) } })
    }
  if (!cards.length) return null
  return (
    <g className={'component-cards' + (interactive ? '' : ' inert')} data-component-cards="">
      {cards.map(({ c, i, f, r }) => {
        const own = Object.keys(c.instanceOverrides[i.id] || {}).length
        return (
          <g
            key={i.id}
            data-component-card={c.id}
            data-instance={i.id}
            transform={f.rotation ? `rotate(${f.rotation} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined}
            style={{ cursor: interactive ? 'pointer' : 'default' }}
            pointerEvents={interactive ? 'all' : 'none'}
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={() => {
              focusComponent(c.id)
              e.setPanel('components')
            }}
          >
            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={6 / z} fill="rgba(124,58,237,.08)" stroke={color} strokeWidth={2 / z} strokeDasharray={`${6 / z} ${4 / z}`} />
            <text x={r.x + 8 / z} y={r.y + 18 / z} fontSize={13 / z} fontWeight="600" fill={color} style={{ pointerEvents: 'none' }}>
              {c.code} · {c.name}
              {own ? ' ·  ' + own + ' own' : ''}
            </text>
          </g>
        )
      })}
    </g>
  )
}
