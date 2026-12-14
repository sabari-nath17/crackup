// Handover panel (Milestone 6): extends Compile with packaging, redaction preview,
// file inclusion controls, and ZIP download. Gates on result.ready.
import React, { useState, useMemo } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Download, FileText, AlertCircle, CheckCircle2, Eye } from 'lucide-react'
import { buildPackage, buildPackagePlan, downloadZIP } from './handover.ts'
import { canonicalIntent } from './intent.ts'

export function HandoverControls({ E: e, result }) {
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState('')
  const [includeOriginal, setIncludeOriginal] = useState(true)
  const [includeAnnotated, setIncludeAnnotated] = useState(true)
  const [includeReferences, setIncludeReferences] = useState(true)
  const [includeTokens, setIncludeTokens] = useState(true)
  const [confirmUnredacted, setConfirmUnredacted] = useState(false)
  const [showRedactionPreview, setShowRedactionPreview] = useState(false)

  const options = useMemo(
    () => ({
      includeOriginal,
      includeAnnotated,
      includeReferences,
      includeTokens,
      confirmUnredacted,
    }),
    [includeOriginal, includeAnnotated, includeReferences, includeTokens, confirmUnredacted]
  )

  const plan = useMemo(() => {
    try {
      return buildPackagePlan(e.project, result, options)
    } catch (err) {
      return null
    }
  }, [e.project, result, options])

  const handleDownloadZIP = async () => {
    setBuilding(true)
    setError('')
    try {
      const data = await buildPackage(e.project, result, options)
      const projectName = (e.project.name || 'handover').replace(/[^a-z0-9-]/gi, '_')
      const filename = `${projectName}-${result.mode}.zip`
      downloadZIP(filename, data)
      e.notify('Downloaded ' + filename)
    } catch (err) {
      setError(err.message || 'Failed to build package.')
    } finally {
      setBuilding(false)
    }
  }

  const handleCopyMarkdown = async () => {
    try {
      const markdown = result.files['instructions.md'] + '\n\n---\n\n' + result.files['acceptance-criteria.md']
      await navigator.clipboard.writeText(markdown)
      e.notify('Copied instructions and acceptance criteria.')
    } catch {
      e.notify('Copy is not available here.')
    }
  }

  const handleDownloadPDF = () => {
    e.notify('PDF export arrives in a future update.')
  }

  if (!result) return null

  const redactionStatus = plan?.redactionStatus
  const hasRedactions = redactionStatus && redactionStatus.screensWithRedactions.length > 0

  return (
    <section className="handover-controls" aria-label="Handover">
      <h3>Package Export</h3>

      {/* File inclusion options */}
      <fieldset className="handover-files">
        <legend>Include in package</legend>
        <label>
          <input type="checkbox" checked={includeOriginal} onChange={(e) => setIncludeOriginal(e.target.checked)} />
          Original screen images
        </label>
        <label>
          <input type="checkbox" checked={includeAnnotated} onChange={(e) => setIncludeAnnotated(e.target.checked)} />
          Annotated screen images
        </label>
        <label>
          <input type="checkbox" checked={includeReferences} onChange={(e) => setIncludeReferences(e.target.checked)} />
          Reference images
        </label>
        <label>
          <input type="checkbox" checked={includeTokens} onChange={(e) => setIncludeTokens(e.target.checked)} />
          Design tokens JSON
        </label>
      </fieldset>

      {/* Redaction status and preview */}
      {hasRedactions && (
        <div className="handover-redaction-status">
          <div className="status-row">
            <AlertCircle size={16} aria-hidden="true" />
            <span>
              {redactionStatus.screensWithRedactions.length} screen{redactionStatus.screensWithRedactions.length > 1 ? 's' : ''} with redactions
            </span>
            <Button className="link" onClick={() => setShowRedactionPreview(!showRedactionPreview)}>
              <Eye size={14} aria-hidden="true" />
              {showRedactionPreview ? 'Hide' : 'Preview'}
            </Button>
          </div>

          {showRedactionPreview && (
            <ul className="redaction-list">
              {redactionStatus.screensWithRedactions.map((s) => (
                <li key={s.screenId}>
                  {s.code}: {s.count} redaction{s.count > 1 ? 's' : ''}
                </li>
              ))}
            </ul>
          )}

          {includeOriginal && !confirmUnredacted && (
            <label className="confirm-unredacted">
              <input type="checkbox" checked={confirmUnredacted} onChange={(e) => setConfirmUnredacted(e.target.checked)} />
              <span>
                <strong>Confirm:</strong> Export clean originals (redactions will be baked into exports)
              </span>
            </label>
          )}
        </div>
      )}

      {/* File count */}
      {plan && (
        <p className="handover-file-count">
          {plan.files.filter((f) => f.included).length} files will be included in the package.
        </p>
      )}

      {/* Error display */}
      {error && (
        <p className="handover-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          {error}
        </p>
      )}

      {/* Export actions */}
      <div className="handover-actions">
        <Button
          className="primary"
          onClick={handleDownloadZIP}
          disabled={!result.ready || building || (redactionStatus?.needsConfirmation && !confirmUnredacted)}
        >
          <Download size={16} aria-hidden="true" />
          {building ? 'Building…' : 'Download ZIP'}
        </Button>

        <Button onClick={handleCopyMarkdown} disabled={!result.ready}>
          <FileText size={16} aria-hidden="true" />
          Copy Markdown
        </Button>

        <Button onClick={handleDownloadPDF} disabled={!result.ready}>
          <FileText size={16} aria-hidden="true" />
          PDF Brief
        </Button>
      </div>

      {!result.ready && (
        <p className="handover-note">
          <AlertCircle size={14} aria-hidden="true" />
          Resolve compilation errors and acknowledge warnings before exporting.
        </p>
      )}
    </section>
  )
}
