// Size is the diameter at half pressure. Aspect is the minor/major axis ratio
// of an upright nib. Shading with the side of the stylus widens its imprint.
const nibs = {
  pen: { pressure: 0.65, tilt: 0.3 },
  pencil: { pressure: 0.8, tilt: 1.9 },
  marker: { pressure: 0.2, tilt: 0.4, aspect: 0.72, angle: -35 },
  highlighter: { pressure: 0.06, tilt: 0.2, aspect: 0.36, angle: -70 },
  brush: { pressure: 0.96, tilt: 0.85 },
  fountain: { pressure: 0.68, tilt: 0.4, aspect: 0.48, angle: -45 },
  crayon: { pressure: 0.42, tilt: 1.2 },
  monoline: { pressure: 0, tilt: 0 },
  calligraphy: { pressure: 0.28, tilt: 0.2, aspect: 0.2, angle: -35 },
  watercolor: { pressure: 0.72, tilt: 0.95, aspect: 0.85 },
  technical: { pressure: 0, tilt: 0 },
  airbrush: { pressure: 0.52, tilt: 0.6 },
}

const degrees = Math.PI / 180
const valid = (p) => Number.isFinite(p?.x) && Number.isFinite(p.y)
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const number = (n) => Math.round(n * 1000) / 1000
const xy = (x, y) => `${number(x)} ${number(y)}`

function profile(p, nib, size) {
  const stylus = !p.pointerType || p.pointerType === 'pen'
  const pressure = stylus && Number.isFinite(p.pressure) ? Math.max(0, Math.min(1, p.pressure)) : 0.5
  const radius = size * (0.5 + nib.pressure * (pressure - 0.5))
  const tiltX = stylus && Number.isFinite(p.tiltX) ? p.tiltX : 0
  const tiltY = stylus && Number.isFinite(p.tiltY) ? p.tiltY : 0
  // The reported tilts are projections, not components of an angle vector.
  const sx = Math.tan(tiltX * degrees)
  const sy = Math.tan(tiltY * degrees)
  const tilt = (nib.tilt * Math.atan(Math.hypot(sx, sy))) / (Math.PI / 2)
  const twist = stylus && Number.isFinite(p.twist) ? p.twist : 0
  const angle = ((nib.angle || 0) + twist) * degrees + (tilt && !nib.aspect ? Math.atan2(sy, sx) : 0)
  const a = radius * (1 + tilt)
  const b = radius * (nib.aspect || 1) * (1 + 0.2 * tilt)
  return { a, b, angle }
}

export function nibProfile(p, tool, size) {
  return profile(p, Object.hasOwn(nibs, tool) ? nibs[tool] : nibs.pen, size)
}

function imprint(p, dx, dy, nib, size) {
  const { a, b, angle } = profile(p, nib, size)
  const c = Math.cos(angle)
  const s = Math.sin(angle)

  // Transform the stroke normal into unit-circle space, then map the two
  // contact points and their conjugate radius back to the rotated ellipse.
  const u = a * (dx * s - dy * c)
  const v = b * (dx * c + dy * s)
  const length = Math.hypot(u, v)
  const x = (a * u * c - b * v * s) / length
  const y = (a * u * s + b * v * c) / length
  const scale = (a * b) / length
  return {
    left: { x: p.x + x, y: p.y + y },
    right: { x: p.x - x, y: p.y - y },
    forward: { x: dx * scale, y: dy * scale },
  }
}

// Two cubic quarter arcs close the outline, including at a single-point tap.
function cap({ left, right, forward }, sign) {
  const [from, to] = sign > 0 ? [left, right] : [right, left]
  const x = sign * forward.x
  const y = sign * forward.y
  const midX = (from.x + to.x) / 2 + x
  const midY = (from.y + to.y) / 2 + y
  const k = 0.55228475
  const hx = (k * (from.x - to.x)) / 2
  const hy = (k * (from.y - to.y)) / 2
  return (
    `C${xy(from.x + k * x, from.y + k * y)} ${xy(midX + hx, midY + hy)} ${xy(midX, midY)}` +
    `C${xy(midX - hx, midY - hy)} ${xy(to.x + k * x, to.y + k * y)} ${xy(to.x, to.y)}`
  )
}

