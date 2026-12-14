// M12: decode a screenshot's data URL into small ImageData-like pixels. Browser only.
// Images are shrunk to `edge` pixels on their long side first, so analysis cost does not grow with screenshot size.
export const edge = 96
import { dataBlob } from '../dataBlob.js'

export async function rasterize(src, size = edge) {
  // Decoded in place, not fetched: the production policy has no data: in connect-src.
  const blob = src.startsWith('data:') ? dataBlob(src) : await (await fetch(src)).blob()
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale)),
      height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height })
    const g = canvas.getContext('2d', { willReadFrequently: true })
    g.drawImage(bitmap, 0, 0, width, height)
    const { data } = g.getImageData(0, 0, width, height)
    return { data, width, height }
  } finally {
    bitmap.close?.()
  }
}
