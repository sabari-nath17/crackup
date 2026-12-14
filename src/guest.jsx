// M12: review mode, a read-only presentation of the canvas for clients. A reviewer steps through the
// screens, reads the annotations and can comment on them and approve them or ask for changes, and
// can do nothing else: this component never renders an editing control, and its only write is
// addReview() (reviews.ts), which is checked to touch nothing but the append-only review list.
// Remote sharing needs a hosted backend and is out of scope: `?review` opens a project locally.
import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Scene } from './art'
import { MaskExport } from './redactions'
import { inScreen, screenRole, isOpaqueIntent, normalizeIntent, isCanonical, fromNormalized } from './intent.ts'
import { label, noteColor, noteNumber } from './annotations'
import { addReview, decisionOf, reviewHistory, threadOf } from './reviews.ts'

const nameKey = 'crackup.reviewer'
const readName = () => {
  try {
    return sessionStorage.getItem(nameKey) || ''
  } catch {
    return ''
  }
}
const stamp = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '')
const decisionText = { pending: 'Not reviewed', approved: 'Approved', changes: 'Changes requested' }
const statusText = { approved: 'approved', request_changes: 'requested changes' }

/** The reviewable screens in reading order, with the intent they are read against. */
function useReviewable(project) {
  return useMemo(() => {
    const opaque = isOpaqueIntent(project.intent, project.items)
    let intent = null
    if (!opaque)
      try {
        intent = isCanonical(project.intent) ? project.intent : normalizeIntent(project.intent, project.items)
      } catch {
        intent = null
      }
    if (!intent) return { intent: null, screens: [] }
    const roles = screenRole(project, intent)
    const screens = project.items
      .filter((o) => o.type === 'frame' && roles.screen(String(o.id)))
      .sort((a, b) => a.y - b.y || a.x - b.x || (String(a.id) < String(b.id) ? -1 : 1))
    return { intent, screens }
  }, [project.items, project.intent])
}

