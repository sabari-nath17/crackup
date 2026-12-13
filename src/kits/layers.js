// Each helper returns fresh document layers. Text and icons use a centerline
// so that mixed sizes can share a row without relying on browser layout.
export const paper = '#ffffff',
  ink = '#18181b',
  muted = '#62626d',
  edge = '#e3e3e8',
  soft = '#f5f5f7'
export const rect = (x, y, w, h, fill, radius = 0, stroke) => ({
  type: 'rect',
  x,
  y,
  w,
  h,
  fill,
  radius,
  ...(stroke ? { stroke, strokeWidth: 1 } : {}),
})
export const panel = (w, h, radius = 12, fill = paper, stroke = edge) =>
  rect(0, 0, w, h, fill, radius, stroke)
export const gradient = (layer, endColor, angle = 45) => ({ ...layer, gradient: 'Linear', endColor, angle })
export const dot = (cx, cy, d, fill) => ({ type: 'ellipse', x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill })
export const icon = (icon, x, cy, size = 18, stroke = ink) => ({
  type: 'icon',
  icon,
  x,
  y: cy - size / 2,
  w: size,
  h: size,
  stroke,
  strokeWidth: 1.8,
})
export function text(text, x, cy, w, fontSize = 14, fill = ink, bold = false, align = 'left') {
  const h = Math.ceil(fontSize * 1.25)
  return { type: 'text', text, x, y: cy - h / 2, w, h, fontSize, fill, bold, align }
}
export const center = (s, x, cy, w, size, color, bold) => text(s, x, cy, w, size, color, bold, 'center')
export const right = (s, x, cy, w, size, color, bold) => text(s, x, cy, w, size, color, bold, 'right')
export const button = (s, x, y, w, h, fill = ink, color = paper, r = 8, size = 14, border) => [
  rect(x, y, w, h, fill, r, border),
  center(s, x + 4, y + h / 2, w - 8, size, color, true),
]
export const kit =
  (category, sourceFor, tags) =>
  (name, slug, keywords, background, ...parts) => ({
    category,
    name,
    source: sourceFor(slug),
    keywords: [tags, slug, keywords].join(' '),
    w: background.w,
    h: background.h,
    items: [background, ...parts.flat(Infinity)],
  })
