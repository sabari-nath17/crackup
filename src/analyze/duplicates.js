// M12: duplicate screen and reference detection by perceptual difference hash (dHash).
import { distance } from './color.js'

const gray = (d, o) => 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]
/** Area-average the image to cols x rows grey cells, so small shifts and rescaling barely move the hash. */
function cells({ data, width, height }, cols, rows) {
  const sum = new Float64Array(cols * rows),
    n = new Float64Array(cols * rows),
    rgb = new Float64Array(cols * rows * 3)
  for (let y = 0; y < height; y++) {
    const cy = Math.min(rows - 1, Math.floor((y * rows) / height))
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      if (data[o + 3] < 128) continue
      const c = cy * cols + Math.min(cols - 1, Math.floor((x * cols) / width))
      sum[c] += gray(data, o)
      rgb[c * 3] += data[o]
      rgb[c * 3 + 1] += data[o + 1]
      rgb[c * 3 + 2] += data[o + 2]
      n[c]++
    }
  }
  return { sum, n, rgb }
}
/** 64-bit dHash as 16 hex digits, and the mean colour, of an ImageData-like value. */
export function fingerprint(image) {
  if (!image?.data || !(image.width > 0) || !(image.height > 0)) return null
  const { sum, n, rgb } = cells(image, 9, 8)
  const g = (i) => (n[i] ? sum[i] / n[i] : 0)
  let bits = ''
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g(y * 9 + x) < g(y * 9 + x + 1) ? '1' : '0'
  let hash = '',
    tot = [0, 0, 0],
    count = 0
  for (let i = 0; i < 64; i += 4) hash += parseInt(bits.slice(i, i + 4), 2).toString(16)
  for (let i = 0; i < 72; i++) {
    count += n[i]
    for (let c = 0; c < 3; c++) tot[c] += rgb[i * 3 + c]
  }
  return { hash, mean: count ? tot.map((t) => t / count) : [0, 0, 0] }
}
export const computeDHash = (image) => fingerprint(image)?.hash ?? ''
const bits = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]
/** Differing bits between two equal-length hex hashes; Infinity when they cannot be compared. */
export function hammingDistance(a, b) {
  if (!/^[0-9a-f]+$/i.test(a || '') || !/^[0-9a-f]+$/i.test(b || '') || a.length !== b.length) return Infinity
  let d = 0
  for (let i = 0; i < a.length; i++) {
    d += bits[parseInt(a[i], 16) ^ parseInt(b[i], 16)]
  }
  return d
}
/** Pairs among [{ id, image }] that look like the same picture: dHash within `threshold` bits
 * and mean colour within 24. Flat images share a hash, so the colour check keeps blank
 * screens of different colours apart. Each pair is reported once, ordered by position. */
export function findDuplicates(list, threshold = 4) {
  const prints = list.map((o) => ({ id: o.id, fp: fingerprint(o.image) })).filter((o) => o.fp)
  const out = []
  for (let i = 0; i < prints.length; i++)
    for (let j = i + 1; j < prints.length; j++) {
      const d = hammingDistance(prints[i].fp.hash, prints[j].fp.hash)
      if (d <= threshold && distance(prints[i].fp.mean, prints[j].fp.mean) < 24)
        out.push({ a: prints[i].id, b: prints[j].id, distance: d })
    }
  return out
}
