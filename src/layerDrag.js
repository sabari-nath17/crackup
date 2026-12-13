import { useLayoutEffect, useRef, useState } from 'react'
import { clamp } from './model'

// Capture on the scroller. A virtualized source row can unmount during edge scrolling.
export function useLayerDrag(entries, move) {
  const cancel = useRef()
  const [drag, show] = useState(null)
  useLayoutEffect(() => () => cancel.current?.(), [entries])

  function start(event, from, min, max) {
    if (event.button !== 0 || min === max || cancel.current || entries[from].locked) return
    const node = event.currentTarget.closest('.picker-results')
    const id = event.pointerId
    let surface = node
    const step = parseFloat(getComputedStyle(node).getPropertyValue('--pitch'))
    const startY = event.clientY
    let y = startY,
      to = from,
      raf = 0,
      moved = false
    function update() {
      raf = 0
      const bounds = node.getBoundingClientRect()
      const edge = Math.min(40, bounds.height / 4)
      const velocity = y < bounds.top + edge ? y - bounds.top - edge : Math.max(0, y - bounds.bottom + edge)
      if (velocity) {
        const before = node.scrollTop
        node.scrollTop += clamp(velocity * 0.4, -22, 22)
        if (node.scrollTop !== before) raf = requestAnimationFrame(update)
      }
      const index = Math.floor((node.scrollTop + clamp(y - bounds.top, 0, bounds.height - 1)) / step)
      const next = clamp(index, min, max)
      if (to !== next || !moved) {
        to = next
        moved = true
        show({ from, to })
      }
    }
    function track(ev) {
      if (ev.pointerId !== id) return
      y = ev.clientY
      if ((moved || Math.abs(y - startY) > 4) && !raf) raf = requestAnimationFrame(update)
    }
    function stop(ev) {
      if (ev?.pointerId != null && ev.pointerId !== id) return
      cancelAnimationFrame(raf)
      surface.removeEventListener('pointermove', track)
      surface.removeEventListener('pointerup', stop)
      surface.removeEventListener('pointercancel', stop)
      node.removeEventListener('lostpointercapture', stop)
      window.removeEventListener('blur', stop)
      if (surface === node && node.hasPointerCapture(id)) node.releasePointerCapture(id)
      cancel.current = null
      if (ev?.type === 'pointerup' && (moved || Math.abs(ev.clientY - startY) > 4)) {
        y = ev.clientY
        update()
        cancelAnimationFrame(raf)
        const r = node.getBoundingClientRect()
        if (ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20) move(from, to)
      }
      show(null)
    }
    try {
      node.setPointerCapture(id)
    } catch {
      // WebKit can refuse capture. Keep tracking while the pointer stays in the window.
      surface = window
    }
    surface.addEventListener('pointermove', track)
    surface.addEventListener('pointerup', stop)
    surface.addEventListener('pointercancel', stop)
    node.addEventListener('lostpointercapture', stop)
    window.addEventListener('blur', stop)
    cancel.current = stop
  }
  return { drag, start }
}
