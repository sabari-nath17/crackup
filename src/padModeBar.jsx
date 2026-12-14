// M11: the pad's mode switch and its own intent undo.
import React, { useEffect, useRef } from 'react'
import { PadModes } from './padIntent'

const modes = [
  [PadModes.DRAWING_COMPANION, 'Companion', 'Drawing Companion: minimal pad for drawing'],
  [PadModes.MIRRORED, 'Mirrored', 'Mirrored: the pad and the Mac share one camera'],
  [PadModes.INDEPENDENT, 'Independent', 'Independent: the pad keeps its own camera'],
]

export function PadModeBar({ mode, onMode, queue, intent }) {
  const studio = mode !== PadModes.DRAWING_COMPANION
  const undo = queue?.intentUndo
  const bar = useRef()
  // Sit just above whichever tool bar is at the bottom, at any width.
  useEffect(() => {
    const place = () => {
      let top = innerHeight
      for (const el of document.querySelectorAll('.pad-tools, [role=toolbar], .toolbar')) {
        if (el === bar.current || bar.current?.contains(el)) continue
        const r = el.getBoundingClientRect()
        if (r.height && r.bottom > innerHeight * 0.6 && r.top > innerHeight * 0.4) top = Math.min(top, r.top)
      }
      if (bar.current) bar.current.style.bottom = innerHeight - top + 8 + 'px'
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(document.body)
    window.addEventListener('resize', place)
    const timer = setInterval(place, 800)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', place)
      clearInterval(timer)
    }
  }, [mode])
  return (
    <div ref={bar} className="pad-modes" role="toolbar" aria-label="Pad mode">
      <div role="radiogroup" aria-label="Pad mode">
        {modes.map(([id, label, title]) => (
          <button
            key={id}
            role="radio"
            aria-checked={mode === id}
            aria-label={title}
            title={title}
            className={mode === id ? 'on' : ''}
            onClick={() => onMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {studio && intent && (
        <div className="pad-intent-undo">
          <button
            aria-label="Undo my note edit"
            title="Undo my last note edit on this pad"
            disabled={!undo?.canUndo() || queue.pending}
            onClick={() => queue.undoIntent()}
          >
            Undo note
          </button>
          <button
            aria-label="Redo my note edit"
            title="Redo my last undone note edit on this pad"
            disabled={!undo?.canRedo() || queue.pending}
            onClick={() => queue.redoIntent()}
          >
            Redo note
          </button>
        </div>
      )}
    </div>
  )
}
