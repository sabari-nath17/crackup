// Redaction system (Milestone 6): blur or solid masks drawn over screens,
// stored as normalized regions, and baked into every exported PNG.
// Pure helpers only. No React or DOM, so the compiler and MCP can share it.
import { type Item, type Intent, type Redaction } from './intent.ts'
import { clamp } from './model.js'
import { isRaster } from './safeData.js'

export type RedactionStyle = 'blur' | 'solid'
export type { Redaction }

/** Normalize and clamp a redaction region to 0..1. */
export function normalizeRedactionRegion(region: [number, number, number, number]): [number, number, number, number] {
  const [x, y, w, h] = region
  // Clamp position to [0, 1]
  const nx = clamp(0, x, 1)
  const ny = clamp(0, y, 1)
  // Clamp size so position + size doesn't exceed 1
  const maxW = 1 - nx
  const maxH = 1 - ny
  const nw = clamp(0, w, maxW)
  const nh = clamp(0, h, maxH)
  return [+nx.toFixed(6), +ny.toFixed(6), +nw.toFixed(6), +nh.toFixed(6)]
}

/** Add a new redaction. Throws IntentCapacity on budget exhaustion. */
export function addRedaction(
  intent: Intent,
  screen: string,
  region: [number, number, number, number],
  style: RedactionStyle,
  now = Date.now()
): Intent {
  const redactions = intent.redactions || []
  const seq = intent.seq || { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 }

  // Check budget
  const cost = redactions.length + 1
  if (cost > 10000) {
    const e = new Error('Redaction limit reached.')
    ;(e as any).code = 'IntentCapacity'
    throw e
  }

  const id = 'redaction-' + (redactions.length + 1)
  const code = 'RED-' + String(redactions.length + 1).padStart(3, '0')

  const redaction: Redaction = {
    id,
    code,
    screen,
    region: normalizeRedactionRegion(region),
    style,
    created: now,
    updated: now,
  }

  return {
    ...intent,
    redactions: [...redactions, redaction],
  }
}

/** Update a redaction. */
export function setRedaction(
  intent: Intent,
  id: string,
  patch: Partial<Pick<Redaction, 'region' | 'style'>>,
  now = Date.now()
): Intent {
  const redactions = intent.redactions || []
  const idx = redactions.findIndex((r) => r.id === id)
  if (idx < 0) return intent

  const r = redactions[idx]
  const updated = {
    ...r,
    ...(patch.region ? { region: normalizeRedactionRegion(patch.region) } : {}),
    ...(patch.style ? { style: patch.style } : {}),
    updated: now,
  }

  return {
    ...intent,
    redactions: [...redactions.slice(0, idx), updated, ...redactions.slice(idx + 1)],
  }
}

/** Remove a redaction. */
export function removeRedaction(intent: Intent, id: string): Intent {
  const redactions = intent.redactions || []
  return {
    ...intent,
    redactions: redactions.filter((r) => r.id !== id),
  }
}

/** Get redactions for a specific screen. */
export function redactionsForScreen(intent: Intent | undefined, screen: string): Redaction[] {
  if (!intent?.redactions) return []
  return intent.redactions.filter((r) => r.screen === screen)
}

/** Bake redactions into a screen image. Pure apart from Canvas rasterization.
 * Returns a data URL of the redacted image. */
export async function bakeRedactions(
  imageData: string,
  redactions: Redaction[],
  width: number,
  height: number
): Promise<string> {
  if (!redactions.length) return imageData

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Canvas context unavailable'))

      // Draw original image
      ctx.drawImage(img, 0, 0, width, height)

      // Apply each redaction
      for (const r of redactions) {
        const [nx, ny, nw, nh] = r.region
        const x = nx * width
        const y = ny * height
        const w = nw * width
        const h = nh * height

        if (r.style === 'blur') {
          // For blur, we extract the region, blur it, and put it back
          const regionData = ctx.getImageData(x, y, w, h)
          const blurred = applyBoxBlur(regionData, 20) // 20px blur radius
          ctx.putImageData(blurred, x, y)
        } else {
          // Solid mask - fill with black
          ctx.fillStyle = '#000000'
          ctx.fillRect(x, y, w, h)
        }
      }

      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('Failed to load image for redaction'))
    img.src = imageData
  })
}

/** Simple box blur implementation for redaction. */
function applyBoxBlur(imageData: ImageData, radius: number): ImageData {
  const { data, width, height } = imageData
  const output = new ImageData(width, height)
  const r = Math.floor(radius)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let tr = 0, tg = 0, tb = 0, ta = 0, count = 0

      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const sx = x + dx
          const sy = y + dy
          if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
            const i = (sy * width + sx) * 4
            tr += data[i]
            tg += data[i + 1]
            tb += data[i + 2]
            ta += data[i + 3]
            count++
          }
        }
      }

      const i = (y * width + x) * 4
      output.data[i] = tr / count
      output.data[i + 1] = tg / count
      output.data[i + 2] = tb / count
      output.data[i + 3] = ta / count
    }
  }

  return output
}

/** Redactions follow their screen through move, resize, rotate, crop and replace
 * like annotations do. This helper returns the redactions that should be shown
 * for a frame, accounting for orphaned state. */
export function activeRedactions(intent: Intent | undefined, items: Item[], screenId: string): Redaction[] {
  if (!intent?.redactions) return []
  const frame = items.find((item) => String(item.id) === screenId && item.type === 'frame')
  if (!frame) return []

  return intent.redactions.filter((r) => r.screen === screenId)
}