function edge(outline, side, step) {
  if (outline.length === 1) return ''
  const end = step > 0 ? outline.length - 1 : 0
  const start = step > 0 ? 0 : outline.length - 1
  const last = outline[end][side]
  if (outline.length === 2) return `L${xy(last.x, last.y)}`
  let path = ''
  for (let i = start + step; i !== end; i += step) {
    const p = outline[i][side]
    const q = outline[i + step][side]
    const target = i + step === end ? xy(q.x, q.y) : xy((p.x + q.x) / 2, (p.y + q.y) / 2)
    path += `Q${xy(p.x, p.y)} ${target}`
  }
  return path
}

function closeOutline(outline) {
  const first = outline[0]
  return (
    `M${xy(first.left.x, first.left.y)}` +
    edge(outline, 'left', 1) +
    cap(outline.at(-1), 1) +
    edge(outline, 'right', -1) +
    cap(first, -1) +
    'Z'
  )
}

/** A filled SVG path. Use nonzero fill so overlaps remain inked. */
export function strokePath(points, tool = 'pen', size = 1) {
  if (!points?.length || !Number.isFinite(size) || size <= 0) return ''
  const nib = Object.hasOwn(nibs, tool) ? nibs[tool] : nibs.pen
  const samples = []
  const spacing = Math.min(1.5, size * 0.1)
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (!valid(p)) continue
    const prev = samples.at(-1)
    if (prev) {
      const gap = distance(prev, p)
      if (!gap) {
        // A stationary pointerup with zero pressure shouldn't erase the tap.
        if (p.pressure > (prev.pressure ?? 0)) samples[samples.length - 1] = p
        continue
      }
      if (gap < spacing && i < points.length - 1) continue
    }
    samples.push(p)
  }
  if (!samples.length) return ''

  let path = ''
  let outline = []
  let dx = 1,
    dy = 0
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]
    const next = samples[i + 1]
    let tx = dx,
      ty = dy
    if (next) {
      const length = distance(p, next)
      const nx = (next.x - p.x) / length
      const ny = (next.y - p.y) / length
      // Start a fresh, overlapping cap at reversals to avoid a folded ribbon.
      if (i && dx * nx + dy * ny < -0.7) {
        outline.push(imprint(p, dx, dy, nib, size))
        path += closeOutline(outline)
        outline = []
      }
      tx = outline.length ? dx + nx : nx
      ty = outline.length ? dy + ny : ny
      dx = nx
      dy = ny
    }
    outline.push(imprint(p, tx, ty, nib, size))
  }
  return path + closeOutline(outline)
}

function directedShape(type, a, b) {
  const shape = {
    type,
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    // Keep axis-aligned lines usable in transforms that divide by the bounds.
    w: Math.max(0.001, Math.abs(a.x - b.x)),
    h: Math.max(0.001, Math.abs(a.y - b.y)),
  }
  if (a.x > b.x) shape.flipX = true
  if (a.y > b.y) shape.flipY = true
  return shape
}

function straight(points, end) {
  const a = points[0],
    b = points[end]
  const span = distance(a, b)
  if (span < 6) return false
  const dx = (b.x - a.x) / span
  const dy = (b.y - a.y) / span
  const tolerance = Math.max(1.2, span * 0.045)
  let length = 0
  for (let i = 1; i <= end; i++) {
    const p = points[i]
    if (Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) > tolerance) return false
    length += distance(p, points[i - 1])
  }
  return length <= span * 1.18
}

