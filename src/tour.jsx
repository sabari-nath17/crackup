// The feature tour: one row per visual direction feature, each with a
// sentence and a "Show me" that does it live on the Visual direction demo.
// It is a small non-modal panel: it opens by itself on a first visit and later
// from the Tour button in the header. After a "Show me" it folds into a
// one-line bar with Next, so the feature it opened stays in view.
import React, { useEffect, useRef } from 'react'
import { Button } from '@ui-sdk/react/button'
import { X, ChevronRight, List, Download, ExternalLink } from 'lucide-react'
import { demoIds } from './demo.js'
import { compileDefaults } from './compileDefaults.js'
import { focusComponent } from './components/focus'
import './tour.css'

const repo = 'https://github.com/sabari-nath17/crackup/tree/main/'
const later = (fn, ms = 0) => setTimeout(fn, ms)
const note = (E, id) => E.intent?.annotations.find((a) => a.id === id)
const frame = (E, id) => E.frames.find((f) => String(f.id) === id)

/** Every step, in tour order. `run` acts on the latest editor; `info` rows only explain. */
export const steps = [
  {
    id: 'annotate',
    title: 'Annotate a screen',
    text: 'Mark a region, pick one of 12 actions and write one line. ANN codes travel into every export.',
    run: (E) => {
      const a = note(E, demoIds.upgrade)
      if (a) E.jumpNote(a)
    },
  },
  {
    id: 'protect',
    title: 'Protected regions',
    text: 'Preserve marks what must not change, scoped to visual, layout, logic or accessibility.',
    run: (E) => {
      const a = note(E, demoIds.sidebar)
      if (a) E.jumpNote(a)
    },
  },
  {
    id: 'references',
    title: 'References and traits',
    text: 'Link a reference and choose which traits to adopt. Crackup writes the sentence and flags conflicts.',
    run: (E) => {
      const ref = E.items.find((o) => o.id === demoIds.moodboard)
      const f = frame(E, demoIds.desktop)
      if (!ref) return
      E.selectTool('select')
      E.select([ref.id])
      if (f) E.fitTo([f, ref])
      E.setPanel('style')
      later(() => E.latest()?.highlight('ref', E.latest()?.refByItem?.get?.(ref.id)?.id), 60)
    },
  },
  {
    id: 'memory',
    title: 'Design memory and tokens',
    text: 'Colour, type, spacing and radius rules with precedence, a negative preference and W3C token export.',
    run: (E) => E.setPanel('memory'),
  },
  {
    id: 'focus',
    title: 'Focus Mode',
    text: 'Isolate one screen with only its annotations, references and rules. Press Esc to leave.',
    run: (E) => {
      const f = frame(E, demoIds.desktop)
      if (!f) return
      E.select([f.id])
      later(() => E.latest()?.focusOn(), 30)
    },
  },
  {
    id: 'compile',
    title: 'Compile',
    text: 'Turns intent into intent.json, instructions.md and acceptance criteria, with warnings to acknowledge.',
    run: (E) => {
      compileDefaults.mode = 'project'
      E.setPanel('compile')
    },
  },
  {
    id: 'handover',
    title: 'Handover ZIP',
    text: 'Packages the compiled files, clean and annotated PNGs, tokens and the agent skill in one ZIP.',
    run: (E) => {
      compileDefaults.mode = 'project'
      E.setPanel('compile')
      // Scroll only the panel, so the redaction check and Download ZIP are in view.
      const show = (tries) => {
        const el = document.querySelector('.panel .handover-actions')
        const body = el?.closest('.body')
        if (!el || !body) return tries && later(() => show(tries - 1), 100)
        const below = el.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom
        body.scrollTo({ top: body.scrollTop + below + 16, behavior: 'smooth' })
      }
      later(() => show(30), 50)
    },
  },
  {
    id: 'redaction',
    title: 'Redaction',
    text: 'Masks hide the fake customer data in every exported image. The canvas stays untouched.',
    run: (E) => {
      E.setPanel('masks')
      const m = E.intent?.redactions.find((r) => r.screen === demoIds.desktop)
      if (m) later(() => E.latest()?.jumpMask(m), 30)
    },
  },
  {
    id: 'review',
    title: 'Implementation review',
    text: 'Compare the built screen with the design, then approve, adjust or reopen each annotation.',
    run: (E) => {
      const f = frame(E, demoIds.desktop)
      if (f) E.showScreen(f.id)
      E.setPanel('review')
    },
  },
  {
    id: 'components',
    title: 'Components, states and motion',
    text: 'A live component in a sandboxed frame, with changed props, per-state instructions and motion.',
    run: (E) => {
      const f = frame(E, demoIds.desktop)
      if (f) E.jump(f)
      focusComponent(demoIds.component)
      E.setPanel('components')
    },
  },
  {
    id: 'suggestions',
    title: 'Suggestions',
    text: 'Deterministic analyzers propose palette, spacing, contrast and duplicate fixes. Nothing commits until you accept.',
    run: (E) => E.setPanel('suggestions'),
  },
  {
    id: 'present',
    title: 'Present for review',
    text: 'A read-only walkthrough where a guest comments, approves or requests changes. Exit review to come back.',
    run: (E) => E.present(),
  },
  {
    id: 'pad',
    title: 'Pair iPad',
    text: 'Scan a one-time QR code on an iPad to draw live into this sketch, with ink on the Mac before the pen lifts.',
    run: (E) => E.setPanel('pad'),
  },
  {
    id: 'agent',
    title: 'Agent skill and MCP',
    text: 'A coding agent reads the compiled intent and reports back by annotation code. Runs on your machine.',
    info: 'agent',
  },
  {
    id: 'extension',
    title: 'Browser extension',
    text: 'Capture any localhost page with its DOM context and send it here as a new screen or revision.',
    info: 'extension',
  },
]

