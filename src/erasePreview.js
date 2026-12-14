import { previewItems, cutGeometry } from './eraser.js'

// Show an eraser gesture without a React render. Layers erased whole are
// hidden in place. For a partial sweep over the topmost ink run, the run is
// painted once into a canvas over the board and the SVG run is hidden. Each
// frame then only erases the new part of the trail from that canvas, so the
// cost per frame does not grow with the number of strokes. Masking the SVG run
// instead makes the browser repaint every stroke in it on every frame. That
// trail mask remains the fallback for ink a canvas cannot match exactly
// (shadows and gradients). The document changes once, on lift. Only partial
// cuts on layers outside that run still preview through React.
const ns = 'http://www.w3.org/2000/svg'
// Short mask paths keep each attribute write small during a long scrub.
const chunk = 64

export function paintErase(svg, d, setGhost) {
  if (!svg) return
  const removed = d.removed
  if (removed && d.shown < removed.length) {
    d.nodes ??= index(svg)
    for (let i = d.shown; i < removed.length; i++) {
      const el = d.nodes.get(String(removed[i].id))
      if (!el) continue
      el.style.display = 'none'
      d.hidden.push(el)
    }
    d.shown = removed.length
  }
  if (d.trailMoved) {
    d.trailMoved = false
    trail(svg, d)
  }
  if (d.rebuild && setGhost) setGhost({ items: previewItems(d) })
}

// Put the SVG back as React rendered it. Runs before the commit, in the same
// task, so the erased layers never show for a frame.
export function clearErase(d) {
  if (!d) return
  if (d.raf != null) cancelAnimationFrame(d.raf)
  d.raf = null
  for (const el of d.hidden ?? []) el.style.display = ''
  if (d.hidden) d.hidden.length = 0
  d.shown = d.removed?.length ?? 0
  if (d.mask) {
    d.mask.remove()
    d.run?.removeAttribute('mask')
    d.mask = d.path = null
  }
  if (d.canvas) {
    d.canvas.remove()
    d.run.style.visibility = ''
    d.canvas = d.ctx2 = null
  }
  d.run = null
}

// Top-level layer nodes by id across the planes beside this SVG. Overlays such
// as prototype links come later in document order, so the first node wins.
function index(svg) {
  const nodes = new Map()
  for (const el of (svg.parentElement ?? svg).querySelectorAll('[data-id]'))
    if (!nodes.has(el.dataset.id)) nodes.set(el.dataset.id, el)
  return nodes
}

function trail(svg, d) {
  if (d.canvas || (d.canvas === undefined && paintRun(svg, d))) return eraseCanvas(d)
  if (!d.mask) {
    const run = svg.querySelector('g[data-ink-run]')
    if (!run) return
    const box = d.inkBox
    const mask = document.createElementNS(ns, 'mask')
    mask.id = 'erase-trail'
    mask.setAttribute('maskUnits', 'userSpaceOnUse')
    const rect = document.createElementNS(ns, 'rect')
    for (const el of [mask, rect]) {
      el.setAttribute('x', box.x)
      el.setAttribute('y', box.y)
      el.setAttribute('width', box.w)
      el.setAttribute('height', box.h)
    }
    rect.setAttribute('fill', 'white')
    mask.append(rect)
    svg.append(mask)
    run.setAttribute('mask', 'url(#erase-trail)')
    Object.assign(d, { mask, run, path: null, drawn: 0, parts: '', count: 0 })
  }
  const pts = d.points
  if (d.drawn >= pts.length) return
  // Continue the current path, or start a new one at the last drawn point.
  if (!d.path || d.count >= chunk) {
    const from = Math.max(0, d.drawn - 1)
    d.path = document.createElementNS(ns, 'path')
    for (const [k, v] of [
      ['fill', 'none'],
      ['stroke', 'black'],
      ['stroke-width', d.radius * 2],
      ['stroke-linecap', 'round'],
      ['stroke-linejoin', 'round'],
    ])
      d.path.setAttribute(k, v)
    d.mask.append(d.path)
    d.parts = 'M' + pts[from].x + ' ' + pts[from].y
    d.count = 1
    if (d.drawn === 0) {
      // A single dab still needs a visible round cap.
      d.parts += 'l0.001 0'
      d.drawn = 1
    }
  }
  for (let i = d.drawn; i < pts.length; i++) d.parts += 'L' + pts[i].x + ' ' + pts[i].y
  d.count += pts.length - d.drawn
  d.drawn = pts.length
  d.path.setAttribute('d', d.parts)
}

// Parsed outlines, kept while their layer object lives.
const outlines = new WeakMap()
const outlineOf = (o) => {
  let p = outlines.get(o)
  if (!p) outlines.set(o, (p = new Path2D(o.d)))
  return p
}

