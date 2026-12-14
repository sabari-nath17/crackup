// "Import agent report" (Milestone 8). Reads a `<project>.reports.json` staged by
// the MCP server, shows what it would change, and applies it through the
// guarded intent change (one undo step). Review artifacts become M7 revisions
// of the screens they name, in the same step.
import React, { useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Upload } from 'lucide-react'
import { applyReports, parseReportsFile } from './agentReports.ts'
import { addArtifactRevisions } from './review.ts'

export function AgentReportPanel({ E: e }) {
  const [file, setFile] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const memory = e.intent?.agentReports || {}
  const codes = new Set((e.intent?.annotations || []).map((a) => a.code))

  async function pick(ev) {
    const input = ev.target
    const f = input.files?.[0]
    input.value = ''
    setFile(null)
    setError('')
    if (!f) return
    if (f.size > 40_000_000) return setError('This agent report is too large.')
    const parsed = parseReportsFile(await f.text())
    if (!parsed.ok) return setError(parsed.message)
    setName(f.name)
    setFile(parsed.file)
  }
  function apply() {
    let applied = null,
      revs = null
    const ok = e.change((i) => {
      const now = Date.now()
      applied = applyReports(i, file, now)
      revs = addArtifactRevisions(applied.intent, file.artifacts, now)
      return revs.intent
    })
    if (!ok || !applied) return
    const n = applied.inReview.length,
      r = revs.added.length
    e.notify(
      (n ? n + ' annotation' + (n > 1 ? 's' : '') + ' moved to review. ' : 'No annotation needed to move. ') +
        (r ? 'Added ' + revs.added.join(', ') + ' for review. ' : '') +
        (applied.unknown.length ? applied.unknown.length + ' code' + (applied.unknown.length > 1 ? 's were' : ' was') + ' not found. ' : '') +
        'Undo restores them.',
    )
    setFile(null)
  }
  const preview = file && Object.entries(file.reports).filter(([c]) => codes.has(c))
  const unknown = file ? Object.keys(file.reports).filter((c) => !codes.has(c)) : []
  return (
    <section className="compile-panel" aria-label="Agent report">
      <p className="compile-note">
        An agent connected through the MCP server stages its status in <code>&lt;project&gt;.reports.json</code>. Import it
        to move finished annotations to review. Nothing changes until you apply it.
      </p>
      <label className="row agent-pick">
        <Upload size={16} aria-hidden="true" /> Choose report file
        <input type="file" accept=".json,application/json" data-testid="agent-report-file" onChange={pick} hidden />
      </label>
      {error && (
        <p className="compile-status" role="alert">
          {error}
        </p>
      )}
      {file && (
        <>
          <p className="compile-status ready" role="status">
            {name}: {preview.length} annotation{preview.length === 1 ? '' : 's'}
            {unknown.length ? ', ' + unknown.length + ' unknown' : ''}, {file.artifacts.length} review artifact
            {file.artifacts.length === 1 ? '' : 's'}.
          </p>
          <ul className="compile-issues" aria-label="Report">
            {preview.map(([code, r]) => (
              <li key={code} data-report={code}>
                <span className="row issue">
                  <span>
                    <code>{code}</code> {r.status}
                    {r.note ? ': ' + r.note : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {file.artifacts.length > 0 && (
            <p className="compile-note">
              Review artifacts ({file.artifacts.map((a) => a.screen).join(', ')}) become revisions in Implementation Review.
            </p>
          )}
          <Button className="row" onClick={apply} disabled={!e.intent || (!preview.length && !file.artifacts.length)}>
            Apply to {preview.length} annotation{preview.length === 1 ? '' : 's'}
            {file.artifacts.length ? ' and ' + file.artifacts.length + ' artifact' + (file.artifacts.length === 1 ? '' : 's') : ''}
          </Button>
        </>
      )}
      {Object.keys(memory).length > 0 && (
        <>
          <p className="compile-note">Last imported agent status</p>
          <ul className="compile-issues" aria-label="Imported agent status">
            {Object.entries(memory).slice(0, 200).map(([code, r]) => (
              <li key={code} data-imported={code}>
                <span className="row issue">
                  <span>
                    <code>{code}</code> {r.status}
                    {r.note ? ': ' + r.note : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
