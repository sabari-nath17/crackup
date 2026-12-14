// M12: Deterministic palette extraction from screenshot pixels
// Uses k-means clustering with a fixed seed for deterministic results

/** Extract dominant colors from image data using k-means with deterministic seed.
 * @param {ImageData} imageData - Canvas ImageData from screenshot
 * @param {number} k - Number of colors to extract (default 8)
 * @param {number} seed - Random seed for deterministic results (default 42)
 * @returns {string[]} Array of hex color strings
 */
export function extractPalette(imageData, k = 8, seed = 42) {
  if (!imageData || !imageData.data || imageData.data.length === 0) return []

  const pixels = []
  const { data, width, height } = imageData

  // Sample pixels (every 4th pixel for performance on large images)
  const step = Math.max(1, Math.floor(Math.sqrt(width * height) / 100))
  for (let i = 0; i < data.length; i += step * 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const a = data[i + 3]
    // Skip fully transparent pixels
    if (a < 10) continue
    pixels.push([r, g, b])
  }

  if (pixels.length === 0) return []
  if (pixels.length < k) {
    // Fewer pixels than requested colors, return unique pixels
    const unique = new Map()
    for (const [r, g, b] of pixels) {
      const hex = rgbToHex(r, g, b)
      unique.set(hex, [r, g, b])
    }
    return [...unique.keys()]
  }

  // Deterministic k-means clustering
  const centroids = kMeans(pixels, k, seed)

  // Convert to hex and sort by luminance for consistent ordering
  return centroids
    .map(([r, g, b]) => rgbToHex(Math.round(r), Math.round(g), Math.round(b)))
    .sort((a, b) => {
      const lumA = luminance(hexToRgb(a))
      const lumB = luminance(hexToRgb(b))
      return lumB - lumA // Brightest first
    })
}

/** K-means clustering with deterministic seeding */
function kMeans(pixels, k, seed) {
  const rng = seededRandom(seed)

  // Initialize centroids using k-means++ for better initial distribution
  const centroids = []
  centroids.push(pixels[Math.floor(rng() * pixels.length)])

  while (centroids.length < k) {
    const distances = pixels.map(p => {
      const minDist = Math.min(...centroids.map(c => colorDistance(p, c)))
      return minDist * minDist
    })
    const totalDist = distances.reduce((sum, d) => sum + d, 0)
    let rand = rng() * totalDist
    for (let i = 0; i < distances.length; i++) {
      rand -= distances[i]
      if (rand <= 0) {
        centroids.push(pixels[i])
        break
      }
    }
  }

  // Lloyd's algorithm: iterate until convergence or max iterations
  const maxIterations = 20
  for (let iter = 0; iter < maxIterations; iter++) {
    // Assign pixels to nearest centroid
    const clusters = Array.from({ length: k }, () => [])
    for (const pixel of pixels) {
      let minDist = Infinity
      let nearestIdx = 0
      for (let i = 0; i < k; i++) {
        const dist = colorDistance(pixel, centroids[i])
        if (dist < minDist) {
          minDist = dist
          nearestIdx = i
        }
      }
      clusters[nearestIdx].push(pixel)
    }

    // Update centroids (mean of assigned pixels)
    let changed = false
    for (let i = 0; i < k; i++) {
      if (clusters[i].length === 0) continue
      const newCentroid = [
        clusters[i].reduce((sum, p) => sum + p[0], 0) / clusters[i].length,
        clusters[i].reduce((sum, p) => sum + p[1], 0) / clusters[i].length,
        clusters[i].reduce((sum, p) => sum + p[2], 0) / clusters[i].length,
      ]
      if (colorDistance(centroids[i], newCentroid) > 1) {
        centroids[i] = newCentroid
        changed = true
      }
    }

    if (!changed) break
  }

  return centroids
}

/** Euclidean distance in RGB space */
function colorDistance([r1, g1, b1], [r2, g2, b2]) {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

/** Seeded pseudo-random number generator (LCG) */
function seededRandom(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => {
    const hex = Math.max(0, Math.min(255, x)).toString(16)
    return hex.length === 1 ? '0' + hex : hex
  }).join('')
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result ? [
    parseInt(result[1], 16),
    parseInt(result[2], 16),
    parseInt(result[3], 16)
  ] : [0, 0, 0]
}

/** Relative luminance for sorting */
function luminance([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
