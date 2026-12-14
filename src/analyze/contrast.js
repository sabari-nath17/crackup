// M12: WCAG AA contrast checks on rule colour pairs and on text layers against their fills.
import { parseColor, ratio } from './color.js'

export const AA = 4.5,
  AALarge = 3
/** Contrast of two colour strings. Null when either is not a plain opaque colour. */
export function checkContrast(fg, bg) {
  const a = parseColor(fg),
    b = parseColor(bg)
  if (!a || !b) return null
  const r = ratio(a, b)
  return { ratio: r, AA: r >= AA, AALarge: r >= AALarge, AAA: r >= 7 }
}
const isText = (key) => /(^|\.)(text|foreground|fg|ink|on)(\.|$)/.test(key)
const isSurface = (key) => /(^|\.)(background|bg|surface|canvas|fill)(\.|$)/.test(key)
/** Colour rule pairs that read as text on a surface and fail AA, for approved or proposed rules.
 * Only rules at the same scope are paired, since a pair never meets across scopes. */
export function ruleContrast(rules) {
  const colors = Object.values(rules || {}).filter((r) => r?.category === 'colors' && parseColor(r.value))
  const out = []
  for (const t of colors.filter((r) => isText(r.key)))
    for (const s of colors.filter((r) => isSurface(r.key))) {
      if (t.scope?.level !== s.scope?.level || t.scope?.target !== s.scope?.target) continue
      const c = checkContrast(t.value, s.value)
      if (c && !c.AA) out.push({ text: t, surface: s, ratio: c.ratio })
    }
  return out.sort((a, b) => (a.text.code < b.text.code ? -1 : a.text.code > b.text.code ? 1 : a.surface.code < b.surface.code ? -1 : 1))
}
const centerIn = (o, p) => {
  const x = p.x + p.w / 2,
    y = p.y + p.h / 2
  return x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h
}
/** Text layers whose fill fails AA against what they sit on: the topmost filled shape beneath
 * their centre, else the frame's fill, else white. A layer over an image is skipped, since its
 * background is unknown. Large text (24px, or 19px bold) needs only 3:1. */
export function layerContrast(items, frameOf = () => null) {
  const out = []
  items.forEach((o, i) => {
    if (o.type !== 'text' || o.hidden || !o.text) return
    const fg = parseColor(o.fill || '#000000')
    if (!fg) return
    let bg = null,
      unknown = false
    for (let j = i - 1; j >= 0 && !bg && !unknown; j--) {
      const u = items[j]
      if (u.hidden || u.type === 'frame' || !centerIn(u, o)) continue
      if (u.type === 'image') unknown = true
      else if (u.fill && u.fill !== 'none' && ['rect', 'ellipse', 'diamond', 'triangle', 'polygon', 'path'].includes(u.type) && u.w * u.h >= o.w * o.h * 0.5) {
        bg = parseColor(u.fill)
        if (!bg) unknown = true
      }
    }
    if (unknown) return
    const frame = frameOf(o)
    bg ||= parseColor(frame?.fill) || (frame?.fill && frame.fill !== 'none' ? null : [255, 255, 255])
    if (!bg) return
    const r = ratio(fg, bg),
      size = Number(o.fontSize) || 16,
      large = size >= 24 || (size >= 18.66 && o.bold)
    if (r < (large ? AALarge : AA)) out.push({ layer: o, frame, ratio: r, large })
  })
  return out
}
