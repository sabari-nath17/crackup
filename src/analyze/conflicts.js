// M12: Rule conflict detection (reuses existing ruleConflicts from intent.ts)

import { ruleConflicts } from '../intent.ts'

/** Analyze rule conflicts in the project.
 * @param {Object} project - Project with items and intent
 * @returns {Array} Conflict issues with details
 */
export function analyzeRuleConflicts(project) {
  if (!project.intent) return []

  const conflicts = ruleConflicts(project)

  return conflicts.map(conflict => ({
    type: 'rule_conflict',
    kind: conflict.kind,
    category: conflict.category,
    key: conflict.key,
    at: conflict.at,
    rules: conflict.rules,
    values: conflict.values,
    message: formatConflictMessage(conflict),
  }))
}

function formatConflictMessage(conflict) {
  const { kind, category, key, values } = conflict
  const count = values.length

  if (kind === 'scope') {
    return `${count} conflicting ${category} values for '${key}' at same level`
  } else if (kind === 'groups') {
    return `Screen in ${count} groups with different ${category} values for '${key}'`
  }

  return `Conflict in ${category}.${key}`
}
