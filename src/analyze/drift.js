// M12: Detect screens whose colors drift from approved palette

/** Analyze palette drift: screens whose sampled colors stray from approved rules.
 * @param {Object} project - Project with items and intent
 * @param {Map} screenImages - Map of frameId -> ImageData
 * @returns {Array} Drift warnings with details
 */
export function analyzePaletteDrift(project, screenImages) {
  if (!project.intent || !project.intent.rules) return []

  // Extract approved color palette from rules
  const approvedColors = Object.values(project.intent.rules)
    .filter(r => r.category === 'colors' && r.status === 'approved' && isHexColor(r.value))
    .map(r => ({ key: r.key, value: r.value, code: r.code }))

  if (approvedColors.length === 0) return [] // No approved palette to check against

  const drifts = []

  // Check each screen
  for (const [frameId, imageData] of screenImages.entries()) {
    const screen = project.intent.screens[frameId]
    if (!screen || !screen.code) continue

    // Sample dominant colors from the screen
    const sampledColors = sampleScreenColors(imageData, 5)

    // Check how many sampled colors are close to approved colors
    const matchedCount = sampledColors.filter(sampled =>
      approvedColors.some(approved => colorDistance(sampled, approved.value) < 50)
    ).length

    // If less than 60% match, flag as drift
    const matchRate = sampledColors.length > 0 ? matchedCount / sampledColors.length : 1
    if (matchRate < 0.6) {
      drifts.push({
        type: 'drift',
        screen: screen.code,
        screenId: frameId,
        name: screen.name || 'Unnamed',
        sampledColors,
        matchRate: matchRate.toFixed(2),
        message: `${Math.round((1 - matchRate) * 100)}% of colors not in approved palette`,
      })
    }
  }

  return drifts
}

/** Sample dominant colors from a screen (simple implementation) */
function sampleScreenColors(imageData, count = 5) {
  if (!imageData || !imageData.data) return []

  const { data } = imageData
  const colorCounts = new Map()

  // Sample every 10th pixel
  for (let i = 0; i < data.length; i += 40) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const a = data[i + 3]

    if (a < 10) continue // Skip transparent

    // Quantize to reduce similar colors
    const qr = Math.floor(r / 32) * 32
    const qg = Math.floor(g / 32) * 32
    const qb = Math.floor(b / 32) * 32
    const hex = rgbToHex(qr, qg, qb)

    colorCounts.set(hex, (colorCounts.get(hex) || 0) + 1)
  }

  // Return top N colors by frequency
  return [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([hex]) => hex)
}

/** Calculate color distance in RGB space */
function colorDistance(hex1, hex2) {
  const rgb1 = hexToRgb(hex1)
  const rgb2 = hexToRgb(hex2)
  if (!rgb1 || !rgb2) return Infinity

  const dr = rgb1[0] - rgb2[0]
  const dg = rgb1[1] - rgb2[1]
  const db = rgb1[2] - rgb2[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result ? [
    parseInt(result[1], 16),
    parseInt(result[2], 16),
    parseInt(result[3], 16)
  ] : null
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => {
    const hex = Math.max(0, Math.min(255, x)).toString(16)
    return hex.length === 1 ? '0' + hex : hex
  }).join('')
}

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}
