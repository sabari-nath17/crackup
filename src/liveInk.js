import { strokePath } from './ink.js'
import { penReading } from './pen.js'

export function inkPoint(event, rect, world, source = event) {
  const native = source.nativeEvent ?? source
  const pointerType = event.pointerType || source.pointerType || native.pointerType
  const { x, y } = world({ x: event.clientX - rect.left, y: event.clientY - rect.top })
  if (pointerType === 'pen') return { x, y, pointerType, ...penReading(event, source) }
  return { x, y, pointerType }
}

// A coalesced list normally includes the dispatched endpoint. Some wrappers
// omit it, return an empty list or expose an unavailable native method.
export function eachSample(event, rect, world, accept) {
  const native = event.nativeEvent ?? event
  let batch
  try {
    batch = native.getCoalescedEvents?.()
  } catch {
    // Fall back to the dispatched event.
  }
  if (batch?.length) {
    let last
    for (const sample of batch) {
      if (!Number.isFinite(sample.clientX) || !Number.isFinite(sample.clientY)) continue
      accept(inkPoint(sample, rect, world, event))
      last = sample
    }
    if (last?.clientX === event.clientX && last.clientY === event.clientY) return
  }
  accept(inkPoint(event, rect, world))
}

export function appendSamples(points, event, rect, world) {
  eachSample(event, rect, world, (p) => points.push(p))
}

// Only the preview can skip samples when the browser hands us a backlog.
// Include the last painted point to join batches, and always reach the tip.
const frameLimit = 64
function previewBatch(points, painted) {
  const start = Math.max(0, painted - 1)
  const count = points.length - start
  if (count <= frameLimit) return points.slice(start)
  const step = (count - 1) / (frameLimit - 1)
  return Array.from({ length: frameLimit }, (_, i) => points[start + Math.round(i * step)])
}

// Keep the forecast short enough to limit overshoot on turns and stops.
const predictionHorizonMs = 24
const predictionLifetimeMs = 40
function predictedTail(event, rect, cam, tip) {
  let samples
  try {
    samples = event.getPredictedEvents()
  } catch {
    return []
  }
  const path = [tip]
  const world = ({ x, y }) => ({ x: (x - cam.x) / cam.z, y: (y - cam.y) / cam.z })
  for (const sample of (samples ?? []).slice(0, 4)) {
    const lead = sample.timeStamp - event.timeStamp
    if (!(lead > 0 && lead <= predictionHorizonMs)) continue
    const distance = Math.hypot(sample.clientX - event.clientX, sample.clientY - event.clientY)
    if (distance >= 1 && distance <= 64) path.push(inkPoint(sample, rect, world, event))
  }
  return path.length > 1 ? path : []
}

export function startPreview(canvas, rect, { points, tool, size, color, opacity, cam }, tip) {
  if (!canvas || !rect.width || !rect.height || typeof Path2D === 'undefined') return
  let ctx
  try {
    ctx = canvas.getContext('2d', { desynchronized: true })
  } catch {
    // Some implementations reject the low-latency attribute.
  }
  ctx ??= canvas.getContext('2d')
  if (!ctx) return

  // Limit backing-store allocation on large Retina displays.
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 4096 / Math.max(rect.width, rect.height))
  const width = Math.max(1, Math.round(rect.width * ratio))
  const height = Math.max(1, Math.round(rect.height * ratio))
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const sx = width / rect.width
  const sy = height / rect.height
  ctx.setTransform(sx * cam.z, 0, 0, sy * cam.z, sx * cam.x, sy * cam.y)
  ctx.fillStyle = color
  // Composite the entire stroke once, so translucent overlapping caps do
  // not accumulate opacity at frame boundaries.
  const layer = tip ? canvas.parentElement : canvas
  layer.style.opacity = String(opacity ?? 1)
  if (tip) {
    tip.setAttribute('fill', color)
    tip.setAttribute('transform', `translate(${cam.x} ${cam.y}) scale(${cam.z})`)
  }
  let frame = null
  let painted = 0
  let initialPressure = points[0].pressure
  let predictionEvent, expiry
  function clearPrediction() {
    if (expiry == null) return
    clearTimeout(expiry)
    tip.removeAttribute('d')
    expiry = undefined
  }
  function paintPrediction() {
    const event = predictionEvent
    predictionEvent = null
    if (!event || layer.style.visibility === 'hidden') return clearPrediction()
    const remaining = predictionLifetimeMs - (performance.now() - event.timeStamp)
    if (!(remaining > 0)) return clearPrediction()
    const tail = predictedTail(event, rect, cam, points.at(-1))
    if (!tail.length) return clearPrediction()
    clearTimeout(expiry)
    tip.setAttribute('d', strokePath(tail, tool, size))
    expiry = setTimeout(clearPrediction, remaining)
  }
  function paint() {
    frame = null
    paintPrediction()
    if (painted === points.length) return
    // The first positive pressure can arrive a frame after contact. Remove
    // the provisional half-pressure dot before painting a lighter stroke.
    if (initialPressure !== points[0].pressure) {
      initialPressure = points[0].pressure
      if (painted) {
        ctx.clearRect(-cam.x / cam.z, -cam.y / cam.z, rect.width / cam.z, rect.height / cam.z)
        painted = 0
      }
    }
    const d = strokePath(previewBatch(points, painted), tool, size)
    if (d) ctx.fill(new Path2D(d))
    painted = points.length
  }
  function schedule(event) {
    const native = event?.nativeEvent ?? event
    predictionEvent = tip && event?.pointerType === 'pen' && native.getPredictedEvents ? native : null
    if (frame === null) frame = requestAnimationFrame(paint)
  }
  schedule()
  return {
    schedule,
    // The SVG ghost temporarily replaces freehand ink during hold detection.
    hide(hidden) {
      if (hidden) clearPrediction()
      layer.style.visibility = hidden ? 'hidden' : ''
    },
    clear() {
      if (frame !== null) cancelAnimationFrame(frame)
      clearPrediction()
      predictionEvent = null
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, width, height)
      layer.style.visibility = ''
      layer.style.opacity = ''
    },
  }
}
