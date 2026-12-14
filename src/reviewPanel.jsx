// M7: The Implementation Review panel. Add a screenshot of what was built as a
// revision of a screen, compare it with the design, and settle each annotation:
// approved, needs adjustment or reopened. Every change is an intent edit made
// through `e.change`, so it runs on the latest committed state, goes through the
// shared guard, and is one undo step.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { CheckCircle, CircleAlert, RotateCcw, Upload, ZoomIn, FileDown, ArrowUp, Copy, Trash2 } from 'lucide-react'
import {
  acceptKey,
  addRevision,
  approvalProgress,
  getProtectedRegions,
  getRevisionTimeline,
  getUnresolvedAnnotations,
  promoteAnnotation,
  promotedRule,
  protectKey,
  removeRevision,
  screenshotOf,
  setChecked,
  setRevision,
  verificationsOf,
  verify,
} from './review.ts'
import { compileAsync } from './compileClient.js'
import { revisionImageLimit } from './intent.ts'
import { OpacityOverlay, RegionZoom, SideBySide, SliderCompare, TimelineScrubber } from './compare.jsx'
import { Pick } from './panels'

const statusLabels = {
  open: 'Open',
  in_review: 'In review',
  approved: 'Approved',
  reopened: 'Reopened',
  needs_adjustment: 'Needs adjustment',
}
const views = [
  ['side', 'Side by side'],
  ['slider', 'Split'],
  ['opacity', 'Overlay'],
]
const fileNames = ['instructions.md', 'acceptance-criteria.md', 'intent.json']
const ratioOf = (f) => (f && f.w > 0 && f.h > 0 ? f.w / f.h : 1)
// Whole files are read as data URLs; the size cap keeps the intent within budget.
const maxBytes = Math.floor((revisionImageLimit * 3) / 4) - 64
const readFile = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('That file could not be read.'))
    r.readAsDataURL(file)
  })

