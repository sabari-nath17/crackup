import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Undo2,
  Redo2,
  Maximize,
  Unplug,
  PenTool,
  Hand,
  Eraser,
  Tablet,
  Pointer,
  PenLine,
  Layers,
  Library,
  PanelsTopLeft,
  Expand,
  Shrink,
  ClipboardPaste,
  RotateCw,
} from 'lucide-react'
import { fullscreenHint, fullscreenSupported, installed, toggleFullscreen, useFullscreen } from './fullscreen'
import { restoreImage, studioQueue } from './padEdits'
import { connectPad, mismatch, pairingCode } from './padLink'
import { padStats } from './padStats'
// M11
import { receiveIntent, modeFlags, PadModes } from './padIntent'
import { PadModeBar } from './padModeBar'
import { validateProject } from './io'
import { Scene, Scenery, Item, LiveInk } from './art'
import { useCanvas } from './input'
import { useCamera, matrix, gridStyle, followView } from './camera'
import { penTools, purple, clamp } from './model'
import { initialStyle } from './toolStyle'

const empty = { items: [], settings: { step: 20, background: '#faf9ff' } }
const gutter = 12
export function DrawingPad({ secret, Editor }) {
  // Opening another invitation in the same Safari tab can be a fragment-only
  // navigation. Dispose the previous session and start with an empty mirror.
  const [key, setKey] = useState({ secret, n: 0 })
  useEffect(() => {
    const next = () => {
      if (location.hash.startsWith('#pad=')) setKey((k) => ({ secret: location.hash.slice(5), n: k.n + 1 }))
    }
    window.addEventListener('hashchange', next)
    return () => window.removeEventListener('hashchange', next)
  }, [])
  // A pasted link connects at once: the paste was the confirming tap.
  const pair = (code) => setKey((k) => ({ secret: code, n: k.n + 1, auto: true }))
  return <Session key={key.n} secret={key.secret} auto={key.auto} Editor={Editor} pair={pair} />
}

