// M12: rule conflicts surfaced as suggestions. The detection is intent.ts ruleConflicts, unchanged.
import { ruleConflicts } from '../intent.ts'

export const conflictList = (project) => ruleConflicts(project)
