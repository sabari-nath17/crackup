// M11: Pad intent sync - send intent mutations over v3 protocol
import { applyIntent, schemaVersion } from './intent.ts'

/**
 * Check if intent sync capability is available
 * @param {Object} capabilities - negotiated capabilities from both ends
 * @returns {boolean}
 */
export function supportsIntentSync(capabilities) {
  return capabilities?.intent === true
}

/**
 * Calculate delta for intent changes
 * @param {Object} beforeIntent - previous intent state
 * @param {Object} afterIntent - new intent state
 * @returns {Object | null} delta object or null if no changes
 */
export function intentDelta(beforeIntent, afterIntent) {
  if (!beforeIntent || !afterIntent) return null

  const delta = { schemaVersion: afterIntent.schemaVersion }
  let hasChanges = false

  // Check sequence changes
  if (JSON.stringify(beforeIntent.seq) !== JSON.stringify(afterIntent.seq)) {
    delta.seq = afterIntent.seq
    hasChanges = true
  }

  // Check screens metadata changes
  const beforeScreens = beforeIntent.screens || {}
  const afterScreens = afterIntent.screens || {}
  const screenIds = new Set([...Object.keys(beforeScreens), ...Object.keys(afterScreens)])

  for (const id of screenIds) {
    const before = beforeScreens[id]
    const after = afterScreens[id]

    if (JSON.stringify(before) !== JSON.stringify(after)) {
      delta.screens = delta.screens || {}
      delta.screens[id] = after || null
      hasChanges = true
    }
  }

  // Check annotations changes
  if (JSON.stringify(beforeIntent.annotations) !== JSON.stringify(afterIntent.annotations)) {
    delta.annotations = afterIntent.annotations
    hasChanges = true
  }

  // Check references changes
  if (JSON.stringify(beforeIntent.references) !== JSON.stringify(afterIntent.references)) {
    delta.references = afterIntent.references
    hasChanges = true
  }

  // Check links changes
  if (JSON.stringify(beforeIntent.links) !== JSON.stringify(afterIntent.links)) {
    delta.links = afterIntent.links
    hasChanges = true
  }

  // Check groups changes
  if (JSON.stringify(beforeIntent.groups) !== JSON.stringify(afterIntent.groups)) {
    delta.groups = afterIntent.groups
    hasChanges = true
  }

  // Check rules changes
  if (JSON.stringify(beforeIntent.rules) !== JSON.stringify(afterIntent.rules)) {
    delta.rules = afterIntent.rules
    hasChanges = true
  }

  // Check revisions changes (if present)
  if (afterIntent.revisions && JSON.stringify(beforeIntent.revisions) !== JSON.stringify(afterIntent.revisions)) {
    delta.revisions = afterIntent.revisions
    hasChanges = true
  }

  // Check components changes (if present)
  if (afterIntent.components && JSON.stringify(beforeIntent.components) !== JSON.stringify(afterIntent.components)) {
    delta.components = afterIntent.components
    hasChanges = true
  }

  // Check redactions changes (if present)
  if (afterIntent.redactions && JSON.stringify(beforeIntent.redactions) !== JSON.stringify(afterIntent.redactions)) {
    delta.redactions = afterIntent.redactions
    hasChanges = true
  }

  // Check acknowledgements changes (if present)
  if (afterIntent.acks && JSON.stringify(beforeIntent.acks) !== JSON.stringify(afterIntent.acks)) {
    delta.acks = afterIntent.acks
    hasChanges = true
  }

  return hasChanges ? delta : null
}

/**
 * Apply intent delta to a project
 * @param {Object} project - current project
 * @param {Object} delta - intent delta from intentDelta
 * @returns {{ ok: boolean, intent?: Object, error?: string }}
 */
export function applyIntentDelta(project, delta) {
  if (!delta || !project) {
    return { ok: false, error: 'Invalid delta or project' }
  }

  // Build new intent by merging delta with current
  const currentIntent = project.intent || {
    schemaVersion,
    seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const newIntent = { ...currentIntent }

  // Apply delta fields
  if (delta.seq) {
    newIntent.seq = delta.seq
  }

  if (delta.screens) {
    newIntent.screens = { ...(currentIntent.screens || {}) }
    for (const [id, value] of Object.entries(delta.screens)) {
      if (value === null) {
        delete newIntent.screens[id]
      } else {
        newIntent.screens[id] = value
      }
    }
  }

  if (delta.annotations) {
    newIntent.annotations = delta.annotations
  }

  if (delta.references) {
    newIntent.references = delta.references
  }

  if (delta.links) {
    newIntent.links = delta.links
  }

  if (delta.groups) {
    newIntent.groups = delta.groups
  }

  if (delta.rules) {
    newIntent.rules = delta.rules
  }

  if (delta.revisions) {
    newIntent.revisions = delta.revisions
  }

  if (delta.components) {
    newIntent.components = delta.components
  }

  if (delta.redactions) {
    newIntent.redactions = delta.redactions
  }

  if (delta.acks) {
    newIntent.acks = delta.acks
  }

  // Apply through the guard to validate and canonicalize
  const result = applyIntent(project, newIntent)

  if (result.ok) {
    return { ok: true, intent: result.intent }
  } else {
    return {
      ok: false,
      error: result.message || 'Intent validation failed'
    }
  }
}

/**
 * Create intent sync state manager for pad sessions
 * @returns {Object} state manager
 */
export function createIntentSyncState() {
  let lastSentIntent = null
  let lastReceivedIntent = null
  let pendingChanges = []

  return {
    /**
     * Mark intent as sent
     * @param {Object} intent
     */
    markSent(intent) {
      lastSentIntent = intent
    },

    /**
     * Mark intent as received
     * @param {Object} intent
     */
    markReceived(intent) {
      lastReceivedIntent = intent
    },

    /**
     * Get intent to send (if changed since last sent)
     * @param {Object} currentIntent
     * @returns {Object | null}
     */
    getDeltaToSend(currentIntent) {
      if (!lastSentIntent) {
        return currentIntent  // Send full intent first time
      }
      return intentDelta(lastSentIntent, currentIntent)
    },

    /**
     * Check if we have pending changes
     * @returns {boolean}
     */
    hasPending() {
      return pendingChanges.length > 0
    },

    /**
     * Add a pending change
     * @param {Object} change
     */
    addPending(change) {
      pendingChanges.push(change)
    },

    /**
     * Clear pending changes
     */
    clearPending() {
      pendingChanges = []
    },

    /**
     * Get last sent intent
     */
    getLastSent() {
      return lastSentIntent
    },

    /**
     * Get last received intent
     */
    getLastReceived() {
      return lastReceivedIntent
    },

    /**
     * Reset state
     */
    reset() {
      lastSentIntent = null
      lastReceivedIntent = null
      pendingChanges = []
    }
  }
}

/**
 * Pad modes for M11
 */
export const PadModes = {
  DRAWING_COMPANION: 'drawing-companion',  // Minimal UI, Quick Draw
  MIRRORED: 'mirrored',                     // Shared camera
  INDEPENDENT: 'independent'                // Own camera
}

/**
 * Check if a pad mode is valid
 * @param {string} mode
 * @returns {boolean}
 */
export function isValidPadMode(mode) {
  return Object.values(PadModes).includes(mode)
}
