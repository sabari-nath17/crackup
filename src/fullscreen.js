import { useEffect, useState } from 'react'

// Element fullscreen hides Safari's bars and anything outside the app root,
// including host-injected badges. iPadOS Safari supports it, partly prefixed.
const d = typeof document === 'undefined' ? {} : document
const target = () => d.getElementById('root') || d.documentElement
export const installed = () =>
  !!(
    globalThis.navigator?.standalone ||
    globalThis.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)').matches
  )
export const fullscreenSupported = () => !!(d.fullscreenEnabled || d.webkitFullscreenEnabled)
export const fullscreenActive = () => !!(d.fullscreenElement || d.webkitFullscreenElement)

export async function toggleFullscreen() {
  try {
    if (fullscreenActive()) await (d.exitFullscreen || d.webkitExitFullscreen).call(d)
    else {
      const el = target()
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' })
    }
    return true
  } catch {
    return false
  }
}

export function useFullscreen() {
  const [active, setActive] = useState(fullscreenActive)
  useEffect(() => {
    const change = () => setActive(fullscreenActive())
    d.addEventListener('fullscreenchange', change)
    d.addEventListener('webkitfullscreenchange', change)
    return () => {
      d.removeEventListener('fullscreenchange', change)
      d.removeEventListener('webkitfullscreenchange', change)
    }
  }, [])
  return active
}

export const fullscreenHint =
  'Full screen is not available in this browser. In Safari, tap Share, then Add to Home Screen, and pair from the Home Screen app.'
