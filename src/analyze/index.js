// M12: Central export for all analyzers

export { extractPalette } from './palette.js'
export { checkContrast, analyzeRuleContrast } from './contrast.js'
export { computeDHash, hammingDistance, findDuplicateScreens } from './duplicates.js'
export { analyzePaletteDrift } from './drift.js'
export { analyzeRuleConflicts } from './conflicts.js'

/** Run all analyzers on a project.
 * @param {Object} project - Project with items and intent
 * @param {Map} screenImages - Map of frameId -> ImageData for screens
 * @returns {Object} All analysis results categorized by type
 */
export function analyzeProject(project, screenImages = new Map()) {
  const results = {
    palette: [],
    contrast: [],
    duplicates: [],
    conflicts: [],
    drift: [],
  }

  try {
    // Extract palette from first screen (or could combine all screens)
    if (screenImages.size > 0) {
      const firstImage = screenImages.values().next().value
      results.palette = extractPalette(firstImage)
    }

    // Contrast issues
    results.contrast = analyzeRuleContrast(project.intent)

    // Duplicate screens
    const screens = []
    for (const [id, imageData] of screenImages.entries()) {
      screens.push({ id, imageData })
    }
    results.duplicates = findDuplicateScreens(screens)

    // Rule conflicts
    results.conflicts = analyzeRuleConflicts(project)

    // Palette drift
    results.drift = analyzePaletteDrift(project, screenImages)
  } catch (error) {
    console.error('Analysis error:', error)
  }

  return results
}
