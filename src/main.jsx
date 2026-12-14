import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { useCanvas, touchViewport } from './input'
import { useCloud } from './useCloud'
import { checkpoint, loadLibrary, saveProjects, downloadProject, exportArt, isRaster } from './io'
import { trails } from './seed'
import { isDemo, createDemo } from './demo.js'
import {
  uid,
  instantiate,
  clamp,
  box,
  center,
  inside,
  inFrame,
  resize,
  duplicate,
  penTools,
  regular,
  purple,
  black,
} from './model'
import { Scene, Scenery, Item, lines, FontProvider, Layout, InkLayer, LiveInk, ordered } from './art'
import { Header, Toolbar, Overlays, Preview, Connections, Selection } from './ui'
import { Panel } from './panels'
import { ReviewMode } from './guest' // M12
import {
  ensureScreens,
  isOpaqueIntent,
  opaqueReason,
  reimportProblem,
  isCanonical,
  normalizeIntent,
  raiseSeq,
  addAnnotation,
  setAnnotation,
  removeAnnotation,
  pickScreen,
  regionIn,
  replaceShot,
  worldBounds,
  ruleIndex,
  effectiveRules,
  applyIntent,
  addLink,
  setLink,
  inScreen,
  intentProblem,
  intentCost,
  usableAspect,
  cloneAnnotations,
  limits,
} from './intent.ts'
import { NoteLayer, ActionBar } from './annotations'
import { MaskLayer, MaskExport } from './redactions' // M6
import { addRedaction, setRedaction, removeRedaction, redactionBasis, staleRedactions, confirmRedactions } from './redact.ts' // M6
import { PromotePill } from './promotePill'
import { promotionFor } from './promote'
import { pruneVoice } from './voice'
import { RefLayer, LinkBar, ScreenHalos } from './refs'
import { ComponentLayer } from './components/ComponentLayer' // M9
import { linkIndex, focusSet } from './references.ts'
import { initBridge } from './bridge.js'
import '@fontsource-variable/caveat'
import '@fontsource-variable/inter'
import '@fontsource/patrick-hand/latin.css'
import './style.css'
import { ImageImport } from './ImageImport'
import { imageGrid } from './imageGrid'
import { initialStyle } from './toolStyle'
import { canvasPrefs } from './padEdits'
import { trimHistory, shareSource } from './history'
import { usePadHost } from './padHost'
import Projects from './Projects'
import { useCamera, matrix, gridStyle, followView } from './camera'
const defaults = {
  step: 20,
  grid: 'Dots',
  background: '#f9f9ff',
  gridColor: '#b9afe3',
  snap: false,
  align: false,
  autoPen: true,
  palmGuard: true,
  detect: 'hold',
  finger: true,
  mask: false,
  margin: 16,
  gutter: 12,
  columns: 0,
  rows: 0,
}
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k))
  } catch {
    return null
  }
}
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
const clipboard = { current: null }
// The feature tour loads only when it opens.
const Tour = lazy(() => import('./tour'))
// A fresh profile set to 'classic' starts on Trail Finder alone, without the
// tour, as before the demo existed. The test suite uses it.
export const firstRunKey = 'first-run'
const tourKey = 'tour-seen'
function App({ initial, savedCloud, example, pairing, firstVisit }) {
  const [pairOnOpen, setPairOnOpen] = useState(pairing)
  // The tour lives here, so it carries on while the demo opens in a new editor.
  const [tour, setTour] = useState(() => (firstVisit && !pairing ? { open: true, expanded: true, at: -1 } : { open: false }))
  useEffect(() => {
    if (tour.open) write(tourKey, true)
  }, [tour.open])
  const openTour = () => setTour((t) => ({ ...t, open: true, expanded: true }))
  const closeTour = () => {
    setTour((t) => ({ ...t, open: false, pending: null }))
    // Focus returns to the control that opens the tour again.
    requestAnimationFrame(() => document.querySelector('.tour-open')?.focus())
  }
  const [projects, setProjects] = useState(initial),
    [pid, setPid] = useState(
      initial.find((p) => p.id === read('active') && !p.deleted && !p.isFolder)?.id ||
        initial.find((p) => !p.deleted && !p.isFolder)?.id,
    )
  const [browser, setBrowser] = useState(!pid || !!savedCloud),
    [message, setMessage] = useState(''),
    timer = useRef()
  const notify = (s) => {
    clearTimeout(timer.current)
    setMessage(s)
    timer.current = setTimeout(() => setMessage(''), 3400)
  }
  const cloud = useCloud(projects, setProjects, browser, savedCloud, example, notify)
  useEffect(() => {
    let pending = true,
      saved = false
    const persist = () => {
      if (!pending) return
      pending = false
      saveProjects(projects, cloud.account)
        .then(() => {
          saved = true
        })
        .catch((e) => notify(e.message))
    }
    const scheduled = setTimeout(persist, 85)
    const onHide = () => {
      if (!saved) checkpoint(projects, cloud.account)
      persist()
    }
    const onVisibility = () => {
      if (document.hidden) persist()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    return () => {
      clearTimeout(scheduled)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
    }
  }, [projects, cloud.account])
  function open(p) {
    setProjects((old) => [p, ...old.filter((x) => x.id !== p.id)])
    setPid(p.id)
    write('active', p.id)
    setBrowser(false)
  }
  // Open the demo for the tour. An existing library is never changed, except that
  // a demo is added when none is there.
  async function openDemo() {
    const found = projects.find(isDemo)
    if (found) return open(found)
    try {
      open(await createDemo())
    } catch (err) {
      notify('Could not create the demo: ' + err.message)
    }
  }
  const current = projects.find((p) => p.id === pid)
  // M12: ?review opens the current project read-only for a guest, locally. Real sharing needs a backend.
  const reviewFlag = typeof location !== 'undefined' && new URLSearchParams(location.search).has('review')
  // The editor renders the tour with its own command bag.
  const tourView =
    tour.open && !reviewFlag
      ? (E) => (
          <Suspense fallback={null}>
            <Tour E={E} state={tour} setState={setTour} onClose={closeTour} openDemo={openDemo} demo={isDemo(current)} />
          </Suspense>
        )
      : null
  return (
    <>
      <svg style={{ position: 'fixed', width: 0, height: 0 }}>
        <Scenery />
      </svg>
      {reviewFlag ? (
        current ? (
          <ReviewMode
            project={current}
            onSave={(intent) =>
              setProjects((prev) => prev.map((o) => (o.id === current.id ? { ...o, intent, updated: Date.now() } : o)))
            }
          />
        ) : (
          <p className="review-empty">There is no project to review.</p>
        )
      ) : browser || !current ? (
        <Projects
          {...{
            projects,
            setProjects,
            open,
            notify,
            cloud,
            pairOnOpen,
            setPairOnOpen,
          }}
          startTour={() => {
            openTour()
            openDemo()
          }}
        />
      ) : (
        <Editor
          key={pid}
          project={current}
          initialPanel={pairOnOpen ? 'pad' : null}
          back={() => {
            setPairOnOpen(false)
            setBrowser(true)
          }}
          save={(p) => setProjects((prev) => prev.map((o) => (o.id === p.id ? p : o)))}
          notify={notify}
          tour={tourView}
          openTour={openTour}
        />
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
// The editable intent of a project, or null when it is opaque or a guest's.
function intentOf(project, guest) {
  // M11: a pad edits the intent its Mac sent, and only when the Mac sent one.
  if ((guest && !project.intent) || isOpaqueIntent(project.intent, project.items)) return null
  try {
    return ensureScreens(project)
  } catch {
    return isCanonical(project.intent) ? project.intent : normalizeIntent(project.intent, project.items)
  }
}
// Why a sketch's design intent is kept as it is and read-only.
const readOnlyMessages = {
  newer: 'This sketch was saved by a newer version of Crackup.',
  older: "This sketch's design intent comes from an earlier build and is kept as it is, read-only.",
  capacity: 'This sketch has used every rule code, so its design intent is kept as it is, read-only.',
}
function Editor({ project, save, notify, back, initialPanel = null, guest, remoteView, remoteState, tour, openTour }) {
  const canvas = useRef(),
    live = useRef(),
    predictedTip = useRef(),
    textInput = useRef(),
    exportNode = useRef(),
    photo = useRef(),
    replacing = useRef(null),
    history = useRef({ past: [], future: [] }).current
  const [cam, updateCam] = useState({ x: 0, y: 0, z: 1 }),
    [localLock, setLocalLock] = useState(false),
    [focus, setFocus] = useState(false)
  const [allIds, select] = useState([]),
    [multi, setMulti] = useState(false),
    [mode, setMode] = useState('Design'),
    [protoTarget, target] = useState(null)
  // The selected annotation (by ID) and a new annotation awaiting its action bar.
  const [ruleId, setRuleId] = useState(null)
  const returnTo = useRef(null)
  const editorLive = useRef({ alive: true, E: null })
  useEffect(() => {
    editorLive.current.alive = true
    return () => {
      editorLive.current.alive = false
    }
  }, [])
  const [mask, setMask] = useState(null) // M6: the selected redaction
  const [note, setNote] = useState(null),
    [draft, setDraft] = useState(null),
    [linkDraft, setLinkDraft] = useState(null)
  const inspectorFocus = useRef(false)
  const [tool, setTool] = useState('select'),
    [panel, setPanel] = useState(initialPanel),
    [tab, setTab] = useState('Frames'),
    [quickInsert, setQuickInsert] = useState(0)
  const [styles, setStyles] = useState(guest?.styles || {}),
    [color, setColor] = useState(guest?.color || purple),
    [editor, edit] = useState(null),
    [preview, play] = useState(false),
    [busy, setBusy] = useState(false)
  const [batch, setBatch] = useState(null)
  const [reviewing, setReviewing] = useState(false) // M12: Present for review
  const [custom, setCustom] = useState(() => read('my-elements') || [])
  const [localSettings, configure] = useState(() => {
    if (guest) return { ...defaults, ...project.settings, ...guest.tools }
    // A project synced from a Pencil-only iPad must still work on a phone.
    const tools = read('tools') || {}
    return {
      ...defaults,
      ...tools,
      ...project.settings,
      finger: tools.finger ?? defaults.finger,
      penOnly: tools.penOnly ?? false,
    }
  })
  const settings = guest ? { ...localSettings, ...canvasPrefs(project.settings) } : localSettings
  const locked = guest ? remoteState.locked : localLock
  function setLocked(value) {
    if (guest) guest.send?.({ type: 'lock', locked: value })
    else setLocalLock(value)
  }
  function setCam(c) {
    updateCam(c)
    // M11: an Independent pad keeps its camera to itself.
    if (!guest || locked || guest.independent) return
    const { clientWidth: w, clientHeight: h } = canvas.current
    if (w && h) guest.send?.({ type: 'view', x: (w/2-c.x)/c.z, y: (h/2-c.y)/c.z, scale: c.z/Math.min(w,h) })
  }
  const style = styles[tool] || initialStyle(tool),
    items = project.items,
    // In Focus Mode only what the editor renders counts: members of the focus
    // set that the user has not hidden. This one predicate drives selection,
    // group expansion and every mutation, so nothing invisible can change.
    focusable = useMemo(
      () => (focus?.set ? (o) => !!o && !o.hidden && focus.set.items.has(String(o.id)) : () => true),
      [focus],
    ),
    ids = useMemo(() => {
      if (!focus?.set) return allIds
      const byId = new Map(items.map((o) => [o.id, o]))
      return allIds.filter((id) => focusable(byId.get(id)))
    }, [allIds, focus, items]),
    selectedIds = useMemo(() => new Set(ids), [ids]),
    selected = useMemo(
      () => (ids.length ? items.filter((o) => selectedIds.has(o.id)) : []),
      [items, selectedIds],
    ),
    first = selected[0],
    frames = useMemo(() => items.filter((o) => o.type === 'frame' && !o.hidden), [items]),
    // Intent from a newer build stays opaque and read-only. Older projects get
    // codes on their next edit. Until then they are derived.
    future = isOpaqueIntent(project.intent, project.items),
    readOnly = future ? readOnlyMessages[opaqueReason(project.intent, project.items)] || readOnlyMessages.newer : '',
    intent = useMemo(() => intentOf(project, guest), [project.intent, items])
  // The latest committed project. Commits reduce against it, not against the last
  // render, so two completions in one tick both apply in order, each with its own
  // undo entry. It follows the rendered project whenever that changes from outside.
  const head = useRef({ rendered: project, project })
  if (head.current.rendered !== project) head.current = { rendered: project, project }
  const latest = () => {
    const p = head.current.project
    return { project: p, items: p.items, intent: p === project ? intent : intentOf(p, guest) }
  }
  const selectedNote = note && intent?.annotations.find((a) => a.id === note)
  useEffect(() => {
    // Selecting artwork deselects the annotation, and a vanished one is dropped.
    if (note && (ids.length || !selectedNote)) setNote(null)
  }, [ids, selectedNote])
  useEffect(() => {
    if (!note && panel === 'annotation') setPanel(null)
  }, [note])
  // M6: a selected redaction is dropped when artwork is selected or the mask is gone.
  useEffect(() => {
    if (mask && (ids.length || !intent?.redactions.some((r) => r.id === mask))) setMask(null)
  }, [ids, intent])
  const camera = useCamera(canvas, cam, setCam, settings.step, locked, !!editor)
  camera.live.preview = guest?.independent ? undefined : guest?.send
  const world = (p) => {
    const c = camera.live.cam
    return { x: (p.x - c.x) / c.z, y: (p.y - c.y) / c.z }
  }
  const viewport = () => ({ x: canvas.current.clientWidth / 2, y: canvas.current.clientHeight / 2 })
  function fit(list = items, opening = false, whole = false) {
    const { clientWidth: w, clientHeight: h } = canvas.current
    const fs = list.filter((o) => o.type === 'frame' && !o.hidden),
      b = box(whole ? list.map(worldBounds) : fs.length ? (opening && w < 600 ? fs.slice(0, 1) : fs) : list)
    const small = w <= 760,
      landscape = window.matchMedia('(max-height: 540px) and (min-width: 500px)').matches,
      top = landscape ? 27 : small ? 58 : Math.min(86, h * 0.093),
      bottom = landscape ? (w <= 600 ? 110 : 66) : small ? 142 : Math.min(139, h * 0.15)
    const z = clamp(
      Math.min((w - (small ? 30 : 100)) / (b.w || 1), (h - top - bottom) / (b.h || 1)),
      0.04,
      list.length ? 6 : 1,
    )
    setCam({ z, x: w / 2 - center(b).x * z, y: top + (h - top - bottom) / 2 - center(b).y * z })
  }
  const followed = useRef(false)
  useLayoutEffect(() => {
    if (!remoteView) return fit(items, true)
    // M11: Independent starts where the Mac's view is, then stops following.
    if (guest?.independent && followed.current) return
    followed.current = true
    return followView(
      () => !!camera.live.dragging?.(),
      () => {
        const { clientWidth: w, clientHeight: h } = canvas.current
        const z = clamp(remoteView.scale * Math.min(w, h), 0.04, 6)
        updateCam({ x: w/2 - remoteView.x*z, y: h/2 - remoteView.y*z, z })
      },
    )
  }, [remoteView, guest?.independent])
  // M10: extension bridge receiver. It reads the latest commit/notify through a ref,
  // so a capture that arrives late still commits against the latest state.
  const bridgeApi = useRef()
  bridgeApi.current = { commit, notify, getState: latest }
  useEffect(() => {
    if (guest) return
    return initBridge({
      commit: (fn) => bridgeApi.current.commit(fn),
      notify: (m) => bridgeApi.current.notify(m),
      getState: () => bridgeApi.current.getState(),
    })
  }, [guest])
  useEffect(() => {
    if (guest) return
    let width = canvas.current.clientWidth
    const onresize = () => {
      const next = canvas.current.clientWidth
      // Safari's controls and software keyboard change height while editing.
      if (touchViewport() && next === width) return
      width = next
      if (!locked && !editor) fit(items, true)
    }
    window.addEventListener('resize', onresize)
    return () => window.removeEventListener('resize', onresize)
  }, [items, locked, editor])
  function zoom(z, at = viewport()) {
    if (locked) return
    z = clamp(z, 0.04, 6)
    let q = world(at)
    setCam({ z, x: at.x - q.x * z, y: at.y - q.y * z })
  }
  // `changes` is a patch, or a function of the latest committed state that returns
  // one (or nothing, to commit nothing). Asynchronous work must use the function.
  function commit(changes) {
    const base = latest()
    if (typeof changes === 'function') {
      changes = changes(base)
      if (!changes) return false
    }
    if (guest) return guest.queue.commit(changes, base.items)
    const project = base.project,
      intent = base.intent
    const next = { ...project, ...changes, updated: Date.now() }
    // Every edit reconciles intent in the same undo entry: new, pasted and
    // duplicated frames get codes, and a first edit of any kind stores them.
    // Opening a sketch never writes, so an untouched sample stays in sync.
    if (intent && changes.intent) {
      // Intent edits go through the shared guard: canonical, within budget and re-importable.
      // The guard sees the intent this edit started from, so it can check only what changed.
      const result = applyIntent({ ...next, intent: project.intent }, changes.intent)
      if (!result.ok) {
        notify(result.message)
        return false
      }
      next.intent = result.intent
    } else if (intent) {
      try {
        next.intent = ensureScreens({ ...next, intent })
      } catch (error) {
        notify(error.message)
        return false
      }
      // Reconciliation or compaction changed intent on an artwork edit: the
      // result must re-import exactly, like every boundary, before it is kept.
      if (next.intent !== intent) {
        const problem = reimportProblem(next)
        if (problem) {
          notify(problem)
          return false
        }
      }
    }
    // Never save intent the importer would refuse. Only growth is checked, so a
    // project at capacity can still shrink, delete and restore.
    if (next.intent && next.intent !== project.intent && intentCost(next.intent) > limits.total) {
      const before = isCanonical(project.intent) ? intentCost(project.intent) : 0
      if (intentCost(next.intent) > before) {
        notify('This sketch holds as much intent as it can. Remove some annotations first.')
        return false
      }
    }
    history.past.push(project)
    if (history.past.length > 100) history.past.shift()
    history.future = []
    head.current.project = next
    save(next)
    return true
  }
  function travel(from, to) {
    if (guest) {
      if (guest.queue.pending) return notify('Finishing your edit on the Mac…')
      guest.send?.({ type: from === history.past ? 'undo' : 'redo' })
    } else {
      if (!from.length) return
      const { project, intent } = latest()
      to.push(project)
      const next = { ...from.pop(), settings, updated: Date.now() }
      // The code counter is not undoable: a restored state keeps its own frames'
      // codes, but codes issued on the branch being left are never reissued.
      if (intent && !isOpaqueIntent(next.intent, next.items))
        try {
          next.intent = raiseSeq(ensureScreens(next), intent.seq)
        } catch {
          // A state that cannot be coded is restored as it was.
        }
      // M12: reviews record what guests said, so undo and redo never take them back.
      if (intent?.reviews.length && next.intent && next.intent !== intent && isCanonical(next.intent))
        next.intent = { ...next.intent, reviews: intent.reviews }
      head.current.project = next
      save(next)
      // Moving through history can put a large screenshot on the other stack.
      trimHistory(history, next.items)
    }
    select([])
    setNote(null)
    setMask(null)
    setDraft(null)
    setLinkDraft(null)
    target(null)
    if (!['layers', 'annotations', 'references', 'memory', 'rule', 'compile', 'review', 'agent', 'masks', 'suggestions', 'components'].includes(panel))
      setPanel(null)
  }
  const undo = () => travel(history.past, history.future),
    redo = () => travel(history.future, history.past)
  function prefs(changes) {
    const data = { ...settings, ...changes }
    configure(data)
    if (guest) {
      const shared = canvasPrefs(changes)
      if (Object.keys(shared).length) guest.send?.({ type: 'canvas', changes: shared })
      else Object.assign(guest.tools, changes)
      return
    }
    write(
      'tools',
      Object.fromEntries(
        ['finger', 'autoPen', 'detect', 'partial', 'penOnly', 'palmGuard'].map((k) => [k, data[k]]),
      ),
    )
    save({ ...project, settings: data })
  }
  function changeStyle(patch) {
    const next = { ...styles, [tool]: { ...style, ...patch } }
    if (guest) guest.styles = next
    setStyles(next)
  }
  function selectTool(t) {
    if (guest && penTools.includes(t)) guest.ink = t
    if (t === tool && (penTools.includes(t) || t === 'eraser')) {
      setPanel(panel === 'pen' ? null : 'pen')
      return
    }
    setTool(t)
    setPanel(null)
    setMulti(false)
    target(null)
    if (t !== 'select') select([])
    if (t !== 'select' && t !== 'pan' && t !== 'hotspot' && mode === 'Prototype') setMode('Design')
  }
  // Annotations. Creation waits for the action bar so it is one undo entry.
  function openDraft(d) {
    if (!intent) return notify(readOnly || readOnlyMessages.newer)
    select([])
    setNote(null)
    if (panel && panel !== 'annotations' && panel !== 'layers') setPanel(null)
    setDraft({ action: 'Change', text: '', ...d, key: uid() })
  }
  function keepDraft({ text = '' } = {}) {
    if (!draft) return
    setDraft(null)
    if (!intent) return
    try {
      const [, next] = addAnnotation(intent, { ...draft, text: text.trim() })
      commit({ intent: next })
    } catch (error) {
      notify(error.message)
    }
  }
  // M11: a finished circle or arrow offers a one-tap promotion. The ink is
  // already committed and stays whatever is chosen.
  const [pill, setPill] = useState(null)
  function strokeDone(points, id) {
    if (!intent || locked) return setPill(null)
    const hit = promotionFor(points, {
      frames: screenFrames,
      references: intent.references,
      items: latest().items,
    })
    if (!hit) return setPill(null)
    let x = 0,
      y = -Infinity
    for (const p of points) {
      x += p.x / points.length
      y = Math.max(y, p.y)
    }
    setPill({ ...hit, id: String(id), at: { x, y }, key: uid(), stageWidth: canvas.current?.clientWidth })
  }
  function acceptPill() {
    const hit = pill
    setPill(null)
    if (!hit || !intent) return
    if (hit.kind === 'annotation') return openDraft({ screen: hit.screen, region: hit.region, ink: [hit.id] })
    if (hit.kind === 'reference') {
      const target = targetAt(hit.end, hit.refItem)
      return target ? openLink(hit.ref, target) : notify('Drop the arrow on a screen or an annotation.')
    }
    // Screens: the same navigation link a Prototype hotspot makes.
    const to = items.find((o) => String(o.id) === hit.to)
    if (to)
      commit((state) => ({
        items: state.items.map((o) => (String(o.id) === hit.from ? { ...o, link: to.id } : o)),
      }))
  }
  function selectNote(id) {
    setNote(id)
    if (!id) {
      if (panel === 'annotation') setPanel(null)
      return
    }
    select([])
    setPanel('annotation')
  }
  function editNote(id, changes) {
    if (!intent) return
    try {
      const next = setAnnotation(intent, id, changes)
      if (next !== intent) commit({ intent: next })
    } catch (error) {
      notify(error.message)
    }
  }
  function deleteNote(id) {
    if (!intent) return
    // M11: a voice note goes with its annotation.
    const next = pruneVoice(removeAnnotation(intent, id), id)
    if (next !== intent) commit({ intent: next })
    setNote(null)
  }
  // M6: redactions. One undo entry each, through the same guarded commit.
  function selectMask(id) {
    setMask(id)
    if (!id) return
    select([])
    setNote(null)
    setPanel('masks')
  }
  function addMask(frameId, region) {
    if (!intent) return notify(readOnly || readOnlyMessages.newer)
    try {
      const frame = frames.find((f) => String(f.id) === frameId)
      const basis = frame ? redactionBasis(items, frame) : undefined
      const next = addRedaction(intent, frameId, region, settings.maskStyle === 'blur' ? 'blur' : 'solid', Date.now(), basis)
      if (next === intent) return
      const made = next.redactions[next.redactions.length - 1]
      if (commit({ intent: next })) setMask(made.id)
    } catch (error) {
      notify(error.message)
    }
  }
  function editMask(id, changes) {
    if (!intent) return
    // Editing a mask is a review of it: it takes the screen's current basis.
    const m = intent.redactions.find((r) => r.id === id)
    const frame = m && frames.find((f) => String(f.id) === m.screen)
    const next = setRedaction(intent, id, frame ? { ...changes, basis: redactionBasis(items, frame) } : changes)
    if (next !== intent) commit({ intent: next })
  }
  const staleMasks = useMemo(() => staleRedactions(intent, items), [intent, items])
  // Confirm that a screen's masks still cover what they hid after its screenshot changed.
  function confirmMasks(screen) {
    if (!intent) return
    const next = confirmRedactions(intent, items, screen)
    if (next !== intent) commit({ intent: next })
  }
  function deleteMask(id) {
    if (!intent) return
    const next = removeRedaction(intent, id)
    if (next !== intent) commit({ intent: next })
    setMask(null)
  }
  function jumpMask(m) {
    const f = frames.find((f) => String(f.id) === m.screen)
    if (f && !locked) fit([f])
    selectMask(m.id)
  }
  // M12: a guest's review is saved outside undo history, and nothing else changes.
  function saveReviews(next) {
    const { project } = latest()
    const saved = { ...project, intent: next, updated: Date.now() }
    head.current.project = saved
    save(saved)
  }
  function showScreen(id) {
    const f = frames.find((f) => String(f.id) === String(id))
    if (f && !locked) fit([f])
    if (f) select([f.id])
  }
  function jumpNote(a) {
    const f = frames.find((f) => String(f.id) === a.screen)
    if (f && !locked) fit([f])
    selectNote(a.id)
  }
  const inkLayers = selected.filter((o) => (o.type === 'ink' || o.drawn) && !o.locked)
  // Promotion covers the ink as drawn, including rotation.
  const inkBounds = inkLayers.length ? box(inkLayers.map(worldBounds)) : null
  const promotable = intent && inkBounds && pickScreen(frames, center(inkBounds), inkBounds)
  function promoteInk() {
    if (!promotable) return
    if (inkLayers.length > limits.ink)
      return notify('Select up to ' + limits.ink.toLocaleString() + ' strokes to make an annotation.')
    openDraft({
      screen: String(promotable.id),
      region: regionIn(inkBounds, promotable),
      ink: inkLayers.map((o) => String(o.id)),
    })
  }
  // The frame's screenshot: its largest visible image covering at least half of it.
  function screenImage(f) {
    let best = null
    for (const o of items)
      if (
        o.type === 'image' &&
        !o.hidden &&
        inScreen(o, f) &&
        o.w * o.h >= (f.w * f.h) / 2 &&
        (!best || o.w * o.h > best.w * best.h)
      )
        best = o
    return best
  }
  // The screen a replacement reports to: the one it was invoked from, else the
  // innermost frame holding the image.
  const homeFrame = (o) =>
    frames.filter((f) => inScreen(o, f)).sort((a, b) => a.w * a.h - b.w * b.h)[0] || null
  // A detached file input, so the page keeps a single image picker for inserts.
  function replaceImage(o, frame = homeFrame(o)) {
    replacing.current = { id: o.id, src: o.src, frame: frame && String(frame.id) }
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => replacer.current(input.files[0])
    input.click()
  }
  // Natural aspect ratio, or 0 when the browser cannot decode the image.
  const aspect = async (src) => {
    if (!src) return 0
    const img = new Image()
    img.src = src
    try {
      await img.decode()
    } catch {
      return 0
    }
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0
  }
  const limit = 98 * 1024 * 1024
  const imageBytes = (list) => list.reduce((sum, i) => sum + (i.src?.length || 0), 0)
  // An asynchronous replacement commits against the latest committed project,
  // whatever else finished in the meantime.
  const applyReplacement = useRef()
  applyReplacement.current = (job, src, previous, next) => {
    let done = null
    const ok = commit((state) => {
      const { project, items, intent } = state
      const o = items.find((i) => i.id === job.id && i.type === 'image')
      if (!o) return void notify('The image was removed before it could be replaced.')
      if (o.src !== job.src) return void notify('The screenshot changed while the new one loaded. Try again.')
      if (imageBytes(items) - o.src.length + src.length > limit)
        return void notify('This image would exceed the project size limit.')
      // Identical bytes already in the sketch or its history are stored once.
      const shared = shareSource(src, [project, ...history.past, ...history.future])
      // The owner is checked again after decoding: the image or frame may have
      // moved, rotated or gone. The named screen wins while it still holds the image.
      const shown = items.filter((i) => i.type === 'frame' && !i.hidden)
      const home = shown.filter((f) => inScreen(o, f)).sort((a, b) => a.w * a.h - b.w * b.h)[0] || null
      const named = job.frame != null && shown.find((f) => String(f.id) === job.frame)
      const f = named && inScreen(o, named) ? named : home
      const nextItems = items.map((i) => (i === o ? { ...o, src: shared } : i))
      let nextIntent = null
      try {
        nextIntent = intent && f && intent.screens[String(f.id)] ? replaceShot(intent, f.id, previous, next) : null
      } catch (error) {
        return void notify(error.message + ' The screenshot was not replaced.')
      }
      if (nextIntent) {
        const checked = applyIntent({ ...project, items: nextItems }, nextIntent)
        if (!checked.ok) return void notify(checked.message + ' The screenshot was not replaced.')
      }
      done = { nextItems, drift: nextIntent?.screens[String(f.id)]?.alignment }
      return { items: nextItems, ...(nextIntent ? { intent: nextIntent } : {}) }
    })
    if (!ok || !done) return
    const dropped = trimHistory(history, done.nextItems)
    notify(
      (done.drift ? 'Screenshot replaced. Its shape changed, so check the annotations.' : 'Screenshot replaced.') +
        (dropped ? ' Earlier undo steps were cleared to save memory. This replacement can still be undone.' : ''),
    )
  }
  // Commit an intent-only lifecycle change, such as a dismissal, only if the
  // result would still save and re-import.
  function commitIntent(next) {
    if (!intent || next === intent) return false
    return commit({ intent: next })
  }
  // Run a pure intent helper and commit its result. Helpers refuse growth past
  // the budget by throwing; the commit path runs the shared guard.
  // The helper runs on the latest committed intent, inside the commit, so an
  // asynchronous caller can never overwrite a change made after it started.
  function change(fn) {
    let value = null,
      same = false
    try {
      const ok = commit((state) => {
        if (!state.intent) {
          notify(readOnly || readOnlyMessages.newer)
          return null
        }
        const out = fn(state.intent)
        const [v, next] = Array.isArray(out) ? out : [null, out]
        value = v
        if (next === state.intent) {
          same = true
          return null
        }
        return { intent: next }
      })
      if (!ok && !same) return null
      return value ?? true
    } catch (error) {
      notify(error.message)
      return null
    }
  }
  // References and links.
  const refByItem = useMemo(() => {
    const m = new Map()
    for (const r of intent?.references || []) if (!r.orphaned) m.set(r.item, r)
    return m
  }, [intent?.references])
  // Frames used as references are not screens: they never take annotations or links.
  const screenFrames = useMemo(() => frames.filter((f) => !refByItem.has(String(f.id))), [frames, refByItem])
  const index = useMemo(
    () => (intent ? linkIndex({ ...project, intent }, intent) : { byRef: new Map(), byTarget: new Map() }),
    [intent, items],
  )
  function openLink(ref, target, existing, opener) {
    if (!intent) return
    setNote(null)
    const l = existing || intent.links.find((o) => o.ref === ref && o.target.kind === target.kind && o.target.id === target.id)
    setLinkDraft({ ref, target, adopt: l ? [...l.adopt] : [], scope: l?.scope || 'target', note: l?.note || '', id: l?.id, key: uid(), opener })
  }
  function keepLink(d = linkDraft) {
    setLinkDraft(null)
    if (!d) return
    if (d.id) change((i) => setLink(i, d.id, { adopt: d.adopt, scope: d.scope }))
    else change((i) => addLink(i, { ref: d.ref, target: d.target, adopt: d.adopt, scope: d.scope }))
  }
  // The link target under a world point: the smallest annotation region or pin
  // there, else the screen. Reference frames and the reference's own layer are skipped.
  function targetAt(p, refItem) {
    const f = pickScreen(screenFrames.filter((o) => String(o.id) !== refItem), p, { ...p, w: 0, h: 0 })
    if (!f) return null
    const q = regionIn({ ...p, w: 0, h: 0 }, f)
    const tol = 14 / cam.z
    let best = null,
      area = Infinity
    for (const a of intent?.annotations || []) {
      if (a.orphaned || a.screen !== String(f.id)) continue
      const [x, y, w, h] = a.region
      const pin = w === 0 && h === 0
      const hit = pin
        ? Math.hypot((q[0] - x) * f.w, (q[1] - y) * f.h) <= tol
        : q[0] >= x && q[0] <= x + w && q[1] >= y && q[1] <= y + h
      if (hit && w * h < area) {
        best = a
        area = w * h
      }
    }
    return best ? { kind: 'annotation', id: best.id } : { kind: 'screen', id: String(f.id) }
  }
  // Hover highlighting changes classes on overlay nodes directly, so artwork
  // never re-renders. Reference ↔ targets, both ways.
  const lit = useRef([])
  function highlight(kind, id) {
    for (const el of lit.current) el.classList.remove('hl', 'hl-override')
    lit.current = []
    const root = canvas.current
    if (!root || !kind) return
    const q = (sel) => lit.current.push(...root.querySelectorAll(sel))
    const esc = (v) => CSS.escape(String(v))
    // Targets are always keyed by kind and ID.
    const mark = (t) => q(t.kind === 'screen' ? `[data-hl-screen="${esc(t.id)}"]` : `[data-note="${esc(t.id)}"]`)
    const refs = kind === 'ref' ? [id] : index.byTarget.get(kind + ':' + id) || []
    for (const r of refs) {
      q(`[data-ref-mark="${esc(r)}"]`)
      for (const t of index.byRef.get(r) || []) {
        if (kind !== 'ref' && !(t.kind === kind && t.id === String(id))) continue
        mark(t)
        q(`[data-link-ref="${esc(r)}"][data-link-to="${esc(t.kind + ':' + t.id)}"]`)
      }
    }
    if (kind !== 'ref') mark({ kind, id: String(id) })
    for (const el of lit.current) el.classList.add('hl')
  }
  // Light every screen and region that inherits a rule, and, in another colour,
  // every one where a more specific rule overrides it. Classes only.
  function highlightRule(id) {
    highlight(null)
    const root = canvas.current
    if (!root || !id || !intent) return
    const p = { ...project, intent }
    const idx = ruleIndex(p, intent)
    const esc = (v) => CSS.escape(String(v))
    const mark = (t, cls) => {
      for (const el of root.querySelectorAll(t.kind === 'screen' ? `[data-hl-screen="${esc(t.id)}"]` : `[data-note="${esc(t.id)}"]`)) {
        el.classList.add(cls)
        lit.current.push(el)
      }
    }
    const targets = [
      ...screenFrames.map((f) => ({ kind: 'screen', id: String(f.id) })),
      ...intent.annotations.filter((a) => !a.orphaned).map((a) => ({ kind: 'annotation', id: a.id })),
    ]
    for (const t of targets)
      for (const x of effectiveRules(p, t, intent, idx)) {
        if (x.rule === id) mark(t, 'hl')
        else if (x.overrides.includes(id)) mark(t, 'hl-override')
      }
  }
  function hoverAt(el) {
    const ref = el?.closest?.('[data-ref-mark],[data-link-ref]')
    if (ref) return highlight('ref', ref.dataset.refMark || ref.dataset.linkRef)
    const n = el?.closest?.('[data-note]')
    if (n) return highlight('annotation', n.dataset.note)
    const label = el?.closest?.('[data-screen-label]')
    if (label) return highlight('screen', label.dataset.screenLabel)
    highlight(null)
  }
  // Focus Mode isolates one screen and what the graph links to it.
  function focusOn() {
    if (focus) return exitFocus()
    const at = world(viewport())
    // Only screens can be roots: a frame used as a reference never is.
    const owner = (o) =>
      screenFrames.filter((f) => f !== o && inScreen({ ...o, type: 'layer' }, f)).sort((a, b) => a.w * a.h - b.w * b.h)[0]
    const isScreen = (f) => screenFrames.includes(f)
    const root =
      (first?.type === 'frame' && isScreen(first) && first) ||
      (first && owner(first)) ||
      (selectedNote && screenFrames.find((f) => String(f.id) === selectedNote.screen)) ||
      [...screenFrames].sort(
        (a, b) => Math.hypot(center(a).x - at.x, center(a).y - at.y) - Math.hypot(center(b).x - at.x, center(b).y - at.y),
      )[0]
    if (!root) return setFocus(true)
    const set = focusSet({ ...project, intent: intent || project.intent }, String(root.id))
    // The selection outside the set is set aside and restored on exit.
    setFocus({ screen: String(root.id), set, prior: allIds })
    // Fit everything in the set, linked references included, not only frames.
    if (!locked) fit(items.filter((o) => set.items.has(String(o.id)) && !o.hidden), false, true)
  }
  function exitFocus() {
    const prior = focus?.prior
    setFocus(false)
    if (prior) select(prior.filter((id) => items.some((o) => o.id === id)))
  }
  const replacer = useRef()
  replacer.current = replaceWith
  async function replaceWith(file) {
    const job = replacing.current
    replacing.current = null
    if (!file || !job) return
    // Check the size before reading: base64 is 4/3 of the file.
    const old = items.find((i) => i.id === job.id)
    if (imageBytes(items) - (old?.src?.length || 0) + 4 * Math.ceil(file.size / 3) > limit)
      return notify('This image would exceed the project size limit. Choose a smaller one.')
    const src = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => resolve('')
      reader.readAsDataURL(file)
    })
    if (!isRaster(src)) return notify('Choose a PNG, JPEG, GIF, WebP, BMP or AVIF image.')
    const [previous, next] = await Promise.all([aspect(job.src), aspect(src)])
    if (!next) return notify('This image could not be read, so the screenshot was not replaced.')
    if (!usableAspect(next))
      return notify('This image is too narrow or too wide for a screenshot. Use a shape between 1:1000 and 1000:1.')
    applyReplacement.current(job, src, previous, next)
  }
  // In Focus Mode only visible layers can change. Every input path that edits
  // or expands a selection (groups, drags, the eraser, box and lasso) checks this.
  const inFocus = focusable
  function related(o) {
    return o.group ? items.filter((i) => i.group === o.group && inFocus(i)).map((i) => i.id) : [o.id]
  }
  function members() {
    const fs = selected.filter((o) => o.type === 'frame')
    return items.filter((o) => (selectedIds.has(o.id) || fs.some((f) => inFrame(o, f))) && focusable(o))
  }
  function alignmentUnits() {
    const groups = new Map()
    for (const item of selected) {
      const key = item.group || item
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(item)
    }
    return Array.from(groups.values(), (layers) => ({ ...box(layers), layers }))
  }
  function patch(changes, force = false) {
    commit({
      items: items.map((o) => {
        if (!selectedIds.has(o.id) || (o.locked && !force)) return o
        const next = { ...o, ...(typeof changes === 'function' ? changes(o) : changes) }
        if (next.type === 'text') next.h = lines(next).length * next.fontSize * 1.18
        return next
      }),
    })
  }
  function add(list, extra = {}) {
    commit((state) => ({ items: [...state.items, ...list], ...extra }))
    selectTool('select')
    select(list.map((o) => o.id))
    setPanel(null)
  }
  function insert(el, p) {
    const mid = p || world(viewport())
    if (el.kind) {
      let x = mid.x - el.w / 2,
        y = mid.y - el.h / 2
      if (frames.length && !p) {
        let b = box(frames)
        x = b.x + b.w + 70
        y = b.y
      }
      const [f] = instantiate(el, x, y)
      add([f], !frames.length ? { start: f.id } : {})
      fit(canvas.current.clientWidth < 600 ? [f] : [...items, f])
      return
    }
    const list = instantiate(el, mid.x - el.w / 2, mid.y - el.h / 2)
    add(list)
  }
  function textAt(p, text = '') {
    const w = Math.min(280, (viewport().x * 1.5) / cam.z)
    edit({
      id: uid(),
      type: 'text',
      x: p.x,
      y: p.y,
      w,
      h: 33,
      font: regular,
      fontSize: 24,
      text,
      fill: black,
      new: true,
    })
  }
  function finishEdit(value) {
    if (!editor) return
    const { new: isNew, ...item } = editor
    edit(null)
    selectTool('select')
    if (!value.trim()) return
    const next = { ...item, text: value }
    next.h = lines(next).length * next.fontSize * 1.18
    if (isNew) add([next])
    else commit({ items: items.map((i) => (i.id === next.id ? next : i)) })
  }
  function importImages(files, point) {
    if (!files.length || batch) return
    const list = Array.from(files)
    // Leave room for base64 encoding inside the 100 MiB project file.
    const bytes = list.reduce((sum, f) => sum + 4 * Math.ceil(f.size / 3), 0)
    if (bytes + items.reduce((sum,o) => sum + (o.src?.length || 0),0) > 98 * 1024 * 1024)
      return notify('These images would exceed the project size limit. Choose smaller images.')
    if (items.length + list.length * (list.length > 1 ? 2 : 1) > 20000)
      return notify('Choose fewer images to stay under 20,000 layers.')
    setBatch({ files: list, point })
  }
  function placeImages(images, template, columns, gap, padding) {
    const c = batch.point || world(viewport())
    setBatch(null)
    if (!template) {
      const image = images[0]
      const w = Math.min(image.width, 360), h = w * image.height / image.width
      add([{id:uid(), type:'image', name:image.name, src:image.src, x:c.x-w/2, y:c.y-h/2, w,h}])
      return
    }
    // Decoding finished asynchronously: lay out against the latest committed layers.
    const now = latest().items
    const list = imageGrid(images, template, columns, gap, padding, c, now)
    add(list, now.some((o) => o.type === 'frame' && !o.hidden) ? {} : {start:list[0].id})
    select([])
    fit(list)
    notify('Placed ' + images.length + ' image frames')
  }
  function act(action, arg) {
    switch (action) {
      case 'text':
        textAt(arg)
        break
      case 'edit':
        if (!arg.locked) edit(arg)
        break
      case 'image':
        photo.current.click()
        break
      case 'library':
        setQuickInsert(0)
        setTab(arg || 'Frames')
        setPanel('library')
        break
      case 'destination':
        if (protoTarget === 'start') commit({ start: arg.id })
        else patch({ link: arg.id })
        target(null)
        setPanel('prototype')
        break
      case 'duplicate': {
        let copied = members(),
          f = copied.find((o) => o.type === 'frame')
        let list = duplicate(copied, f ? box(frames).x + box(frames).w + 70 - f.x : 22, f ? 0 : 22)
        // A duplicated screen takes its annotations along. Copied artwork alone does not.
        let extra = {}
        if (f && intent) {
          const layers = new Map(copied.map((o, i) => [String(o.id), String(list[i].id)]))
          const screens = new Map(
            copied.filter((o) => o.type === 'frame').map((o) => [String(o.id), layers.get(String(o.id))]),
          )
          try {
            extra = { intent: cloneAnnotations(intent, screens, layers) }
          } catch (error) {
            return notify(error.message)
          }
        }
        add(list, extra)
        if (f) {
          select(list.filter((o) => o.type === 'frame').map((o) => o.id))
          fit([...items, ...list])
        }
        break
      }
      case 'delete': {
        if (!selected.length || selected.some((o) => o.locked)) return
        const removed = new Set(
          members()
            .filter((o) => !o.locked)
            .map((o) => o.id),
        )
        if (!removed.size) return
        commit({
          items: items
            .filter((o) => !removed.has(o.id))
            .map((o) => (removed.has(o.link) ? { ...o, link: null } : o)),
          start: removed.has(project.start) ? frames.find((f) => !removed.has(f.id))?.id : project.start,
        })
        select([])
        setPanel(null)
        break
      }
      case 'group':
        patch({ group: arg ? uid() : null })
        break
      case 'front':
      case 'back': {
        const rest = items.filter((o) => !selectedIds.has(o.id))
        commit({ items: action === 'front' ? [...rest, ...selected] : [...selected, ...rest] })
        break
      }
      case 'align':
      case 'distribute': {
        if (!selected.length || selected.some((o) => o.locked)) return
        const units = alignmentUnits()
        const bounds = box(units)
        const axis = action === 'align' ? (arg < 3 ? 'x' : 'y') : arg
        const dim = axis === 'x' ? 'w' : 'h'
        const shifts = new Map()
        if (action === 'align') {
          const ref = units.length === 1 ? frames.find((f) => inFrame(bounds, f)) : bounds
          if (!ref) return
          for (const u of units) {
            const delta = ref[axis] - u[axis] + ((ref[dim] - u[dim]) * (arg % 3)) / 2
            for (const o of u.layers) shifts.set(o, delta)
          }
        } else {
          if (units.length < 3) return
          units.sort((a, b) => a[axis] - b[axis])
          const gap = (bounds[dim] - units.reduce((n, u) => n + u[dim], 0)) / (units.length - 1)
          let cursor = bounds[axis]
          for (const u of units) {
            for (const o of u.layers) shifts.set(o, cursor - u[axis])
            cursor += u[dim] + gap
          }
        }
        if ([...shifts.values()].some((delta) => Math.abs(delta) > 1e-8))
          patch((o) => ({ [axis]: o[axis] + shifts.get(o) }))
        break
      }
      case 'element': {
        const name = prompt('Save selection as', first.name || 'My element')
        if (!name) return
        let b = box(selected)
        const data = [
          {
            ...b,
            name,
            category: 'My elements',
            items: duplicate(selected, -b.x, -b.y).map((o) => ({ ...o, link: null })),
          },
          ...custom,
        ]
        if (write('my-elements', data)) {
          setCustom(data)
          notify('Saved to My elements')
        } else notify('Library storage is full')
        break
      }
      case 'addRow':
      case 'addColumn': {
        if (!frames.length) return act('library', 'Frames')
        const row = action === 'addRow',
          bounds = box(frames)
        const axis = row ? 'x' : 'y',
          unique = [...new Map(frames.map((f) => [f[axis], f])).values()]
        const list = unique.map((f) => ({
          ...f,
          id: uid(),
          name: f.device || f.name,
          [row ? 'y' : 'x']: row ? bounds.y + bounds.h + 90 : bounds.x + bounds.w + 70,
        }))
        add(list)
        select([])
        fit([...items, ...list])
        break
      }
    }
  }
  function chooseColor(c) {
    if (guest) guest.color = c
    setColor(c)
    if (selected.length)
      patch((o) =>
        ['icon', 'line', 'arrow', 'frame'].includes(o.type) || o.fill === 'none'
          ? { stroke: c }
          : { fill: c },
      )
  }
  async function output(format, region, scale) {
    if (format === 'project') {
      downloadProject(project)
      setPanel(null)
      return
    }
    // A mask drawn before its screenshot moved, was cropped or replaced may no
    // longer cover what it hid, so no pixels leave until it is reviewed.
    const stale = staleMasks
    if (stale.length) {
      setPanel('masks')
      return notify('Review redactions first: ' + stale.map((r) => r.code).join(', ') + ' may no longer cover what they hid.')
    }
    setBusy(true)
    try {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const regions =
        region === 'each'
          ? frames
          : region === 'selected'
            ? [box(selected)]
            : region === 'screen'
              ? [
                  {
                    ...world({ x: 0, y: 0 }),
                    w: canvas.current.clientWidth / cam.z,
                    h: canvas.current.clientHeight / cam.z,
                  },
                ]
              : [box(items.filter((o) => !o.hidden))]
      const img = exportNode.current.querySelector('#scenery')
      if (img && items.some((o) => o.art != null)) {
        const blob = await (await fetch(img.getAttribute('href'))).blob()
        const data = await new Promise((ok, fail) => {
          const reader = new FileReader()
          reader.onload = () => ok(reader.result)
          reader.onerror = fail
          reader.readAsDataURL(blob)
        })
        img.setAttribute('href', data)
      } else img?.remove()
      await exportArt(exportNode.current, regions, format, scale, project.name)
      setPanel(null)
      notify('Export ready')
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }
  const E = {
    // The editor as of the latest render, or null once this project's editor
    // has gone. Asynchronous work commits through it, never a captured snapshot.
    latest: () => (editorLive.current.alive ? editorLive.current.E : null),
    readOnly,
    guest,
    stream: guest?.stream,
    canUndo: guest ? remoteState.undo && !remoteState.pending : !!history.past.length,
    canRedo: guest ? remoteState.redo && !remoteState.pending : !!history.future.length,
    pending: remoteState?.pending,
    textInput,
    cam,
    quickInsert,
    setCam: camera.move,
    camera,
    selectedIds,
    zoom,
    fit: () => fit(),
    jump: (f) => fit([f]),
    locked,
    setLocked,
    focus,
    setFocus: (v) => (v ? focusOn() : exitFocus()),
    inFocus,
    canvas,
    live,
    predictedTip,
    history,
    undo,
    redo,
    select,
    ids,
    first,
    items,
    selected,
    related,
    project,
    frames,
    intent,
    future,
    settings,
    prefs,
    patch,
    act,
    insert,
    commit,
    notify,
    back,
    tool,
    selectTool,
    panel,
    setPanel,
    tab,
    setTab,
    mode,
    setMode,
    protoTarget,
    target,
    style,
    eraserSize: styles.eraser?.size ?? initialStyle('eraser').size,
    changeStyle,
    color,
    chooseColor,
    world,
    multi,
    setMulti,
    custom,
    setCustom,
    play,
    output,
    busy,
    note,
    selectedNote,
    selectNote,
    editNote,
    deleteNote,
    jumpNote,
    mask, // M6
    selectMask,
    addMask,
    editMask,
    deleteMask,
    jumpMask,
    confirmMasks,
    staleMasks,
    showMasks: settings.masks !== false,
    maskStyle: settings.maskStyle === 'blur' ? 'blur' : 'solid',
    draft,
    setDraft,
    openDraft,
    keepDraft,
    cancelDraft: () => setDraft(null),
    inspectorFocus,
    commitIntent,
    strokeDone,
    ruleId,
    // Opening a rule remembers where it came from; returning restores focus there.
    openRule: (id) => {
      // Which of the rule's tokens was used, since a rule can show in the card and the list.
      const same = [...document.querySelectorAll(`.panel [data-rule="${CSS.escape(String(id))}"]`)]
      returnTo.current = { panel: panel || 'memory', rule: id, nth: Math.max(0, same.indexOf(document.activeElement)) }
      setRuleId(id)
      setPanel('rule')
    },
    backToRules: () => {
      const back = returnTo.current || { panel: 'memory', rule: ruleId }
      returnTo.current = { ...back, focus: true }
      setPanel(back.panel === 'rule' ? 'memory' : back.panel)
    },
    returnTo,
    highlightRule,
    change,
    refByItem,
    screenFrames,
    linkIndex: index,
    linkDraft,
    setLinkDraft,
    openLink,
    keepLink,
    cancelLink: () => setLinkDraft(null),
    targetAt,
    highlight,
    focusOn,
    showNotes: settings.notes !== false,
    promotable: !!promotable,
    promoteInk,
    screenImage,
    replaceImage,
    present: () => setReviewing(true), // M12
    showScreen, // M12
    // The feature tour.
    presenting: reviewing,
    stopPresenting: () => setReviewing(false),
    fitTo: (list) => fit(list, false, true),
    openTour,
  }
  editorLive.current.E = E
  E.pad = usePadHost(E)
  const { state, ghost, events, hoverDot } = useCanvas(E)
  camera.live.dragging = () => state.drag != null || state.touch.size > 0

  useEffect(() => {
    function key(e) {
      if (batch || reviewing) return // M12: reviewing
      // Escape discards a new link from anywhere too.
      if (linkDraft && e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        setLinkDraft(null)
        return
      }
      // Escape discards a new annotation from anywhere, even after tabbing out of its bar.
      if (draft && e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        setDraft(null)
        return
      }
      if (e.target.matches('input,textarea,select,[contenteditable]') || e.defaultPrevented) return
      if (
        e.target.closest('button,[role=radio],[role=switch]') &&
        (e.key === ' ' || e.key.startsWith('Arrow'))
      )
        return
      const k = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      if (k === 'escape') {
        if (preview) play(false)
        else if (focus) exitFocus()
        else {
          setPanel(null)
          target(null)
          select([])
          setNote(null)
          selectTool('select')
        }
        return
      }
      if (preview || editor) return
      if (!state.drag && !state.touch.size && ((!mod && !e.altKey && k === '/') || (mod && k === 'k'))) {
        e.preventDefault()
        setTab('Elements')
        setQuickInsert((n) => n + 1)
        setPanel('library')
        return
      }
      if (k === ' ') {
        e.preventDefault()
        state.space = true
        return
      }
      if (mod) {
        if (k === 'v') return
        if (k === 'z') {
          e.preventDefault()
          e.shiftKey ? redo() : undo()
        } else if (k === 'd' || k === 'e' || k === 'a' || k === 's') {
          e.preventDefault()
          if (k === 'd' && ids.length) act('duplicate')
          // Shift picks the compiler; plain Cmd/Ctrl+E stays Export.
          if (k === 'e') setPanel(e.shiftKey && intent ? 'compile' : 'export')
          if (k === 's') downloadProject(project)
          if (k === 'a')
            select(
              items
                .filter(
                  (i) =>
                    !i.locked &&
                    !i.hidden &&
                    (!i.hotspot || mode === 'Prototype') &&
                    i.type !== 'frame' &&
                    focusable(i),
                )
                .map((i) => i.id),
            )
        } else if (k === 'g' && ids.length) {
          e.preventDefault()
          act('group', !e.shiftKey)
        } else if (k >= '1' && k <= '6') {
          e.preventDefault()
          selectTool(['pen', 'pencil', 'marker', 'brush', 'eraser', 'lasso'][Number(k) - 1])
        }
        return
      }
      // Backspace never navigates away from the editor, even with nothing selected.
      if (['delete', 'backspace'].includes(k)) e.preventDefault()
      if (['delete', 'backspace'].includes(k) && ids.length) {
        e.preventDefault()
        act('delete')
      } else if (['delete', 'backspace'].includes(k) && note) {
        e.preventDefault()
        deleteNote(note)
      } else if (['delete', 'backspace'].includes(k) && mask) {
        e.preventDefault()
        deleteMask(mask)
      }
      if (k.startsWith('arrow') && ids.length) {
        e.preventDefault()
        let d = e.shiftKey ? 10 : 1
        const move = new Set(members())
        if (selected.some((o) => o.locked)) return
        commit({
          items: items.map((o) =>
            move.has(o)
              ? {
                  ...o,
                  x: o.x + (k === 'arrowright' ? d : k === 'arrowleft' ? -d : 0),
                  y: o.y + (k === 'arrowdown' ? d : k === 'arrowup' ? -d : 0),
                }
              : o,
          ),
        })
      }
      let t = {
        v: 'select',
        h: 'pan',
        p: 'pen',
        e: 'eraser',
        l: 'lasso',
        r: 'rect',
        o: 'ellipse',
        t: 'text',
        a: 'arrow',
        n: 'annotate',
        x: 'redact', // M6
      }[k]
      if (t === 'redact' && (guest || !intent)) t = null // M6
      if (t) selectTool(t)
      if (k === 'f') focusOn()
      if (k === '0' && !locked) fit()
      if (k === '+' || k === '=') zoom(cam.z * 1.2)
      if (k === '-') zoom(cam.z / 1.2)
    }
    function release(e) {
      if (e.key === ' ') state.space = false
    }
    function copy(e) {
      if (batch || reviewing) return // M12: reviewing
      if (ids.length && !editor && !e.target.matches('input,textarea')) {
        e.preventDefault()
        clipboard.current = members()
        e.clipboardData.setData('text/plain', selected.map((o) => o.text || o.name || o.type).join('\n'))
        e.clipboardData.setData('application/x-crackup', 'copy')
        if (e.type === 'cut') act('delete')
      }
    }
    function paste(e) {
      if (batch || reviewing) return // M12: reviewing
      if (editor || e.target.matches('textarea,input')) return
      const data = e.clipboardData
      if (data.files.length) importImages(data.files)
      else if (data.getData('application/x-crackup') && clipboard.current) add(duplicate(clipboard.current))
      else if (data.getData('text/plain')) textAt(world(viewport()), data.getData('text/plain'))
    }
    const all = { keydown: key, keyup: release, copy, cut: copy, paste }
    for (let k in all) window.addEventListener(k, all[k])
    return () => {
      for (let k in all) window.removeEventListener(k, all[k])
    }
  })
  // Focus Mode on a screen shows only its focus set.
  const shown = ghost?.items || items
  const display = useMemo(
    () => (focus?.set ? shown.filter((o) => focus.set.items.has(String(o.id))) : shown),
    [shown, focus],
  )
  const planes = useMemo(() => (display.length >= 2000 ? ordered(display) : null), [display])
  const bg = {
    ...gridStyle(settings.step, cam),
    backgroundImage:
      settings.grid === 'Dots'
        ? 'radial-gradient(' + settings.gridColor + 'bb 0.9px,transparent 1.2px)'
        : settings.grid === 'Lines'
          ? 'linear-gradient(' +
            settings.gridColor +
            '55 1px,transparent 1px),linear-gradient(90deg,' +
            settings.gridColor +
            '55 1px,transparent 1px)'
          : 'none',
  }
  return (
    <main
      onClick={(event) => {
        // Pointer toolbar activation returns shortcuts to the canvas. Keep keyboard focus for roving navigation.
        const button = event.target.closest('.dock button')
        if (event.detail > 0 && button && document.activeElement === button) button.blur()
      }}
      className={'studio ' + (guest ? 'guest-editor ' : '') + (focus ? 'focus' : '')}
    >
      {!focus && <Header E={E} />}
      {reviewing && intent && (
        <ReviewMode project={project} owner onSave={saveReviews} onExit={() => setReviewing(false)} />
      )}
      <section
        className="stage"
        style={{ backgroundColor: settings.background }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          let r = canvas.current.getBoundingClientRect(),
            p = world({ x: e.clientX - r.left, y: e.clientY - r.top })
          if (e.dataTransfer.files.length) importImages(e.dataTransfer.files, p)
          else if (e.dataTransfer.getData('crackup')) insert(JSON.parse(e.dataTransfer.getData('crackup')), p)
          else if (e.dataTransfer.getData('text/plain')) textAt(p, e.dataTransfer.getData('text/plain'))
        }}
      >
        <div ref={camera.grid} className="grid-paper" style={bg} aria-hidden="true" />
        <div className="surface" {...events}>
          {planes && (
            <svg className="layout-plane" width="100%" height="100%">
              <g transform={matrix(cam)}>
                <Layout
                  frames={planes.frames}
                  objects={planes.objects}
                  scope="main"
                  guides={settings}
                  mask={settings.mask}
                />
              </g>
            </svg>
          )}
          <svg
            className={planes ? 'board ink-plane' : 'board'}
            aria-label="Wireframe canvas"
            ref={canvas}
            onPointerOver={(e) => hoverAt(e.target)}
            onPointerLeave={() => highlight(null)}
            width="100%"
            height="100%"
            style={{
              cursor:
                tool === 'pan'
                  ? 'grab'
                  : tool === 'select'
                    ? 'default'
                    : tool === 'text'
                      ? 'text'
                      : 'crosshair',
            }}
          >
            <g transform={matrix(cam)}>
              {planes ? (
                <InkLayer ink={planes.ink} />
              ) : (
                <Scene items={display} mask={settings.mask} guides={settings} />
              )}
              {/* Frame labels, hotspots and links stay above annotation badges. */}
              <MaskLayer E={E} display={display} ghost={ghost} />
              <NoteLayer E={E} display={display} ghost={ghost} />
              <RefLayer E={E} display={display} />
              <ScreenHalos E={E} display={display} />
              <ComponentLayer E={E} display={display} />
              <Connections E={E} display={display} />
              <Selection E={E} display={display} />
              <g pointerEvents="none">
                {ghost?.ink && <Item o={ghost.ink} />}
                {ghost?.box && (
                  <rect
                    x={ghost.box.x}
                    y={ghost.box.y}
                    width={ghost.box.w}
                    height={ghost.box.h}
                    fill="#9052fc22"
                    stroke={purple}
                  />
                )}
                {ghost?.link && (
                  <line
                    className="link-ghost"
                    x1={ghost.link.from.x}
                    y1={ghost.link.from.y}
                    x2={ghost.link.to.x}
                    y2={ghost.link.to.y}
                    stroke="#0e7490"
                    strokeWidth={2 / cam.z}
                    strokeDasharray={`${6 / cam.z} ${4 / cam.z}`}
                  />
                )}
                {ghost?.lasso && (
                  <polygon points={ghost.lasso} stroke={purple} strokeDasharray="6 5" fill="#9052fc22" />
                )}
                {(penTools.includes(tool) ||
                  tool === 'eraser' ||
                  (tool === 'select' && settings.autoPen)) && (
                  <circle
                    ref={hoverDot}
                    visibility="hidden"
                    r={Math.max(3 / cam.z, style.size / 2)}
                    fill={tool === 'eraser' ? '#ffffffbb' : color + '77'}
                    stroke={black}
                    strokeWidth={1 / cam.z}
                  />
                )}
              </g>
            </g>
          </svg>
        </div>
        <LiveInk canvas={live} tip={predictedTip} />
        {E.pad.phase === 'live' && (
          <>
            <canvas className="live remote-ink" ref={E.pad.live} />
            <span hidden className="pad-tip" ref={E.pad.tip} />
            {E.pad.stalled && (
              <div className="pad-stalled" role="status">
                The iPad is not responding. Reconnecting…
              </div>
            )}
          </>
        )}
        {editor && (
          <textarea
            ref={textInput}
            key={editor.id}
            autoFocus
            className="editor"
            aria-label="Text content"
            placeholder="Write or type"
            style={{
              left: cam.x + editor.x * cam.z,
              top: cam.y + editor.y * cam.z,
              width: Math.max(130, editor.w * cam.z),
              fontSize: Math.max(16, editor.fontSize * cam.z),
              fontFamily: editor.font,
              minHeight: Math.max(editor.h * cam.z, 56),
              fontWeight: editor.bold ? 700 : 400,
            }}
            defaultValue={editor.text}
            onBlur={(e) => finishEdit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') edit(null)
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
          />
        )}
        {!focus && <Toolbar E={E} />}
        {draft && <ActionBar E={E} key={draft.key} />}
        {pill && items.some((o) => String(o.id) === pill.id) && !draft && !linkDraft && (
          <PromotePill pill={pill} cam={cam} onAccept={acceptPill} onDismiss={() => setPill(null)} />
        )}
        {linkDraft && <LinkBar E={E} key={linkDraft.key} />}
        <Overlays E={E} />
        {panel && !focus && <Panel E={E} key={panel} />}
        {tour && !guest && tour(E)}
      </section>
      <input
        hidden
        ref={photo}
        type="file"
        multiple
        accept="image/*"
        onChange={(e) => {
          importImages(e.target.files)
          e.target.value = ''
        }}
      />
      {batch && <ImageImport batch={batch} close={() => setBatch(null)} place={placeImages} notify={notify} />}
      {preview && <Preview E={E} />}
      {busy && (
        <svg ref={exportNode} className="exportArt" xmlns="http://www.w3.org/2000/svg">
          <Scenery />
          <Scene items={items} mask={settings.mask} scope="exp" />
          <MaskExport items={items} intent={intent} mask={settings.mask} />
        </svg>
      )}
    </main>
  )
}
if (import.meta.env.DEV && location.search === '?ui-test') {
  import('@ui-sdk/react/agent').then(({ createAgent }) => {
    window.testAgent = createAgent()
  })
}
async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('layers-test')) {
    const { LayerFixtures } = await import('./LayerFixtures')
    createRoot(document.getElementById('root')).render(
      <FontProvider><LayerFixtures Editor={Editor} /></FontProvider>,
    )
    return
  }
  // ?pad without a fragment is the pad's Home Screen start address.
  const padPage = location.hash === '#pad' || location.hash.startsWith('#pad=')
  if (padPage || new URLSearchParams(location.search).has('pad')) {
    document.documentElement.classList.add('pad-page')
    // Add to Home Screen then installs the pad, not the editor. The pad pads
    // its toolbars by the safe area, so it can draw under the status bar.
    document.querySelector('link[rel=manifest]')?.setAttribute('href', '/pad.webmanifest')
    document
      .querySelector('meta[name=apple-mobile-web-app-status-bar-style]')
      ?.setAttribute('content', 'black-translucent')
    const { DrawingPad } = await import('./DrawingPad')
    createRoot(document.getElementById('root')).render(
      <FontProvider>
        <DrawingPad Editor={Editor} secret={location.hash.slice(5)} />
      </FontProvider>,
    )
    return
  }
  // /pair bypasses older workers that always serve a cached root document.
  const pairing = /^\/pair\/?$/.test(location.pathname)
  if (pairing) history.replaceState(null, '', '/')
  const library = await loadLibrary()
  // A first visit opens the Visual direction demo, with Trail Finder beside it.
  // An existing library is used exactly as saved.
  const classic = read(firstRunKey) === 'classic'
  const examples = library ? [] : [trails()]
  if (!library && !classic) {
    const demo = await createDemo().catch((err) => {
      console.warn('The demo sketch could not be drawn: ' + err.message)
      return null
    })
    if (demo) examples.unshift(demo)
  }
  createRoot(document.getElementById('root')).render(
    <FontProvider>
      <App
        pairing={pairing}
        initial={library?.projects ?? examples}
        savedCloud={library?.cloud}
        example={examples}
        firstVisit={!library && !classic && !read(tourKey)}
      />
    </FontProvider>,
  )
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // Let the initial document and its subresources finish before downloading the offline library.
    const enableOffline = () =>
      navigator.serviceWorker.register('/sw.js').catch(() => console.warn('Offline cache unavailable'))
    if (document.readyState === 'complete') enableOffline()
    else window.addEventListener('load', enableOffline, { once: true })
  }
}
start()
