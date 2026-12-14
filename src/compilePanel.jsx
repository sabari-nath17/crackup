// The Compile panel (Milestone 5): mode, live errors and warnings that jump to
// their object, acknowledgements, and a preview of the three generated files
// with Copy. Packaging, the ZIP and redaction are Milestone 6 (Handover).
import React, { useEffect, useMemo, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Copy, CircleAlert, TriangleAlert, CircleCheck } from 'lucide-react'
import { modes, modeNames, reservedModes } from './compiler.ts'
import { compileAsync } from './compileClient.js'
import { Pick } from './panels'
import { HandoverControls } from './handoverPanel'

const fileNames = ['intent.json', 'instructions.md', 'acceptance-criteria.md']
// The panel reopens with the mode and screen last chosen, for the session.
const last = { mode: '', screen: '' }
const modeLabels = Object.fromEntries(modes.map((m) => [m, modeNames[m] + (reservedModes[m] ? ' (later)' : '')]))

export function CompilePanel({ E: e }) {
  const [mode, setModeState] = useState(() => (last.mode ||= e.note ? 'quick' : 'screen'))
  const setMode = (m) => {
    last.mode = m
    setModeState(m)
  }
  const screens = useMemo(
    () =>
      (e.screenFrames || [])
        .map((f) => ({ id: String(f.id), code: e.intent?.screens[String(f.id)]?.code || '', name: f.name || '' }))
        .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)),
    [e.screenFrames, e.intent],
  )
  const selectedFrame = e.first?.type === 'frame' ? String(e.first.id) : ''
  const [screen, setScreenState] = useState(() => selectedFrame || (screens.some((s) => s.id === last.screen) ? last.screen : '') || screens[0]?.id || '')
  const setScreen = (id) => {
    last.screen = id
    setScreenState(id)
  }
  useEffect(() => {
    if (!screens.some((s) => s.id === screen)) setScreen(selectedFrame || screens[0]?.id || '')
  }, [screens])
  const [acknowledged, setAcknowledged] = useState(() => new Set())
  const [file, setFile] = useState('instructions.md')
  const [result, setResult] = useState(null)
  const [failed, setFailed] = useState('')
  const options = useMemo(
    () => ({
      mode,
      ...(mode === 'quick' ? { selection: e.note ? [e.note] : [] } : {}),
      ...(mode === 'screen' || mode === 'responsive' ? { screens: screen ? [screen] : [] } : {}),
      acknowledged: [...acknowledged],
    }),
    [mode, screen, e.note, acknowledged],
  )
  // Recompile whenever the project or the options change; the latest request wins.
  useEffect(() => {
    let live = true
    compileAsync(e.project, options).then(
      (r) => live && (setResult(r), setFailed('')),
      (error) => live && setFailed(error.message || 'The compiler failed.'),
    )
    return () => {
      live = false
    }
  }, [e.project, options])
  const jump = (target) => {
    if (!target) return
    const intent = e.intent
    if (target.kind === 'annotation') {
      const a = intent?.annotations.find((x) => x.id === target.id)
      if (a) e.jumpNote(a)
    } else if (target.kind === 'screen') {
      const f = e.frames.find((x) => String(x.id) === target.id)
      if (f) {
        e.select([f.id])
        if (!e.locked) e.jump(f)
      }
    } else if (target.kind === 'reference') {
      const r = intent?.references.find((x) => x.id === target.id)
      const o = r && e.items.find((x) => String(x.id) === r.item)
      if (o) {
        e.select([o.id])
        if (!e.locked) e.jump(o)
        e.setPanel('style')
      }
    } else if (target.kind === 'rule') e.openRule(target.id)
  }
  const copy = async (name) => {
    try {
      await navigator.clipboard.writeText(result.files[name])
      e.notify('Copied ' + name + '.')
    } catch {
      e.notify('Copy is not available here. Select the preview text instead.')
    }
  }
  const issues = result ? [...result.errors, ...result.warnings] : []
  const open = result ? result.warnings.filter((w) => !w.acknowledged).length : 0
  return (
    <section className="compile-panel" aria-label="Compile">
      <Pick label="Mode" values={modes} labels={modeLabels} value={mode} change={setMode} />
      {(mode === 'screen' || mode === 'responsive') && (
        <Pick
          label="Screen"
          values={screens.map((s) => s.id)}
          labels={Object.fromEntries(screens.map((s) => [s.id, [s.code, s.name].filter(Boolean).join(' ')]))}
          value={screen}
          change={setScreen}
        />
      )}
      {mode === 'quick' && (
        <p className="compile-note">{e.selectedNote ? 'Compiling ' + e.selectedNote.code + '.' : 'Select an annotation to compile it.'}</p>
      )}
      <p className={'compile-status' + (result?.ready ? ' ready' : '')} role="status" aria-live="polite">
        {failed
          ? failed
          : !result
            ? 'Compiling…'
            : result.ready
              ? 'Ready to hand over.'
              : [
                  result.errors.length && result.errors.length + ' error' + (result.errors.length > 1 ? 's' : ''),
                  open && open + ' warning' + (open > 1 ? 's' : '') + ' to acknowledge',
                ]
                  .filter(Boolean)
                  .join(', ') + '.'}
      </p>
      {issues.length > 0 && (
        <ul className="compile-issues" aria-label="Issues">
          {issues.map((i) => (
            <li key={i.key} className={i.severity} data-issue={i.code}>
              <Button className="row issue" onClick={() => jump(i.target)} disabled={!i.target}>
                {i.severity === 'error' ? (
                  <CircleAlert size={16} aria-hidden="true" />
                ) : i.acknowledged ? (
                  <CircleCheck size={16} aria-hidden="true" />
                ) : (
                  <TriangleAlert size={16} aria-hidden="true" />
                )}
                <span>
                  <code>{i.code}</code> {i.message}
                </span>
              </Button>
              {i.severity === 'warning' && (
                <label className="ack">
                  <input
                    type="checkbox"
                    checked={!!i.acknowledged}
                    onChange={(ev) =>
                      setAcknowledged((prev) => {
                        const next = new Set(prev)
                        if (ev.target.checked) next.add(i.key)
                        else next.delete(i.key)
                        return next
                      })
                    }
                  />
                  Acknowledge
                </label>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="compile-files" role="tablist" aria-label="Files">
        {fileNames.map((n) => (
          <Button key={n} role="tab" aria-selected={file === n} className={'row' + (file === n ? ' on' : '')} onClick={() => setFile(n)}>
            {n}
          </Button>
        ))}
      </div>
      <div className="compile-preview" role="tabpanel" aria-label={file}>
        <Button className="row copy" onClick={() => copy(file)} disabled={!result}>
          <Copy size={16} aria-hidden="true" /> Copy {file}
        </Button>
        <pre tabIndex={0}>{result ? result.files[file] : ''}</pre>
      </div>

      {/* Handover controls (M6) */}
      {result && <HandoverControls E={e} result={result} />}
    </section>
  )
}
