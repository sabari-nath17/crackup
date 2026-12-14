import { useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { clamp } from './model.js'

export function wheelCamera(c, e, r) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1
  if (!e.ctrlKey && !e.metaKey) return { ...c, x: c.x - e.deltaX * unit, y: c.y - e.deltaY * unit }
  const z = clamp(c.z * Math.exp(-e.deltaY * unit * 0.0035), 0.04, 6)
  const x = e.clientX - r.left,
    y = e.clientY - r.top
  return { x: x - ((x - c.x) * z) / c.z, y: y - ((y - c.y) * z) / c.z, z }
}

export const matrix = (c) => 'translate(' + c.x + ' ' + c.y + ') scale(' + c.z + ')'

// Pan the repeating grid by a bounded distance on its own composited layer.
export function gridStyle(step, cam) {
  const gap = step * cam.z * 2 ** Math.max(0, Math.ceil(Math.log2(12 / (step * cam.z))))
  const offset = (n) => n % gap
  return {
    backgroundSize: gap + 'px ' + gap + 'px',
    transform: 'translate3d(' + offset(cam.x) + 'px,' + offset(cam.y) + 'px,0)',
    inset: -gap + 'px',
  }
}

// One camera write per display refresh. Keep the latest coordinates available
// synchronously for hit testing, including events arriving before the next paint.
export function useCamera(canvas, cam, setCam, step, locked, editing) {
  const live = useRef({ cam }).current
  const grid = useRef(),
    readout = useRef()
  function paint() {
    live.frame = null
    const c = live.cam
    const node = canvas.current
    if (live.pending) {
      if (live.preview) {
        const { clientWidth: w, clientHeight: h } = node
        if (w && h)
          live.preview({
            type: 'view',
            preview: true,
            x: (w / 2 - c.x) / c.z,
            y: (h / 2 - c.y) / c.z,
            scale: c.z / Math.min(w, h),
          })
      }
      const ratio = c.z / cam.z
      node.style.transform =
        'translate3d(' + (c.x - cam.x * ratio) + 'px,' + (c.y - cam.y * ratio) + 'px,0) scale(' + ratio + ')'
    } else {
      node.style.transform = ''
      node.firstElementChild.setAttribute('transform', matrix(c))
    }
    const layout = node.previousElementSibling
    if (layout) {
      layout.style.transform = node.style.transform
      if (!live.pending) layout.firstElementChild.setAttribute('transform', matrix(c))
    }
    if (grid.current) Object.assign(grid.current.style, gridStyle(step, c))
    const percent = Math.round(c.z * 100) + '%'
    if (readout.current && readout.current.textContent !== percent) readout.current.textContent = percent
  }
  function settle() {
    // A pending motion preview is obsolete once the final matrix is known.
    if (live.frame != null) cancelAnimationFrame(live.frame)
    live.frame = null
    clearTimeout(live.timer)
    live.bounds = null
    if (live.pending) {
      live.pending = false
      paint()
      // Finish this gesture before accepting another. A deferred React layout
      // effect would clear the next wheel burst or incoming tablet view.
      // Only the final position goes through React, never the live frames.
      flushSync(() => setCam(live.cam))
    }
  }
  function move(c) {
    live.cam = c
    live.pending = true
    if (live.frame == null) live.frame = requestAnimationFrame(paint)
  }
  useLayoutEffect(() => {
    live.cam = cam
    live.pending = false
    live.bounds = null
    if (live.frame != null) cancelAnimationFrame(live.frame)
    live.frame = null
    clearTimeout(live.timer)
    paint()
  }, [cam, step])
  useLayoutEffect(() => {
    const node = canvas.current.parentElement
    function wheel(e) {
      e.preventDefault()
      if (locked || editing || live.dragging?.()) return
      const bounds = (live.bounds ??= node.getBoundingClientRect())
      move(wheelCamera(live.cam, e, bounds))
      clearTimeout(live.timer)
      live.timer = setTimeout(settle, 110)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointerdown', settle, true)
    window.addEventListener('keydown', settle, true)
    return () => {
      node.removeEventListener('wheel', wheel)
      window.removeEventListener('pointerdown', settle, true)
      window.removeEventListener('keydown', settle, true)
      if (live.frame != null) cancelAnimationFrame(live.frame)
      live.frame = null
      clearTimeout(live.timer)
    }
  }, [locked, editing, step, cam])
  return { grid, readout, live, move, settle }
}

// Follow a camera view sent by the other device. A view that arrives during a
// stroke or drag is kept and applied after the gesture ends, so the local ink
// does not jump mid-stroke and the device never stays behind.
export function followView(dragging, apply) {
  let waiting = false,
    frame = null,
    disposed = false
  const match = () => {
    if (disposed) return
    if (dragging()) return (waiting = true)
    waiting = false
    apply()
  }
  // Pointer handlers finish the gesture first. Apply on the next frame, unless
  // a newer view replaced this one in the meantime.
  const later = () => {
    if (frame != null) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      frame = null
      if (waiting) match()
    })
  }
  match()
  window.addEventListener('resize', match)
  window.addEventListener('pointerup', later, true)
  window.addEventListener('pointercancel', later, true)
  window.addEventListener('touchend', later, true)
  return () => {
    disposed = true
    if (frame != null) cancelAnimationFrame(frame)
    window.removeEventListener('resize', match)
    window.removeEventListener('pointerup', later, true)
    window.removeEventListener('pointercancel', later, true)
    window.removeEventListener('touchend', later, true)
  }
}
