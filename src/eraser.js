// Test in each layer's local display units. Rotation is undone on the pointer,
// while non-uniform resizing is applied to the original ink outline only once.
const shapes = new Set(['line', 'arrow', 'rect', 'ellipse'])
export function eligibleForErase(o, objects) {
  if (o.type === 'frame' || o.hotspot || o.locked || o.hidden || o.opacity === 0) return false
  if (objects) return true
  if (o.converted) return false
  return o.type === 'ink' || (shapes.has(o.type) && (o.drawn || (!o.group && !o.name && o.fill === 'none')))
}
function target(o) {
  const a = ((o.rotation || 0) * Math.PI) / 180
  const c = Math.cos(a),
    s = Math.sin(a),
    x = o.x + o.w / 2,
    y = o.y + o.h / 2
  const width = o.strokeWidth ?? 1.6
  const pad = o.type === 'arrow' ? 12 + 3 * width : o.type === 'ink' ? 0 : width / 2
  const hw = (Math.abs(o.w * c) + Math.abs(o.h * s)) / 2 + pad
  const hh = (Math.abs(o.h * c) + Math.abs(o.w * s)) / 2 + pad
  return { o, x, y, c, s, left: x - hw, right: x + hw, top: y - hh, bottom: y + hh, width }
}
function outline(t) {
  const { o, width } = t,
    { w, h } = o,
    path = new Path2D()
  t.filled = true
  t.stroke = 0
  if (o.type === 'ink') {
    path.addPath(new Path2D(o.d), new DOMMatrix().scale(w / o.vw, h / o.vh))
  } else if (shapes.has(o.type)) {
    t.filled = o.fill && o.fill !== 'none' && !['arrow', 'line'].includes(o.type)
    t.stroke = o.stroke && o.stroke !== 'none' ? width : 0
    if (o.type === 'ellipse') path.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI)
    else if (o.type === 'rect') {
      if (o.radius && path.roundRect) path.roundRect(0, 0, w, h, Math.min(w / 2, h / 2, o.radius))
      else path.rect(0, 0, w, h)
    } else {
      const x = o.flipX ? w : 0,
        y = o.flipY ? h : 0
      path.moveTo(x, y)
      path.lineTo(w - x, h - y)
      if (o.type === 'arrow') {
        const angle = Math.atan2(h - 2 * y, w - 2 * x),
          size = 10 + width * 2
        for (const sign of [-0.6, 0.6]) {
          path.moveTo(w - x, h - y)
          path.lineTo(
            w - x - size * (Math.cos(angle) + sign * Math.sin(angle)),
            h - y - size * (Math.sin(angle) - sign * Math.cos(angle)),
          )
        }
      }
    }
  } else if (o.type === 'image' && Array.isArray(o.crop) && o.crop.length === 4) {
    // Only the visible part of a cropped screenshot can be hit.
    const [cx, cy, cw, ch] = o.crop
    path.rect(cx * w, cy * h, cw * w, ch * h)
  } else path.rect(0, 0, w, h)
  return path
}
function local(t, p) {
  const dx = p.x - t.x,
    dy = p.y - t.y
  return { x: t.o.w / 2 + t.c * dx + t.s * dy, y: t.o.h / 2 + t.c * dy - t.s * dx }
}
// A mask stores endpoints and separate radii relative to the layer. Older
// projects used three-value circular dabs with a width-relative radius.
export function cutGeometry([x, y, rx, ry, x2 = x, y2 = y], w, h) {
  // Imported horizontal and vertical rules can have a zero-length axis.
  w ||= 0.001
  h ||= 0.001
  return [x * w, y * h, rx * w, ry == null ? rx * w : ry * h, x2 * w, y2 * h]
}
function masked(o, x, y, r) {
  if (!o.cuts?.length) return false
  for (const cut of o.cuts) {
    const [a, b, rx, ry, a2, b2] = cutGeometry(cut, o.w, o.h)
    if (rx < r || ry < r) continue
    const dx = a2 - a,
      dy = b2 - b
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)))
    if (Math.hypot(x - a - t * dx, y - b - t * dy) + r <= Math.min(rx, ry) + 0.00001) return true
  }
  return false
}
export function startErase(d, items, radius, settings) {
  d.radius = radius
  d.partial = !!settings.partial
  d.objects = !!settings.eraseObjects
  // `settings.only`, when given, limits what can be erased (Focus Mode).
  const only = settings.only
  d.eligible = items.filter((o) => eligibleForErase(o, d.objects) && (!only || only(o))).map(target)
  d.changes = new Map()
  d.ctx = document.createElement('canvas').getContext('2d')
  d.ctx.lineJoin = d.ctx.lineCap = 'round'
}
function intersects(d, t, a, b) {
  const path = (t.path ??= outline(t))
  const dx = b.x - a.x,
    dy = b.y - a.y
  const { ctx, radius: r } = d
  ctx.lineWidth = r * 2 + t.stroke
  // Limit samples to the part of the sweep near this object, even at 4% zoom.
  let start = 0,
    end = 1
  const pad = r + t.width / 2 + (t.o.type === 'arrow' ? 12 + t.width * 2 : 0)
  for (const [v, delta, size] of [
    [a.x, dx, t.o.w],
    [a.y, dy, t.o.h],
  ]) {
    if (!delta) continue
    const i = (-pad - v) / delta,
      j = (size + pad - v) / delta
    start = Math.max(start, Math.min(i, j))
    end = Math.min(end, Math.max(i, j))
  }
  if (end < start) return false
  const n = Math.max(1, Math.min(4096, Math.ceil((Math.hypot(dx, dy) * (end - start)) / (0.65 * r))))
  for (let i = 0; i <= n; i++) {
    const u = start + ((end - start) * i) / n
    const x = a.x + u * dx,
      y = a.y + u * dy
    if (
      ((t.filled && ctx.isPointInPath(path, x, y)) || ctx.isPointInStroke(path, x, y)) &&
      !masked(t.o, x, y, r)
    )
      return true
  }
  return false
}
// Sweep one segment from `last` to `p` across one target, recording a whole
// erase (null) or appended cuts in d.changes.
function sweepTarget(d, t, last, p) {
  const r = d.radius
  if (
    t.left > Math.max(last.x, p.x) + r ||
    t.top > Math.max(last.y, p.y) + r ||
    t.right < Math.min(last.x, p.x) - r ||
    t.bottom < Math.min(last.y, p.y) - r
  )
    return
  const o = t.o
  if (d.changes.get(o) === null) return
  const a = local(t, last),
    b = local(t, p)
  if (!intersects(d, t, a, b)) return
  d.rebuild = true
  if (!d.partial) {
    d.changes.set(o, null)
    return
  }
  const cuts = d.changes.get(o) ?? []
  const w = o.w || 0.001,
    h = o.h || 0.001
  // Extend the previous cut while the sweep stays nearly straight, so a long
  // gesture stores a few segments instead of one per pointer sample.
  const run = (d.runs ??= new Map()).get(o)
  if (run?.end === last && run.cut === cuts.at(-1) && straight(run, b, r)) {
    run.cut[4] = b.x / w
    run.cut[5] = b.y / h
    run.via.push(b)
  } else {
    const cut = [a.x / w, a.y / h, r / w, r / h, b.x / w, b.y / h]
    cuts.push(cut)
    d.runs.set(o, { cut, from: a, via: [b] })
  }
  d.runs.get(o).end = p
  d.built?.delete(o)
  d.changes.set(o, cuts)
}
export function erase(d, p, setGhost) {
  const last = d.points.at(-1)
  for (const t of d.eligible) sweepTarget(d, t, last, p)
  d.points.push(p)
  // A host-only draft has no preview: skip the per-frame rebuild entirely.
  if (setGhost && d.rebuild && d.raf == null)
    d.raf = requestAnimationFrame(() => {
      d.raf = null
      setGhost({ items: erasedItems(d) })
    })
}
// Every skipped sample must stay within a small fraction of the radius of the
// merged segment. The bounded run keeps the check cheap.
const tolerance = 0.06
function straight(run, b, r) {
  if (run.via.length >= 48) return false
  const { from: a } = run,
    dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy)
  if (!len) return true
  for (const q of run.via) {
    const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / (len * len)
    if (t < 0 || t > 1) return false
    if (Math.abs((q.x - a.x) * dy - (q.y - a.y) * dx) / len > tolerance * r) return false
  }
  return true
}
// Reuse each erased layer until its cuts change, so unchanged layers keep their
// identity and skip rendering while the gesture continues.
export function erasedItems(d) {
  if (!d.rebuild) return d.next
  d.rebuild = false
  const built = (d.built ??= new Map())
  const result = []
  for (const o of d.start) {
    const edits = d.changes.get(o)
    if (edits === null) continue
    if (!edits) {
      result.push(o)
      continue
    }
    let next = built.get(o)
    if (!next) built.set(o, (next = { ...o, cuts: [...(o.cuts || []), ...edits.map((c) => [...c])] }))
    result.push(next)
  }
  return (d.next = result)
}

