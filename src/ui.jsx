import { Toolbar as ToolRow, ToolbarButton, ToolbarSeparator } from '@ui-sdk/react/toolbar'
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { Button } from '@ui-sdk/react/button'
import React, { useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowUpFromLine,
  ArrowDownToLine,
  ArrowUpRight,
  ArrowUp,
  ChevronLeft,
  ChevronDown,
  Undo2,
  Redo2,
  Play,
  Share,
  Plus,
  MousePointer2,
  Hand,
  Lasso,
  Shapes,
  Type,
  Image,
  Layers,
  Minus,
  Maximize,
  Lock,
  LockOpen,
  Smartphone,
  Link,
  Monitor,
  Square,
  Copy,
  SlidersHorizontal,
  Trash2,
  X,
  Focus,
  MoveRight,
  PanelLeft,
  Expand,
  MoreHorizontal,
  Scan,
  RotateCcw,
  Tablet,
  Unplug,
  PenLine,
  MessageSquarePlus,
  EyeOff,
  Compass,
} from 'lucide-react'
import { center, box, purple, inFrame, penTools } from './model'
import { Scene } from './art'
import { visibleBox, markReference } from './intent.ts'
import { MaskBar } from './redactions' // M6
const InsideBar = React.createContext(false)
export function B({ name, icon: Icon, onClick, active, children, className = '', ...rest }) {
  const Control = React.useContext(InsideBar) ? ToolbarButton : Button
  return (
    <Control
      data-agent-confirm={name === 'Delete' ? 'Delete selected layers' : undefined}
      aria-pressed={active}
      title={name}
      aria-label={name}
      onClick={onClick}
      className={'btn ' + className + (active ? ' active' : '')}
      {...rest}
    >
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </Control>
  )
}
const toggle = (e, k) => () => e.setPanel(e.panel === k ? null : k)
export function Header({ E: e }) {
  function switchMode(m) {
    e.setMode(m)
    e.selectTool('select')
    e.select([])
    e.setPanel(m === 'Prototype' ? 'prototype' : null)
  }
  return (
    <header className="bar">
      <div className="sketch-controls">
        {e.guest ? (
          <B name="Quick Draw" className="quick-draw" icon={PenLine} onClick={e.back}>
            <span>Quick Draw</span>
          </B>
        ) : (
          <B name="Projects" icon={ChevronLeft} onClick={e.back} />
        )}
        <i />
        <B name="Sketch menu" className="title" onClick={toggle(e, 'menu')}>
          <span>{e.project.name}</span>
          <ChevronDown />
        </B>
        <B
          name="Layers"
          icon={Layers}
          onClick={toggle(e, 'layers')}
          active={e.panel === 'layers'}
          aria-expanded={e.panel === 'layers'}
        />
        {e.guest ? (
          <B name="Disconnect" icon={Unplug} disabled={!!e.pending} onClick={() => e.guest.stop()} />
        ) : (
          <B
            name={e.pad.phase === 'live' ? 'Connected iPad' : 'Pair iPad'}
            className={'pad-open pad-' + e.pad.phase}
            icon={Tablet}
            active={e.panel === 'pad' || e.pad.phase === 'live'}
            aria-expanded={e.panel === 'pad'}
            onClick={toggle(e, 'pad')}
          >
            <span>{e.pad.phase === 'live' ? 'Connected' : 'Pair iPad'}</span>
          </B>
        )}
        {!e.guest && e.openTour && (
          <B name="Feature tour" className="tour-open" icon={Compass} onClick={e.openTour}>
            <span>Tour</span>
          </B>
        )}
      </div>
      <SegmentedControl aria-label="Editor mode" className="modes" value={e.mode} onValueChange={switchMode}>
        {['Design', 'Prototype'].map((m) => (
          <SegmentedControlItem key={m} value={m}>
            {m}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <div className="commands">
        <B name="Undo" icon={Undo2} disabled={!e.canUndo} onClick={e.undo} />
        <B name="Redo" icon={Redo2} disabled={!e.canRedo} onClick={e.redo} />
        <i />
        <B
          name="Preview"
          icon={Play}
          onClick={() => (e.frames.length ? e.play(true) : e.notify('Add a frame to preview your sketch'))}
        />
        <B name="Export" icon={Share} onClick={toggle(e, 'export')} />
        <B
          name="Open Library"
          className={e.guest ? 'plus guest-library' : 'plus'}
          icon={Plus}
          onClick={() => (e.panel === 'library' ? e.setPanel(null) : e.act('library'))}
        >
          {e.guest && <span>Library</span>}
        </B>
      </div>
    </header>
  )
}
function Nib({ type }) {
  return (
    <span className={'nib ' + type}>
      <b />
      <em />
      <span />
    </span>
  )
}
export function Toolbar({ E: e }) {
  const tool = (name, t, I) => (
    <B
      name={name}
      icon={I}
      className={!I ? 'drawing' : ''}
      active={
        e.tool === t || (t === 'pen' && penTools.includes(e.tool) && !['pencil', 'marker'].includes(e.tool))
      }
      onClick={() => {
        if (t === 'pen' && penTools.includes(e.tool) && !['pencil', 'marker'].includes(e.tool))
          e.setPanel(e.panel === 'pen' ? null : 'pen')
        else e.selectTool(t)
      }}
    >
      {!I && <Nib type={t} />}
    </B>
  )
  if (e.mode === 'Prototype')
    return (
      <div className="dock float protoDock">
        <B
          name="Select"
          icon={MousePointer2}
          active={e.tool === 'select'}
          onClick={() => e.selectTool('select')}
        />
        <B name="Pan" icon={Hand} active={e.tool === 'pan'} onClick={() => e.selectTool('pan')} />
        <i />
        <B
          name="Draw hotspot"
          icon={Scan}
          active={e.tool === 'hotspot'}
          onClick={() => e.selectTool('hotspot')}
        />
        <B icon={Link} name="Interactions" onClick={toggle(e, 'prototype')}>
          Interactions
        </B>
      </div>
    )
  return (
    <InsideBar.Provider value={true}>
      <ToolRow aria-label="Drawing tools" className="dock float">
        {tool('Select', 'select', MousePointer2)}
        {tool('Pan', 'pan', Hand)}
        <ToolbarSeparator />
        {tool('Pen', 'pen')}
        {tool('Pencil', 'pencil')}
        {tool('Marker', 'marker')}
        {tool('Eraser', 'eraser')}
        {tool('Lasso', 'lasso', Lasso)}
        <ToolbarSeparator />
        <B
          name="Shapes"
          icon={Shapes}
          onClick={toggle(e, 'shapes')}
          active={['rect', 'ellipse', 'line', 'arrow'].includes(e.tool) || e.panel === 'shapes'}
        />
        {tool('Text', 'text', Type)}
        <B name="Insert image" icon={Image} onClick={() => e.act('image')} />
        {/* M11: a pad annotates once its Mac has sent intent */}
        {(!e.guest || e.intent) && tool('Annotate', 'annotate', MessageSquarePlus)}
        {!e.guest && tool('Redact', 'redact', EyeOff) /* M6 */}
        <ToolbarSeparator />
        <B name="Colors" onClick={toggle(e, 'colors')}>
          <span className="swatch" style={{ background: e.color }} />
        </B>
      </ToolRow>
    </InsideBar.Provider>
  )
}
export function Overlays({ E: e }) {
  if (e.focus)
    return <B name="Exit focus" icon={Focus} onClick={() => e.setFocus(false)} className="float exitFocus" />
  const hint = e.protoTarget
    ? 'Choose a frame'
    : e.tool === 'hotspot'
      ? 'Draw a hotspot inside a frame'
      : e.tool === 'annotate'
        ? e.draft
          ? ''
          : 'Drag a region or tap a frame to annotate'
      : e.tool === 'text'
        ? 'Tap to add text'
        : e.multi
          ? 'Select multiple objects'
          : ''
  return (
    <>
      {e.frames.length > 1 && (
        <div className="frameJump float">
          {e.frames.map((f, i) => (
            <button
              key={f.id}
              aria-label={'Zoom to ' + f.name}
              title={'Zoom to ' + f.name}
              disabled={e.locked}
              onClick={() => e.jump(f)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
      <div className="zoom float">
        <B name="Zoom out" icon={Minus} disabled={e.locked} onClick={() => e.zoom(e.cam.z / 1.2)} />
        <B name="Zoom options" onClick={toggle(e, 'zoom')}>
          <span ref={e.camera.readout}>{Math.round(e.cam.z * 100)}%</span>
        </B>
        <B name="Zoom in" icon={Plus} disabled={e.locked} onClick={() => e.zoom(e.cam.z * 1.2)} />
      </div>
      <div className="locks">
        <B name="Fit content" icon={Maximize} className="float" disabled={e.locked} onClick={e.fit} />
        <B
          className="float"
          name={e.locked ? 'Unlock canvas' : 'Lock canvas'}
          icon={e.locked ? Lock : LockOpen}
          active={e.locked}
          onClick={() => e.setLocked(!e.locked)}
        />
      </div>
      {!e.panel && !hint && (!e.selected.length || e.mode !== 'Design') && e.settings.penOnly && (
        <button className="hint float" onClick={() => e.prefs({ penOnly: false, finger: true })}>
          Enable touch
        </button>
      )}
      {!e.panel && !e.settings.penOnly && !e.settings.finger && penTools.includes(e.tool) && (
        <button className="hint float" onClick={() => e.prefs({ finger: true })}>
          Enable finger drawing
        </button>
      )}
      {!e.panel && !e.settings.penOnly && e.tool === 'eraser' && (
        <button className="hint float" onClick={() => e.setPanel('pen')}>
          {e.settings.partial ? 'Partial eraser' : 'Stroke eraser'} · {e.style.size}{' '}
          <SlidersHorizontal size={16} />
        </button>
      )}
      {e.tool === 'redact' && !e.panel && <MaskBar E={e} />}
      {hint && (
        <button
          className="hint float"
          onClick={() => {
            e.target(null)
            e.setMulti(false)
            e.selectTool('select')
          }}
        >
          {hint} <X size={16} />
        </button>
      )}
      {e.selected.length > 0 && e.tool === 'select' && e.mode === 'Design' && !e.panel && (
        <div className="selection float">
          <B name="Style" icon={SlidersHorizontal} onClick={() => e.setPanel('style')} />
          <B name="Duplicate" icon={Copy} onClick={() => e.act('duplicate')} />
          <B name="Multi-select" icon={Scan} active={e.multi} onClick={() => e.setMulti(!e.multi)} />
          {e.selected.length === 1 &&
            ['image', 'frame'].includes(e.selected[0].type) &&
            e.intent &&
            !e.refByItem.get(String(e.selected[0].id)) && (
              <B
                name="Mark as reference"
                icon={Link}
                onClick={() =>
                  e.change((i) =>
                    markReference(i, e.selected[0].id, { kind: e.selected[0].type === 'frame' ? 'screenshot' : 'image' }),
                  )
                }
              />
            )}
          {e.promotable && (
            <B name="Make annotation" icon={MessageSquarePlus} onClick={e.promoteInk} />
          )}
          {e.selected.some((o) => o.locked) ? (
            <B name="Unlock" icon={LockOpen} onClick={() => e.patch({ locked: false }, true)} />
          ) : (
            <B name="Delete" icon={Trash2} onClick={() => e.act('delete')} />
          )}
          <B
            name="Deselect"
            icon={X}
            onClick={() => {
              e.select([])
              e.setMulti(false)
            }}
          />
        </div>
      )}
    </>
  )
}
export function Selection({ E: e, display }) {
  if (!e.ids.length || e.focus) return null
  const b = box((display === e.items ? e.selected : display.filter((o) => e.selectedIds.has(o.id))).map(visibleBox)),
    z = e.cam.z
  const pad = 4 / z
  const [x, y, w, h] = [b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad]
  return (
    <g data-selection="" fill="white" stroke={purple} strokeWidth={1.7 / z}>
      <rect x={x} y={y} width={w} height={h} fill="none" pointerEvents="none" />
      {e.tool === 'select' &&
        e.mode === 'Design' &&
        !e.selected.some((o) => o.locked) &&
        ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((hd) => {
          if (hd.length === 1 && (w * z < 50 || h * z < 50)) return null
          return (
            <g
              key={hd}
              transform={`translate(${x + (hd.includes('w') ? 0 : hd.includes('e') ? w : w / 2)} ${y + (hd.includes('n') ? 0 : hd.includes('s') ? h : h / 2)})`}
            >
              <circle r={5 / z} />
              <circle data-handle={hd} r={11 / z} stroke="none" fill="transparent" cursor={hd + '-resize'} />
            </g>
          )
        })}
    </g>
  )
}
export function Connections({ E: e, display }) {
  const proto = e.mode === 'Prototype'
  const codes = e.intent?.screens
  const z = e.cam.z,
    fs = display === e.items ? e.frames : display.filter((o) => o.type === 'frame' && !o.hidden)
  const links = new Map()
  if (proto)
    display.forEach((o) => {
      if (o.link) {
        let id = o.group || o.id
        if (!links.has(id)) links.set(id, [])
        links.get(id).push(o)
      }
    })
  return (
    <>
      {!e.focus &&
        fs.map((f, i) => {
          let Icon =
            proto && f.id === (e.project.start || fs[0].id)
              ? Play
              : f.kind === 'phone'
                ? Smartphone
                : f.kind === 'tablet'
                  ? Tablet
                  : Monitor
          const s = Math.min(1 / z, 1.3)
          return (
            <g
              data-id={f.id}
              data-screen-label={f.id}
              key={f.id}
              transform={`translate(${f.x + 16 * s} ${f.y - 41 * s}) scale(${s})`}
              fill="#555565"
              color="#555565"
              cursor="pointer"
            >
              <rect width={Math.min(f.w / s - 10, 255)} height="34" y="-5" fill="transparent" />
              <Icon size={19} y={1} strokeWidth="1.65" />
              <text x="28" y={16} fontSize="16" fontFamily="Inter Variable">
                {String(i + 1).padStart(2, '0')}  {f.name?.slice(0, 26)}
                {proto && codes?.[f.id]?.code && (
                  <tspan className="screen-code" dx="8" fill="#8f8c9b" fontSize="13">
                    {codes[f.id].code}
                  </tspan>
                )}
              </text>
            </g>
          )
        })}
      {proto &&
        display
          .filter((o) => o.hotspot && !o.hidden)
          .map((o) => (
            <g data-id={o.id} key={o.id} cursor="pointer">
              <rect
                x={o.x}
                y={o.y}
                width={o.w}
                height={o.h}
                fill={purple}
                fillOpacity={0.15}
                stroke={purple}
                strokeWidth={1.5 / z}
                strokeDasharray={4 / z}
              />
            </g>
          ))}
      {proto && (
        <g stroke={purple} fill={purple} strokeWidth={2.4 / z} pointerEvents="none">
          {Array.from(links, ([id, list]) => {
            let b = box(list),
              c = center(b),
              dest = fs.find((f) => f.id === list[0].link)
            const right = dest && dest.x > c.x,
              x = right ? b.x + b.w : b.x,
              end = dest ? (right ? dest.x : dest.x + dest.w) : x - 35 / z,
              y = dest ? center(dest).y : c.y
            return (
              <g key={id}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} fillOpacity=".1" />
                <circle cx={x} cy={c.y} r={5 / z} />
                <path
                  fill="none"
                  d={`M${x} ${c.y} C${(x + end) / 2} ${c.y} ${(x + end) / 2} ${y} ${end} ${y}`}
                />
                <path
                  d="M-8 -5L0 0L-8 5"
                  fill="none"
                  transform={`translate(${end} ${y}) scale(${right ? 1 / z : -1 / z} ${1 / z})`}
                />
              </g>
            )
          })}
        </g>
      )}
    </>
  )
}
export function Preview({ E: e }) {
  const [stack, setStack] = useState([e.frames.find((f) => f.id === e.project.start) || e.frames[0]]),
    [flash, highlight] = useState(false),
    [full, setFull] = useState(false),
    [anim, animate] = useState('fade'),
    press = useRef(),
    timer = useRef()
  const frame = stack.at(-1)
  function go(o) {
    if (o.link === 'back') {
      if (stack.length > 1) {
        animate(o.transition || 'slide')
        highlight(false)
        setStack(stack.slice(0, -1))
      } else e.notify('You’re at the starting frame')
      return
    }
    let f = e.frames.find((f) => f.id === o.link)
    if (!f) return
    animate(o.transition || 'slide')
    setStack([...stack, f])
    highlight(false)
  }
  const hotspots = new Map()
  e.items
    .filter((o) => o.link && !o.hidden && inFrame(o, frame))
    .forEach((o) => {
      const id = o.group || o.id
      if (!hotspots.has(id)) hotspots.set(id, [])
      hotspots.get(id).push(o)
    })
  return (
    <div
      className={'preview ' + (full ? 'full' : '')}
      onPointerDown={() => {
        if (full) press.current = setTimeout(() => setFull(false), 650)
      }}
      onPointerUp={() => clearTimeout(press.current)}
      onPointerCancel={() => clearTimeout(press.current)}
    >
      {!full && (
        <div className="viewbar">
          <B name="Full screen" icon={Expand} onClick={() => setFull(true)} />
          <B
            name="Go back"
            icon={ArrowLeft}
            disabled={stack.length === 1}
            onClick={() => go({ link: 'back' })}
          />
          <b>{frame.name}</b>
          <B name="Restart flow" icon={RotateCcw} onClick={() => setStack(stack.slice(0, 1))} />
          <B name="Close preview" icon={X} onClick={() => e.play(false)} />
        </div>
      )}
      <svg
        className={'screen ' + anim}
        key={frame.id + stack.length}
        style={{ aspectRatio: frame.w + '/' + frame.h }}
        viewBox={[frame.x - 2, frame.y - 2, frame.w + 4, frame.h + 4].join(' ')}
        onClick={() => {
          highlight(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => highlight(false), 1050)
        }}
      >
        <Scene items={[frame, ...e.items.filter((o) => inFrame(o, frame))]} mask scope="preview" />
        {Array.from(hotspots, ([key, list]) => {
          const b = box(list)
          return (
            <rect
              key={key}
              data-link={list[0].link}
              x={b.x}
              y={b.y}
              width={Math.max(15, b.w)}
              height={Math.max(15, b.h)}
              rx="10"
              fill={purple}
              opacity={flash ? 0.27 : 0}
              cursor="pointer"
              onClick={(ev) => {
                ev.stopPropagation()
                go(list[0])
              }}
            />
          )
        })}
      </svg>
      {!full && <div className="caption">Tap empty space to reveal interactions</div>}
    </div>
  )
}
