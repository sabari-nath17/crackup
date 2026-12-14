// M12: colour helpers shared by the analyzers. Pure and dependency-free, so they run in a worker.

/** Parse #rgb, #rrggbb, rgb() and rgba() into [r, g, b], or null. Translucent or unknown colours are null. */
export function parseColor(value) {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  let m = /^#([0-9a-f]{3})$/.exec(v)
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16))
  m = /^#([0-9a-f]{6})$/.exec(v)
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16))
  m = /^#([0-9a-f]{8})$/.exec(v)
  if (m) return parseInt(m[1].slice(6), 16) === 255 ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null
  m = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(v)
  if (m) {
    const rgb = [m[1], m[2], m[3]].map(Number)
    const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return rgb.every((n) => n <= 255) && a === 1 ? rgb : null
  }
  return null
}
export const toHex = ([r, g, b]) =>
  '#' + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')
/** WCAG relative luminance of [r, g, b]. */
export function luminance([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * R + 0.7152 * G + 0.0722 * B
}
/** WCAG contrast ratio between two [r, g, b] colours, 1 to 21. */
export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
