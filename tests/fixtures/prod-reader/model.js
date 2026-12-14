export const uid = () => crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2)
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
export function box(items) {
  if (!items.length) return { x: 0, y: 0, w: 0, h: 0 }
  const x = Math.min(...items.map((o) => o.x)),
    y = Math.min(...items.map((o) => o.y))
  return {
    x,
    y,
    w: Math.max(...items.map((o) => o.x + o.w)) - x,
    h: Math.max(...items.map((o) => o.y + o.h)) - y,
  }
}
export function inside(p, o, margin = 0) {
  return p.x >= o.x - margin && p.y >= o.y - margin && p.x <= o.x + o.w + margin && p.y <= o.y + o.h + margin
}
export const center = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 })
export const inFrame = (o, f) => o.type !== 'frame' && inside(center(o), f)
export function resize(items, from, to) {
  const sx = to.w / (from.w || 1),
    sy = to.h / (from.h || 1)
  return items.map((o) => ({
    ...o,
    x: to.x + (o.x - from.x) * sx,
    y: to.y + (o.y - from.y) * sy,
    w: o.w * sx,
    h: o.h * sy,
    ...(o.fontSize ? { fontSize: Math.max(1, o.fontSize * sy) } : {}),
    ...(o.radius ? { radius: o.radius * Math.min(sx, sy) } : {}),
  }))
}
export function duplicate(items, dx = 20, dy = 20) {
  const ids = new Map(items.map((o) => [o.id, uid()]))
  const groups = new Map(items.filter((o) => o.group).map((o) => [o.group, uid()]))
  return items.map((o) => ({
    ...o,
    id: ids.get(o.id),
    group: groups.get(o.group),
    link: ids.get(o.link) || o.link,
    x: o.x + dx,
    y: o.y + dy,
  }))
}
export const project = (name, items = []) => ({
  id: uid(),
  name,
  items,
  updated: Date.now(),
  start: items.find((o) => o.type === 'frame')?.id,
})
export function instantiate(el, x, y) {
  if (el.kind)
    return [
      {
        ...el,
        id: uid(),
        type: 'frame',
        device: el.name,
        x,
        y,
        status: el.kind === 'phone' && el.h > el.w && el.radius > 28,
        fill: '#ffffff',
      },
    ]
  const group = el.items.length > 1 ? uid() : null
  return el.items.map((o) => ({
    ...o,
    group,
    id: uid(),
    name: el.name,
    swift: el.swift,
    ...(el.source ? { kit: el.category, kitName: el.name } : {}),
    x: x + o.x,
    y: y + o.y,
  }))
}
export const penTools = [
  'pen',
  'pencil',
  'marker',
  'highlighter',
  'brush',
  'fountain',
  'crayon',
  'monoline',
  'calligraphy',
  'watercolor',
  'technical',
  'airbrush',
]
export const hand = 'Caveat Variable',
  regular = 'Inter Variable',
  print = 'Patrick Hand',
  purple = '#9146f6',
  black = '#25232a'
export const palettes = [
  black,
  '#686978',
  '#ffffff',
  '#e13763',
  '#f47c38',
  '#ffbf22',
  '#25ac7a',
  '#1398df',
  '#485be7',
  purple,
  '#daaeff',
  '#f0e6ff',
]
