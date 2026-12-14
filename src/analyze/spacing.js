// M12: spacing and radius candidates read from the layout itself: gaps between neighbouring layers
// and corner radii of rectangles. A layer's DOM metadata (M10) would be a better source; when a
// project has none, these geometric candidates are all there is.
const round = (n) => Math.round(n)
const tally = (values, min) => {
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1)
  return [...counts].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1] || a[0] - b[0])
}
/** Most common radii (px) among rects, as [[value, count]]. Needs at least `min` uses. */
export function radiusCandidates(items, min = 2) {
  return tally(
    items.filter((o) => o.type === 'rect' && !o.hidden && o.radius > 0).map((o) => round(o.radius)),
    min,
  )
}
/** Most common gaps (px, 1 to 128) between layers that are neighbours in the same row or column inside one frame. */
export function spacingCandidates(items, ownerOf, min = 3) {
  const by = new Map()
  for (const o of items) {
    if (o.hidden || o.type === 'frame' || o.type === 'image') continue
    const f = ownerOf(o)
    if (!f) continue
    if (!by.has(f.id)) by.set(f.id, [])
    by.get(f.id).push(o)
  }
  const gaps = []
  for (const list of by.values()) {
    if (list.length > 400) continue
    for (const axis of [
      ['x', 'w', 'y', 'h'],
      ['y', 'h', 'x', 'w'],
    ]) {
      const [p, s, q, t] = axis
      const sorted = [...list].sort((a, b) => a[p] - b[p])
      for (let i = 0; i < sorted.length; i++)
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i],
            b = sorted[j]
          const gap = b[p] - (a[p] + a[s])
          if (gap > 128) break
          // Neighbours only: they must overlap on the other axis.
          if (gap >= 1 && a[q] < b[q] + b[t] && b[q] < a[q] + a[t]) {
            gaps.push(round(gap))
            break
          }
        }
    }
  }
  return tally(gaps, min).slice(0, 4)
}
