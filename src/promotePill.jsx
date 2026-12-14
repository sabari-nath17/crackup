// M11: the one-tap pill offered after a circle or an arrow. The ink stays.
import React, { useEffect } from 'react'

export function PromotePill({ pill, cam, onAccept, onDismiss }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 9000)
    const key = (ev) => ev.key === 'Escape' && onDismiss()
    window.addEventListener('keydown', key)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', key)
    }
  }, [pill.key])
  // The pill is centred on the stroke and kept wholly inside the stage.
  const half = pill.label.length * 4.6 + 70
  const left = Math.max(half, Math.min(cam.x + pill.at.x * cam.z, (pill.stageWidth || innerWidth) - half))
  const top = Math.max(8, cam.y + pill.at.y * cam.z + 14)
  return (
    <div
      className="promote-pill"
      role="group"
      aria-label="Suggestion for the stroke you drew"
      style={{ left, top }}
      onPointerDown={(ev) => ev.stopPropagation()}
    >
      <button type="button" onClick={onAccept}>
        {pill.label}
      </button>
      <button type="button" className="dismiss" aria-label="Dismiss suggestion" onClick={onDismiss}>
        ✕
      </button>
    </div>
  )
}
