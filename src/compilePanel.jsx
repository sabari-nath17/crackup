// The Compile panel (Milestone 5): mode, live errors and warnings that jump to
// their object, acknowledgements, and a preview of the three generated files
// with Copy. Packaging, the ZIP and redaction are Milestone 6 (Handover).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Copy, CircleAlert, TriangleAlert, CircleCheck } from 'lucide-react'
import { modes, modeNames, reservedModes } from './compiler.ts'
import { compileAsync } from './compileClient.js'
import { setAcks } from './intent.ts'
import { Pick } from './panels'
import { HandoverControls } from './handoverPanel'
import { compileDefaults } from './compileDefaults.js'

const fileNames = ['intent.json', 'instructions.md', 'acceptance-criteria.md']
// The panel reopens with the mode and screen last chosen, for the session.
const last = compileDefaults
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
  const [file, setFile] = useState('instructions.md')
  // Acknowledgements live in the sketch (intent.acks), so they survive reloads and handover.
  const acks = e.intent?.acks || []
  const options = useMemo(
    () => ({
      mode,
      ...(mode === 'quick' ? { selection: e.note ? [e.note] : [] } : {}),
      ...(mode === 'screen' || mode === 'responsive' ? { screens: screen ? [screen] : [] } : {}),
    }),
    [mode, screen, e.note],
  )
  // Every compile is tagged with a request number. Only the result of the latest
  // request (this project revision and these options) is shown as current, so
  // a slow answer for an earlier mode or revision can never be copied as this one.
  const asked = useRef(0)
  const [want, setWant] = useState(0)
  const [answer, setAnswer] = useState(null)
  useEffect(() => {
    const id = ++asked.current
    setWant(id)
    compileAsync(e.project, options).then(
      (result) => id === asked.current && setAnswer({ id, result, failed: '' }),
      (error) => id === asked.current && setAnswer({ id, result: null, failed: error.message || 'The compiler failed.' }),
    )
  }, [e.project, options])
  const current = answer && answer.id === want ? answer : null
  const result = current?.result || null
  const failed = current?.failed || ''
  const shown = result || answer?.result || null
  const stale = !result
  const acknowledge = (key, on) => {
    const next = new Set(acks)
    if (on) next.add(key)
    else next.delete(key)
    e.change((i) => setAcks(i, [...next]))
  }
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
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.files[name] ?? result.files['instructions.md']) // M9: the file may not exist in this mode
      e.notify('Copied ' + name + '.')
    } catch {
      e.notify('Copy is not available here. Select the preview text instead.')
    }
  }
  const issues = shown ? [...shown.errors, ...shown.warnings] : []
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
      {(mode === 'component' || mode === 'motion') && (
        <p className="compile-note">
          {(e.intent?.components || []).length
            ? 'Compiling ' + e.intent.components.map((c) => c.code).join(', ') + '.'
            : 'Add a component from the Components panel to compile it.'}
        </p>
      )}
      {mode === 'quick' && (
        <p className="compile-note">{e.selectedNote ? 'Compiling ' + e.selectedNote.code + '.' : 'Select an annotation to compile it.'}</p>
      )}
      <p className={'compile-status' + (result?.ready ? ' ready' : '')} role="status" aria-live="polite">
        {failed
          ? failed
          : stale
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
        <ul className={'compile-issues' + (stale ? ' stale' : '')} aria-label="Issues" aria-busy={stale}>
          {issues.map((i) => (
            <li key={i.key} className={i.severity} data-issue={i.code}>
              <Button className="row issue" onClick={() => jump(i.target)} disabled={!i.target || stale}>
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
                    disabled={stale || !e.intent}
                    title={!e.intent ? 'This sketch is read-only here.' : undefined}
                    onChange={(ev) => acknowledge(i.key, ev.target.checked)}
                  />
                  Acknowledge
                </label>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="compile-files" role="tablist" aria-label="Files">
        {(shown ? Object.keys(shown.files) : fileNames).map((n) => (
          <Button key={n} role="tab" aria-selected={file === n} className={'row' + (file === n ? ' on' : '')} onClick={() => setFile(n)}>
            {n}
          </Button>
        ))}
      </div>
      <div className="compile-preview" role="tabpanel" aria-label={file}>
        <Button className="row copy" onClick={() => copy(file)} disabled={stale}>
          <Copy size={16} aria-hidden="true" /> Copy {file}
        </Button>
        {stale && shown && <p className="compile-note stale-note">Out of date: compiling the current sketch and mode…</p>}
        <pre tabIndex={0} className={stale ? 'stale' : undefined} aria-busy={stale}>
          {shown ? (shown.files[file] ?? shown.files['instructions.md']) : ''}
        </pre>
      </div>

      {/* Handover controls (M6) */}
      {result && <HandoverControls E={e} result={result} options={options} />}
    </section>
  )
}