function arrow(points) {
  if (points.length < 4) return null
  const tail = points[0]
  let end = 0,
    span = 0
  for (let i = 1; i < points.length; i++) {
    const d = distance(tail, points[i])
    // Once the pen has turned back into the first wing, a slightly longer
    // return stroke must not move the shaft endpoint past that wing.
    if (span >= 12 && d < span - Math.max(1.5, 0.04 * span)) break
    if (d > span) {
      end = i
      span = d
    }
  }
  if (span < 12 || end > points.length - 3 || !straight(points, end)) return null
  const tip = points[end]
  const dx = (tip.x - tail.x) / span
  const dy = (tip.y - tail.y) / span
  // In shaft coordinates both wings must reach back from the tip and
  // straddle the shaft. The user can retrace a wing or cross between wings.
  let left = 0,
    right = 0,
    length = 0
  for (let i = end + 1; i < points.length; i++) {
    const p = points[i]
    const x = tip.x - p.x,
      y = tip.y - p.y
    const back = x * dx + y * dy
    const side = x * dy - y * dx
    if (back < -Math.max(1.5, 0.04 * span) || back > 0.5 * span || Math.abs(side) > 0.4 * span) return null
    if (back >= Math.max(2, span * 0.05) && Math.abs(side) <= back * 2) {
      left = Math.max(left, side)
      right = Math.max(right, -side)
    }
    length += distance(p, points[i - 1])
  }
  if (length > 2 * span || Math.min(left, right) < Math.max(1.5, 0.025 * span, 0.3 * Math.max(left, right)))
    return null
  return directedShape('arrow', tail, tip)
}

function closedShape(points) {
  let x = Infinity,
    y = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const p of points) {
    x = Math.min(x, p.x)
    y = Math.min(y, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  const w = maxX - x,
    h = maxY - y
  if (Math.min(w, h) < 5) return null
  // Normalize to [-1,1]² so elongated shapes and circles use the same tests.
  const first = points[0],
    last = points.at(-1)
  if (Math.hypot((first.x - last.x) / w, (first.y - last.y) / h) > 0.25) return null

  let area = 0,
    perimeter = 0,
    rectError = 0,
    ellipseError = 0
  let ax = (2 * (last.x - x)) / w - 1
  let ay = (2 * (last.y - y)) / h - 1
  for (const p of points) {
    const bx = (2 * (p.x - x)) / w - 1
    const by = (2 * (p.y - y)) / h - 1
    area += (ax * by - ay * bx) / 2
    const length = Math.hypot(bx - ax, by - ay)
    perimeter += length
    if (perimeter > 10) return null
    // Weight by distance, subdividing sparse edges so corners alone can't
    // make a triangle or a diagonal chord look like a rectangle.
    const steps = Math.ceil(length * 8)
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps
      const u = Math.abs(ax + t * (bx - ax))
      const v = Math.abs(ay + t * (by - ay))
      rectError += ((1 - Math.max(u, v)) ** 2 * length) / steps
      ellipseError += ((1 - Math.hypot(u, v)) ** 2 * length) / steps
    }
    ax = bx
    ay = by
  }
  area = Math.abs(area)
  if (area >= 3.15 && rectError < ellipseError && rectError <= perimeter * 0.12 ** 2) {
    return { type: 'rect', x, y, w, h }
  }
  if (area >= 2.55 && area <= 3.6 && ellipseError <= perimeter * 0.115 ** 2) {
    return { type: 'ellipse', x, y, w, h }
  }
  return null
}

/** Recognize a single gesture, preserving the direction of open shapes. */
export function detectShape(points) {
  if (!points?.length) return null
  const trace = points.filter(valid)
  if (trace.length < 2) return null
  if (straight(trace, trace.length - 1)) return directedShape('line', trace[0], trace.at(-1))
  if (trace.length < 4) return null
  return arrow(trace) ?? arrow(trace.reverse()) ?? closedShape(trace)
}
