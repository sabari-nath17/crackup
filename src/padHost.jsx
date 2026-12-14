import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Copy, RotateCw, Unplug } from 'lucide-react'
import { penTools, uid, clamp } from './model'
import { recognized, toInk } from './input'
import { startPreview } from './liveInk'
import { startErase, erase, rebaseErase } from './eraser'
import { connectPad, invite, mismatch } from './padLink'
import { padStats } from './padStats'
import { applyDelta, canvasPrefs, editDelta, mergeItems } from './padEdits'
import { intentOps, mergeOps } from './padIntent'
// M11 pad intent sync: see share() and apply()
import './pad.css'

const finite = (v, max = 1e7) => Number.isFinite(v) && Math.abs(v) <= max
function check(test) {
  if (!test) throw Error('Invalid pad input')
}

function clear(s) {
  if (s.draft?.eraser?.raf != null) cancelAnimationFrame(s.draft.eraser.raf)
  s.draft?.preview?.clear()
  s.draft = null
  if (s.tip.current) s.tip.current.hidden = true
}

function receive(s, m) {
  const e = s.editor
  if (m.type === 'studio') {
    // The pad is ready. Send the current view again in case the first one
    // overtook the handshake.
    s.compact = true
    s.cam = s.shown = null
    share(s)
    return
  }
  if (m.type === 'edit') {
    const refuse = (reason) => {
      s.dead.add(m.seq)
      s.send({ type: 'rejected', seq: m.seq, reason })
    }
    if (!Number.isSafeInteger(m.seq)) return refuse()
    // A repeated request is idempotent.
    if (s.done.has('e' + m.seq) || s.held.some((o) => o.seq === m.seq)) return
    // Rebuild the document this edit was made on: the tablet's own result of
    // its previous edit, or the scene it last confirmed. Each held edit is
    // replayed against that base later, so edits made while the Mac is busy
    // survive independently.
    if (s.dead.has(m.parent)) return refuse()
    const base = m.parent != null ? s.targets.get(m.parent) : s.shared.get(m.revision)
    if (!base) return refuse()
    try {
      m.changes = applyDelta(base, m.delta)
    } catch {
      return refuse()
    }
    m.base = base
    remember(s.targets, m.seq, { ...base, ...m.changes })
    s.held.push(m)
    drain(s)
    return
  }
  if (m.type === 'intentSync') {
    // The pad refused an intent message: send the whole intent again.
    s.intent = null
    share(s)
    return
  }
  if (m.type === 'canvas') {
    const changes = canvasPrefs(m.changes)
    if (Object.keys(changes).length) flushSync(() => e.prefs(changes))
    return
  }
  if (m.type === 'lock') {
    if (typeof m.locked === 'boolean') flushSync(() => e.setLocked(m.locked))
    return
  }
  if (m.type === 'cancel') {
    clear(s)
    return
  }
  if (m.type === 'view') {
    if (e.locked || e.camera.live.dragging()) return
    const { x, y, scale } = m
    check(finite(x) && finite(y) && finite(scale, 100) && scale > 0)
    s.shown = { x, y, scale }
    const { clientWidth: w, clientHeight: h } = e.canvas.current
    const z = clamp(scale * Math.min(w, h), 0.04, 6)
    e.setCam({ x: w / 2 - x * z, y: h / 2 - y * z, z })
    if (m.preview) {
      clearTimeout(e.camera.live.timer)
      e.camera.live.timer = setTimeout(e.camera.settle, 150)
    } else e.camera.settle()
    return
  }
  if (['undo', 'redo', 'fit'].includes(m.type)) {
    clear(s)
    if (!e.camera.live.dragging() && !e.textInput.current && !(m.type === 'fit' && e.locked))
      flushSync(() => e[m.type]())
    return
  }
  if (m.type === 'begin') {
    clear(s)
    const { tool, size, color, opacity } = m
    check(penTools.includes(tool) || tool === 'eraser')
    check(
      finite(size, 150) &&
        size >= 0.5 &&
        finite(opacity, 1) &&
        opacity >= 0 &&
        typeof color === 'string' &&
        /^#[0-9a-f]{6}$/i.test(color),
    )
    s.draft = { tool, size, color, opacity, partial: m.partial === true, points: [], cam: e.camera.live.cam }
  }
  const d = s.draft
  if (!d) return
  check(Array.isArray(m.samples) && d.points.length + m.samples.length <= 100000)
  for (const p of m.samples) {
    check(finite(p.x) && finite(p.y))
    const pt = { x: p.x, y: p.y, pointerType: p.pointerType === 'pen' ? 'pen' : 'touch' }
    for (const key of ['pressure', 'tiltX', 'tiltY', 'twist']) if (finite(p[key], 360)) pt[key] = p[key]
    d.points.push(pt)
    // Erase as samples arrive so lifting the pen does not replay the whole
    // gesture in one long task. The host has no preview, so no callback.
    if (d.tool === 'eraser') {
      if (!d.eraser) {
        d.eraser = { points: [pt], start: e.items }
        startErase(d.eraser, e.items, d.size / 2, { partial: d.partial })
      }
      erase(d.eraser, pt)
    }
  }
  if (finite(m.pressure, 1)) d.points[0].pressure = m.pressure
  const point = d.points.at(-1)
  check(!!point)
  const cam = e.camera.live.cam
  if (s.tip.current) {
    const tip = s.tip.current
    tip.hidden = false
    tip.style.transform =
      'translate(' +
      (point.x * cam.z + cam.x) +
      'px,' +
      (point.y * cam.z + cam.y) +
      'px) translate(-50%,-50%)'
    tip.style.width = tip.style.height = Math.max(9, d.size * cam.z) + 'px'
  }
  if (m.type !== 'finish') {
    if (d.tool !== 'eraser') {
      if (cam !== d.cam) {
        d.preview?.clear()
        d.preview = null
        d.cam = cam
      }
      d.preview ??= startPreview(s.live.current, e.canvas.current.getBoundingClientRect(), d)
      d.preview?.schedule()
    }
    return
  }
  clear(s)
  // A retried finish for a committed stroke only needs its acknowledgement.
  if (s.done.has('f' + m.id)) return s.send({ type: 'ack', id: m.id })
  const t = performance.now()
  let items,
    pendingStroke
  if (d.tool === 'eraser') {
    // Rebase onto the current layers instead of replaying the whole sweep.
    const result = d.eraser && rebaseErase(d.eraser, e.items)
    if (result?.changed) items = result.items
    if (result?.skipped) e.notify('Layers locked or hidden during the iPad erase were kept.')
  } else {
    const mark = (m.shape && recognized(d)) || toInk(d.points, d.tool, d.size, d.color, d.opacity)
    const id = uid()
    items = [...e.items, { ...mark, id }]
    pendingStroke = [d.points, id]
  }
  if (m.id != null) s.done.add('f' + m.id)
  // The acknowledgement travels inside the resulting scene message, so the pad
  // retires its temporary mark in the same render that shows the Mac copy.
  s.ack = m.id
  if (items) flushSync(() => e.commit({ items }))
  if (s.ack != null) s.send({ type: 'ack', id: s.ack })
  s.ack = null
  // M11: a pad circle or arrow offers its promotion on the Mac.
  if (items && pendingStroke) e.strokeDone?.(...pendingStroke)
  s.stats?.time('lift', performance.now() - t)
}

