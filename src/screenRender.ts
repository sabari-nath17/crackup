// Rasterizes one screen (frame) for handover (Milestone 6): the screenshot as it
// sits in the frame (box, crop, rotation), masks baked in at pixel level, and an
// optional annotation overlay drawn AFTER the masks so a mask is never softened.
// Browser only (canvas); every pixel decision for masks is `redactRGBA`.
import { cropOf, inScreen, toLocal, type Annotation, type Item } from './intent.ts'
import { redactRGBA, type Redaction } from './redact.ts'
import { isRaster } from './safeData.js'

export interface RenderOptions {
  /** Masks to bake. Pass [] only for an explicitly confirmed clean internal copy. */
  masks: Redaction[]
  /** Annotation outlines and code badges to draw over the result. Codes only, never free text. */
  annotations?: Annotation[]
  /** Longest output side in pixels. */
  maxSide?: number
}
export interface Rendered {
  png: Uint8Array
  width: number
  height: number
  /** How many masks covered at least one pixel. */
  masked: number
}

const palette = { base: '#7c3aed', preserve: '#15803d', question: '#c2410c' }
const colorOf = (action: string) =>
  action === 'Preserve' ? palette.preserve : action === 'Question' ? palette.question : palette.base

function dataBlob(src: string): Blob {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(src)
  if (!m) throw new Error('Unsupported image data.')
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes as BlobPart], { type: m[1] })
}
const decode = (src: string) => createImageBitmap(dataBlob(src))

const png = async (canvas: HTMLCanvasElement) => {
  const blob: Blob | null = await new Promise((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('Cannot encode this image. Try a smaller export.')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Raster layers drawn in a frame, in paint order. */
export function screenImages(items: Item[], frame: Item): Item[] {
  return items.filter((o) => o.type === 'image' && !o.hidden && isRaster(o.src) && inScreen(o as never, frame as never))
}

/** Render a frame's screenshot with masks and optional annotations. Null when the
 * frame holds no readable raster layer. */
export async function renderScreen(items: Item[], frame: Item, opts: RenderOptions): Promise<Rendered | null> {
  const layers = screenImages(items, frame)
  if (!layers.length || !(frame.w > 0 && frame.h > 0)) return null
  const bitmaps = await Promise.all(layers.map((o) => decode(String(o.src))))
  try {
    // One output pixel per source pixel of the sharpest layer, within bounds.
    let scale = Math.max(...layers.map((o, i) => bitmaps[i].width / (o.w || 1)))
    const maxSide = opts.maxSide || 4096
    scale = Math.min(scale, maxSide / Math.max(frame.w, frame.h))
    const W = Math.max(1, Math.round(frame.w * scale)),
      H = Math.max(1, Math.round(frame.h * scale))
    if (W * H > 64_000_000) throw new Error('This screen is too large to export. Resize it first.')
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Cannot allocate a canvas. Try a smaller export.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, W, H)
    layers.forEach((o, i) => {
      const bmp = bitmaps[i]
      const c = cropOf(o as { crop?: unknown }) || [0, 0, 1, 1]
      // The layer's centre in the frame's own (unrotated) axes.
      const mid = toLocal({ x: o.x + o.w / 2, y: o.y + o.h / 2 }, frame as never)
      ctx.save()
      ctx.translate((mid.x - frame.x) * scale, (mid.y - frame.y) * scale)
      ctx.rotate((((Number(o.rotation) || 0) - (Number(frame.rotation) || 0)) * Math.PI) / 180)
      if (typeof o.opacity === 'number' && o.opacity >= 0 && o.opacity <= 1) ctx.globalAlpha = o.opacity
      ctx.drawImage(
        bmp,
        c[0] * bmp.width,
        c[1] * bmp.height,
        c[2] * bmp.width,
        c[3] * bmp.height,
        (-o.w / 2 + c[0] * o.w) * scale,
        (-o.h / 2 + c[1] * o.h) * scale,
        c[2] * o.w * scale,
        c[3] * o.h * scale,
      )
      ctx.restore()
    })
    let masked = 0
    if (opts.masks.length) {
      const px = ctx.getImageData(0, 0, W, H)
      masked = redactRGBA(px.data, W, H, opts.masks)
      ctx.putImageData(px, 0, 0)
    }
    // Overlay last. It draws outlines and codes only, never filled areas, so it
    // cannot reveal or alter what a mask hid.
    const notes = (opts.annotations || []).filter((a) => !a.orphaned)
    const unit = Math.max(1, Math.min(W, H) / 400)
    for (const a of notes) {
      const [nx, ny, nw, nh] = a.region
      const x = nx * W,
        y = ny * H
      ctx.strokeStyle = colorOf(a.action)
      ctx.lineWidth = 2 * unit
      if (nw > 0 && nh > 0) {
        ctx.setLineDash(a.action === 'Question' ? [6 * unit, 4 * unit] : [])
        ctx.strokeRect(x, y, nw * W, nh * H)
      } else {
        ctx.beginPath()
        ctx.arc(x, y, 4 * unit, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.setLineDash([])
      const label = String(a.code || '').replace(/[^A-Za-z0-9-]/g, '')
      ctx.font = `600 ${Math.round(12 * unit)}px sans-serif`
      const tw = ctx.measureText(label).width + 10 * unit,
        th = 18 * unit
      const bx = Math.min(Math.max(0, x), Math.max(0, W - tw)),
        by = Math.max(0, y - th)
      ctx.fillStyle = colorOf(a.action)
      ctx.fillRect(bx, by, tw, th)
      ctx.fillStyle = '#ffffff'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, bx + 5 * unit, by + th / 2)
    }
    const out = await png(canvas)
    canvas.width = canvas.height = 0
    return { png: out, width: W, height: H, masked }
  } finally {
    for (const b of bitmaps) b.close?.()
  }
}

/** A single image layer as a PNG with its crop applied (reference images). */
export async function renderLayer(item: Item): Promise<Uint8Array | null> {
  if (!isRaster(item.src)) return null
  const bmp = await decode(String(item.src))
  try {
    const c = cropOf(item as { crop?: unknown }) || [0, 0, 1, 1]
    const sw = Math.max(1, Math.round(c[2] * bmp.width)),
      sh = Math.max(1, Math.round(c[3] * bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Cannot allocate a canvas. Try a smaller export.')
    ctx.drawImage(bmp, c[0] * bmp.width, c[1] * bmp.height, sw, sh, 0, 0, sw, sh)
    const out = await png(canvas)
    canvas.width = canvas.height = 0
    return out
  } finally {
    bmp.close?.()
  }
}
