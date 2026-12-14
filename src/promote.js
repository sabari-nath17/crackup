// M11: Freehand promotion - detect circles and arrows for annotation/link creation
// Pure detection functions, no UI

/**
 * Detects if a stroke forms a closed circle or ellipse around a region
 * @param {Array<{x: number, y: number}>} points - stroke points in world coordinates
 * @returns {{ isCircle: boolean, bounds: {x: number, y: number, w: number, h: number} | null }}
 */
export function detectCircle(points) {
  if (!points || points.length < 10) return { isCircle: false, bounds: null }

  // Calculate stroke bounds
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }

  const width = maxX - minX
  const height = maxY - minY
  const size = Math.max(width, height)

  // Must be at least 20px to be meaningful
  if (size < 20) return { isCircle: false, bounds: null }

  // Check if stroke is reasonably closed
  const start = points[0]
  const end = points[points.length - 1]
  const closeDistance = Math.hypot(end.x - start.x, end.y - start.y)
  const perimeter = width * 2 + height * 2

  // Not closed enough - endpoints should be within ~15% of perimeter
  if (closeDistance > perimeter * 0.15) return { isCircle: false, bounds: null }

  // Calculate center and check if points roughly follow a circular path
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const radiusX = width / 2
  const radiusY = height / 2

  // Check variance from ellipse - points should be reasonably distributed around it
  let withinBand = 0
  const tolerance = size * 0.3  // 30% tolerance band

  for (const p of points) {
    const dx = (p.x - cx) / radiusX
    const dy = (p.y - cy) / radiusY
    const normalizedDist = Math.sqrt(dx * dx + dy * dy)
    // Point should be roughly on the ellipse (normalized distance ≈ 1)
    if (Math.abs(normalizedDist - 1) < 0.5) {
      withinBand++
    }
  }

  // At least 60% of points should be near the ellipse
  const ratio = withinBand / points.length
  if (ratio < 0.6) return { isCircle: false, bounds: null }

  return {
    isCircle: true,
    bounds: {
      x: minX,
      y: minY,
      w: width,
      h: height
    }
  }
}

/**
 * Detects if a stroke forms an arrow connecting two points
 * @param {Array<{x: number, y: number}>} points - stroke points in world coordinates
 * @returns {{
 *   isArrow: boolean,
 *   start: {x: number, y: number} | null,
 *   end: {x: number, y: number} | null,
 *   shaft: Array<{x: number, y: number}> | null
 * }}
 */
export function detectArrow(points) {
  if (!points || points.length < 3) return { isArrow: false, start: null, end: null, shaft: null }

  // Find the main shaft direction by looking at overall displacement
  const start = points[0]
  const end = points[points.length - 1]
  const dx = end.x - start.x
  const dy = end.y - start.y
  const totalLength = Math.hypot(dx, dy)

  // Arrow must be at least 30px long
  if (totalLength < 30) return { isArrow: false, start: null, end: null, shaft: null }

  // Calculate stroke path length
  let pathLength = 0
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1]
    const p2 = points[i]
    pathLength += Math.hypot(p2.x - p1.x, p2.y - p1.y)
  }

  // Path should be reasonably straight - path length shouldn't be much more than displacement
  // Allow up to 1.5x for natural hand drawing
  if (pathLength > totalLength * 1.5) return { isArrow: false, start: null, end: null, shaft: null }

  // Check for arrowhead at the end (last 20% of stroke that deviates)
  const headStartIdx = Math.floor(points.length * 0.8)
  const headPoints = points.slice(headStartIdx)

  // Look for a direction change suggesting an arrowhead
  if (headPoints.length >= 2) {
    const shaftDir = { x: dx / totalLength, y: dy / totalLength }
    const lastSegment = {
      x: headPoints[headPoints.length - 1].x - headPoints[0].x,
      y: headPoints[headPoints.length - 1].y - headPoints[0].y
    }
    const lastLen = Math.hypot(lastSegment.x, lastSegment.y)

    if (lastLen > 0) {
      const lastDir = { x: lastSegment.x / lastLen, y: lastSegment.y / lastLen }
      // Dot product to check angle
      const dot = shaftDir.x * lastDir.x + shaftDir.y * lastDir.y

      // If the last segment goes back (dot < 0.5), it might be part of an arrowhead
      // But we'll be permissive and accept it as an arrow even without clear head
    }
  }

  return {
    isArrow: true,
    start: { x: start.x, y: start.y },
    end: { x: end.x, y: end.y },
    shaft: points.slice(0, headStartIdx)
  }
}

/**
 * Find what a stroke's arrow or circle targets
 * @param {Object} detection - result from detectCircle or detectArrow
 * @param {Array} items - project.items to check for intersections
 * @param {Function} inScreen - function to check if point is in a frame and get normalized coords
 * @returns {{
 *   promotionType: 'annotation' | 'reference-link' | 'screen-link' | null,
 *   targetScreenId: string | null,
 *   targetRefId: string | null,
 *   region: Array<number> | null
 * }}
 */