// Paint the ink run into a canvas exactly over the board, then hide the SVG
// run. False leaves the SVG as it is, for the trail mask.
function paintRun(svg, d) {
  d.canvas = null
  const run = svg.querySelector('g[data-ink-run]')
  const host = svg.parentElement
  if (!run || !host || typeof Path2D === 'undefined') return false
  const ink = [...d.trailIds]
  if (ink.some((o) => o.shadow || o.gradient || typeof o.d !== 'string')) return false
  const box = svg.getBoundingClientRect(),
    frame = host.getBoundingClientRect()
  const ratio = globalThis.devicePixelRatio || 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width * ratio))
  canvas.height = Math.max(1, Math.round(box.height * ratio))
  const ctx = canvas.getContext('2d')
  const screen = run.getScreenCTM()
  if (!ctx || !screen) return false
  Object.assign(canvas.style, {
    position: 'absolute',
    left: box.left - frame.left + 'px',
    top: box.top - frame.top + 'px',
    width: box.width + 'px',
    height: box.height + 'px',
    pointerEvents: 'none',
  })
  canvas.setAttribute('aria-hidden', 'true')
  canvas.dataset.erasePreview = ''
  // World units to canvas pixels.
  const world = new DOMMatrix([ratio, 0, 0, ratio, 0, 0])
    .multiply(new DOMMatrix([1, 0, 0, 1, -box.left, -box.top]))
    .multiply(new DOMMatrix([screen.a, screen.b, screen.c, screen.d, screen.e, screen.f]))
  // Visible world rectangle, for culling.
  const inverse = world.inverse()
  const corners = [
    [0, 0],
    [canvas.width, 0],
    [0, canvas.height],
    [canvas.width, canvas.height],
  ].map(([x, y]) => inverse.transformPoint({ x, y }))
  const view = {
    left: Math.min(...corners.map((p) => p.x)),
    right: Math.max(...corners.map((p) => p.x)),
    top: Math.min(...corners.map((p) => p.y)),
    bottom: Math.max(...corners.map((p) => p.y)),
  }
  let scratch
  for (const o of ink) {
    const half = Math.hypot(o.w, o.h) / 2,
      cx = o.x + o.w / 2,
      cy = o.y + o.h / 2
    if (cx + half < view.left || cx - half > view.right || cy + half < view.top || cy - half > view.bottom)
      continue
    // The layer's own transform, as Item renders it.
    let m = world.translate(o.x, o.y)
    if (o.rotation)
      m = m
        .translate(o.w / 2, o.h / 2)
        .rotate(o.rotation)
        .translate(-o.w / 2, -o.h / 2)
    const fill = o.fill ?? 'none'
    if (fill === 'none' || !o.vw || !o.vh) continue
    const shape = m.scale(o.w / o.vw, o.h / o.vh)
    const alpha = o.opacity ?? 1
    if (!o.cuts?.length) {
      ctx.setTransform(shape)
      ctx.globalAlpha = alpha
      ctx.fillStyle = fill
      ctx.fill(outlineOf(o))
      continue
    }
    // A stroke with earlier cuts: paint it alone, remove the cuts, then add
    // it. Only its own pixels are cleared and copied.
    scratch ??= Object.assign(document.createElement('canvas'), {
      width: canvas.width,
      height: canvas.height,
    })
    const s = scratch.getContext('2d')
    const edge = [
      [0, 0],
      [o.w, 0],
      [0, o.h],
      [o.w, o.h],
    ].map(([x, y]) => m.transformPoint({ x, y }))
    const x0 = Math.max(0, Math.floor(Math.min(...edge.map((p) => p.x))) - 2),
      y0 = Math.max(0, Math.floor(Math.min(...edge.map((p) => p.y))) - 2),
      x1 = Math.min(canvas.width, Math.ceil(Math.max(...edge.map((p) => p.x))) + 2),
      y1 = Math.min(canvas.height, Math.ceil(Math.max(...edge.map((p) => p.y))) + 2)
    if (x1 <= x0 || y1 <= y0) continue
    s.setTransform(1, 0, 0, 1, 0, 0)
    s.clearRect(x0, y0, x1 - x0, y1 - y0)
    s.globalCompositeOperation = 'source-over'
    s.setTransform(shape)
    s.fillStyle = fill
    s.fill(outlineOf(o))
    s.globalCompositeOperation = 'destination-out'
    s.lineCap = s.lineJoin = 'round'
    s.strokeStyle = '#000'
    for (const cut of o.cuts) {
      const [x, y, rx, ry, x2, y2] = cutGeometry(cut, o.w, o.h)
      if (!(rx > 0 && ry > 0)) continue
      // A capsule of radius 1 in a space scaled by the cut's radii.
      s.setTransform(m.scale(rx, ry))
      s.lineWidth = 2
      s.beginPath()
      s.moveTo(x / rx, y / ry)
      s.lineTo(x2 / rx + (x === x2 && y === y2 ? 0.00001 : 0), y2 / ry)
      s.stroke()
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = alpha
    ctx.drawImage(scratch, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'destination-out'
  ctx.setTransform(world)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = d.radius * 2
  ctx.strokeStyle = ctx.fillStyle = '#000'
  host.append(canvas)
  run.style.visibility = 'hidden'
  Object.assign(d, { canvas, ctx2: ctx, run, drawn: 0 })
  return true
}

// Erase the part of the trail added since the last frame.
function eraseCanvas(d) {
  const ctx = d.ctx2,
    pts = d.points
  if (d.drawn >= pts.length) return
  if (d.drawn === 0) {
    ctx.beginPath()
    ctx.arc(pts[0].x, pts[0].y, d.radius, 0, 2 * Math.PI)
    ctx.fill()
    d.drawn = 1
    if (pts.length === 1) return
  }
  ctx.beginPath()
  ctx.moveTo(pts[d.drawn - 1].x, pts[d.drawn - 1].y)
  for (let i = d.drawn; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.stroke()
  d.drawn = pts.length
}

// Parse ink outlines ahead of the first partial sweep, a few at a time between
// frames, so pen-down only paints them. Returns a cancel function.
export function warmOutlines(items) {
  if (typeof Path2D === 'undefined') return () => {}
  let i = 0,
    timer
  const step = () => {
    const end = Math.min(items.length, i + 48)
    for (; i < end; i++) {
      const o = items[i]
      if (o.type === 'ink' && typeof o.d === 'string') outlineOf(o)
    }
    if (i < items.length) timer = setTimeout(step, 4)
  }
  timer = setTimeout(step, 50)
  return () => clearTimeout(timer)
}