const busy = (e) => e.camera.live.dragging() || !!e.textInput.current || !!e.busy

// Apply held Studio edits in order once the Mac is idle. An edit whose base is
// still current applies as sent. Otherwise it is merged with the Mac's newer
// changes, and the pad hears that its copy was replaced, including conflicts.
function drain(s) {
  const e = s.editor
  clearTimeout(s.waiting)
  s.waiting = null
  while (s.held.length) {
    if (!s.send) return (s.held.length = 0)
    if (busy(e)) {
      // A pad without held edits expects the old immediate refusal.
      if (!s.caps?.hold) {
        const m = s.held.shift()
        s.dead.add(m.seq)
        s.send({ type: 'rejected', seq: m.seq, busy: true })
        continue
      }
      if (s.told !== s.held[0].seq) s.send({ type: 'busy', seq: (s.told = s.held[0].seq) })
      s.waiting = setTimeout(() => drain(s), 200)
      return
    }
    const m = s.held.shift()
    // An edit built on a refused edit is refused too, exactly as the pad
    // discards it, whenever it arrived.
    if (m.parent != null && s.dead.has(m.parent)) {
      s.dead.add(m.seq)
      s.send({ type: 'rejected', seq: m.seq, dependent: true })
      continue
    }
    apply(s, m)
  }
}

