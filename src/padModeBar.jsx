// M11: the pad's mode switch and its own intent undo.
import React from 'react'
import { PadModes } from './padIntent'

const modes = [
  [PadModes.DRAWING_COMPANION, 'Companion', 'Drawing Companion: minimal pad for drawing'],
  [PadModes.MIRRORED, 'Mirrored', 'Mirrored: the pad and the Mac share one camera'],
  [PadModes.INDEPENDENT, 'Independent', 'Independent: the pad keeps its own camera'],
]

export function PadModeBar({ mode, onMode, queue, intent }) {
  const studio = mode !== PadModes.DRAWING_COMPANION
  const undo = queue?.intentUndo
  return (
    <div className="pad-modes" role="toolbar" aria-label="Pad mode">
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
