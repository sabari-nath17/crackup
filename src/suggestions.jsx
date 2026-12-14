// M12: the Suggestions panel. Analyzer output is only ever a suggestion: nothing reaches the
// project's intent until a person presses Accept, and then it goes through E.change, which runs
// applyIntent and the survival invariant and lands as one undo step. Dismissals are remembered per
// project in localStorage (a display preference, not part of the project or its exports).
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { addRule, addGroup, ruleKeyPattern, ruleValueOk } from './intent.ts'
import { analyzeProject } from './analyze/client.js'

const storeKey = (id) => 'crackup.dismissed.' + id
export function readDismissed(id) {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(id)))
    return Array.isArray(v) ? v.filter((k) => typeof k === 'string').slice(0, 2000) : []
  } catch {
    return []
  }
}
function writeDismissed(id, keys) {
  try {
    localStorage.setItem(storeKey(id), JSON.stringify(keys.slice(-2000)))
  } catch {
    // Storage full or blocked: dismissals last for this session only.
  }
}
const labels = { palette: 'Colour', radius: 'Radius', spacing: 'Spacing', contrast: 'Contrast', duplicate: 'Duplicate', drift: 'Drift', conflict: 'Conflict' }

export function SuggestionsPanel({ E: e }) {
  const projectId = e.project.id
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState(() => readDismissed(projectId))
  const [edits, setEdits] = useState({})
  const [problems, setProblems] = useState({})
  const [accepted, setAccepted] = useState([])
  const latest = useRef(e)
  latest.current = e
  const run = useCallback(async () => {
    const E = latest.current
    if (!E.intent) return
    setBusy(true)
    setError('')
    try {
      // Each run reads the project as it is now.
      setResult(await analyzeProject({ items: E.items, intent: E.intent }, E.screenImage))
      setAccepted([])
    } catch (err) {
      setError(String(err?.message || err))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    run()
  }, [run])

  const dismiss = (key) => {
    const next = [...new Set([...dismissed, key])]
    setDismissed(next)
    writeDismissed(projectId, next)
  }
  const restore = () => {
    setDismissed([])
    writeDismissed(projectId, [])
  }
  function accept(s) {
    const d = s.draft
    if (!d) return
    const edit = edits[s.key] || {}
    let ok = null
    if (d.type === 'rule') {
      const fields = { ...d.fields, key: (edit.key ?? d.fields.key).trim(), value: (edit.value ?? d.fields.value).trim() }
      const problem = !ruleKeyPattern.test(fields.key)
        ? 'Use a dotted lowercase key such as brand.primary.'
        : !ruleValueOk(fields.category, fields.value)
          ? 'That value does not fit a ' + fields.category + ' rule.'
          : ''
      setProblems((p) => ({ ...p, [s.key]: problem }))
      if (problem) return
      ok = e.change((i) => addRule(i, fields))
    } else if (d.type === 'group') {
      ok = e.change((i) => addGroup(i, edit.key ?? d.name, d.screens))
    }
    if (ok) setAccepted((a) => [...a, s.key])
  }
  function act(s) {
    if (s.action?.type === 'show') e.showScreen?.(s.action.screen)
    else if (s.action?.type === 'open') e.setPanel(s.action.panel)
  }

  if (!e.intent) return <p className="suggest-note">This sketch’s design intent is read-only, so there is nothing to suggest.</p>
  const all = result?.suggestions || []
  const shown = all.filter((s) => !dismissed.includes(s.key) && !accepted.includes(s.key))
  const hidden = all.filter((s) => dismissed.includes(s.key)).length
  return (
    <section className="suggest-panel" aria-label="Suggestions" aria-busy={busy}>
      <p className="suggest-note">
        Suggestions come from your screenshots and rules. Nothing is added until you accept it, and every accept can be undone.
      </p>
      <div className="suggest-bar">
        <Button className="row" onClick={run} disabled={busy}>
          {busy ? 'Analyzing…' : 'Analyze again'}
        </Button>
        {result && !busy && (
          <span className="suggest-via" data-via={result.via}>
            {result.via === 'worker' ? 'Ran in a worker' : 'Ran here'}
          </span>
        )}
      </div>
      {error && <p className="suggest-note suggest-error" role="alert">Analysis failed: {error}</p>}
      {result && !busy && shown.length === 0 && !error && <p className="suggest-note" role="status">No open suggestions.</p>}
      <ul className="suggest-list">
        {shown.map((s) => {
          const edit = edits[s.key] || {}
          const set = (patch) => setEdits((o) => ({ ...o, [s.key]: { ...o[s.key], ...patch } }))
          return (
            <li key={s.key} className={'suggest-card ' + s.severity} data-suggestion={s.key} data-kind={s.kind}>
              <div className="suggest-head">
                {s.swatch && <i className="suggest-swatch" style={{ background: s.swatch }} aria-hidden="true" />}
                <span className="suggest-kind">{labels[s.kind] || s.kind}</span>
                {s.codes.map((c) => (
                  <code key={c}>{c}</code>
                ))}
              </div>
              <p className="suggest-title">{s.title}</p>
              <p className="suggest-detail">{s.detail}</p>
              {s.draft?.type === 'rule' && (
                <div className="suggest-edit">
                  <label>
                    Key
                    <input aria-label="Rule key" value={edit.key ?? s.draft.fields.key} onChange={(ev) => set({ key: ev.target.value })} />
                  </label>
                  <label>
                    Value
                    <input aria-label="Rule value" value={edit.value ?? s.draft.fields.value} onChange={(ev) => set({ value: ev.target.value })} />
                  </label>
                </div>
              )}
              {s.draft?.type === 'group' && (
                <div className="suggest-edit">
                  <label>
                    Group name
                    <input aria-label="Group name" value={edit.key ?? s.draft.name} onChange={(ev) => set({ key: ev.target.value })} />
                  </label>
                </div>
              )}
              {problems[s.key] && (
                <p className="suggest-error" role="alert">
                  {problems[s.key]}
                </p>
              )}
              <div className="suggest-actions">
                {s.draft && (
                  <Button className="row accept" onClick={() => accept(s)}>
                    {s.draft.type === 'group' ? 'Accept: group them' : 'Accept: add proposed rule'}
                  </Button>
                )}
                {s.action && (
                  <Button className="row" onClick={() => act(s)}>
                    {s.action.type === 'show' ? 'Show screen' : 'Open'}
                  </Button>
                )}
                <Button className="row" onClick={() => dismiss(s.key)}>
                  Dismiss
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      {result?.notes?.map((n) => (
        <p key={n} className="suggest-note suggest-skip">
          {n}
        </p>
      ))}
      {hidden > 0 && (
        <Button className="row" onClick={restore}>
          Show {hidden} dismissed
        </Button>
      )}
    </section>
  )
}