const fields = ['name', 'start', 'textStyles']
function remember(map, key, value) {
  map.set(key, value)
  if (map.size > 32) map.delete(map.keys().next().value)
}

// Apply one held edit. If the Mac's sketch is still the edit's base, apply it
// exactly. Otherwise merge it by layer id. Either way it gets its own
// acknowledgement and its own undo entry. Merged acknowledgements carry the
// resulting layers and the ids that conflicted.
function apply(s, m) {
  const e = s.editor,
    current = e.project
  let changes = m.changes,
    conflicts = null
  if (current.items !== m.base.items || fields.some((k) => current[k] !== m.base[k])) {
    const result = mergeItems(m.base, m.changes, current)
    if (result.over) {
      s.dead.add(m.seq)
      return s.send({ type: 'rejected', seq: m.seq, reason: 'limit' })
    }
    changes = result.changes
    conflicts = result.conflicts
  } else if ((changes.items?.length ?? 0) > 20000) {
    s.dead.add(m.seq)
    return s.send({ type: 'rejected', seq: m.seq, reason: 'limit' })
  }
  // M11: pad intent edits merge by record id against the intent the Mac holds
  // now, then the shared guard decides. A refusal rejects the whole edit.
  let padIntent = null,
    failed = false
  if (changes.intentOps) {
    const { intentOps: ops, ...rest } = changes
    changes = rest
    if (!e.intent) {
      s.dead.add(m.seq)
      return s.send({ type: 'rejected', seq: m.seq })
    }
    const merged = mergeOps(e.intent, ops, m.base.intent || null)
    padIntent = m.changes.intent
    if (merged.conflicts.length) conflicts = [...(conflicts || []), ...merged.conflicts]
    changes = { ...changes, intent: merged.intent }
  }
  s.done.add('e' + m.seq)
  s.previous = s.receipt = m.seq
  s.merged = conflicts
  // An exact acceptance leaves the pad holding its own result already.
  const prior = s.intent
  if (padIntent && !conflicts?.length) s.intent = padIntent
  try {
    if (!Object.keys(changes).length) share(s)
    else
      flushSync(() => {
        if (changes.items && e.ids.length) {
          const ids = new Set(changes.items.filter((o) => !o.hidden).map((o) => o.id))
          e.select(e.ids.filter((id) => ids.has(id)))
        }
        if (!e.commit(changes) && changes.intent) failed = true
      })
  } finally {
    s.receipt = undefined
    s.merged = null
  }
  if (failed) {
    // The guard refused the intent (budget, survival): nothing was committed.
    s.dead.add(m.seq)
    s.done.delete('e' + m.seq)
    s.intent = prior
    s.send({ type: 'rejected', seq: m.seq })
  }
}

