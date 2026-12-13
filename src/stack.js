// Frames are device backgrounds. The panel shows the frontmost artwork first,
// followed by frame backgrounds in their own front-to-back order.
export function layerRows(items) {
  const art = [],
    frames = []
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.type === 'frame') frames.push(item)
    else art.push(item)
  }
  return art.concat(frames)
}

export function moveLayer(items, layer, target) {
  if (!layer || !target || layer === target || layer.locked) return items
  if ((layer.type === 'frame') !== (target.type === 'frame')) return items
  const from = items.indexOf(layer)
  const to = items.indexOf(target)
  if (from < 0 || to < 0) return items
  const next = items.slice()
  next.splice(from, 1)
  next.splice(to, 0, layer)
  return next
}

export const freeInk = (o) => o.type === 'ink' && !o.converted && !o.group

// Batch only the uninterrupted run of topmost strokes on the fast ink surface.
// A stroke moved below a shape has to paint in that position in every renderer.
export function ordered(items) {
  const frames = [],
    objects = []
  let split = 0
  for (const o of items) {
    if (o.hidden) continue
    if (o.type === 'frame') frames.push(o)
    else {
      objects.push(o)
      if (!freeInk(o)) split = objects.length
    }
  }
  const ink = objects.splice(split)
  return { frames, objects, ink }
}
