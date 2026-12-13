import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Copy, Tablet, Unplug } from 'lucide-react'
import { penTools, uid, clamp } from './model'
import { recognized, toInk } from './input'
import { startPreview } from './liveInk'
import { startErase, erase, erasedItems } from './eraser'
import { connectPad, invite } from './padLink'
import './pad.css'

const finite = (v, max = 1e7) => Number.isFinite(v) && Math.abs(v) <= max
function check(test) {
  if (!test) throw Error('Invalid pad input')
}

function clear(s) {
  s.draft?.preview?.clear()
  s.draft = null
  if (s.tip.current) s.tip.current.hidden = true
}

function receive(s, m) {
  const e = s.editor
  if (m.type === 'cancel') {
    clear(s)
    return
  }
  if (m.type === 'view') {
    if (e.locked || e.camera.live.dragging()) return
    const { x, y, scale } = m
    check(finite(x) && finite(y) && finite(scale, 100) && scale > 0)
    const { clientWidth: w, clientHeight: h } = e.canvas.current
    const z = clamp(scale * Math.min(w, h), 0.04, 6)
    e.setCam({ x: w / 2 - x * z, y: h / 2 - y * z, z })
    e.camera.settle()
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
    s.draft = { tool, size, color, opacity, points: [], cam: e.camera.live.cam }
  }
  const d = s.draft
  if (!d) return
  check(Array.isArray(m.samples) && d.points.length + m.samples.length <= 100000)
  for (const p of m.samples) {
    check(finite(p.x) && finite(p.y))
    const pt = { x: p.x, y: p.y, pointerType: p.pointerType === 'pen' ? 'pen' : 'touch' }
    for (const key of ['pressure', 'tiltX', 'tiltY', 'twist']) if (finite(p[key], 360)) pt[key] = p[key]
    d.points.push(pt)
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
  let items
  if (d.tool === 'eraser') {
    const eraser = { points: [d.points[0]], start: e.items }
    startErase(eraser, e.items, d.size / 2, { partial: e.settings.partial })
    for (const sample of d.points) erase(eraser, sample, () => {})
    if (eraser.raf != null) cancelAnimationFrame(eraser.raf)
    if (eraser.changes.size) items = erasedItems(eraser)
  } else {
    const mark = (m.shape && recognized(d)) || toInk(d.points, d.tool, d.size, d.color, d.opacity)
    items = [...e.items, { ...mark, id: uid() }]
  }
  if (items) flushSync(() => e.commit({ items }))
  s.send({ type: 'ack', id: m.id })
}

function share(s) {
  if (!s.send) return
  const { items, settings, cam, canvas, project, locked, history } = s.editor
  const before = s.items || []
  if (items !== s.items || settings !== s.settings || project.name !== s.name || s.locked !== locked) {
    // Send only changed layers. Unchanged image data stays on the tablet.
    const patch = []
    items.forEach((item, i) => {
      if (item !== before[i]) patch.push([i, item])
    })
    s.send({
      type: 'scene',
      name: project.name,
      settings,
      locked,
      patch,
      count: items.length,
      undo: !!history.past.length,
      redo: !!history.future.length,
    })
    Object.assign(s, { items, settings, name: project.name, locked })
  }
  const { clientWidth: w, clientHeight: h } = canvas.current
  if (w && h && (s.cam !== cam || s.w !== w || s.h !== h)) {
    s.send({
      type: 'view',
      x: (w / 2 - cam.x) / cam.z,
      y: (h / 2 - cam.y) / cam.z,
      scale: cam.z / Math.min(w, h),
    })
    Object.assign(s, { cam, w, h })
  }
}

export function usePadHost(editor) {
  const [state, set] = useState({ phase: 'idle' })
  const live = useRef(),
    tip = useRef()
  const s = useRef({ live, tip }).current
  s.editor = editor
  useLayoutEffect(() => {
    share(s)
  })
  useEffect(() => {
    s.mounted = true
    const resize = () => share(s)
    window.addEventListener('resize', resize)
    return () => {
      s.mounted = false
      window.removeEventListener('resize', resize)
      s.close?.()
    }
  }, [s])
  function start() {
    s.close?.()
    const secret = invite()
    const url = location.origin + location.pathname + '?pad#pad=' + secret
    s.close = connectPad({
      host: true,
      secret,
      status(phase, error) {
        if (phase !== 'live') {
          clear(s)
          s.send = s.items = s.cam = null
        }
        if (!s.mounted) return
        set({ phase, error, url: phase === 'waiting' ? url : null })
        if (phase === 'error') s.editor.notify(error)
        if (phase === 'live') {
          s.editor.setPanel(null)
          s.editor.notify('Drawing pad connected')
        }
      },
      receive: (m) => receive(s, m),
      ready(send) {
        s.send = send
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
        <p>
          The iPad can view this sketch, draw, erase, move the canvas and undo edits. Closing this sketch ends
          the connection.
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
            expires in 3 minutes.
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
          <Tablet size={36} color="#813de7" />
          <strong>Draw here from your iPad</strong>
          <p>
            Use Chrome on your Mac and join the same Wi-Fi on both devices. Scan a code to draw on this sketch
            with Apple Pencil.
          </p>
          <p>
            The link shares the entire sketch, including hidden layers, and allows edits. Keep it private.
          </p>
          {pad.error && <p role="alert">{pad.error}</p>}
          <button className="pair-action" onClick={pad.start}>
            {pad.error ? 'Make a new link' : 'Create pairing code'}
          </button>
        </>
      )}
      {['preparing', 'waiting', 'connecting'].includes(phase) && (
        <button onClick={pad.stop}>Cancel pairing</button>
      )}
    </div>
  )
}
