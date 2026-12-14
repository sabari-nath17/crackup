// M12: screens whose dominant colours stray from the approved palette.
import { parseColor, distance, toHex } from './color.js'
import { extractPalette } from './palette.js'

/** Approved colour rules as [{ rule, rgb }]. Proposed rules are not yet a promise, so they do not count. */
export function approvedColors(rules) {
  return Object.values(rules || {})
    .filter((r) => r?.category === 'colors' && r.status === 'approved')
    .map((rule) => ({ rule, rgb: parseColor(rule.value) }))
    .filter((c) => c.rgb)
}
const neutral = (rgb) => Math.max(...rgb) - Math.min(...rgb) < 12
/** Per screen: the share of its pixels that sit in colours farther than `tolerance` from every approved
 * colour. Near-greys are ignored: white, black and grey pages are not brand drift. A screen drifts when
 * strays make up at least `limit` of it. Nothing is reported without an approved palette. */
export function paletteDrift(screens, rules, { tolerance = 48, limit = 0.15 } = {}) {
  const approved = approvedColors(rules)
  if (!approved.length) return []
  const out = []
  for (const s of screens) {
    const strays = extractPalette(s.image, 8)
      .map((c) => ({ ...c, rgb: parseColor(c.hex) }))
      .filter((c) => !neutral(c.rgb) && approved.every((a) => distance(a.rgb, c.rgb) > tolerance))
    const share = strays.reduce((n, c) => n + c.share, 0)
    if (share >= limit) out.push({ id: s.id, share, strays: strays.map((c) => ({ hex: toHex(c.rgb), share: c.share })) })
  }
  return out
}
