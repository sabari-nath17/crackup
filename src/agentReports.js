// M8: Agent report import utilities
// Reads .reports.json staging files from MCP server and applies statuses via applyIntent

import { applyIntent } from './intent'

/**
 * Parse and validate a reports.json file
 * @param {string} content - JSON content from .reports.json file
 * @returns {Object} Parsed report with timestamp and status map
 */
export function parseAgentReport(content) {
  try {
    const data = JSON.parse(content)

    if (!data.report || typeof data.report !== 'object') {
      throw new Error('Invalid report format: missing report object')
    }

    // Validate report structure
    for (const [code, status] of Object.entries(data.report)) {
      if (!code.match(/^ANN-\d{3,6}$/)) {
        throw new Error(`Invalid annotation code: ${code}`)
      }

      if (!status.status || !['completed', 'blocked', 'skipped'].includes(status.status)) {
        throw new Error(`Invalid status for ${code}: ${status.status}`)
      }
    }

    return {
      timestamp: data.timestamp || new Date().toISOString(),
      report: data.report,
    }
  } catch (error) {
    throw new Error(`Failed to parse agent report: ${error.message}`)
  }
}

/**
 * Apply agent report statuses to project annotations
 * @param {Object} project - Current project state
 * @param {Object} report - Parsed agent report
 * @returns {Object} Result with ok status and updated intent or error message
 */
export function applyAgentReport(project, report) {
  const intent = project.intent

  if (!intent || !intent.annotations) {
    return { ok: false, reason: 'error', message: 'Project has no intent or annotations' }
  }

  // Build a map of annotation codes to IDs
  const codeToId = new Map()
  for (const ann of intent.annotations) {
    if (ann.code) {
      codeToId.set(ann.code, ann.id)
    }
  }

  // Build updated annotations array
  const updatedAnnotations = intent.annotations.map((ann) => {
    const reportEntry = report.report[ann.code]
    if (!reportEntry) {
      return ann // No report for this annotation
    }

    // Apply status based on agent report
    let newStatus = ann.status
    let newText = ann.text

    if (reportEntry.status === 'completed') {
      // Mark as in_review with agent's note
      newStatus = 'in_review'
      if (reportEntry.note) {
        newText = `${ann.text}\n\n[Agent: ${reportEntry.note}]`
      }
    } else if (reportEntry.status === 'blocked') {
      // Keep open but append block reason
      newStatus = 'open'
      if (reportEntry.note) {
        newText = `${ann.text}\n\n[Agent blocked: ${reportEntry.note}]`
      }
    } else if (reportEntry.status === 'skipped') {
      // Keep open but append skip reason
      newStatus = 'open'
      if (reportEntry.note) {
        newText = `${ann.text}\n\n[Agent skipped: ${reportEntry.note}]`
      }
    }

    return {
      ...ann,
      status: newStatus,
      text: newText,
      updated: Date.now(),
    }
  })

  // Build updated intent
  const nextIntent = {
    ...intent,
    annotations: updatedAnnotations,
  }

  // Apply through applyIntent to validate and canonicalize
  const result = applyIntent(project, nextIntent)

  if (!result.ok) {
    return result
  }

  return {
    ok: true,
    intent: result.intent,
    applied: Object.keys(report.report).length,
    timestamp: report.timestamp,
  }
}

/**
 * Read and apply an agent report file
 * @param {File} file - File object from input[type=file]
 * @param {Object} project - Current project state
 * @returns {Promise<Object>} Result from applyAgentReport
 */
export async function importAgentReportFile(file, project) {
  const content = await file.text()
  const report = parseAgentReport(content)
  return applyAgentReport(project, report)
}

/**
 * M7 integration hook: Handle review artifacts
 * When M7's schema exists (revisions array), this would create revision nodes
 * For now, review artifacts stay in .staging/ for the integrator
 *
 * @param {Object} project - Current project state
 * @param {string} stagingDir - Path to .staging directory with artifacts
 * @returns {Object} Result indicating whether revisions were created
 */
export function importReviewArtifacts(project, stagingDir) {
  // M7 check: does intent have revisions array?
  const hasM7Schema = project.intent && Array.isArray(project.intent.revisions)

  if (!hasM7Schema) {
    return {
      ok: true,
      message: 'Review artifacts staged for M7 integration (revisions schema not yet available)',
      artifacts: [], // Would list staged files
    }
  }

  // M7: Would read staging directory, create revision nodes with supersedes edges
  // For now, return placeholder
  return {
    ok: true,
    message: 'M7 revision import not yet implemented',
    artifacts: [],
  }
}
