// M12: WCAG AA contrast checking for accessibility

/** Check WCAG AA contrast ratio between two colors.
 * @param {string} fg - Foreground color (hex)
 * @param {string} bg - Background color (hex)
 * @returns {{ ratio: number, AA: boolean, AAA: boolean, AALarge: boolean, AAALarge: boolean }}
 */
export function checkContrast(fg, bg) {
  const fgLum = relativeLuminance(fg)
  const bgLum = relativeLuminance(bg)

  const lighter = Math.max(fgLum, bgLum)
  const darker = Math.min(fgLum, bgLum)
  const ratio = (lighter + 0.05) / (darker + 0.05)

  return {
    ratio,
    AA: ratio >= 4.5,         // Normal text
    AALarge: ratio >= 3,      // Large text (18pt or 14pt bold)
    AAA: ratio >= 7,          // Enhanced normal text
    AAALarge: ratio >= 4.5,   // Enhanced large text
  }
}

/** Analyze all rule color pairs for contrast issues.
 * @param {Object} intent - Project intent with rules
 * @returns {Array} Contrast issues with details
 */
export function analyzeRuleContrast(intent) {
  if (!intent || !intent.rules) return []

  const issues = []
  const colorRules = Object.values(intent.rules).filter(r => r.category === 'colors' && r.value)

  // Check all pairs that might be used together (text on background)
  for (let i = 0; i < colorRules.length; i++) {
    for (let j = i + 1; j < colorRules.length; j++) {
      const rule1 = colorRules[i]
      const rule2 = colorRules[j]

      // Skip if values aren't simple hex colors
      if (!isHexColor(rule1.value) || !isHexColor(rule2.value)) continue

      // Heuristic: check pairs that look like foreground/background combinations
      const isFgBgPair =
        (rule1.key.includes('text') && rule2.key.includes('background')) ||
        (rule2.key.includes('text') && rule1.key.includes('background')) ||
        (rule1.key.includes('foreground') && rule2.key.includes('background')) ||
        (rule2.key.includes('foreground') && rule1.key.includes('background'))

      if (!isFgBgPair) continue

      const contrast = checkContrast(rule1.value, rule2.value)
      if (!contrast.AA) {
        issues.push({
          type: 'contrast',
          rule1: rule1.code,
          rule2: rule2.code,
          key1: rule1.key,
          key2: rule2.key,
          color1: rule1.value,
          color2: rule2.value,
          ratio: contrast.ratio.toFixed(2),
          passesAA: contrast.AA,
          passesAALarge: contrast.AALarge,
        })
      }
    }
  }

  return issues
}

/** Calculate relative luminance per WCAG formula */
function relativeLuminance(color) {
  const rgb = hexToRgb(color)
  if (!rgb) return 0

  const [r, g, b] = rgb.map(val => {
    const sRGB = val / 255
    return sRGB <= 0.03928
      ? sRGB / 12.92
      : Math.pow((sRGB + 0.055) / 1.055, 2.4)
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result ? [
    parseInt(result[1], 16),
    parseInt(result[2], 16),
    parseInt(result[3], 16)
  ] : null
}

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}