function Entry({ pair }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const submit = (value) => {
    const code = pairingCode(value)
    if (code) pair(code)
    else setError('Paste the whole pairing link from the Mac.')
  }
  return (
    <form
      className="pad-entry"
      onSubmit={(e) => {
        e.preventDefault()
        submit(text)
      }}
    >
      <input
        aria-label="Pairing link"
        placeholder="Paste the pairing link"
        value={text}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value)
          setError('')
        }}
      />
      {navigator.clipboard?.readText && (
        <button
          type="button"
          onClick={async () => {
            try {
              const value = await navigator.clipboard.readText()
              setText(value)
              submit(value)
            } catch {
              setError('Allow paste, or long-press the field and choose Paste.')
            }
          }}
        >
          <ClipboardPaste size={18} />
          Paste link
        </button>
      )}
      <button className="pair-action" type="submit" disabled={!text.trim()}>
        Connect to Mac
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function Session({ secret, auto, Editor, pair }) {
  const [status, setStatus] = useState({ phase: 'idle' })
  const [scene, setScene] = useState(empty)
  const [view, setView] = useState()
  const [ack, setAck] = useState(0)
  const [studio, openStudio] = useState(null)
  // M11: Mirrored shares the camera with the Mac, Independent keeps its own.
  const [independent, setIndependent] = useState(false)
  const [message, setMessage] = useState('')
  const [stalled, setStalled] = useState(false)
  const link = useRef({
    seq: 0,
    tools: { finger: true, penOnly: false, palmGuard: true, eraseObjects: false },
  }).current
  const notify = (text) => {
    clearTimeout(link.timer)
    setMessage(text)
    link.timer = setTimeout(() => setMessage(''), 3500 + Math.max(0, text.length - 60) * 40)
  }
  link.notify = notify
  useEffect(
    () => () => {
      clearTimeout(link.timer)
      link.stop?.()
      link.stats?.stop()
    },
    [link],
  )
  useEffect(() => {
    if (auto && secret && !link.stop) join()
  }, [])
  function join() {
    // Read ?paddiag before the address is cleaned up below.
    link.stats ??= padStats()
    // Avoid retaining a spent key in browser history. The pad never opens
    // the local project database or requests a cloud account.
    history.replaceState(null, '', location.pathname + '#pad')
    let items = []
    link.queue = studioQueue((m) => link.send?.(m), setScene, notify)
    link.stream = (type, d) => {
      // Only the live preview uses samples in Studio. The editor sends the final
      // geometry as a single undoable edit, including partial erase and shapes.
      if (type === 'finish' || type === 'cancel') {
        link.frame = cancelAnimationFrame(link.frame)
        return link.send?.({ type: 'cancel' })
      }
      if (d.tool === 'eraser') return
      if (type === 'move') {
        link.frame ??= requestAnimationFrame(() => {
          link.frame = null
          if (d.sent < d.points.length) link.stream('flush', d)
        })
        return
      }
      if (type === 'flush') type = 'move'
      const samples = d.points.slice(d.sent || 0)
      d.sent = d.points.length
      link.send?.({
        type,
        samples,
        pressure: d.p.pressure,
        tool: d.tool,
        size: d.size,
        color: d.color,
        opacity: d.opacity,
      })
    }
    link.stop = connectPad({
      host: false,
      secret,
      stats: link.stats,
      status: (phase, error) => {
        setStatus({ phase, error })
        if (phase !== 'live') {
          link.send = null
          setScene(empty)
          setView(null)
          setStalled(false)
          if (phase === 'error' || phase === 'idle') link.stats?.stop()
        }
      },
      health: setStalled,
      ready: (send, caps) => {
        link.send = send
        link.caps = caps
        link.intentFails = 0
        send({ type: 'studio' })
      },
      receive(m) {
        if (m.type === 'rejected') return link.queue.reject(m)
        if (m.type === 'busy') return link.queue.busy(m)
        const acked = (id) => {
          const t = link.finished?.get(id)
          if (t != null) link.stats?.time('ack', performance.now() - t)
          link.finished?.delete(id)
          setAck(id)
        }
        if (m.type === 'ack') return acked(m.id)
        if (m.type === 'view') {
          if (![m.x, m.y, m.scale].every(Number.isFinite) || m.scale <= 0) throw Error()
          setView(m)
          return
        }
        if (m.type !== 'scene' || !Number.isInteger(m.count) || m.count > 20000 || m.count < 0) throw Error()
        // Same task as the scene below, so React paints both in one render.
        if (Number.isSafeInteger(m.ack)) acked(m.ack)
        const previous = items
        // A merged acknowledgement carries layers like any other scene.
        const full = !m.receipt || m.merged === true
        if (full && (m.patch.length || m.count !== items.length)) items = items.slice(0, m.count)
        const changed = []
        for (const [i, o] of m.patch) {
          if (!Number.isInteger(i) || i < 0 || i >= m.count) throw Error()
          if (Number.isInteger(o)) {
            if (!previous[o]) throw Error()
            items[i] = previous[o]
          } else {
            // The pad already shows its own copy of a layer it just erased.
            // Keeping that object skips a second render of every cut stroke.
            const mine = link.mine?.get(o?.id)
            if (mine && sameLayer(mine, o)) {
              items[i] = mine
              continue
            }
            items[i] = restoreImage(previous, o)
            changed.push(items[i])
          }
        }
        validateProject({
          id: 'pad',
          name: m.name,
          updated: 0,
          settings: m.settings,
          start: m.start,
          textStyles: m.textStyles,
          items: changed,
        })
        if (full && (items.length !== m.count || items.includes(undefined))) throw Error()
        // M11: intent arrives as a full copy or as record operations, and only
        // from a peer that negotiated the capability. A refused message asks the
        // Mac for a fresh copy instead of showing anything unchecked.
        let intent = link.queue.confirmedIntent()
        if (link.caps?.intent && m.intent) {
          const result = receiveIntent(items, intent, m.intent)
          if (result.ok) {
            intent = result.intent
            link.intentFails = 0
          } else if (link.intentFails++ < 3) link.send?.({ type: 'intentSync' })
        }
        items = link.queue.scene({
          intent,
          items,
          name: m.name,
          start: m.start,
          textStyles: m.textStyles,
          settings: m.settings,
          locked: m.locked,
          undo: m.undo,
          redo: m.redo,
          revision: m.revision,
          receipt: m.receipt,
          merged: m.merged === true,
          conflicts: Array.isArray(m.conflicts) ? m.conflicts : undefined,
        })
      },
    })
  }
  if (status.phase === 'live' && view && scene !== empty) {
    link.independent = independent
    const switchMode = (panel) => {
      if (link.queue.pending) return notify('Finishing your edit on the Mac…')
      if (panel && !scene.revision) return notify('Reload Crackup on your Mac and pair again to use Studio.')
      openStudio(panel)
    }
    return (
      <>
        {studio ? (
          <Editor
            guest={link}
            remoteView={view}
            initialPanel={studio === 'edit' ? null : studio}
            project={{
              id: 'pad',
              updated: 0,
              name: scene.name,
              items: scene.items,
              start: scene.start,
              textStyles: scene.textStyles,
              settings: scene.settings,
              intent: scene.intent,
            }}
            remoteState={scene}
            notify={notify}
            back={() => switchMode(null)}
          />
        ) : (
          <Surface {...{ link, scene, view, ack, switchMode }} />
        )}
        <PadModeBar
          mode={!studio ? PadModes.DRAWING_COMPANION : independent ? PadModes.INDEPENDENT : PadModes.MIRRORED}
          onMode={(mode) => {
            const flags = modeFlags(mode)
            if (!flags.studio) return switchMode(null)
            setIndependent(!flags.shareCamera)
            if (!studio) switchMode('edit')
          }}
          queue={link.queue}
          intent={!!scene.intent}
        />
        {stalled && (
          <div className="pad-stalled" role="status">
            The Mac is not responding. Reconnecting…
          </div>
        )}
        {message && (
          <div className="toast" role="status">
            {message}
          </div>
        )}
      </>
    )
  }
  const start = status.phase === 'idle' && secret && !link.stop
  const fresh = status.phase === 'idle' && !secret
  const ended = status.phase === 'error' || (status.phase === 'idle' && !start)
  return (
    <main className="pad-welcome">
      <section>
        <Tablet size={42} color={purple} />
        <h1>{start || fresh ? 'iPad drawing pad' : ended ? 'Pad disconnected' : 'Connecting…'}</h1>
        <p>
          {start
            ? 'Draw with Apple Pencil or open Studio to add templates and edit layers. Your Mac saves the sketch. Keep both devices on the same Wi-Fi.'
            : fresh
              ? 'On the Mac, click Pair iPad, then Copy pairing link. Paste it here.'
              : ended
                ? status.error || 'Scan a new code from the Mac to reconnect.'
                : 'Keep this tab open while your Mac shares the sketch.'}
        </p>
        {start ? (
          <button className="pair-action" onClick={join}>
            Connect to Mac
          </button>
        ) : status.error === mismatch ? (
          <button className="pair-action" onClick={() => location.reload()}>
            <RotateCw size={18} />
            Reload this page
          </button>
        ) : ended ? (
          <>
            <Entry pair={pair} />
            {!installed() && (
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault()
                  location.replace('/')
                  location.reload()
                }}
              >
                Open Crackup
              </a>
            )}
          </>
        ) : (
          <button onClick={() => link.stop()}>Cancel</button>
        )}
      </section>
    </main>
  )
}