export function findPromotionTarget(detection, items, inScreen, getReference) {
  if (detection.isCircle) {
    // Circle creates an annotation on the screen it overlaps
    const { bounds } = detection
    const centerX = bounds.x + bounds.w / 2
    const centerY = bounds.y + bounds.h / 2

    // Find which screen this circle is over
    for (const item of items) {
      if (item.type === 'frame') {
        const result = inScreen({ x: centerX, y: centerY }, item)
        if (result) {
          // Calculate normalized region
          const topLeft = inScreen({ x: bounds.x, y: bounds.y }, item)
          const bottomRight = inScreen({ x: bounds.x + bounds.w, y: bounds.y + bounds.h }, item)

          if (topLeft && bottomRight) {
            return {
              promotionType: 'annotation',
              targetScreenId: item.id,
              targetRefId: null,
              region: [
                topLeft.x,
                topLeft.y,
                Math.abs(bottomRight.x - topLeft.x),
                Math.abs(bottomRight.y - topLeft.y)
              ]
            }
          }
        }
      }
    }
  } else if (detection.isArrow) {
    // Arrow creates a link - from reference to screen, or screen to screen
    const { start, end } = detection

    let startFrame = null
    let endFrame = null

    // Find start and end targets
    for (const item of items) {
      if (item.type === 'frame') {
        if (!startFrame && inScreen(start, item)) {
          startFrame = item
        }
        if (!endFrame && inScreen(end, item)) {
          endFrame = item
        }
      }
    }

    if (startFrame && endFrame && startFrame !== endFrame) {
      // Check if either is a reference
      const startRef = getReference?.(startFrame.id)
      const endRef = getReference?.(endFrame.id)

      if (startRef) {
        // Reference to screen link
        return {
          promotionType: 'reference-link',
          targetScreenId: endFrame.id,
          targetRefId: startRef.id,
          region: null
        }
      } else if (!startRef && !endRef) {
        // Screen to screen navigation link
        return {
          promotionType: 'screen-link',
          targetScreenId: startFrame.id,
          targetRefId: endFrame.id,  // using targetRefId to store destination screen
          region: null
        }
      }
    }
  }

  return {
    promotionType: null,
    targetScreenId: null,
    targetRefId: null,
    region: null
  }
}

// ---- What a finished stroke can become -------------------------------------
// Pure: given the stroke's samples and the sketch's screens and references,
// decide which one-tap suggestion to offer, or none. The ink is never touched.
import { pickScreen, regionIn } from './intent.ts'

const bounds = (points) => {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const p of points) {
    if (p.x < x0) x0 = p.x
    if (p.y < y0) y0 = p.y
    if (p.x > x1) x1 = p.x
    if (p.y > y1) y1 = p.y
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
const inside = (o, p) => p.x >= o.x && p.y >= o.y && p.x <= o.x + o.w && p.y <= o.y + o.h
const clean = (points) =>
  Array.isArray(points) && points.length <= 20000 && points.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))

/**
 * @param {Array<{x:number,y:number}>} points the stroke in world units
 * @param {{ frames: object[], references: {id:string,item:string}[], items: object[] }} sketch
 *   `frames` are the screens a note can be placed on; `items` is every layer.
 * @returns {null | {kind:'annotation', label:string, screen:string, region:number[]}
 *   | {kind:'reference', label:string, ref:string, refItem:string, end:{x:number,y:number}}
 *   | {kind:'screens', label:string, from:string, to:string}}
 */
export function promotionFor(points, { frames = [], references = [], items = [] } = {}) {
  if (!clean(points) || points.length < 3) return null
  const circle = detectCircle(points)
  if (circle.isCircle) {
    const b = circle.bounds
    const frame = pickScreen(frames, { x: b.x + b.w / 2, y: b.y + b.h / 2 }, b)
    // A ring around a whole screen is a frame outline, not a note about a part of it.
    if (!frame || (b.w * b.h) / (frame.w * frame.h) > 0.8) return null
    return { kind: 'annotation', label: 'Make annotation', screen: String(frame.id), region: regionIn(b, frame) }
  }
  const arrow = detectArrow(points)
  if (!arrow.isArrow) return null
  const { start, end } = arrow
  const byItem = new Map(references.filter((r) => !r.orphaned).map((r) => [String(r.item), r]))
  const source = items.find((o) => byItem.has(String(o.id)) && !o.hidden && inside(o, start))
  const pin = (p) => ({ x: p.x, y: p.y, w: 0, h: 0 })
  const at = (list, p) => pickScreen(list, p, pin(p))
  const targets = frames.filter((f) => !source || String(f.id) !== String(source.id))
  if (source && at(targets, end))
    return { kind: 'reference', label: 'Link reference', ref: byItem.get(String(source.id)).id, refItem: String(source.id), end }
  const from = at(frames, start),
    to = at(frames, end)
  if (!source && from && to && String(from.id) !== String(to.id))
    return { kind: 'screens', label: 'Link screens', from: String(from.id), to: String(to.id) }
  return null
}
