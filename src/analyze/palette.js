// M12: deterministic palette extraction from screenshot pixels by median cut.
// There is no random seed to vary: the same pixels always give the same palette.
import { toHex } from './color.js'

const maxSamples = 20000

/** Dominant colours of an ImageData-like { data, width, height }.
 * Returns [{ hex, share }] sorted by share, then hex. Translucent pixels are skipped. */
export function extractPalette(image, k = 6) {
  const px = sample(image)
  if (!px.length || k < 1) return []
  const boxes = [px]
  // Split the box with the widest colour range at its median until there are k boxes.
  while (boxes.length < k) {
    let at = -1,
      best = 0,
      channel = 0
    boxes.forEach((box, i) => {
      if (box.length < 2) return
      for (let c = 0; c < 3; c++) {
        let lo = 255,
          hi = 0
        for (const p of box) {
          lo = Math.min(lo, p[c])
          hi = Math.max(hi, p[c])
        }
        if (hi - lo > best) [best, at, channel] = [hi - lo, i, c]
      }
    })
    if (at < 0) break
    const box = boxes[at].sort((a, b) => a[channel] - b[channel] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    const mid = box.length >> 1
    boxes.splice(at, 1, box.slice(0, mid), box.slice(mid))
  }
  const out = boxes
    .filter((b) => b.length)
    .map((b) => {
      const mean = [0, 1, 2].map((c) => b.reduce((s, p) => s + p[c], 0) / b.length)
      return { hex: toHex(mean), share: b.length / px.length }
    })
  // Boxes can average to one colour; merge those.
  const merged = new Map()
  for (const o of out) merged.set(o.hex, (merged.get(o.hex) || 0) + o.share)
  return [...merged].map(([hex, share]) => ({ hex, share })).sort((a, b) => b.share - a.share || (a.hex < b.hex ? -1 : 1))
}

function sample(image) {
  const { data, width, height } = image || {}
  if (!data || !(width > 0) || !(height > 0) || data.length < width * height * 4) return []
  const total = width * height,
    step = Math.max(1, Math.ceil(total / maxSamples)),
    out = []
  for (let i = 0; i < total; i += step) {
    const o = i * 4
    if (data[o + 3] < 128) continue
    out.push([data[o], data[o + 1], data[o + 2]])
  }
  return out
}
