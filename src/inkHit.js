// Eraser hit test for a filled ink outline, in plain arithmetic instead of
// canvas isPointInPath and isPointInStroke. The path is parsed and flattened
// once per gesture, and its edges are bucketed in a grid. A query then looks at
// the few edges near the point, and at one row of edges for the nonzero fill.
//
// A point hits when it is inside the outline (nonzero, like the SVG fill) or
// within `reach` of it (a round-capped, round-joined stroke of width 2 × reach,
// which is what the canvas test strokes). Curves are flattened to within
// `tolerance`, far below a display pixel at any zoom the editor allows.
// Returns null for commands it does not parse, so the caller can fall back.

const token = /[MLHVQCZmlhvqcz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g
const maxCells = 4096

export function inkShape(d, sx, sy, reach, tolerance = 0.02) {
  if (typeof d !== 'string' || !(reach > 0) || !(sx > 0 && sx < Infinity) || !(sy > 0 && sy < Infinity))
    return null
  const parts = d.match(token)
  if (!parts || /[^MLHVQCZmlhvqcz\d\s,.eE+-]/.test(d)) return null
  // Edges as x1 y1 x2 y2. `closing` marks the implicit edge a fill adds to an
  // open subpath, which a stroke does not draw.
  const edges = [],
    closing = []
  let i = 0,
    cmd = '',
    x = 0,
    y = 0,
    sx0 = 0,
    sy0 = 0,
    open = false
  const num = () => {
    const v = Number(parts[i++])
    if (!Number.isFinite(v)) throw Error('path')
    return v
  }
  const line = (x2, y2, implicit = false) => {
    if (x2 !== x || y2 !== y) {
      edges.push(x, y, x2, y2)
      closing.push(implicit)
    }
    x = x2
    y = y2
  }
  const close = (implicit) => {
    if (open) line(sx0, sy0, implicit)
    open = false
  }
  const pieces = (dev) => Math.max(1, Math.min(64, Math.ceil(Math.sqrt(dev / tolerance))))
  try {
    while (i < parts.length) {
      if (/[A-Za-z]/.test(parts[i])) cmd = parts[i++]
      else if (!cmd || cmd === 'Z' || cmd === 'z') return null
      const rel = cmd === cmd.toLowerCase()
      const bx = rel ? x : 0,
        by = rel ? y : 0
      switch (cmd.toUpperCase()) {
        case 'M': {
          close(true)
          x = sx0 = bx + num() * sx
          y = sy0 = by + num() * sy
          open = true
          // Further pairs after M are lines.
          cmd = rel ? 'l' : 'L'
          break
        }
        case 'L':
          line(bx + num() * sx, by + num() * sy)
          break
        case 'H':
          line(bx + num() * sx, y)
          break
        case 'V':
          line(x, by + num() * sy)
          break
        case 'Q': {
          const x1 = bx + num() * sx,
            y1 = by + num() * sy,
            x2 = bx + num() * sx,
            y2 = by + num() * sy
          const x0 = x,
            y0 = y
          const n = pieces(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2) / 4)
          for (let k = 1; k <= n; k++) {
            const t = k / n,
              u = 1 - t
            line(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2)
          }
          break
        }
        case 'C': {
          const x1 = bx + num() * sx,
            y1 = by + num() * sy,
            x2 = bx + num() * sx,
            y2 = by + num() * sy,
            x3 = bx + num() * sx,
            y3 = by + num() * sy
          const x0 = x,
            y0 = y
          const dev =
            0.75 *
            Math.max(
              Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2),
              Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3),
            )
          const n = pieces(dev)
          for (let k = 1; k <= n; k++) {
            const t = k / n,
              u = 1 - t
            line(
              u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
              u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
            )
          }
          break
        }
        case 'Z':
          close(false)
          x = sx0
          y = sy0
          break
        default:
          return null
      }
    }
  } catch {
    return null
  }
  close(true)
  const m = closing.length
  if (!m) return null
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (let k = 0; k < edges.length; k += 2) {
    left = Math.min(left, edges[k])
    right = Math.max(right, edges[k])
    top = Math.min(top, edges[k + 1])
    bottom = Math.max(bottom, edges[k + 1])
  }
  left -= reach
  top -= reach
  right += reach
  bottom += reach
  // Cells at least `reach` wide, so a query looks at a 3 × 3 block at most.
  let cell = reach
  while (Math.ceil((right - left) / cell) * Math.ceil((bottom - top) / cell) > maxCells) cell *= 2
  const cols = Math.ceil((right - left) / cell) || 1,
    rows = Math.ceil((bottom - top) / cell) || 1
  const near = Array.from({ length: cols * rows }, () => [])
  const band = Array.from({ length: rows }, () => [])
  const col = (v) => Math.min(cols - 1, Math.max(0, Math.floor((v - left) / cell)))
  const row = (v) => Math.min(rows - 1, Math.max(0, Math.floor((v - top) / cell)))
  for (let e = 0; e < m; e++) {
    const k = e * 4,
      x1 = edges[k],
      y1 = edges[k + 1],
      x2 = edges[k + 2],
      y2 = edges[k + 3]
    const r0 = row(Math.min(y1, y2)),
      r1 = row(Math.max(y1, y2))
    if (y1 !== y2) for (let j = r0; j <= r1; j++) band[j].push(e)
    if (closing[e]) continue
    const c0 = col(Math.min(x1, x2)),
      c1 = col(Math.max(x1, x2))
    for (let j = r0; j <= r1; j++) for (let c = c0; c <= c1; c++) near[j * cols + c].push(e)
  }
  const reach2 = reach * reach
  return function hit(px, py) {
    if (px < left || px > right || py < top || py > bottom) return false
    const c = Math.floor((px - left) / cell),
      j = Math.floor((py - top) / cell)
    // Within reach of a drawn edge.
    for (let b = Math.max(0, j - 1); b <= Math.min(rows - 1, j + 1); b++)
      for (let a = Math.max(0, c - 1); a <= Math.min(cols - 1, c + 1); a++) {
        const list = near[b * cols + a]
        for (let q = 0; q < list.length; q++) {
          const k = list[q] * 4,
            x1 = edges[k],
            y1 = edges[k + 1],
            dx = edges[k + 2] - x1,
            dy = edges[k + 3] - y1
          const len = dx * dx + dy * dy
          let t = len ? ((px - x1) * dx + (py - y1) * dy) / len : 0
          t = t < 0 ? 0 : t > 1 ? 1 : t
          const ex = x1 + t * dx - px,
            ey = y1 + t * dy - py
          if (ex * ex + ey * ey <= reach2) return true
        }
      }
    // Inside the fill: nonzero winding along a ray to the right.
    const list = band[Math.min(rows - 1, Math.max(0, j))]
    let winding = 0
    for (let q = 0; q < list.length; q++) {
      const k = list[q] * 4,
        x1 = edges[k],
        y1 = edges[k + 1],
        x2 = edges[k + 2],
        y2 = edges[k + 3]
      if (y1 <= py ? y2 > py : y2 <= py) {
        const cross = (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1)
        if (y2 > y1 ? cross > 0 : cross < 0) winding += y2 > y1 ? 1 : -1
      }
    }
    return winding !== 0
  }
}