// Apply a finished gesture to the document as it is now, not as it was when
// the gesture began. Layers added meanwhile stay as they are. Every layer
// that existed at the start is checked again: one that was removed stays
// removed, one that became locked, hidden or otherwise ineligible is kept and,
// if the gesture had touched it, counted in `skipped`. One whose geometry,
// outline or cut mask changed is tested again against the whole recorded path
// as it is now. So a layer moved out of the sweep survives, one moved under it
// is erased where the path now crosses visible ink, and ink already cut away
// by another editor no longer counts as a hit.
export function rebaseErase(d, items) {
  if (!d.changes) return { items, changed: false, skipped: 0 }
  if (items === d.start) {
    if (!d.changes.size) return { items, changed: false, skipped: 0 }
    return { items: erasedItems(d), changed: true, skipped: 0 }
  }
  const before = new Map(d.start.map((o) => [String(o.id), o]))
  let changed = false,
    skipped = 0
  const result = []
  for (const o of items) {
    const original = before.get(String(o.id))
    if (!original) {
      result.push(o)
      continue
    }
    const recorded = d.changes.get(original)
    if (!eligibleForErase(o, d.objects)) {
      if (recorded !== undefined) skipped++
      result.push(o)
      continue
    }
    const edit = o === original || sameShape(o, original) ? recorded : retest(d, o)
    if (edit === undefined) {
      result.push(o)
      continue
    }
    changed = true
    if (edit !== null) result.push({ ...o, cuts: [...(o.cuts || []), ...edit.map((c) => [...c])] })
  }
  return { items: changed ? result : items, changed, skipped }
}
// Same geometry, outline and cut mask as when the gesture was tested. The
// other device's copy of a layer is a fresh object, so compare values: a
// re-test costs far more than this comparison.
function sameShape(o, original) {
  const keys = new Set([...Object.keys(o), ...Object.keys(original)])
  for (const k of keys) {
    const a = o[k],
      b = original[k]
    if (a === b) continue
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || JSON.stringify(a) !== JSON.stringify(b))
      return false
  }
  return true
}
function retest(d, o) {
  const one = { radius: d.radius, partial: d.partial, ctx: d.ctx, changes: new Map() }
  const t = target(o)
  for (let i = 1; i < d.points.length; i++) sweepTarget(one, t, d.points[i - 1], d.points[i])
  return one.changes.get(o)
}
