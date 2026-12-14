import { useEffect, useRef, useState } from 'react'
import { uid, clamp, box, center, inside, inFrame, penTools } from './model.js'
import { previewDrag, resetDrag, commitDrag } from './dragPreview.js'
import { strokePath, detectShape, nibProfile } from './ink.js'
import { inkPoint, appendSamples, eachSample, startPreview } from './liveInk.js'
import { broadContact } from './pen.js'
import { startErase, erase, rebaseErase } from './eraser.js'
import { paintErase, clearErase, warmOutlines } from './erasePreview.js'
import { pickScreen, regionIn, localDelta, visibleBox } from './intent.ts'

function vector(p, q, type) {
  return {
    type,
    x: Math.min(p.x, q.x),
    y: Math.min(p.y, q.y),
    flipX: p.x > q.x,
    flipY: p.y > q.y,
    w: Math.max(0.001, Math.abs(p.x - q.x)),
    h: Math.max(0.001, Math.abs(p.y - q.y)),
  }
}
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
function surrounded(p, points) {
  let result = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) result = !result
  }
  return result
}
function snap(point, settings, objects, z) {
  let out = { ...point }
  for (let axis of ['x', 'y']) {
    const dim = axis === 'x' ? 'w' : 'h',
      count = axis === 'x' ? settings.columns : settings.rows
    let best = Infinity
    const consider = (v) => {
      let d = Math.abs(v - point[axis])
      if (d < best) {
        best = d
        out[axis] = v
      }
    }
    if (settings.snap) {
      consider(Math.round(point[axis] / settings.step) * settings.step)
      for (let f of objects)
        if (f.type === 'frame' && count > 0) {
          const interval = (f[dim] - 2 * settings.margin + settings.gutter) / count
          for (let i = 0; i < count; i++) {
            const start = f[axis] + settings.margin + interval * i
            consider(start)
            consider(start + interval - settings.gutter)
          }
        }
    }
    if (settings.align)
      for (let o of objects)
        for (let v of [o[axis], o[axis] + o[dim] / 2, o[axis] + o[dim]])
          if (Math.abs(v - point[axis]) <= 5 / z) consider(v)
  }
  return out
}
export function toInk(points, tool, size, color, opacity) {
  // Avoid spreading unbounded sample arrays into Math.min/max on long strokes.
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const p of points) {
    x = Math.min(x, p.x)
    y = Math.min(y, p.y)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.y)
  }
  const b = { x: x - size, y: y - size, w: right - x + size * 2, h: bottom - y + size * 2 }
  const d = strokePath(
    points.map((p) => ({ ...p, x: p.x - b.x, y: p.y - b.y })),
    tool,
    size,
  )
  return { ...b, type: 'ink', vw: b.w, vh: b.h, d, fill: color, opacity, name: tool }
}
export function recognized(d, points = d.points) {
  const shape = detectShape(points)
  return (
    shape && { ...shape, drawn: true, stroke: d.color, fill: 'none', strokeWidth: d.size, opacity: d.opacity }
  )
}
// WebKit can expose a coarse touch pointer while reporting zero maxTouchPoints.
export function touchViewport() {
  return (
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(any-pointer: coarse)').matches ||
    'ontouchstart' in window
  )
}
// Lets CSS keep host overlays out of the way during a gesture.
function marking(on) {
  const data = globalThis.document?.documentElement.dataset
  if (!data) return
  if (on) data.drawing = ''
  else delete data.drawing
}
export function useCanvas(E) {
  const {
    setCam,
    locked,
    tool,
    select,
    selectTool,
    ids,
    items,
    commit,
    panel,
    setPanel,
    settings,
    color,
    style,
    canvas,
    undo,
    redo,
    mode,
    world,
    act,
    focus,
    setFocus,
    protoTarget,
  } = E
  const [ghost, setGhost] = useState(null),
    hoverDot = useRef(null)
  const state = useRef({ touch: new Map(), lastPen: 'pen' }).current
  const guard = settings.palmGuard !== false
  const view = (e, r) => ({
    x: e.clientX - r.left,
    y: e.clientY - r.top,
  })
  useEffect(() => {
    if (penTools.includes(tool)) {
      state.lastPen = tool
      state.lastPenStyle = style
    }
  }, [tool, style, state])
  // Ready the canvas erase preview while the eraser is the chosen tool.
  useEffect(
    () => (tool === 'eraser' && settings.partial ? warmOutlines(items) : undefined),
    [tool, settings.partial, items],
  )
  useEffect(
    () => () => {
      clearTimeout(state.timer)
      state.drag?.preview?.clear()
      resetDrag(state.drag)
      clearErase(state.drag)
      marking(false)
    },
    [state],
  )
  useEffect(() => {
    // History travel or switching tools invalidates an in-flight edit.
    // An eraser gesture survives: it is rebased onto the current layers on lift.
    const stale = state.drag?.tool !== 'eraser' && (!E.stream || E.guest) && state.drag?.start !== items
    if (state.drag && (stale || state.drag.activeTool !== tool)) abort()
    function key(e) {
      if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z')) abort()
    }
    function blur() {
      state.space = false
      abort()
    }
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', blur)
    const width = canvas.current?.clientWidth
    function resize() {
      if (!touchViewport() || canvas.current?.clientWidth !== width) abort()
    }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', blur)
      window.removeEventListener('resize', resize)
      window.removeEventListener('keydown', key, true)
    }
  })
  function setHover(p) {
    const dot = hoverDot.current
    if (!dot) return
    if (!p) {
      dot.setAttribute('visibility', 'hidden')
      return
    }
    dot.setAttribute('cx', p.x)
    dot.setAttribute('cy', p.y)
    const nib = tool === 'select' ? state.lastPen : tool
    if (p.pointerType === 'pen' && penTools.includes(nib) && state.drag?.tool !== 'eraser') {
      const size = (tool === 'select' && state.lastPenStyle?.size) || style.size
      const { a, b, angle } = nibProfile({ ...p, pressure: 0.5 }, nib, size)
      const minimum = 3 / (E.camera?.live.cam ?? E.cam).z
      dot.setAttribute('r', Math.max(a, minimum))
      dot.setAttribute(
        'transform',
        `translate(${p.x} ${p.y}) rotate(${(angle * 180) / Math.PI}) scale(1 ${b / a}) translate(${-p.x} ${-p.y})`,
      )
    } else {
      dot.removeAttribute('transform')
      dot.setAttribute(
        'r',
        state.drag?.radius ??
          (tool === 'eraser'
            ? style.size / 2
            : Math.max(3 / (E.camera?.live.cam ?? E.cam).z, style.size / 2)),
      )
    }
    dot.setAttribute('visibility', 'visible')
  }
  function cancel() {
    clearTimeout(state.timer)
    if (state.drag?.streaming) E.stream('cancel', state.drag)
    state.drag?.preview?.clear()
    resetDrag(state.drag)
    clearErase(state.drag)
    state.drag = null
    marking(false)
    setGhost(null)
    setHover(null)
  }
  function releasePen(id) {
    if (state.penId == null || id !== state.penId) return
    state.penId = null
    state.rejectTouchUntil = Date.now() + 250
  }
  function rebasePinch() {
    const [a, b] = state.touch.values()
    state.pinch = b
      ? {
          distance: length(a, b) || 1,
          mid: world({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
          z: (E.camera?.live.cam ?? E.cam).z,
        }
      : null
    if (!a) state.touchBounds = null
  }
  function abort() {
    releasePen(state.penId)
    if (state.pinch || state.drag?.tool === 'pan') E.camera?.settle()
    state.touch.clear()
    rebasePinch()
    state.hoverRect = state.last = null
    cancel()
  }
  function rejectPalm() {
    // A small initial contact may already have moved the camera before
    // growing or before the Pencil arrives. Restore that one-finger pan.
    const d = state.drag
    if (d?.touch && d.tool === 'pan' && d.panned) setCam(d.cam)
    abort()
  }
  function proximity(e) {
    if (!guard || e.pointerType !== 'pen' || state.penId != null) return
    state.rejectTouchUntil = Date.now() + 250
    if (state.touch.size === 1) rejectPalm()
  }
  function interrupted(e) {
    releasePen(e.pointerId)
    if (state.touch.delete(e.pointerId)) {
      state.noTap = true
      state.last = null
      if (state.pinch) E.camera?.settle()
      rebasePinch()
    }
    if (state.drag?.id === e.pointerId) {
      if (state.drag.tool === 'pan') E.camera?.settle()
      cancel()
    }
  }
  function reportFilteredTouch() {
    const now = Date.now()
    if (now < state.rejectTouchUntil + 700 || state.penId != null || state.touch.size > 1) return
    if (now - state.filteredAt < 4000) {
      E.notify?.('Touch filtered. Check Palm rejection in Canvas & input.')
      state.filteredAt = null
    } else state.filteredAt = now
  }
  function down(e) {
    if (e.button === 2 || (e.button > 2 && e.button !== 5)) return
    const touch = e.pointerType === 'touch',
      pen = e.pointerType === 'pen'
    // A new primary touch means the previous sequence has ended, even
    // if the browser never delivered its final cancel or lift.
    if (touch && e.isPrimary && state.touch.size) abort()
    if (
      (state.penId != null && state.penId !== e.pointerId) ||
      (!pen && state.drag && state.drag.touch !== touch)
    ) {
      e.preventDefault?.()
      return
    }
    if (touch && rejectTouch(e)) {
      if (!settings.penOnly) reportFilteredTouch()
      e.preventDefault?.()
      return
    }
    if (pen) state.filteredAt = null
    if (E.textInput?.current) {
      e.preventDefault()
      E.textInput.current.blur()
      return
    }
    // Touch can still reach the surface via implicit capture if the
    // browser declines an explicit transfer to the SVG root.
    try {
      if (e.isTrusted !== false) canvas.current.setPointerCapture?.(e.pointerId)
    } catch (error) {
      if (error.name !== 'NotFoundError' && error.name !== 'InvalidStateError') throw error
      if (!touch && !pen) return
    }
    if (pen) {
      if (state.touch.size) {
        if (guard) rejectPalm()
        else abort()
      } else cancel()
      state.penId = e.pointerId
    }
    const cam = E.camera?.live.cam ?? E.cam
    const rect = canvas.current.getBoundingClientRect()
    const v = view(e, rect),
      p = inkPoint(e, rect, world)
    if (touch) {
      state.touchBounds = rect
      const { width = 1, height = 1 } = e.nativeEvent ?? e
      state.touch.set(e.pointerId, { ...v, origin: v, diameter: Math.max(width, height) })
      if (state.touch.size === 1) {
        state.started = Date.now()
        state.max = 1
        state.noTap = state.moved = false
      }
      if (state.touch.size > 1) {
        state.max = Math.max(state.max, state.touch.size)
        state.last = null
        cancel()
        rebasePinch()
        return
      }
    }
    const id = e.target.closest('[data-id]')?.dataset.id
    let o = id == null ? null : items.find((o) => String(o.id) === id)
    let t = e.button === 1 || state.space ? 'pan' : e.button === 5 ? 'eraser' : tool
    if (
      panel &&
      panel !== 'style' &&
      panel !== 'layers' &&
      panel !== 'library' &&
      panel !== 'canvas' &&
      panel !== 'prototype' &&
      panel !== 'annotation' &&
      panel !== 'annotations' &&
      panel !== 'references' &&
      panel !== 'memory' &&
      panel !== 'rule'
    ) {
      setPanel(null)
      if (!['pen', 'colors', 'shapes', 'zoom'].includes(panel)) return
    }
    if (mode === 'Prototype' && t !== 'pan' && t !== 'hotspot') {
      if (protoTarget) {
        let f = E.frames.find((f) => inside(p, f))
        if (f) act('destination', f)
        return
      }
      if (o && !o.hotspot) {
        select(E.related(o))
        setPanel('prototype')
        return
      }
    }
    if (t === 'select' && mode === 'Prototype' && o?.hotspot) setPanel('prototype')
    // Clicking a connector opens its link for editing.
    const linkEl = e.target.closest?.('[data-link]')
    if (linkEl && mode === 'Design' && (t === 'select' || t === 'annotate') && E.intent) {
      const l = E.intent.links.find((o) => o.id === linkEl.dataset.link)
      if (l) {
        e.preventDefault?.()
        cancel()
        E.openLink(l.ref, l.target, l)
        return
      }
    }
    // A reference's handle starts a link drag in Design.
    const refHandle = e.target.closest?.('[data-ref-handle]')
    if (refHandle && mode === 'Design' && (t === 'select' || t === 'annotate') && E.intent) {
      e.preventDefault?.()
      state.last = null
      state.drag = {
        p,
        v,
        cam,
        rect,
        tool: 'link',
        activeTool: tool,
        pen,
        touch,
        id: e.pointerId,
        points: [p],
        ids,
        start: items,
        ref: refHandle.dataset.refHandle,
        refItem: refHandle.dataset.refItem,
      }
      return
    }
    // Annotations sit above the artwork. Selecting one never selects what is beneath.
    const noteEl = e.target.closest?.('[data-note]')
    if (noteEl && mode === 'Design' && (t === 'select' || t === 'annotate') && E.intent) {
      const a = E.intent.annotations.find((n) => n.id === noteEl.dataset.note)
      const frame = a && E.frames.find((f) => String(f.id) === a.screen)
      if (frame) {
        e.preventDefault?.()
        state.last = null
        E.selectNote(a.id)
        state.drag = {
          p,
          v,
          cam,
          rect,
          tool: 'note',
          activeTool: tool,
          pen,
          touch,
          id: e.pointerId,
          points: [p],
          ids,
          start: items,
          note: a,
          frame,
          handle: e.target.dataset?.noteHandle,
        }
        return
      }
    }
    // M6: a redaction's outline, badge or handle moves or resizes it, as for annotations.
    const maskEl = e.target.closest?.('[data-mask]')
    if (maskEl && mode === 'Design' && (t === 'select' || t === 'redact') && E.intent) {
      const m = E.intent.redactions.find((r) => r.id === maskEl.dataset.mask)
      const frame = m && E.frames.find((f) => String(f.id) === m.screen)
      if (frame) {
        e.preventDefault?.()
        state.last = null
        E.selectMask(m.id)
        state.drag = {
          p,
          v,
          cam,
          rect,
          tool: 'mask',
          activeTool: tool,
          pen,
          touch,
          id: e.pointerId,
          points: [p],
          ids,
          start: items,
          note: m,
          frame,
          handle: e.target.dataset?.maskHandle,
        }
        return
      }
    }
    if (touch && !settings.finger && penTools.includes(t)) t = 'pan'
    const handle = e.target.dataset.handle
    if (handle && t === 'select') t = 'resize'
    if (pen && t === 'select' && mode === 'Design' && settings.autoPen !== false) {
      if (E.selected?.length && inside(p, box(E.selected), 3 / cam.z)) o = E.selected[0]
      else if (!o || !ids.includes(o.id)) t = state.lastPen
    }
    if (e.pointerType !== 'mouse') marking(true)
    const drag = (state.drag = {
      p,
      v,
      cam,
      rect,
      tool: t,
      activeTool: tool,
      pen,
      touch,
      id: e.pointerId,
      points: [p],
      ids,
      start: items,
    })
    if (t === 'pan') return
    if (t === 'text') {
      e.preventDefault()
      cancel()
      act('text', p)
      return
    }
    if (t === 'select') {
      if (o && !e.shiftKey && !E.multi && state.last?.id === o.id && Date.now() - state.last.time < 350) {
        cancel()
        state.last = null
        select([o.id])
        if (o.type === 'text') {
          e.preventDefault()
          act('edit', o)
        } else setPanel('style')
        return
      }
      state.last = { id: o?.id, time: Date.now() }
      if (!o) {
        select([])
        if (E.note) E.selectNote(null)
        if (E.mask) E.selectMask(null) // M6
        if (panel === 'style') setPanel(null)
        drag.tool = touch && !locked && !E.multi ? 'pan' : 'box'
        return
      }
      const group = E.related(o)
      drag.ids =
        e.shiftKey || E.multi
          ? ids.includes(o.id)
            ? ids.filter((i) => !group.includes(i))
            : [...new Set([...ids, ...group])]
          : ids.includes(o.id)
            ? ids
            : group
      select(drag.ids)
      if (touch)
        state.timer = setTimeout(() => {
          if (!state.moved) {
            cancel()
            setPanel('style')
          }
        }, 520)
    }
    if (t === 'select' || t === 'resize') {
      drag.handle = handle
      const movingIds = new Set(drag.ids)
      const moved = items.filter((i) => movingIds.has(i.id))
      if (moved.some((i) => i.locked)) {
        state.last = null
        cancel()
        return
      }
      // Handles follow what is visible. The transform is affine, so scaling about
      // a cropped image's visible box still scales its whole box consistently.
      drag.bounds = box(moved.map(visibleBox))
      const frames = moved.filter((o) => o.type === 'frame')
      const seen = E.inFocus || (() => true)
      drag.moving = items.filter((i) => (movingIds.has(i.id) || frames.some((f) => inFrame(i, f))) && seen(i))
      drag.members = new Set(drag.moving)
      drag.fixed = items.filter((i) => !drag.members.has(i))
    } else if (t === 'eraser') {
      drag.hitObject = o && o.type !== 'frame' && !o.locked
      // The eraser only reaches what Focus Mode shows. The full array is kept at commit.
      startErase(drag, items, (E.eraserSize ?? (tool === 'eraser' ? style.size : 30)) / 2, {
        ...settings,
        only: E.inFocus,
      })
      // Made once per gesture, so a pointer sample allocates no callbacks.
      drag.paint = () => paintErase(canvas.current, drag, setGhost)
      drag.sweep = (sample) => erase(drag, sample, drag.paint)
      erase(drag, p, drag.paint)
      setHover(p)
    } else if (t !== 'lasso') {
      if (['line', 'ellipse', 'rect', 'arrow'].includes(t)) drag.p = snap(p, settings, items, cam.z)
      if (ids.length) select([])
      if (penTools.includes(t)) {
        // A pen can report zero pressure until its first move, even for a tap.
        if (pen && p.pressure === 0) {
          drag.waitingForPressure = true
          p.pressure = 0.5
        }
        const nib = (tool === 'select' && state.lastPenStyle) || style
        Object.assign(drag, { size: nib.size, color, opacity: nib.opacity })
        drag.preview = startPreview(E.live?.current, rect, drag, pen ? E.predictedTip?.current : null)
      }
    }
    if (E.stream && (t === 'eraser' || penTools.includes(t))) {
      drag.streaming = true
      E.stream('begin', drag)
    }
  }
  function palm(e) {
    if (!broadContact(e)) return false
    // A browser can report every fingertip as a 50+ px disk. Size alone
    // would disable the whole canvas, including pan and pinch. Look for
    // elongation, significant growth or recent stylus activity instead.
    const { width = 1, height = 1 } = e.nativeEvent ?? e
    const endGuard = state.rejectTouchUntil
    const initial = state.touch.get(e.pointerId)?.diameter
    const diameter = Math.max(width, height)
    return (
      (endGuard && Date.now() < endGuard + 700) ||
      (diameter >= 48 && diameter > 1.45 * Math.min(width, height)) ||
      (initial != null && diameter > initial * 1.8)
    )
  }
  function rejectTouch(e) {
    return settings.penOnly || (guard && (palm(e) || Date.now() < state.rejectTouchUntil))
  }
  function validTouch(e) {
    const contact = state.touch.get(e.pointerId)
    if (!contact) return false
    // Some digitizers first provide the actual contact size on move.
    if (!contact.sampled && contact.diameter <= 1) {
      const { width = 1, height = 1 } = e.nativeEvent ?? e
      contact.diameter = Math.max(width, height)
    }
    contact.sampled = true
    if (!settings.penOnly && !(guard && palm(e))) return true
    if (!settings.penOnly) reportFilteredTouch()
    if (state.touch.size === 1) rejectPalm()
    else interrupted(e)
    return false
  }
  function move(e) {
    proximity(e)
    const d = state.drag
    if (e.pointerType === 'touch' && !validTouch(e)) return
    if (!d && !state.touch.size && e.pointerType !== 'pen' && tool !== 'eraser') return
    const rect = d?.rect || state.touchBounds || (state.hoverRect ??= canvas.current.getBoundingClientRect()),
      cam = d?.cam ?? E.camera?.live.cam ?? E.cam,
      v = view(e, rect)
    if (e.pointerType === 'touch') {
      const contact = state.touch.get(e.pointerId)
      if (length(contact.origin, v) > 6) state.noTap = true
      Object.assign(contact, v)
      if (state.touch.size >= 2) {
        const [a, b] = state.touch.values(),
          { distance, mid, z } = state.pinch
        if (
          Math.abs(length(a, b) - distance) > 6 ||
          length(world({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), mid) * z > 6
        )
          state.moved = true
        if (!locked && state.moved) {
          let next = clamp((z * length(a, b)) / distance, 0.04, 6)
          setCam({ z: next, x: (a.x + b.x) / 2 - mid.x * next, y: (a.y + b.y) / 2 - mid.y * next })
        }
        return
      }
    }
    if (!d) {
      if (e.pointerType === 'pen' || tool === 'eraser') setHover(inkPoint(e, rect, world))
      return
    }
    if (d.id !== e.pointerId) return
    d.lastMove = v
    const t = d.tool
    if (length(d.v, v) > 3) {
      state.moved = d.moved = true
      state.last = null
    }
    if (t === 'pan') {
      if (!locked && (!d.touch || d.moved)) {
        d.panned = true
        setCam({ ...cam, x: d.cam.x + v.x - d.v.x, y: d.cam.y + v.y - d.v.y })
      }
      return
    }
    if (penTools.includes(t)) {
      const start = d.points.length
      appendSamples(d.points, e, rect, world)
      if (d.waitingForPressure) {
        for (let i = start; i < d.points.length; i++) {
          if (d.points[i].pressure > 0) {
            d.p.pressure = d.points[i].pressure
            d.waitingForPressure = false
            break
          }
        }
      }
      d.preview?.schedule(e)
      if (d.streaming) E.stream('move', d)
      // Small contact jitter should neither reset a hold nor dismiss its preview.
      if (d.anchor && length(v, d.anchor) <= 2) return
      clearTimeout(state.timer)
      if (d.detected) {
        d.detected = null
        d.preview?.hide(false)
        setGhost(null)
      }
      if (settings.detect === 'hold') {
        d.anchor = v
        const count = d.points.length
        state.timer = setTimeout(() => {
          if (state.drag !== d) return
          // Stationary stylus jitter during the hold is not part of the shape.
          d.detected = recognized(d, d.points.slice(0, count))
          if (d.detected) {
            d.preview?.hide(true)
            setGhost({ ink: d.detected })
          }
        }, 430)
      }
      return
    }
    if (t === 'eraser') {
      eachSample(e, rect, world, d.sweep)
      if (d.streaming) E.stream('move', d)
      setHover(d.points.at(-1))
      return
    }
    const p = inkPoint(e, rect, world)
    if (t === 'select' || t === 'resize') {
      if (!d.moved) return
      let b = d.bounds,
        r = { ...b },
        dx = p.x - d.p.x,
        dy = p.y - d.p.y
      if (t === 'select') {
        const q = snap({ x: b.x + dx, y: b.y + dy }, settings, d.fixed, cam.z)
        r.x = q.x
        r.y = q.y
      } else {
        const h = d.handle,
          q = snap(p, settings, d.fixed, cam.z)
        if (h.includes('e')) r.w = Math.max(3, q.x - b.x)
        if (h.includes('s')) r.h = Math.max(3, q.y - b.y)
        if (h.includes('w')) r.w = Math.max(3, b.x + b.w - q.x)
        if (h.includes('n')) r.h = Math.max(3, b.y + b.h - q.y)
        if (h.length === 2 && !e.shiftKey && b.w > 1 && b.h > 1) {
          let k = Math.max(r.w / b.w, r.h / b.h)
          r.w = b.w * k
          r.h = b.h * k
        }
        if (h.includes('w')) r.x = b.x + b.w - r.w
        if (h.includes('n')) r.y = b.y + b.h - r.h
      }
      previewDrag(canvas.current, d, r)
      return
    }
    if (t === 'link') {
      d.end = p
      setGhost({ link: { from: d.p, to: p } })
      return
    }
    if (t === 'note' || t === 'mask') {
      if (!d.moved) return
      // The drag in the frame's own axes, so rotated frames move as drawn.
      const f = d.frame,
        q = localDelta(p.x - d.p.x, p.y - d.p.y, f),
        dx = q.x / (f.w || 1),
        dy = q.y / (f.h || 1)
      let [x, y, w, h] = d.note.region
      if (!d.handle) {
        x = clamp(x + dx, 0, 1 - w)
        y = clamp(y + dy, 0, 1 - h)
      } else {
        let x1 = x + w,
          y1 = y + h
        if (d.handle.includes('w')) x = clamp(x + dx, 0, 1)
        if (d.handle.includes('e')) x1 = clamp(x1 + dx, 0, 1)
        if (d.handle.includes('n')) y = clamp(y + dy, 0, 1)
        if (d.handle.includes('s')) y1 = clamp(y1 + dy, 0, 1)
        ;[x, x1] = [Math.min(x, x1), Math.max(x, x1)]
        ;[y, y1] = [Math.min(y, y1), Math.max(y, y1)]
        w = x1 - x
        h = y1 - y
      }
      d.region = [x, y, w, h]
      setGhost(t === 'mask' ? { mask: { id: d.note.id, region: d.region } } : { note: { id: d.note.id, region: d.region } })
      return
    }
    if (t === 'box' || t === 'hotspot' || t === 'annotate' || t === 'redact') {
      d.box = vector(d.p, p, 'rect')
      setGhost({ box: d.box })
      return
    }
    if (t === 'lasso') {
      appendSamples(d.points, e, rect, world)
      setGhost({ lasso: d.points.map((a) => a.x + ',' + a.y).join(' ') })
      return
    }
    d.ink = {
      ...vector(d.p, snap(p, settings, items, cam.z), t),
      stroke: color,
      strokeWidth: 2,
      fill: 'none',
    }
    setGhost({ ink: d.ink })
  }
  function up(e) {
    const d = state.drag
    if (d?.id === e.pointerId && !penTools.includes(d.tool)) {
      const v = view(e, d.rect)
      if (length(v, d.lastMove ?? d.v) > 0 && (d.moved || length(v, d.v) > 3 || d.tool === 'eraser')) move(e)
      if (state.drag !== d) return
    }
    releasePen(e.pointerId)
    if (e.pointerType === 'touch') {
      if (!validTouch(e)) return
      state.filteredAt = null
      state.touch.delete(e.pointerId)
      if (state.pinch) E.camera?.settle()
      rebasePinch()
      if (!state.touch.size && !state.noTap && !state.moved && Date.now() - state.started < 320) {
        if (state.max === 2) undo()
        if (state.max === 3) redo()
        if (state.max === 4) setFocus(!focus)
      }
    }
    if (d?.id !== e.pointerId) return
    if (d.tool === 'pan') E.camera?.settle()
    if (penTools.includes(d.tool)) {
      try {
        const end = inkPoint(e, d.rect, world)
        if (length(end, d.points.at(-1)) > 0) d.points.push(end)
        const held = d.detected && length(view(e, d.rect), d.anchor) <= 2
        const shape = (held && d.detected) || (settings.detect === 'auto' && recognized(d))
        if (d.streaming) {
          d.streaming = false
          E.stream('finish', d, !!shape)
        }
        const ink = shape || toInk(d.points, d.tool, d.size, d.color, d.opacity)
        const id = uid()
        commit({ items: [...items, { ...ink, id }] })
        // M11: offer to promote a circle or an arrow
        E.strokeDone?.(d.points, id)
      } finally {
        cancel()
      }
      return
    }
    if (d.streaming) {
      d.streaming = false
      E.stream('finish', d)
    }
    cancel()
    if (d.to) {
      commit({ items: commitDrag(d) })
      return
    }
    // A layer moved under the path meanwhile can make an empty sweep count.
    if (d.changes?.size || (d.changes && items !== d.start)) {
      const { items: next, changed, skipped } = rebaseErase(d, items)
      if (changed) commit({ items: next })
      if (skipped) E.notify?.('Layers that were locked or hidden during this erase were kept.')
      return
    }
    let t = d.tool
    if (t === 'link') {
      if (!d.moved) {
        // A tap on the handle opens the reference for linking from its inspector.
        const layer = items.find((o) => String(o.id) === d.refItem)
        if (layer) select([layer.id])
        setPanel('style')
        return
      }
      const target = E.targetAt(d.end || d.p, d.refItem)
      if (!target) return E.notify('Drop the link on a screen or an annotation')
      E.openLink(d.ref, target)
      return
    }
    if (t === 'note') {
      if (d.region) E.editNote(d.note.id, { region: d.region })
      return
    }
    if (t === 'mask') {
      if (d.region) E.editMask(d.note.id, { region: d.region })
      return
    }
    if (t === 'redact') {
      // A mask needs an area: a tap selects nothing and adds nothing.
      const z = d.cam.z
      if (!d.box || (d.box.w * z <= 6 && d.box.h * z <= 6)) {
        if (E.mask) E.selectMask(null)
        return
      }
      const frame = pickScreen(E.frames, d.p, d.box)
      if (!frame) {
        E.notify('Start on a frame to redact it')
        return
      }
      E.addMask(String(frame.id), regionIn(d.box, frame))
      return
    }
    if (t === 'annotate') {
      // A tap, or a drag under 6 screen pixels, drops a pin.
      const z = d.cam.z
      const area =
        d.box && (d.box.w * z > 6 || d.box.h * z > 6) ? d.box : { x: d.p.x, y: d.p.y, w: 0, h: 0 }
      const frame = pickScreen(E.screenFrames || E.frames, d.p, area)
      if (!frame) {
        E.notify('Start on a frame to annotate it')
        return
      }
      E.openDraft({ screen: String(frame.id), region: regionIn(area, frame) })
      return
    }
    if (t === 'eraser' && !d.objects && (d.hitObject || !d.eligible.length))
      E.notify?.('No drawing strokes here. Tap Eraser again to include objects.')
    if (t === 'hotspot') {
      const frame = E.frames.find((f) => inside(d.p, f))
      if (!frame) {
        E.notify('Draw inside a frame')
        return
      }
      const area = d.box || { x: d.p.x - 22, y: d.p.y - 22, w: 44, h: 44 }
      const x = clamp(area.x, frame.x, frame.x + frame.w - 1)
      const y = clamp(area.y, frame.y, frame.y + frame.h - 1)
      const o = {
        id: uid(),
        type: 'rect',
        name: 'Hotspot',
        hotspot: true,
        x,
        y,
        w: clamp(area.x + area.w - x, 1, frame.x + frame.w - x),
        h: clamp(area.y + area.h - y, 1, frame.y + frame.h - y),
        fill: 'none',
        stroke: 'none',
      }
      commit({ items: [...items, o] })
      selectTool('select')
      select([o.id])
      setPanel('prototype')
      return
    }
    if (t === 'lasso' || t === 'box') {
      const seen = E.inFocus || (() => true)
      let sel = items.filter(
        (o) =>
          seen(o) &&
          o.type !== 'frame' &&
          (!o.hotspot || mode === 'Prototype') &&
          !o.locked &&
          !o.hidden &&
          // A cropped screenshot is picked by the centre of its visible part.
          (t === 'lasso'
            ? surrounded(center(visibleBox(o)), d.points)
            : d.box && inside(center(visibleBox(o)), d.box)),
      )
      const groups = new Set(sel.filter((o) => o.group).map((o) => o.group))
      const picked = new Set(sel)
      select(items.filter((o) => (picked.has(o) || groups.has(o.group)) && seen(o)).map((o) => o.id))
      selectTool('select')
      return
    }
    if (t === 'pan' || t === 'select' || t === 'resize' || t === 'eraser') return
    const ink = d.ink || {
      type: t,
      x: d.p.x,
      y: d.p.y,
      w: 135,
      h: t === 'line' || t === 'arrow' ? 0.001 : 90,
      stroke: color,
      strokeWidth: 2,
      fill: 'none',
    }
    const o = { ...ink, drawn: true, id: uid() }
    commit({ items: [...items, o] })
    selectTool('select')
    select([o.id])
  }
  return {
    ghost,
    hoverDot,
    state,
    events: {
      onPointerEnter: proximity,
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: interrupted,
      onLostPointerCapture: (e) => {
        // An SVG child losing implicit capture to our board is a transfer,
        // not a cancelled gesture. Actual loss at the board still aborts.
        if (e.target !== canvas.current && canvas.current.hasPointerCapture?.(e.pointerId)) return
        interrupted(e)
      },
      onPointerLeave: (e) => {
        if (e.pointerType === 'touch') return
        state.hoverRect = null
        setHover(null)
      },
      onContextMenu: (e) => {
        e.preventDefault()
        if (state.penId != null || (e.nativeEvent?.pointerType === 'touch' && rejectTouch(e))) return
        const o = items.find((o) => String(o.id) === e.target.closest('[data-id]')?.dataset.id)
        if (o) {
          select(E.related(o))
          setPanel('style')
        } else setPanel('canvas')
      },
    },
  }
}