/** `onSave(intent)` stores the new intent; `owner` shows the approval history and an exit. */
export function ReviewMode({ project, onSave, owner = false, onExit }) {
  const { intent, screens } = useReviewable(project)
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState(null)
  const [name, setName] = useState(readName)
  const [history, setHistory] = useState(false)
  const [problem, setProblem] = useState('')
  const root = useRef()
  const screen = screens[Math.min(at, screens.length - 1)]
  useEffect(() => {
    root.current?.focus()
  }, [])
  const notes = useMemo(
    () => (intent && screen ? intent.annotations.filter((a) => a.screen === String(screen.id) && !a.orphaned) : []),
    [intent, screen],
  )
  const go = (n) => {
    setAt((a) => Math.max(0, Math.min(screens.length - 1, a + n)))
    setPicked(null)
  }
  useEffect(() => {
    const key = (e) => {
      if (e.target.matches?.('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      // Backspace never navigates away from the review (WebKit goes back on it).
      if (e.key === 'Backspace') e.preventDefault()
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [screens.length])
  useEffect(() => {
    try {
      sessionStorage.setItem(nameKey, name)
    } catch {
      // The name is only remembered for this tab.
    }
  }, [name])
  function post(annotation, status, comment) {
    const done = addReview(project, { annotation, guest: name, status, comment })
    if (!done.ok) {
      setProblem(done.message)
      return false
    }
    setProblem('')
    onSave(done.intent)
    return true
  }
  if (!intent || !screens.length)
    return (
      <div className="review-mode" role="dialog" aria-label="Review" ref={root} tabIndex={-1}>
        <p className="review-empty">{!intent ? 'This project cannot be reviewed here: its design intent is read-only.' : 'There are no screens to review yet.'}</p>
        {owner && <Button className="row" onClick={onExit}>Back to the editor</Button>}
      </div>
    )
  const rows = reviewHistory(intent)
  return (
    <div className="review-mode" role="dialog" aria-label="Review" aria-modal="true" ref={root} tabIndex={-1} data-review-mode={owner ? 'owner' : 'guest'}>
      <header className="review-head">
        <b className="review-title">{project.name || 'Review'}</b>
        <nav className="review-nav" aria-label="Screens">
          <Button className="row" onClick={() => go(-1)} disabled={at <= 0} aria-label="Previous screen">
            ‹
          </Button>
          <span role="status" data-testid="review-position">
            {screen ? (intent.screens[String(screen.id)]?.name || screen.name || 'Screen') : ''} · {Math.min(at, screens.length - 1) + 1} of {screens.length}
          </span>
          <Button className="row" onClick={() => go(1)} disabled={at >= screens.length - 1} aria-label="Next screen">
            ›
          </Button>
        </nav>
        <label className="review-name">
          Your name
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Name shown with your comments" autoComplete="name" />
        </label>
        {owner && (
          <>
            <Button className="row" onClick={() => setHistory((h) => !h)} aria-pressed={history}>
              Approval history
            </Button>
            <Button className="row" onClick={onExit}>
              Exit review
            </Button>
          </>
        )}
      </header>
      {history && owner ? (
        <section className="review-history" aria-label="Approval history">
          {rows.length === 0 ? (
            <p className="review-empty">No comments or decisions yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Who</th>
                  <th scope="col">Annotation</th>
                  <th scope="col">Decision</th>
                  <th scope="col">Comment</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-review-row={r.id}>
                    <td>{stamp(r.created)}</td>
                    <td>{r.guest}</td>
                    <td>
                      {r.code || 'Removed'}
                      {r.gone && r.code ? ' (removed)' : ''}
                    </td>
                    <td>{r.status ? statusText[r.status] : 'comment'}</td>
                    <td>{r.comment || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : (
        <div className="review-body">
          <Stage project={project} screen={screen} notes={notes} intent={intent} picked={picked} pick={setPicked} />
          <aside className="review-notes" aria-label="Annotations">
            {notes.length === 0 && <p className="review-empty">No annotations on this screen.</p>}
            {notes.map((a) => (
              <NoteCard
                key={a.id}
                a={a}
                intent={intent}
                open={picked === a.id}
                toggle={() => setPicked(picked === a.id ? null : a.id)}
                canPost={!!name.trim()}
                post={post}
                problem={picked === a.id ? problem : ''}
              />
            ))}
          </aside>
        </div>
      )}
    </div>
  )
}

const Stage = memo(function Stage({ project, screen, notes, intent, picked, pick }) {
  const items = useMemo(() => project.items.filter((o) => o === screen || inScreen(o, screen)), [project.items, screen])
  const box = (a) => fromNormalized(a.region, screen)
  return (
    <div className="review-stage">
      <svg viewBox={`${screen.x} ${screen.y} ${screen.w} ${screen.h}`} role="img" aria-label={'Screen ' + (screen.name || '')} preserveAspectRatio="xMidYMid meet">
        <Scene items={items} scope="review" />
        {/* A guest is outside the team: masks are baked as they are in exports. */}
        <MaskExport items={items} intent={intent} />
        {notes.map((a) => {
          const r = box(a),
            c = noteColor(a.action),
            d = decisionOf(intent, a.id)
          const s = Math.max(14, Math.min(screen.w, screen.h) / 22)
          return (
            <g key={a.id} data-review-note={a.id} data-decision={d} onClick={() => pick(a.id)} style={{ cursor: 'pointer' }}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={c} fillOpacity={picked === a.id ? 0.18 : 0.08} stroke={c} strokeWidth={picked === a.id ? 2.5 : 1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
              <circle cx={r.x} cy={r.y} r={s / 2} fill={d === 'approved' ? '#15803d' : d === 'changes' ? '#b91c1c' : c} />
              <text x={r.x} y={r.y} textAnchor="middle" dominantBaseline="central" fontSize={s * 0.6} fill="#fff" fontWeight="700" pointerEvents="none">
                {noteNumber(a.code)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
})

function NoteCard({ a, intent, open, toggle, canPost, post, problem }) {
  const [text, setText] = useState('')
  const thread = threadOf(intent, a.id)
  const d = decisionOf(intent, a.id)
  const send = (status) => {
    if (post(a.id, status, text)) setText('')
  }
  return (
    <article className={'review-card ' + d + (open ? ' open' : '')} data-annotation={a.code} data-decision={d}>
      <button type="button" className="review-card-head" onClick={toggle} aria-expanded={open}>
        <span className="review-badge" style={{ background: noteColor(a.action) }}>{noteNumber(a.code)}</span>
        <span className="review-action">{label(a.action)}</span>
        <span className="review-decision">{decisionText[d]}</span>
      </button>
      <p className="review-text">{a.text || 'No description.'}</p>
      {thread.length > 0 && (
        <ol className="review-thread" aria-label={'Comments on ' + a.code}>
          {thread.map((r) => (
            <li key={r.id}>
              <b>{r.guest}</b> <small>{stamp(r.created)}</small>
              {r.status && <em className={'review-chip ' + r.status}>{statusText[r.status]}</em>}
              {r.comment && <p>{r.comment}</p>}
            </li>
          ))}
        </ol>
      )}
      {open && (
        <div className="review-compose">
          <textarea aria-label={'Comment on ' + a.code} value={text} maxLength={4000} rows={3} onChange={(e) => setText(e.target.value)} placeholder="Add a comment" />
          {!canPost && <p className="review-hint">Enter your name above to comment or decide.</p>}
          {problem && (
            <p className="review-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="review-buttons">
            <Button className="row" disabled={!canPost || !text.trim()} onClick={() => send(undefined)}>
              Comment
            </Button>
            <Button className="row approve" disabled={!canPost} onClick={() => send('approved')}>
              Approve
            </Button>
            <Button className="row changes" disabled={!canPost} onClick={() => send('request_changes')}>
              Request changes
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}