function Info({ kind }) {
  if (kind === 'agent')
    return (
      <div className="tour-info">
        <p>
          Export this sketch (Export → Project) or download the Handover ZIP, then run the local MCP server on Node 26:
        </p>
        <pre>
          <code>
            {'git clone https://github.com/sabari-nath17/crackup\ncd crackup/mcp && npm install\nnode cli.mjs token demo.crackup\nnode cli.mjs demo.crackup'}
          </code>
        </pre>
        <p>
          Give your agent <code>CRACKUP_TOKEN</code> and the skill. It reads intent and writes only reports, which you import with
          Sketch menu → Import agent report.
        </p>
        <p className="tour-links">
          <a href={repo + 'agent-skill'} target="_blank" rel="noopener noreferrer">
            agent-skill/ <ExternalLink aria-hidden="true" />
          </a>
          <a href={repo + 'mcp'} target="_blank" rel="noopener noreferrer">
            mcp/ <ExternalLink aria-hidden="true" />
          </a>
        </p>
      </div>
    )
  return (
    <div className="tour-info">
      <p>
        In Chrome, unzip the download, open <code>chrome://extensions</code>, turn on Developer mode and choose Load unpacked. With
        this tab open, capture a localhost page from the toolbar button and review it before it is sent.
      </p>
      <p className="tour-links">
        <a href="/crackup-extension.zip" download>
          <Download aria-hidden="true" /> crackup-extension.zip
        </a>
        <a href={repo + 'extension'} target="_blank" rel="noopener noreferrer">
          extension/ <ExternalLink aria-hidden="true" />
        </a>
      </p>
    </div>
  )
}

/**
 * `state` is { expanded, at, info, pending } and lives in the app, so the tour
 * survives switching to the demo. `demo` is true when the open sketch is the demo.
 */
export function Tour({ E, state, setState, onClose, openDemo, demo }) {
  const root = useRef()
  const heading = useRef()
  const step = steps[state.at] || null
  const live = E.latest
  // A "Show me" chosen before the demo was open runs once the demo's editor is here.
  useEffect(() => {
    if (!state.pending || !demo) return
    const s = steps.find((x) => x.id === state.pending)
    setState((t) => ({ ...t, pending: null }))
    if (s) later(() => perform(s), 60)
  }, [state.pending, demo])
  useEffect(() => {
    if (state.expanded && !state.pending) heading.current?.focus({ preventScroll: true })
  }, [state.expanded])
  function reset(E) {
    if (E.presenting) E.stopPresenting()
    if (E.focus) E.setFocus(false)
    if (E.mode !== 'Design') E.setMode('Design')
    E.cancelDraft()
    E.cancelLink()
  }
  function perform(s) {
    const e = live() || E
    reset(e)
    later(() => {
      const now = live()
      if (now) s.run(now)
    }, 20)
  }
  function show(i) {
    const s = steps[i]
    if (s.info) {
      setState((t) => ({ ...t, at: i, expanded: true, info: t.info === s.id && t.expanded ? null : s.id }))
      return
    }
    setState((t) => ({ ...t, at: i, expanded: false, info: null, pending: demo ? null : s.id }))
    if (!demo) openDemo()
    else perform(s)
  }
  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault()
      ev.stopPropagation()
      onClose()
    }
  }
  if (E.presenting) return null
  if (!state.expanded && step) {
    const next = state.at + 1 < steps.length ? state.at + 1 : -1
    return (
      <div className="tour-bar float" role="region" aria-label="Feature tour" ref={root} onKeyDown={onKeyDown} onPointerDown={(e) => e.stopPropagation()}>
        <span className="tour-count">
          {state.at + 1}/{steps.length}
        </span>
        <b className="tour-now">{step.title}</b>
        <Button className="tour-icon" aria-label="All features" title="All features" onClick={() => setState((t) => ({ ...t, expanded: true }))}>
          <List aria-hidden="true" />
        </Button>
        {next >= 0 && (
          <Button className="tour-next" aria-label={'Next: ' + steps[next].title} onClick={() => show(next)}>
            Next <ChevronRight aria-hidden="true" />
          </Button>
        )}
        <Button className="tour-icon" aria-label="Close tour" title="Close tour (Esc)" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </div>
    )
  }
  return (
    <section className="tour float" role="dialog" aria-modal="false" aria-labelledby="tour-title" ref={root} onKeyDown={onKeyDown} onPointerDown={(e) => e.stopPropagation()}>
      <div className="tour-head">
        <b id="tour-title" tabIndex={-1} ref={heading}>
          Feature tour
        </b>
        <Button className="tour-icon" aria-label="Close tour" title="Close tour (Esc)" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <p className="tour-intro">
        {demo
          ? 'This demo sketch already holds every feature. Each Show me opens it live.'
          : 'Show me opens the Visual direction demo and does it live there.'}
      </p>
      <ol className="tour-list">
        {steps.map((s, i) => (
          <li key={s.id} className={i === state.at ? 'current' : ''} data-step={s.id}>
            <div className="tour-row">
              <div>
                <b>{s.title}</b>
                <p>{s.text}</p>
              </div>
              <Button
                className="tour-show"
                aria-label={'Show me: ' + s.title}
                aria-expanded={s.info ? state.info === s.id : undefined}
                onClick={() => show(i)}
              >
                {s.info && state.info === s.id ? 'Hide' : 'Show me'}
              </Button>
            </div>
            {s.info && state.info === s.id && <Info kind={s.info} />}
          </li>
        ))}
      </ol>
    </section>
  )
}
export default Tour