function share(s) {
  if (!s.send) return
  const { items, settings, cam, canvas, project, locked, history } = s.editor
  const before = s.items || []
  const edited =
    items !== s.items ||
    project.name !== s.name ||
    project.start !== s.start ||
    project.textStyles !== s.textStyles ||
    s.receipt != null ||
    (s.caps?.intent && s.editor.intent && s.editor.intent !== s.intentSeen)
  if (edited || settings !== s.settings || s.locked !== locked) {
    if (edited) s.revision = (s.revision || 0) + 1
    // Send only changed layers. Unchanged image data stays on the tablet.
    // The sender already owns all accepted bytes. Acknowledgements contain
    // no layers. Host-side moves reference the previous array by index.
    let patch = []
    if ((s.receipt == null || s.merged) && before !== items) {
      if (s.compact) patch = editDelta({ items: before }, { items })?.patch || []
      else
        items.forEach((item, i) => {
          if (item !== before[i]) patch.push([i, item])
        })
    }
    // M11: the pad holds `s.intent`. Send the difference, or everything the
    // first time and after the pad asked again. Never to a peer without the capability.
    let intent
    const now = s.caps?.intent ? s.editor.intent : null
    if (now && now !== s.intent) {
      const ops = s.intent && intentOps(s.intent, now)
      intent = s.intent ? (ops ? { ops } : undefined) : { full: now }
      s.intent = now
    }
    s.intentSeen = now
    s.send({
      type: 'scene',
      intent,
      ack: s.ack ?? undefined,
      revision: s.revision,
      receipt: s.receipt,
      merged: s.merged ? true : undefined,
      conflicts: s.merged?.length ? s.merged : undefined,
      start: project.start,
      textStyles: project.textStyles,
      name: project.name,
      settings,
      locked,
      patch,
      count: items.length,
      undo: !!history.past.length,
      redo: !!history.future.length,
    })
    s.ack = null
    // Held edits can be based on any recent scene the pad confirmed.
    remember(s.shared, s.revision, {
      items,
      name: project.name,
      start: project.start,
      textStyles: project.textStyles,
      intent: now,
    })
    Object.assign(s, {
      items,
      settings,
      name: project.name,
      start: project.start,
      textStyles: project.textStyles,
      locked,
    })
  }
  const { clientWidth: w, clientHeight: h } = canvas.current
  if (w && h && (s.cam !== cam || s.w !== w || s.h !== h)) {
    const view = {
      type: 'view',
      x: (w / 2 - cam.x) / cam.z,
      y: (h / 2 - cam.y) / cam.z,
      scale: cam.z / Math.min(w, h),
    }
    // s.shown is the view the pad is known to display: the one it last sent,
    // or the one last sent to it. Skip only an exact repeat of that.
    const v = s.shown,
      near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
    if (!(v && near(v.x, view.x) && near(v.y, view.y) && near(v.scale, view.scale))) {
      s.send(view)
      // A pad mid-stroke applies the view only after lift, so do not assume
      // it shows this one until then.
      s.shown = s.draft ? null : view
    }
    Object.assign(s, { cam, w, h })
  }
}

// For tests: the message handler and the held-edit drain, without React.
export const hostInternals = { receive, drain }

