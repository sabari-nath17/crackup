// Redaction (Milestone 6): blur or solid masks drawn over a screen, stored in
// intent.redactions as regions normalized to the frame, exactly like annotation
// regions. Because they are frame-relative they follow the frame through move,
// resize, rotate and duplicate; crop and replace of the screenshot inside the
// frame leave the mask on the same part of the frame (a conservative choice).
//
// This file is pure: no React, no DOM at import time. `redactRGBA` is the one
// place pixels are changed, and every exporter (the handover ZIP, the PDF brief,
// the Export panel's PNG/ZIP/PDF through the export SVG, later MCP get_screen)
// reaches it or its SVG twin (`maskPlan`), so a mask is never skipped by a path.
import { type Intent, type Redaction, limits, nextRedactionNumber } from './intent.ts'
import { clamp, uid } from './model.js'

export type RedactionStyle = 'blur' | 'solid'
export type { Redaction }
export type Region = [number, number, number, number]

export const maskStyles: RedactionStyle[] = ['blur', 'solid']
/** Smallest region worth keeping, as a fraction of the frame (a stray click). */
export const minMask = 0.004

/** Normalize and clamp a redaction region to 0..1. */
export function normalizeRedactionRegion(region: Region): Region {
  const [x, y, w, h] = (Array.isArray(region) ? region : [0, 0, 0, 0]).map((n) =>
    typeof n === 'number' && Number.isFinite(n) ? n : 0,
  )
  const nx = clamp(x, 0, 1) as number
  const ny = clamp(y, 0, 1) as number
  const nw = clamp(w, 0, 1 - nx) as number
  const nh = clamp(h, 0, 1 - ny) as number
  return [+nx.toFixed(6), +ny.toFixed(6), +nw.toFixed(6), +nh.toFixed(6)]
}

const capacity = () =>
  Object.assign(new Error('This sketch holds as many redactions as it can. Remove some first.'), {
    name: 'IntentCapacity',
  })

/** Add a redaction. A region too small to hide anything returns `intent` unchanged. */
export function addRedaction(
  intent: Intent,
  screen: string,
  region: Region,
  style: RedactionStyle,
  now = Date.now(),
): Intent {
  const redactions = intent.redactions || []
  const r = normalizeRedactionRegion(region)
  if (r[2] < minMask || r[3] < minMask) return intent
  if (redactions.length >= limits.list) throw capacity()
  const redaction: Redaction = {
    id: uid(),
    code: 'RED-' + String(nextRedactionNumber(redactions)).padStart(3, '0'),
    screen,
    region: r,
    style: style === 'solid' ? 'solid' : 'blur',
    created: now,
    updated: now,
  }
  return { ...intent, redactions: [...redactions, redaction] }
}

/** Change a redaction's region or style. Unchanged input returns `intent`. */
export function setRedaction(
  intent: Intent,
  id: string,
  patch: Partial<Pick<Redaction, 'region' | 'style'>>,
  now = Date.now(),
): Intent {
  const redactions = intent.redactions || []
  const idx = redactions.findIndex((r) => r.id === id)
  if (idx < 0) return intent
  const r = redactions[idx]
  const region = patch.region ? normalizeRedactionRegion(patch.region) : r.region
  const style = patch.style === 'blur' || patch.style === 'solid' ? patch.style : r.style
  if (region.every((n, i) => n === r.region[i]) && style === r.style) return intent
  if (region[2] < minMask || region[3] < minMask) return intent
  const next = redactions.slice()
  next[idx] = { ...r, region, style, updated: now }
  return { ...intent, redactions: next }
}

export function removeRedaction(intent: Intent, id: string): Intent {
  const redactions = (intent.redactions || []).filter((r) => r.id !== id)
  return redactions.length === (intent.redactions || []).length ? intent : { ...intent, redactions }
}

/** Redactions of one screen (frame ID), in stored order. */
export function redactionsForScreen(intent: Intent | undefined, screen: string): Redaction[] {
  return (intent?.redactions || []).filter((r) => r.screen === screen)
}

/** Pixel box of a region on a width × height image, rounded OUTWARD so a mask
 * always covers every pixel the region touches, whatever the scale. */
export function maskBox(region: Region, width: number, height: number) {
  const [x, y, w, h] = normalizeRedactionRegion(region)
  const eps = 1e-6
  const x0 = clamp(Math.floor(x * width + eps), 0, width) as number
  const y0 = clamp(Math.floor(y * height + eps), 0, height) as number
  const x1 = clamp(Math.ceil((x + w) * width - eps), 0, width) as number
  const y1 = clamp(Math.ceil((y + h) * height - eps), 0, height) as number
  return { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) }
}

/** Block size of a blur mask: coarse enough that text at the image's own scale
 * cannot be read, never finer than 12 px or a fifth of the mask's short side. */
export function blurBlock(boxW: number, boxH: number, width: number, height: number) {
  return Math.max(12, Math.round(Math.max(width, height) / 80), Math.round(Math.min(boxW, boxH) / 5))
}

/** Apply masks to RGBA pixels in place. `solid` paints opaque black. `blur`
 * replaces each block of the mask with its average colour (transparent pixels
 * count as white), using only pixels inside the mask, and ends fully opaque. */
export function redactRGBA(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  masks: { region: Region; style: RedactionStyle }[],
): number {
  let applied = 0
  for (const m of masks) {
    const { x0, y0, x1, y1 } = maskBox(m.region, width, height)
    const bw = x1 - x0,
      bh = y1 - y0
    if (bw <= 0 || bh <= 0) continue
    applied++
    if (m.style === 'solid') {
      for (let y = y0; y < y1; y++) {
        let i = (y * width + x0) * 4
        for (let x = x0; x < x1; x++, i += 4) {
          data[i] = data[i + 1] = data[i + 2] = 0
          data[i + 3] = 255
        }
      }
      continue
    }
    const b = blurBlock(bw, bh, width, height)
    for (let by = y0; by < y1; by += b) {
      for (let bx = x0; bx < x1; bx += b) {
        const ex = Math.min(bx + b, x1),
          ey = Math.min(by + b, y1)
        let r = 0,
          g = 0,
          bl = 0
        for (let y = by; y < ey; y++) {
          let i = (y * width + bx) * 4
          for (let x = bx; x < ex; x++, i += 4) {
            const a = data[i + 3]
            r += (data[i] * a + 255 * (255 - a)) / 255
            g += (data[i + 1] * a + 255 * (255 - a)) / 255
            bl += (data[i + 2] * a + 255 * (255 - a)) / 255
          }
        }
        const n = (ex - bx) * (ey - by)
        const R = Math.round(r / n),
          G = Math.round(g / n),
          B = Math.round(bl / n)
        for (let y = by; y < ey; y++) {
          let i = (y * width + bx) * 4
          for (let x = bx; x < ex; x++, i += 4) {
            data[i] = R
            data[i + 1] = G
            data[i + 2] = B
            data[i + 3] = 255
          }
        }
      }
    }
  }
  return applied
}

/** Bake masks into one raster data URL, at the image's own resolution. Returns
 * a PNG data URL. Browser only (canvas); the pixel work is `redactRGBA`. */
export async function bakeRedactions(src: string, masks: { region: Region; style: RedactionStyle }[]): Promise<string> {
  if (!masks.length) return src
  const bitmap = await createImageBitmap(await (await fetch(src)).blob())
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Cannot allocate a canvas for redaction.')
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    redactRGBA(pixels.data, canvas.width, canvas.height, masks)
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png')
  } finally {
    bitmap.close?.()
  }
}
