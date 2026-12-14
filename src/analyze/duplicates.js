// M12: Duplicate screen and reference detection using perceptual hashing (dHash)

/** Compute difference hash (dHash) for an image.
 * @param {ImageData} imageData - Canvas ImageData
 * @param {number} size - Hash size (default 8 for 64-bit hash)
 * @returns {string} Hex string of the hash
 */
export function computeDHash(imageData, size = 8) {
  if (!imageData || !imageData.data) return ''

  // Resize image to (size+1) x size for horizontal gradient comparison
  const resized = resizeImage(imageData, size + 1, size)

  // Convert to grayscale and compute horizontal gradient
  let hash = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = getGrayscale(resized, x, y, size + 1)
      const right = getGrayscale(resized, x + 1, y, size + 1)
      hash += left < right ? '1' : '0'
    }
  }

  // Convert binary string to hex
  let hex = ''
  for (let i = 0; i < hash.length; i += 4) {
    const nibble = hash.slice(i, i + 4)
    hex += parseInt(nibble, 2).toString(16)
  }

  return hex
}

/** Calculate Hamming distance between two hashes.
 * @param {string} hash1 - First hash (hex)
 * @param {string} hash2 - Second hash (hex)
 * @returns {number} Hamming distance (number of differing bits)
 */
export function hammingDistance(hash1, hash2) {
  if (!hash1 || !hash2 || hash1.length !== hash2.length) return Infinity

  let distance = 0
  for (let i = 0; i < hash1.length; i++) {
    const xor = parseInt(hash1[i], 16) ^ parseInt(hash2[i], 16)
    // Count set bits in XOR result
    for (let bit = 0; bit < 4; bit++) {
      if (xor & (1 << bit)) distance++
    }
  }
  return distance
}

/** Find duplicate screens in a project based on perceptual hashing.
 * @param {Array} screens - Array of { id, imageData } objects
 * @param {number} threshold - Hamming distance threshold (default 5)
 * @returns {Array} Array of duplicate pairs
 */
export function findDuplicateScreens(screens, threshold = 5) {
  const duplicates = []
  const hashes = new Map()

  // Compute hashes for all screens
  for (const screen of screens) {
    if (!screen.imageData) continue
    const hash = computeDHash(screen.imageData)
    hashes.set(screen.id, hash)
  }

  // Find similar pairs
  const ids = [...hashes.keys()]
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const hash1 = hashes.get(ids[i])
      const hash2 = hashes.get(ids[j])
      const distance = hammingDistance(hash1, hash2)

      if (distance <= threshold) {
        duplicates.push({
          type: 'duplicate',
          screen1: ids[i],
          screen2: ids[j],
          hash1,
          hash2,
          distance,
          similarity: (1 - distance / 64).toFixed(2), // For 8x8 hash
        })
      }
    }
  }

  return duplicates
}

/** Resize image to target dimensions using nearest neighbor */
function resizeImage(imageData, targetWidth, targetHeight) {
  const { data, width, height } = imageData
  const resized = new Uint8ClampedArray(targetWidth * targetHeight * 4)

  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < targetWidth; x++) {
      const srcX = Math.floor(x * width / targetWidth)
      const srcY = Math.floor(y * height / targetHeight)
      const srcIdx = (srcY * width + srcX) * 4
      const destIdx = (y * targetWidth + x) * 4

      resized[destIdx] = data[srcIdx]
      resized[destIdx + 1] = data[srcIdx + 1]
      resized[destIdx + 2] = data[srcIdx + 2]
      resized[destIdx + 3] = data[srcIdx + 3]
    }
  }

  return resized
}

/** Get grayscale value at pixel position */
function getGrayscale(data, x, y, width) {
  const idx = (y * width + x) * 4
  const r = data[idx]
  const g = data[idx + 1]
  const b = data[idx + 2]
  // Standard grayscale conversion
  return 0.299 * r + 0.587 * g + 0.114 * b
}