export function usePadHost(editor) {
  const [state, set] = useState({ phase: 'idle' })
  const live = useRef(),
    tip = useRef()
  const s = useRef({
    live,
    tip,
    held: [],
    done: new Set(),
    dead: new Set(),
    shared: new Map(),
    targets: new Map(),
  }).current
  s.editor = editor
  useLayoutEffect(() => {
    share(s)
    // A finished text edit or export frees held iPad edits. Not from inside
    // React's commit: drain() commits itself.
    if (s.held.length && !s.waiting) s.waiting = setTimeout(() => drain(s), 0)
  })
  useEffect(() => {
    s.mounted = true
    const resize = () => share(s)
    window.addEventListener('resize', resize)
    return () => {
      s.mounted = false
      window.removeEventListener('resize', resize)
      s.close?.()
      s.stats?.stop()
    }
  }, [s])
  function start() {
    s.close?.()
    const secret = invite()
    const url = location.origin + location.pathname + '?pad#pad=' + secret
    s.stats?.stop()
    s.stats = padStats()
    s.close = connectPad({
      host: true,
      stats: s.stats,
      secret,
      status(phase, error) {
        if (phase !== 'live') {
          clear(s)
          clearTimeout(s.waiting)
          s.send = s.items = s.cam = s.previous = s.shown = s.ack = s.told = s.intent = s.intentSeen = null
          s.held = []
          s.done = new Set()
          s.dead = new Set()
          s.shared = new Map()
          s.targets = new Map()
          s.caps = null
          s.compact = false
          if (phase === 'error' || phase === 'idle') s.stats?.stop()
        }
        if (!s.mounted) return
        set({ phase, error, url: phase === 'waiting' ? url : null })
        if (phase === 'error') s.editor.notify(error)
        if (phase === 'live') {
          s.editor.setPanel(null)
          s.editor.notify('Drawing pad connected')
        }
      },
      health: (stalled) => s.mounted && set((v) => ({ ...v, stalled })),
      receive: (m) => receive(s, m),
      ready(send, caps) {
        s.send = send
        s.caps = caps
        share(s)
      },
    })
  }
  return { ...state, start, stop: () => s.close?.(), live, tip }
}

export function PadPairing({ pad }) {
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const { phase, url } = pad
  useEffect(() => {
    let off = false
    setQr('')
    setCopied(false)
    if (url)
      import('qrcode')
        .then((q) => q.default.toDataURL(url, { width: 464, margin: 4, color: { dark: '#24193d' } }))
        .then((data) => {
          if (!off) setQr(data)
        })
        .catch(() => {})
    return () => {
      off = true
    }
  }, [url])
  if (phase === 'live')
    return (
      <div className="pairing">
        <strong>
          <i /> Drawing pad connected
        </strong>
        {pad.stalled && <p role="status">The iPad is not responding. Waiting for it to reconnect…</p>}
        <p>
          The iPad can draw, add templates, edit layers and preview this sketch. Closing this sketch ends the
          connection.
        </p>
        <button className="pair-action" onClick={pad.stop}>
          <Unplug size={18} />
          Disconnect iPad
        </button>
      </div>
    )
  return (
    <div className="pairing">
      {phase === 'waiting' ? (
        <>
          <strong>Scan with your iPad camera</strong>
          {qr && <img className="pair-qr" src={qr} alt="Scan to connect the drawing pad" />}
          <p>
            Open the link in Safari on the same Wi-Fi. Keep this tab open. This private link works once and
            expires in 3 minutes. In the Crackup Pad Home Screen app, paste the copied link instead.
          </p>
          <input aria-label="Pairing link" readOnly value={url} onFocus={(e) => e.target.select()} />
          <button
            className="pair-action"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url)
                setCopied(true)
              } catch {
                document.querySelector('.pairing input')?.focus()
              }
            }}
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
            {copied ? 'Link copied' : 'Copy pairing link'}
          </button>
        </>
      ) : phase === 'preparing' || phase === 'connecting' ? (
        <p role="status">
          {phase === 'preparing' ? 'Creating a private link…' : 'Connecting directly to the iPad…'}
        </p>
      ) : (
        <>
          <strong>Draw here from your iPad</strong>
          <p>Anyone with the code can view hidden layers and edit this sketch. Keep it private.</p>
          {pad.error && <p role="alert">{pad.error}</p>}
          {pad.error === mismatch && (
            <button className="pair-action" onClick={() => location.reload()}>
              <RotateCw size={18} />
              Reload this page
            </button>
          )}
          <button className="pair-action" onClick={pad.start}>
            {pad.error ? 'Make a new link' : 'Create pairing code'}
          </button>
          <p>
            Use Chrome on your Mac. Join the same Wi-Fi on both devices, then scan the code with your iPad.
          </p>
        </>
      )}
      {['preparing', 'waiting', 'connecting'].includes(phase) && (
        <button onClick={pad.stop}>Cancel pairing</button>
      )}
    </div>
  )
}