// Same keys and values. Nested values such as cuts compare as JSON.
function sameLayer(a, b) {
  if (!b || typeof b !== 'object') return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const k of keys) {
    const x = a[k],
      y = b[k]
    if (x === y) continue
    if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || JSON.stringify(x) !== JSON.stringify(y))
      return false
  }
  return true
}

function Surface({ link, scene, view, ack, switchMode }) {
  const canvas = useRef(),
    live = useRef(),
    predictedTip = useRef()
  const [cam, update] = useState({ x: 0, y: 0, z: 1 })
  const [tool, choose] = useState(link.ink || 'pen')
  const [color, setColor] = useState(link.color || purple)
  const [styles, setStyles] = useState(link.styles || {})
  const [finger, setFinger] = useState(link.tools.finger && !link.tools.penOnly)
  const [pending, setPending] = useState([])
  const full = useFullscreen()
  // Show a finished erase at once instead of the old strokes until the Mac's
  // copy arrives. The acknowledgement in that scene retires it.
  const [erased, setErased] = useState(null)
  const items = erased && erased.id > ack && erased.base === scene.items ? erased.items : scene.items
  const settings = { ...scene.settings, ...link.tools, finger, eraseObjects: false }
  const style = styles[tool] || initialStyle(tool)
  const send = (m) => link.send?.(m)
  const camera = useCamera(
    canvas,
    cam,
    (c) => {
      update(c)
      const { clientWidth: w, clientHeight: h } = canvas.current
      if (w && h)
        send({ type: 'view', x: (w / 2 - c.x) / c.z, y: (h / 2 - c.y) / c.z, scale: c.z / Math.min(w, h) })
    },
    settings.step,
    scene.locked,
    false,
  )
  camera.live.preview = link.send
  const action = (type) => () => send({ type })
  // Local ink never waits for the network. Moves are batched into one message
  // per display frame. Begin, finish and cancel go out at once, in order.
  function stream(type, d, shape) {
    if (type === 'move') {
      link.frame ??= requestAnimationFrame(() => {
        link.frame = null
        if (d.streaming && d.sent < d.points.length) stream('flush', d)
      })
      return
    }
    if (type === 'flush') type = 'move'
    else link.frame = cancelAnimationFrame(link.frame)
    if (type === 'cancel') {
      send({ type })
      return
    }
    if (type === 'begin') d.seq = ++link.seq
    const samples = d.points.slice(d.sent || 0)
    d.sent = d.points.length
    send({
      type,
      samples,
      id: d.seq,
      shape,
      pressure: d.p.pressure,
      ...(type === 'begin'
        ? {
            tool: d.tool,
            size: d.radius * 2 || d.size,
            color,
            opacity: style.opacity,
            partial: !!settings.partial,
          }
        : {}),
    })
    if (type === 'finish') {
      link.last = d.seq
      if (link.stats) (link.finished ??= new Map()).set(d.seq, performance.now())
    }
  }
  const { events, state, ghost, hoverDot } = useCanvas({
    canvas,
    live,
    predictedTip,
    camera,
    cam,
    tool,
    selectTool: choose,
    items,
    settings,
    stream,
    style,
    color,
    locked: scene.locked,
    ids: [],
    mode: 'Design',
    select: () => {},
    setCam: camera.move,
    undo: action('undo'),
    redo: action('redo'),
    setFocus: () => {},
    commit({ items: next }) {
      const id = link.last
      if (next.length > items.length) setPending((prev) => [...prev, { id, item: next.at(-1) }])
      else {
        const before = new Set(scene.items)
        link.mine = new Map()
        for (const o of next) if (!before.has(o)) link.mine.set(o.id, o)
        setErased({ id, items: next, base: scene.items })
      }
    },
    world: (p) => {
      const c = camera.live.cam
      return { x: (p.x - c.x) / c.z, y: (p.y - c.y) / c.z }
    },
  })
  useEffect(() => {
    setPending((prev) => prev.filter((o) => o.id > ack))
    setErased((prev) => (prev && prev.id > ack ? prev : null))
  }, [ack])
  camera.live.dragging = () => !!state.drag || state.touch.size > 0
  useLayoutEffect(
    () =>
      followView(camera.live.dragging, () => {
        const { clientWidth: w, clientHeight: h } = canvas.current
        const z = clamp(view.scale * Math.min(w, h), 0.04, 6)
        update({ x: w / 2 - view.x * z, y: h / 2 - view.y * z, z })
      }),
    [view],
  )
  const ink = penTools.includes(tool)
  const label = (t) => t[0].toUpperCase() + t.slice(1)
  const grid = settings.gridColor || '#b9afe3'
  return (
    <main className="studio pad-studio">
      <header className="pad-head">
        <strong>
          <i />
          {scene.name}
        </strong>
        <button className="pad-edit" aria-label="Studio" onClick={() => switchMode('edit')}>
          <PanelsTopLeft />
          <span>Studio</span>
        </button>
        <button aria-label="Layers" title="Layers" onClick={() => switchMode('layers')}>
          <Layers />
        </button>
        <button className="pad-library" aria-label="Open Library" onClick={() => switchMode('library')}>
          <Library />
          <span>Library</span>
        </button>
        <div className="pad-divider" />
        <button aria-label="Undo" disabled={!scene.undo} onClick={action('undo')}>
          <Undo2 />
        </button>
        <button aria-label="Redo" disabled={!scene.redo} onClick={action('redo')}>
          <Redo2 />
        </button>
        <button aria-label="Fit content" disabled={scene.locked} onClick={action('fit')}>
          <Maximize />
        </button>
        {!installed() && (
          <button
            className="pad-full"
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            title={full ? 'Exit full screen' : 'Full screen'}
            onClick={async () => {
              if (!fullscreenSupported() || !(await toggleFullscreen())) link.notify?.(fullscreenHint)
            }}
          >
            {full ? <Shrink /> : <Expand />}
            <span>{full ? 'Exit full screen' : 'Full screen'}</span>
          </button>
        )}
        <button onClick={() => link.stop()} aria-label="Disconnect">
          <Unplug />
          <span>Disconnect</span>
        </button>
      </header>
      <section className="stage" style={{ background: settings.background }}>
        <div
          ref={camera.grid}
          className="grid-paper"
          style={{
            ...gridStyle(settings.step, cam),
            backgroundImage:
              settings.grid === 'Dots'
                ? 'radial-gradient(' + grid + 'bb 0.9px,transparent 1.2px)'
                : settings.grid === 'Lines'
                  ? 'linear-gradient(' +
                    grid +
                    '55 1px,transparent 1px),linear-gradient(90deg,' +
                    grid +
                    '55 1px,transparent 1px)'
                  : 'none',
          }}
        />
        <div
          className="surface"
          {...events}
          onPointerDown={(e) => {
            // Touches that start in the edge gutter belong to the system's edge
            // gestures and the resting hand. A Pencil can start anywhere.
            const r = e.currentTarget.getBoundingClientRect()
            if (e.pointerType === 'touch' && (e.clientX < r.left + gutter || e.clientX > r.right - gutter))
              return
            events.onPointerDown(e)
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg className="board" aria-label="Drawing pad" ref={canvas} width="100%" height="100%">
            <g transform={matrix(cam)}>
              <Scene items={ghost?.items || items} mask={settings.mask} guides={scene.settings} />
              {pending.map((o) => o.id > ack && <Item key={o.id} o={o.item} />)}
              {ghost?.ink && <Item o={ghost.ink} />}
              <circle
                ref={hoverDot}
                visibility="hidden"
                fill={ink ? color + '55' : '#ffffffaa'}
                stroke="#24193d"
                strokeWidth={1 / cam.z}
                pointerEvents="none"
              />
            </g>
          </svg>
        </div>
        <LiveInk canvas={live} tip={predictedTip} />
        <svg width="0" height="0" style={{ position: 'absolute' }}>
          <Scenery />
        </svg>
      </section>
      <div className="pad-tools" role="group" aria-label="Drawing tools">
        <button aria-label="Draw" aria-pressed={ink} onClick={() => choose(link.ink || 'pen')}>
          <PenTool />
        </button>
        <select
          aria-label="Ink tool"
          value={ink ? tool : link.ink || 'pen'}
          onChange={(e) => {
            link.ink = e.target.value
            choose(link.ink)
          }}
        >
          {penTools.map((t) => (
            <option key={t} value={t}>
              {label(t)}
            </option>
          ))}
        </select>
        <input
          aria-label="Ink color"
          type="color"
          value={color}
          onChange={(e) => {
            link.color = e.target.value
            setColor(e.target.value)
            if (!ink) choose(link.ink || 'pen')
          }}
        />
        <button aria-label="Eraser" aria-pressed={tool === 'eraser'} onClick={() => choose('eraser')}>
          <Eraser />
        </button>
        <button
          aria-label="Pan"
          aria-pressed={tool === 'pan'}
          disabled={scene.locked}
          onClick={() => choose('pan')}
        >
          <Hand />
        </button>
        <label>
          <input
            aria-label="Width"
            type="range"
            min="1"
            max={tool === 'eraser' ? 100 : 48}
            disabled={tool === 'pan'}
            value={style.size}
            onChange={(e) => {
              link.styles = { ...styles, [tool]: { ...style, size: Number(e.target.value) } }
              setStyles(link.styles)
            }}
          />
          <output>{tool === 'pan' ? '–' : style.size}</output>
        </label>
        <button
          aria-label="Finger drawing"
          aria-pressed={finger}
          onClick={() => {
            Object.assign(link.tools, { finger: !finger, penOnly: false })
            setFinger(!finger)
          }}
        >
          {finger ? <Pointer /> : <PenLine />}
          <span>{finger ? 'Finger on' : 'Pencil only'}</span>
        </button>
      </div>
    </main>
  )
}
