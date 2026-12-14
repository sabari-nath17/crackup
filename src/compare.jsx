// M7: Visual comparison for implementation review. Every view draws the same
// frame-shaped stage, so a normalized annotation region lands on the same pixels
// in the original and the revision. Annotations and protected regions are
// overlays: they never move when a revision is added.
import React, { useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const pct = (n) => Math.max(0, Math.min(1, n)) * 100 + '%'

/** Annotation and protected-region overlay. Preserve regions are drawn dashed. */
export function Marks({ annotations = [], activeId = '', onPick }) {
  return annotations.map((a) => {
    const [x, y, w, h] = a.region
    return (
      <button
        key={a.id}
        type="button"
        className={
          'compare-mark' + (a.action === 'Preserve' ? ' protect' : '') + ' status-' + a.status + (a.id === activeId ? ' on' : '')
        }
        data-mark={a.code}
        style={{ left: pct(x), top: pct(y), width: pct(w), height: pct(h) }}
        aria-label={(a.action === 'Preserve' ? 'Protected region ' : 'Annotation ') + a.code}
        title={a.code + ' ' + a.action}
        disabled={!onPick}
        onClick={() => onPick?.(a)}
      >
        <span>{a.code}</span>
      </button>
    )
  })
}

/** A frame-shaped box: the stage every comparison draws in. */
function Stage({ ratio, className = '', children, ...rest }) {
  return (
    <div className={'compare-stage ' + className} style={{ aspectRatio: String(ratio || 1) }} {...rest}>
      {children}
    </div>
  )
}

export function SideBySide({ ratio, original, revised, annotations, activeId, onPick }) {
  return (
    <div className="compare-side-by-side" data-compare="side">
      {[
        ['Design', original],
        ['Revision', revised],
      ].map(([label, src]) => (
        <figure key={label} className="compare-panel">
          <figcaption className="compare-label">{label}</figcaption>
          <Stage ratio={ratio}>
            <img src={src} alt={label} draggable={false} />
            <Marks annotations={annotations} activeId={activeId} onPick={onPick} />
          </Stage>
        </figure>
      ))}
    </div>
  )
}

/** The revision to the left of the divider, the design to the right. */
export function SliderCompare({ ratio, original, revised, annotations, activeId, onPick }) {
  const [at, setAt] = useState(50)
  const box = useRef(null)
  const move = (ev) => {
    const r = box.current.getBoundingClientRect()
    if (r.width > 0) setAt(Math.max(0, Math.min(100, ((ev.clientX - r.left) / r.width) * 100)))
  }
  return (
    <div className="compare-slider" data-compare="slider">
      <Stage
        ratio={ratio}
        ref={box}
        onPointerDown={(ev) => {
          if (ev.target.closest('.compare-mark')) return
          ev.currentTarget.setPointerCapture(ev.pointerId)
          move(ev)
        }}
        onPointerMove={(ev) => ev.currentTarget.hasPointerCapture(ev.pointerId) && move(ev)}
      >
        <img src={original} alt="Design" draggable={false} />
        <div className="compare-clip" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>
          <img src={revised} alt="Revision" draggable={false} />
        </div>
        <Marks annotations={annotations} activeId={activeId} onPick={onPick} />
        <div className="compare-divider" style={{ left: at + '%' }} aria-hidden="true" />
      </Stage>
      <label className="compare-range">
        <span>Split</span>
        <input type="range" min="0" max="100" value={at} aria-label="Split position" onChange={(ev) => setAt(Number(ev.target.value))} />
        <output>{Math.round(at)}%</output>
      </label>
    </div>
  )
}

export function OpacityOverlay({ ratio, original, revised, annotations, activeId, onPick }) {
  const [opacity, setOpacity] = useState(50)
  return (
    <div className="compare-opacity" data-compare="opacity">
      <Stage ratio={ratio}>
        <img src={original} alt="Design" draggable={false} />
        <img src={revised} alt="Revision" draggable={false} className="compare-over" style={{ opacity: opacity / 100 }} />
        <Marks annotations={annotations} activeId={activeId} onPick={onPick} />
      </Stage>
      <label className="compare-range">
        <span>Revision opacity</span>
        <input type="range" min="0" max="100" value={opacity} aria-label="Revision opacity" onChange={(ev) => setOpacity(Number(ev.target.value))} />
        <output>{opacity}%</output>
      </label>
    </div>
  )
}

/** The annotation's region, enlarged, in the design and the revision. */
export function RegionZoom({ ratio, original, revised, annotation, onClose }) {
  if (!annotation) return null
  let [x, y, w, h] = annotation.region
  // A pin has no size: show a window around it. Add a margin so context stays.
  const padX = Math.max(0.04, w * 0.15),
    padY = Math.max(0.04, h * 0.15)
  x = Math.max(0, x - padX)
  y = Math.max(0, y - padY)
  w = Math.min(1 - x, Math.max(w + padX * 2, 0.12))
  h = Math.min(1 - y, Math.max(h + padY * 2, 0.12))
  const view = (src, alt) => (
    <figure className="compare-panel">
      <figcaption className="compare-label">{alt}</figcaption>
      <div className="compare-zoom" style={{ aspectRatio: String(((ratio || 1) * w) / h) }}>
        <img
          src={src}
          alt={alt + ' region ' + annotation.code}
          draggable={false}
          style={{ width: 100 / w + '%', height: 100 / h + '%', left: (-x / w) * 100 + '%', top: (-y / h) * 100 + '%' }}
        />
      </div>
    </figure>
  )
  return (
    <div className="compare-region" data-zoom={annotation.code} role="group" aria-label={'Zoom on ' + annotation.code}>
      <div className="compare-region-head">
        <strong>{annotation.code}</strong>
        <span>{annotation.action}</span>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="compare-side-by-side">
        {view(original, 'Design')}
        {view(revised, 'Revision')}
      </div>
    </div>
  )
}

/** Revision history for one screen: pick a point in time. */
export function TimelineScrubber({ revisions, index, onSelect, label = 'Revisions' }) {
  if (!revisions.length) return null
  return (
    <div className="compare-timeline">
      <ol className="compare-track" aria-label={label}>
        {revisions.map((r, i) => (
          <li key={r.id}>
            <button
              type="button"
              className={'compare-stop' + (i === index ? ' on' : '')}
              aria-current={i === index ? 'step' : undefined}
              data-rev={r.code}
              title={r.note || r.code}
              onClick={() => onSelect(i)}
            >
              <span className="compare-dot" />
              <span>{r.code}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="compare-nav">
        <Button size="sm" variant="ghost" disabled={index <= 0} onClick={() => onSelect(index - 1)} aria-label="Earlier revision">
          <ChevronLeft size={16} />
        </Button>
        <input
          type="range"
          min="0"
          max={revisions.length - 1}
          value={index}
          aria-label="Revision scrubber"
          onChange={(ev) => onSelect(Number(ev.target.value))}
        />
        <Button size="sm" variant="ghost" disabled={index >= revisions.length - 1} onClick={() => onSelect(index + 1)} aria-label="Later revision">
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  )
}