export function ReviewPanel({ E: e }) {
  const intent = e.intent
  const screens = useMemo(
    () => (e.screenFrames || []).map((f) => ({ id: String(f.id), frame: f, code: intent?.screens[String(f.id)]?.code || '', name: f.name || '' })),
    [e.screenFrames, intent],
  )
  const selectedFrame = e.first?.type === 'frame' ? String(e.first.id) : ''
  const [screenId, setScreenId] = useState(() => selectedFrame || screens[0]?.id || '')
  useEffect(() => {
    if (!screens.some((s) => s.id === screenId)) setScreenId(selectedFrame || screens[0]?.id || '')
  }, [screens])
  const screen = screens.find((s) => s.id === screenId) || null
  const timeline = useMemo(() => (intent && screen ? getRevisionTimeline(intent, screen.id) : []), [intent, screen])
  const [revId, setRevId] = useState('')
  const index = Math.max(0, timeline.findIndex((r) => r.id === revId))
  const revision = timeline[index] || null
  // After an add the new revision is selected as soon as it is in the timeline.
  const [wanted, setWanted] = useState('')
  useEffect(() => {
    if (wanted && timeline.some((r) => r.id === wanted)) {
      setRevId(wanted)
      setWanted('')
    } else if (!timeline.some((r) => r.id === revId)) setRevId(timeline[timeline.length - 1]?.id || '')
  }, [timeline, wanted])
  const [view, setView] = useState('side')
  const [activeId, setActiveId] = useState('')
  const [zoomId, setZoomId] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef(null)

  const design = useMemo(() => (screen ? screenshotOf(e.project.items, screen.frame) : ''), [e.project.items, screen])
  const annotations = useMemo(() => (intent && screen ? intent.annotations.filter((a) => a.screen === screen.id && !a.orphaned) : []), [intent, screen])
  const reviewable = annotations.filter((a) => a.action !== 'Preserve')
  const protectedRegions = useMemo(() => (intent && screen ? getProtectedRegions(intent, screen.id) : []), [intent, screen])
  const progress = intent && screen ? approvalProgress(intent, screen.id) : { approved: 0, total: 0, partial: false }
  const zoom = annotations.find((a) => a.id === zoomId) || null
  const ready = !!intent && !!screen

  // Add: the file is read asynchronously, then committed against the latest state.
  async function add(file) {
    if (!ready || !file) return
    if (!/^image\//.test(file.type)) return e.notify('Add a screenshot image: PNG, JPEG or WebP.')
    if (file.size > maxBytes) return e.notify('That image is larger than 9 MB. Export a smaller screenshot.')
    const target = screen.id
    const id = 'rev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
    let image
    try {
      image = await readFile(file)
    } catch (error) {
      return e.notify(error.message)
    }
    try {
      const rev = e.change((i) => addRevision(i, { screen: target, image, id }))
      if (rev) {
        setWanted(rev.id)
        e.notify('Added ' + rev.code + '.')
      }
    } catch (error) {
      e.notify(error.message)
    }
  }
  const [note, setNote] = useState('')
  const settle = (a, result) => {
    if (!revision) return
    try {
      e.change((i) => verify(i, { annotation: a.id, revision: revision.id, result, note: note.trim() }))
      setNote('')
    } catch (error) {
      e.notify(error.message)
    }
  }
  const promote = (a, level) => {
    try {
      const rule = e.change((i) => promoteAnnotation(i, a.id, level))
      if (rule) e.notify(a.code + ' is now in design memory as ' + rule.code + '.')
    } catch (error) {
      e.notify(error.message)
    }
  }
  const tick = (key, on) => revision && e.change((i) => setChecked(i, revision.id, key, on))
  const checked = new Set(revision?.checked || [])

  // The acceptance checklist is the compiler's acceptance criteria for the whole project.
  const [criteria, setCriteria] = useState([])
  const asked = useRef(0)
  useEffect(() => {
    if (!revision) return
    const id = ++asked.current
    compileAsync(e.project, { mode: 'project' }).then(
      (r) => id === asked.current && setCriteria(r.intent.acceptanceCriteria || []),
      () => id === asked.current && setCriteria([]),
    )
  }, [e.project, !!revision])

  // Export unresolved only: the compiler's revision mode, live.
  const [exporting, setExporting] = useState(false)
  const [file, setFile] = useState('instructions.md')
  const [out, setOut] = useState(null)
  const wantOut = useRef(0)
  useEffect(() => {
    if (!exporting) return
    const id = ++wantOut.current
    compileAsync(e.project, { mode: 'revision' }).then(
      (r) => id === wantOut.current && setOut({ result: r, error: '' }),
      (error) => id === wantOut.current && setOut({ result: null, error: error.message || 'The compiler failed.' }),
    )
  }, [exporting, e.project])
  const unresolved = intent ? getUnresolvedAnnotations(intent) : []
  const copy = async (name) => {
    try {
      await navigator.clipboard.writeText(out.result.files[name])
      e.notify('Copied ' + name + '.')
    } catch {
      e.notify('Copy is not available here. Select the preview text instead.')
    }
  }

  if (!intent)
    return (
      <section className="review-panel" aria-label="Implementation review">
        <p className="review-note">This sketch is read-only here, so it cannot be reviewed.</p>
      </section>
    )
  if (!screens.length)
    return (
      <section className="review-panel" aria-label="Implementation review">
        <p className="review-note">Add a screen first, then add a screenshot of what was built to review it.</p>
      </section>
    )
  return (
    <section
      className={'review-panel' + (dragging ? ' dragging' : '')}
      aria-label="Implementation review"
      onDragOver={(ev) => {
        if (ev.dataTransfer?.types?.includes('Files')) {
          ev.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(ev) => {
        setDragging(false)
        const f = ev.dataTransfer?.files?.[0]
        if (f) {
          // The panel sits inside the stage, whose drop handler would also place the file as artwork.
          ev.preventDefault()
          ev.stopPropagation()
          add(f)
        }
      }}
    >
      <Pick
        label="Screen"
        values={screens.map((s) => s.id)}
        labels={Object.fromEntries(screens.map((s) => [s.id, [s.code, s.name].filter(Boolean).join(' ')]))}
        value={screenId}
        change={(id) => {
          setScreenId(id)
          setZoomId('')
          setActiveId('')
        }}
      />
      <div className="review-add">
        <Button className="row" onClick={() => input.current?.click()}>
          <Upload size={16} aria-hidden="true" /> Add revision
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp"
          aria-label="Revision image"
          hidden
          onChange={(ev) => {
            add(ev.target.files?.[0])
            ev.target.value = ''
          }}
        />
        <span className="review-note">Or drop a screenshot here. Annotations stay on the screen.</span>
      </div>

      {!timeline.length && <p className="review-note review-empty">No revisions of this screen yet.</p>}
      {revision && (
        <>
          <TimelineScrubber revisions={timeline} index={index} onSelect={(i) => setRevId(timeline[i].id)} label={'Revisions of ' + (screen.code || 'screen')} />
          <div className="review-rev" data-revision={revision.code}>
            <input
              key={revision.id}
              className="review-rev-note"
              aria-label={'Note for ' + revision.code}
              placeholder="Note for this revision"
              maxLength={200}
              defaultValue={revision.note || ''}
              onBlur={(ev) => ev.target.value !== (revision.note || '') && e.change((i) => setRevision(i, revision.id, { note: ev.target.value }))}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={'Remove ' + revision.code}
              title="Remove this revision and its review records"
              onClick={() => e.change((i) => removeRevision(i, revision.id))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </Button>
          </div>
          <div className="review-views" role="group" aria-label="Compare view">
            {views.map(([k, label]) => (
              <Button key={k} className={'row' + (view === k ? ' on' : '')} aria-pressed={view === k} onClick={() => setView(k)}>
                {label}
              </Button>
            ))}
          </div>
          {design ? (
            (() => {
              const props = {
                ratio: ratioOf(screen.frame),
                original: design,
                revised: revision.image,
                annotations,
                activeId: activeId || zoomId,
                onPick: (a) => {
                  setActiveId(a.id)
                  setZoomId(a.id)
                },
              }
              return view === 'slider' ? <SliderCompare {...props} /> : view === 'opacity' ? <OpacityOverlay {...props} /> : <SideBySide {...props} />
            })()
          ) : (
            <p className="review-note">This screen has no screenshot to compare against.</p>
          )}
          {zoom && <RegionZoom ratio={ratioOf(screen.frame)} original={design} revised={revision.image} annotation={zoom} onClose={() => setZoomId('')} />}

          <h3 className="review-h">
            Annotations{' '}
            <span className="review-progress" data-partial={progress.partial || undefined}>
              {progress.approved} of {progress.total} approved{progress.partial ? ' (partial)' : ''}
            </span>
          </h3>
          <input className="review-verdict-note" aria-label="Review note" placeholder="Result note (optional)" maxLength={200} value={note} onChange={(ev) => setNote(ev.target.value)} />
          <ul className="review-list">
            {reviewable.map((a) => {
              const last = verificationsOf(intent, a.id)[0]
              const rule = promotedRule(intent, a)
              return (
                <li key={a.id} data-annotation={a.code} data-status={a.status} className={activeId === a.id ? 'on' : ''}>
                  <div className="review-line">
                    <button type="button" className="review-code" onClick={() => (setActiveId(a.id), setZoomId(a.id))} aria-label={'Zoom to ' + a.code}>
                      <ZoomIn size={14} aria-hidden="true" /> {a.code}
                    </button>
                    <span className={'review-status status-' + a.status}>{statusLabels[a.status] || a.status}</span>
                  </div>
                  <p className="review-text">{a.text || a.action}</p>
                  {last?.note && <p className="review-note">{last.note}</p>}
                  <div className="review-actions">
                    <Button size="sm" aria-label={'Approve ' + a.code} onClick={() => settle(a, 'approved')} disabled={a.status === 'approved'}>
                      <CheckCircle size={14} aria-hidden="true" /> Approve
                    </Button>
                    <Button size="sm" aria-label={'Needs adjustment ' + a.code} onClick={() => settle(a, 'needs_adjustment')} disabled={a.status === 'needs_adjustment'}>
                      <CircleAlert size={14} aria-hidden="true" /> Needs adjustment
                    </Button>
                    <Button size="sm" aria-label={'Reopen ' + a.code} onClick={() => settle(a, 'reopened')} disabled={a.status === 'reopened'}>
                      <RotateCcw size={14} aria-hidden="true" /> Reopen
                    </Button>
                    {a.status === 'approved' &&
                      (rule ? (
                        <span className="review-note" data-promoted={rule.code}>
                          In design memory as {rule.code}
                        </span>
                      ) : (
                        <Button size="sm" aria-label={'Promote ' + a.code + ' to design memory'} onClick={() => promote(a, 'project')}>
                          <ArrowUp size={14} aria-hidden="true" /> Promote to design memory
                        </Button>
                      ))}
                  </div>
                </li>
              )
            })}
            {!reviewable.length && <li className="review-note">No annotations on this screen.</li>}
          </ul>

          {protectedRegions.length > 0 && (
            <>
              <h3 className="review-h">Protected regions</h3>
              <ul className="review-checks" aria-label="Protected regions">
                {protectedRegions.map((a) => (
                  <li key={a.id} data-check={protectKey(a.code)} className={activeId === a.id ? 'on' : ''}>
                    <label>
                      <input type="checkbox" checked={checked.has(protectKey(a.code))} onChange={(ev) => tick(protectKey(a.code), ev.target.checked)} />
                      <span>
                        <code>{a.code}</code> Still unchanged: {a.text || 'preserved region'}
                      </span>
                    </label>
                    <Button size="sm" variant="ghost" onClick={() => setActiveId(activeId === a.id ? '' : a.id)} aria-label={'Highlight ' + a.code} aria-pressed={activeId === a.id}>
                      Highlight
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="review-h">
            Acceptance checklist{' '}
            <span className="review-progress">
              {criteria.filter((c) => checked.has(acceptKey(c))).length} of {criteria.length}
            </span>
          </h3>
          <ul className="review-checks" aria-label="Acceptance checklist">
            {criteria.map((c) => (
              <li key={acceptKey(c)} data-check={acceptKey(c)} data-code={c.source}>
                <label>
                  <input type="checkbox" checked={checked.has(acceptKey(c))} onChange={(ev) => tick(acceptKey(c), ev.target.checked)} />
                  <span>
                    <code>{c.source}</code> {c.text}
                  </span>
                </label>
              </li>
            ))}
            {!criteria.length && <li className="review-note">No acceptance criteria yet.</li>}
          </ul>
        </>
      )}

      <h3 className="review-h">Revision request</h3>
      <Button className="row" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>
        <FileDown size={16} aria-hidden="true" /> Export unresolved only
      </Button>
      <p className="review-note">
        {unresolved.length
          ? unresolved.length + ' unresolved: ' + unresolved.map((a) => a.code).join(', ') + '.'
          : 'Nothing unresolved. Every annotation is approved.'}
      </p>
      {exporting && (
        <div className="review-export" data-export="revision">
          <div className="compile-files" role="tablist" aria-label="Files">
            {fileNames.map((n) => (
              <Button key={n} role="tab" aria-selected={file === n} className={'row' + (file === n ? ' on' : '')} onClick={() => setFile(n)}>
                {n}
              </Button>
            ))}
          </div>
          {out?.error && <p className="review-note">{out.error}</p>}
          {out?.result && (
            <>
              <Button className="row copy" onClick={() => copy(file)}>
                <Copy size={16} aria-hidden="true" /> Copy {file}
              </Button>
              <pre tabIndex={0} aria-label={file}>
                {out.result.files[file]}
              </pre>
            </>
          )}
        </div>
      )}
    </section>
  )
}
