import { Switch, SwitchThumb } from '@ui-sdk/react/switch'
import { VoiceNote } from './voiceNote'
import { Button } from '@ui-sdk/react/button'
import React, { memo, useLayoutEffect, useMemo, useRef, useState, useEffect, lazy, Suspense } from 'react'
import './library.css'
import { layerRows, moveLayer } from './stack'
import { useLayerDrag } from './layerDrag'
import {
  X,
  Search,
  ChevronRight,
  Square,
  Layers,
  Eye,
  EyeOff,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Frame,
  Circle,
  Minus,
  MoveUpRight,
  PenTool,
  Settings2,
  Expand,
  Tablet,
  Focus,
  Image,
  Type,
  SlidersHorizontal,
  Copy,
  Trash2,
  Plus,
  Check,
  Shapes,
  ArrowUp,
  ArrowDown,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  Lock,
  LockOpen,
  Undo2,
  Redo2,
  Play,
  Link,
  Box,
  Library as Books,
  LayoutGrid,
  FileDown,
  MessageSquare,
  ImageUp,
  Crop,
  MapPin,
  ArrowLeft,
  FileCode,
  CheckCircle,
  Bot,
} from 'lucide-react'
import { B } from './ui'
import { Scene } from './art'
import { PadPairing } from './padHost'
import { fullscreenActive, fullscreenHint, fullscreenSupported, installed, toggleFullscreen } from './fullscreen'
import { PencilTest } from './PencilTest'
import { elements } from './catalog'
import { kits } from './kits'
import {
  screenInfo,
  setScreen,
  variantChoices,
  routeProblem,
  platforms,
  themes,
  breakpoints,
  limits,
  actions,
  priorities,
  statuses,
  scopes,
  properties,
  propertyPattern,
  dismissAlignment,
  cropOf,
} from './intent.ts'
import { label as enumLabel, noteColor, noteNumber } from './annotations'
import { MaskPanel } from './redactions' // M6
import { devices } from './devices'
import { ReferenceSection, ReferencesPanel, LinkedReferences, ListTabs } from './refs'
import { MemoryPanel, RuleInspector, RuleSection, ScreenGroups } from './memoryPanel'
import { SuggestionsPanel } from './suggestions' // M12
// The compiler loads with its panel, so it stays out of the main bundle.
const CompilePanel = lazy(() => import('./compilePanel').then((m) => ({ default: m.CompilePanel })))
// M7: Review panel loads lazily
const ReviewPanel = lazy(() => import('./reviewPanel').then((m) => ({ default: m.ReviewPanel })))
// M8: Import agent report.
const AgentReportPanel = lazy(() => import('./agentReportPanel').then((m) => ({ default: m.AgentReportPanel })))
// M9: interactive components
const ComponentsPanel = lazy(() => import('./components/ComponentsPanel').then((m) => ({ default: m.ComponentsPanel })))
export { devices }
import { sets } from './sets'
import { uid, box, penTools, palettes, regular, hand, print, black, purple, clamp, inFrame } from './model'
export const all = [...kits, ...sets, ...elements]
const kitGroups = [...new Set(kits.map((k) => k.category))]
const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[×]/g, 'x')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const indexed = new WeakMap()
function searchEntries(list, cat, q) {
  const key = normalize(q)
  const terms = key.split(/\s+/)
  const exact = [],
    starts = [],
    matches = []
  for (const entry of list) {
    if (cat !== 'All' && entry.category !== cat) continue
    if (!q) {
      matches.push(entry)
      continue
    }
    let entryInfo = indexed.get(entry)
    if (!entryInfo) {
      const name = normalize(entry.name)
      const tokens = [
        entry.name,
        entry.category,
        entry.note,
        entry.keywords,
        entry.w + 'x' + entry.h,
        entry.w,
        entry.h,
        entry.unit,
      ].filter(Boolean)
      entryInfo = { name, haystack: normalize(tokens.join(' ')) }
      indexed.set(entry, entryInfo)
    }
    if (entryInfo.name === key) exact.push(entry)
    else if (entryInfo.name.startsWith(key)) starts.push(entry)
    else if (terms.every((term) => entryInfo.haystack.includes(term))) matches.push(entry)
  }
  return [...exact, ...starts, ...matches]
}

function Row({ children, icon: Icon, onClick, active, disabled, index }) {
  return (
    <Button
      data-index={index}
      className={'row' + (active ? ' on' : '')}
      onClick={onClick}
      disabled={disabled}
    >
      {Icon && <Icon size={18} />}
      <span>{children}</span>
      {active && <Check size={17} />}
    </Button>
  )
}
// Escape cancels without committing. Blur commits only when the raw text
// differs from the stored value, so untouched values are never re-trimmed.
// `check` returns a reason to refuse a value, shown inline with the field.
function Field({ label, value, change, type = 'number', min = 0, max = 1e5, empty = false, limit, check }) {
  const [problem, setProblem] = useState('')
  if (type === 'color')
    return (
      <label>
        {label}
        <input type="color" value={value} onChange={(ev) => change(ev.target.value)} />
      </label>
    )
  return (
    <>
      <label>
        {label}
        <input
          key={String(value)}
          type={type}
          defaultValue={value}
          min={min}
          max={max}
          maxLength={limit}
          aria-invalid={problem ? true : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.target.dataset.cancel = '1'
              e.target.value = value
              setProblem('')
            }
            if (e.key === 'Enter' || e.key === 'Escape') e.target.blur()
          }}
          onBlur={(e) => {
            const raw = e.target.value
            if (e.target.dataset.cancel) return delete e.target.dataset.cancel
            if (raw === String(value)) return setProblem('')
            let v = type === 'number' ? clamp(+raw, min, max) : raw.trim()
            const reason = check?.(v) || ''
            setProblem(reason)
            if (!reason && (empty || v !== '') && v !== value) change(v)
          }}
        />
      </label>
      {problem && (
        <small className="field-problem" role="alert">
          {problem}
        </small>
      )}
    </>
  )
}
function Pick({ label, values, value, change, labels }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {values.map((v) => (
          <option key={v} value={v}>
            {labels?.[v] ?? v}
          </option>
        ))}
      </select>
    </label>
  )
}
function Toggle({ label, value, change }) {
  return (
    <label>
      {label}
      <Switch aria-label={label} checked={!!value} onCheckedChange={change}>
        <SwitchThumb />
      </Switch>
    </label>
  )
}
function Palette({ E: e }) {
  return (
    <>
      <div className="palette">
        {palettes.map((c) => (
          <button key={c} aria-label={c} style={{ background: c }} onClick={() => e.chooseColor(c)}>
            {e.color === c && <Check color={c === '#ffffff' ? black : 'white'} size={16} />}
          </button>
        ))}
      </div>
      <Field type="color" label="Custom color" value={e.color} change={e.chooseColor} />
    </>
  )
}
export const orient = (device, rotate) => (rotate ? { ...device, w: device.h, h: device.w } : device)
const symbolCache = {}
const weights = {
  'tabler-outline': 'Tabler outline',
  'tabler-filled': 'Tabler filled',
  thin: 'Phosphor thin',
  light: 'Phosphor light',
  regular: 'Phosphor regular',
  bold: 'Phosphor bold',
  fill: 'Phosphor filled',
}

// Keep the latest insertion coordinates and document without making every
// thumbnail depend on the editor's camera, pointer, or selection updates.
function Library({ E: e }) {
  const current = useRef(e)
  useLayoutEffect(() => {
    current.current = e
  })
  return (
    <Picker
      key={e.quickInsert}
      quick={!!e.quickInsert}
      editor={current}
      tab={e.tab}
      custom={e.custom}
      color={e.color}
    />
  )
}

const Tile = memo(function Tile({ entry, index, frame, rot, data, weight, color, editor }) {
  const tabler = weight.startsWith('tabler')
  const solid = weight === 'tabler-filled'
  function payload() {
    if (!data) return frame ? orient(entry, rot) : entry
    return {
      name: entry,
      w: 48,
      h: 48,
      items: [{ type: 'icon', symbol: data[entry], tabler, solid, x: 0, y: 0, w: 48, h: 48, stroke: color }],
    }
  }
  const attrs = {
    draggable: true,
    'data-index': index,
    onDragStart: (ev) => ev.dataTransfer.setData('crackup', JSON.stringify(payload())),
    onClick: () => editor.current.insert(payload()),
  }
  if (data)
    return (
      <button title={entry} aria-label={'Insert ' + entry} {...attrs}>
        <svg viewBox={tabler ? '0 0 24 24' : '0 0 256 256'}>
          <path
            d={data[entry]}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.7"
            stroke={tabler && !solid ? 'currentColor' : 'none'}
            fill={tabler && !solid ? 'none' : 'currentColor'}
          />
        </svg>
      </button>
    )
  const el = payload()
  return (
    <button
      className="card"
      title={frame ? [el.name, el.note].filter(Boolean).join(' · ') : el.name}
      {...attrs}
    >
      {frame ? (
        <div>
          <span
            style={{
              width: Math.min(85, (62 * el.w) / el.h),
              height: Math.min(62, (85 * el.h) / el.w),
              borderRadius: el.radius ? Math.min(12, (el.radius / Math.min(el.w, el.h)) * 80) : 1,
            }}
          />
        </div>
      ) : (
        <svg viewBox={[-4, -4, el.w + 8, el.h + 8].join(' ')}>
          <Scene items={el.items.map((v, j) => ({ ...v, id: j }))} scope={'lib' + index + '-'} />
        </svg>
      )}
      <strong>{el.name}</strong>
      <small>{frame ? el.w + ' × ' + el.h + ' ' + el.unit : el.category}</small>
    </button>
  )
})

// One scrolling surface, one spacer and a small overscan on either side.
// A new search mounts a fresh viewport, always positioned at its first row.
function Results({ entries, renderLayer, reveal = -1, ...tile }) {
  const scroller = useRef(null)
  const [layout, setLayout] = useState({ row: 0, size: 400, step: renderLayer ? 44 : tile.data ? 50 : 150 })
  const pending = useRef(null)
  const { row, size, step } = layout
  const columns = renderLayer ? 1 : tile.data ? 6 : 2
  const rows = Math.ceil(entries.length / columns)
  const first = Math.max(0, Math.min(row, rows - 1) - 2)
  const last = Math.min(rows, row + Math.ceil(size / step) + 3)
  useLayoutEffect(() => {
    const node = scroller.current
    const resize = () => {
      const step = parseFloat(getComputedStyle(node).getPropertyValue('--pitch'))
      setLayout({ step, size: node.clientHeight, row: Math.floor(node.scrollTop / step) })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (reveal < 0) return
    const node = scroller.current
    const top = reveal * step
    if (top < node.scrollTop || top + step > node.scrollTop + node.clientHeight) {
      node.scrollTop = Math.max(0, top - (node.clientHeight - step) / 2)
      setLayout((prev) => ({ ...prev, row: Math.floor(node.scrollTop / step) }))
    }
  }, [reveal, step])
  useLayoutEffect(() => {
    if (pending.current === null) return
    const button = scroller.current.querySelector('[data-index="' + pending.current + '"]')
    if (button) {
      button.focus({ preventScroll: true })
      pending.current = null
    }
  })
  function move(ev) {
    const index = Number(ev.target.dataset.index)
    if (!Number.isInteger(index)) return
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      Home: 0,
      End: entries.length - 1,
    }[ev.key]
    if (next === undefined) return
    ev.preventDefault()
    const target = clamp(next, 0, entries.length - 1)
    const node = scroller.current
    const top = Math.floor(target / columns) * step
    if (top < node.scrollTop) node.scrollTop = top
    else if (top + step > node.scrollTop + size) node.scrollTop = top + step - size
    pending.current = target
    setLayout({ ...layout, row: Math.floor(node.scrollTop / step) })
  }
  return (
    <div
      className={'picker-results' + (tile.data ? ' glyphs' : '')}
      ref={scroller}
      onKeyDown={move}
      onScroll={(ev) => {
        const next = Math.floor(ev.currentTarget.scrollTop / step)
        if (next !== row) setLayout({ ...layout, row: next })
      }}
    >
      <div style={{ height: rows * step }}>
        <div
          className={renderLayer ? 'layer-list' : tile.data ? 'symbols' : 'cards'}
          style={{ transform: 'translateY(' + first * step + 'px)' }}
        >
          {entries.slice(first * columns, last * columns).map((entry, i) => {
            const index = first * columns + i
            if (renderLayer) return renderLayer(entry, index)
            return <Tile key={index} entry={entry} index={index} {...tile} />
          })}
        </div>
      </div>
    </div>
  )
}

const Picker = memo(function Picker({ tab, editor, custom, color, quick }) {
  const [query, search] = useState(''),
    [cat, category] = useState('All'),
    [weight, setWeight] = useState('tabler-outline'),
    [retry, setRetry] = useState(0),
    [symbols, setSymbols] = useState(null),
    [rot, rotate] = useState(false)
  const [w, setW] = useState(390),
    [h, setH] = useState(844)
  const isFrame = tab === 'Frames',
    sym = tab === 'Symbols'
  const data = sym && symbols?.weight === weight ? symbols.data : null
  const failed = sym && symbols?.weight === weight && symbols.failed
  useEffect(() => {
    if (!sym) return
    let obsolete = false
    const request = (symbolCache[weight] ??= fetch('/symbols-' + weight + '.json').then((r) => {
      if (!r.ok) throw Error()
      return r.json()
    }))
    request
      .then((data) => {
        if (!obsolete) setSymbols({ weight, data })
      })
      .catch(() => {
        if (symbolCache[weight] === request) delete symbolCache[weight]
        if (!obsolete) setSymbols({ weight, failed: true })
      })
    return () => {
      obsolete = true
    }
  }, [sym, weight, retry])
  const list = useMemo(() => (isFrame ? devices : [...custom, ...all]), [custom, isFrame])
  const q = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!sym) return searchEntries(list, cat, q)
    if (!data) return []
    const names = Object.keys(data)
    if (!q) return names
    const match = q.replace(/\s+/g, '-')
    const exact = [],
      prefix = [],
      other = []
    for (const n of names) {
      if (n === match) exact.push(n)
      else if (n.startsWith(match)) prefix.push(n)
      else if (n.includes(match)) other.push(n)
    }
    const short = (a, b) => a.length - b.length
    return [...exact, ...prefix.sort(short), ...other.sort(short)]
  }, [list, cat, q, sym, data])
  return (
    <>
      <div className="tabs">
        {['Frames', 'Elements', 'Symbols'].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            className={t === tab ? 'on' : ''}
            onClick={() => {
              if (t === tab) return
              editor.current.setTab(t)
              search('')
              category('All')
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="picker-filters">
        <label className="search">
          <Search size={17} />
          <input
            autoFocus={quick}
            aria-label={'Search ' + tab.toLowerCase()}
            onKeyDown={(ev) => {
              if (ev.nativeEvent.isComposing) return
              if (ev.key === 'Escape') {
                ev.preventDefault()
                editor.current.setPanel(null)
                return
              }
              if (!filtered.length || !['Enter', 'ArrowDown'].includes(ev.key)) return
              ev.preventDefault()
              const first = ev.currentTarget
                .closest('.library')
                .querySelector('.picker-results [data-index="0"]')
              if (ev.key === 'Enter') first?.click()
              else first?.focus()
            }}
            placeholder={'Search ' + tab.toLowerCase()}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button aria-label="Clear search" onClick={() => search('')}>
              <X size={15} />
            </button>
          )}
        </label>
        {sym ? (
          <select aria-label="Symbol set" value={weight} onChange={(event) => setWeight(event.target.value)}>
            {Object.entries(weights).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <select aria-label="Collection" value={cat} onChange={(event) => category(event.target.value)}>
            {['All', ...new Set(list.map((o) => o.category))].map((v) => (
              <option key={v} value={v}>
                {v === 'All' ? 'All collections' : v}
              </option>
            ))}
          </select>
        )}
      </div>
      {tab === 'Elements' && (
        <div className="kit-filters" role="group" aria-label="Design kits">
          {kitGroups.map((name) => (
            <button
              key={name}
              aria-label={name}
              title={name}
              aria-pressed={cat === name}
              onClick={() => {
                category(cat === name ? 'All' : name)
                search('')
              }}
            >
              {name.startsWith('Meta')
                ? 'Meta'
                : name.startsWith('Vercel')
                  ? 'Vercel'
                  : name.replace(' UI', '')}
            </button>
          ))}
        </div>
      )}
      {isFrame && (
        <div className="picker-frame">
          <Toggle label="Rotate frames" value={rot} change={rotate} />
          <details>
            <summary>Custom frame</summary>
            <div>
              <Field label="Width" min={10} value={w} change={setW} />
              <Field label="Height" min={10} value={h} change={setH} />
              <button
                className="primary"
                onClick={() => editor.current.insert({ kind: 'plain', w, h, name: 'Custom', radius: 0 })}
              >
                Add frame
              </button>
            </div>
          </details>
        </div>
      )}
      <small aria-live="polite">
        {sym && !data
          ? failed
            ? 'Could not load symbols'
            : 'Loading symbols…'
          : filtered.length + ' ' + tab.toLowerCase()}
        {tab === 'Elements' && (
          <span className="key-tip">{q ? 'Enter to insert first match' : '/ to search elements'}</span>
        )}
      </small>
      {failed ? (
        <button
          className="primary"
          onClick={() => {
            setSymbols(null)
            setRetry((n) => n + 1)
          }}
        >
          Retry
        </button>
      ) : filtered.length ? (
        <Results
          key={JSON.stringify([tab, weight, q, cat])}
          entries={filtered}
          editor={editor}
          data={data}
          weight={weight}
          frame={isFrame}
          rot={rot}
          color={color}
        />
      ) : (
        !(sym && !data) && <p>No results. Try another search or collection.</p>
      )}
    </>
  )
})
const layerIcons = {
  frame: Frame,
  ellipse: Circle,
  text: Type,
  ink: PenTool,
  image: Image,
  icon: Shapes,
  line: Minus,
  arrow: MoveUpRight,
}
function layerName(v) {
  return v.name?.trim() || v.text?.trim() || v.icon?.trim() || (v.type === 'text' ? 'Untitled text' : v.type)
}
function LayerList({ E: e }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const entries = useMemo(() => {
    const list = layerRows(e.items)
    if (!term) return list
    return list.filter((v) =>
      [layerName(v), v.type, v.text, v.icon].some((s) => s?.toLowerCase().includes(term)),
    )
  }, [e.items, term])
  const frameStart = useMemo(() => {
    const index = entries.findIndex((item) => item.type === 'frame')
    return index < 0 ? entries.length : index
  }, [entries])
  function move(from, to) {
    const layer = entries[from]
    const items = moveLayer(e.items, layer, entries[to])
    if (items === e.items) return
    e.commit({ items })
    e.select([layer.id])
  }
  const { drag, start } = useLayerDrag(entries, move)
  const reveal = e.selectedIds.size ? entries.findIndex((v) => e.selectedIds.has(v.id)) : -1
  return (
    <>
      {e.items.length > 0 && (
        <label className="search">
          <Search aria-hidden="true" size={18} />
          <input
            type="search"
            aria-label="Search layers"
            placeholder="Search layers"
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
          />
          <output aria-label="Matching layers">{entries.length.toLocaleString()}</output>
        </label>
      )}
      {!entries.length ? (
        <div className="layers-empty">
          <Layers aria-hidden="true" size={24} />
          <strong>{term ? 'No matching layers' : 'No layers yet'}</strong>
          {term ? (
            <Button onClick={() => setQuery('')}>Clear search</Button>
          ) : (
            <p>Draw a stroke or add an element to see it here.</p>
          )}
        </div>
      ) : (
        <Results
          key={term}
          entries={entries}
          reveal={reveal}
          renderLayer={(v, i) => {
            const name = layerName(v)
            const Icon = layerIcons[v.type] || Square
            const selected = e.selectedIds.has(v.id)
            const min = i < frameStart ? 0 : frameStart
            const max = (i < frameStart ? frameStart : entries.length) - 1
            const drop = drag?.to === i && drag.from !== i ? (drag.from > i ? ' above' : ' below') : ''
            return (
              <div
                key={v.id}
                className={'layer-entry' + (selected ? ' on' : '') + (drag?.from === i ? ' dragging' : '') + drop}
                onKeyDown={(ev) => {
                  if (!ev.altKey || !['ArrowUp', 'ArrowDown'].includes(ev.key)) return
                  ev.preventDefault()
                  ev.stopPropagation()
                  move(i, i + (ev.key === 'ArrowUp' ? -1 : 1))
                }}
              >
                <span
                  className="layer-grip"
                  aria-hidden="true"
                  data-enabled={!v.locked && min !== max}
                  title={v.locked ? 'Unlock to reorder' : v.type === 'frame' ? 'Reorder frame backgrounds' : 'Drag to reorder'}
                  onPointerDown={(ev) => start(ev, i, min, max)}
                >
                  <GripVertical size={17} />
                </span>
                <Button
                  className="row"
                  data-index={i}
                  aria-pressed={selected}
                  title={name}
                  aria-description={['Layer ' + (i + 1), v.type, v.locked && 'Locked', v.hidden && 'Hidden']
                    .filter(Boolean)
                    .join(', ')}
                  onClick={() => {
                    e.selectTool('select')
                    e.select([v.id])
                    e.setPanel('style')
                  }}
                >
                  {v.type === 'image' ? <img className="layer-thumb" src={v.src} alt="" /> : <Icon size={18} aria-hidden="true" />}
                  <span dir="auto">{name}</span>
                  {v.locked && <Lock aria-hidden="true" size={15} />}
                  {selected && <Check aria-hidden="true" size={16} />}
                </Button>
                <Button
                  className="layer-step"
                  disabled={v.locked || i === min}
                  title="Move up one layer (Alt + ↑)"
                  aria-label={'Move up ' + name + ' · ' + (i + 1)}
                  onClick={() => move(i, i - 1)}
                >
                  <ChevronUp size={17} aria-hidden="true" />
                </Button>
                <Button
                  className="layer-step"
                  disabled={v.locked || i === max}
                  title="Move down one layer (Alt + ↓)"
                  aria-label={'Move down ' + name + ' · ' + (i + 1)}
                  onClick={() => move(i, i + 1)}
                >
                  <ChevronDown size={17} aria-hidden="true" />
                </Button>
                <Button
                  className="layer-visibility"
                  aria-label={(v.hidden ? 'Show ' : 'Hide ') + name + ' · ' + (i + 1)}
                  title={v.hidden ? 'Show layer' : 'Hide layer'}
                  onClick={() => {
                    if (!v.hidden && selected) e.select(e.ids.filter((id) => id !== v.id))
                    e.commit({
                      items: e.items.map((item) => (item === v ? { ...item, hidden: !v.hidden } : item)),
                    })
                  }}
                >
                  {v.hidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </Button>
              </div>
            )
          }}
        />
      )}
    </>
  )
}
// Stored ratios keep full precision. Only the display rounds.
const shape = (n) => String(Math.round(n * 1000) / 1000)
const platformNames = { web: 'Web', ios: 'iOS', android: 'Android', desktop: 'Desktop', other: 'Other' }
// Screen metadata lives in project.intent, keyed by frame ID. Each field commit is one undo entry.
function Screen({ E: e, frame }) {
  const screens = e.intent?.screens
  // Linear in screens. Memoized so typing elsewhere in the panel stays cheap.
  const choices = useMemo(
    () => (e.intent ? variantChoices(e.intent, e.frames, frame.id) : []),
    [screens, e.frames, frame.id],
  )
  if (e.future)
    return (
      <section className="screen-meta" aria-label="Screen">
        <h4>Screen</h4>
        <p>
          A newer version of Crackup saved this sketch's screen details. They are kept as they are and
          are read-only here.
        </p>
      </section>
    )
  if (!e.intent) return null
  const s = screenInfo(e.intent, frame)
  const set = (k) => (v) => {
    try {
      e.commit({ intent: setScreen(e.intent, frame.id, { [k]: v }) })
    } catch (error) {
      e.notify(error.message)
    }
  }
  const label = (f) => screenInfo(e.intent, f).code + ' · ' + screenInfo(e.intent, f).name
  const options = [['', 'None'], ...choices.map((f) => [String(f.id), label(f)])]
  // Keep a current link visible even when its target is hidden or gone, so it
  // is never shown as cleared. Choosing None clears it.
  if (s.variantOf && !choices.some((f) => String(f.id) === s.variantOf)) {
    const target = e.items.find((o) => o.type === 'frame' && String(o.id) === s.variantOf)
    const code = screens[s.variantOf]?.code || s.variantOf
    options.push([
      s.variantOf,
      target ? label(target) + (target.hidden ? ' (hidden)' : ' (unavailable)') : code + ' (deleted)',
    ])
  }
  const asRef = e.refByItem.get(String(frame.id))
  if (asRef)
    return (
      <section className="screen-meta" aria-label="Screen">
        <h4>
          Screen <code>{s.code}</code>
        </h4>
        <p>
          This frame is reference {asRef.code}, so it is not a screen. Its screen code stays reserved. Choose Stop
          using as reference below to make it a screen again.
        </p>
      </section>
    )
  return (
    <section className="screen-meta" aria-label="Screen">
      <h4>
        Screen <code>{s.code}</code>
      </h4>
      <LinkedReferences E={e} target={{ kind: 'screen', id: String(frame.id) }} />
      <ScreenGroups E={e} frame={frame} />
      <RuleSection E={e} target={{ kind: 'screen', id: String(frame.id) }} />
      <Field label="Screen name" type="text" empty limit={limits.text} value={s.name} change={set('name')} />
      <Field
        label="Route"
        type="text"
        empty
        limit={limits.text}
        value={s.route}
        check={routeProblem}
        change={set('route')}
      />
      <Pick
        label="Platform"
        values={platforms}
        labels={platformNames}
        value={s.platform}
        change={set('platform')}
      />
      <Pick
        label="Theme"
        values={themes}
        labels={{ light: 'Light', dark: 'Dark' }}
        value={s.theme}
        change={set('theme')}
      />
      <Pick
        label="Breakpoint"
        values={breakpoints}
        labels={{ desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' }}
        value={s.breakpoint}
        change={set('breakpoint')}
      />
      <Pick
        label="Variant of"
        values={options.map(([v]) => v)}
        labels={Object.fromEntries(options)}
        value={s.variantOf}
        change={set('variantOf')}
      />
      <p>
        Viewport {s.viewport}
        {s.device && <> · {s.device}</>}
      </p>
      {screens[String(frame.id)]?.alignment && !screens[String(frame.id)].alignment.dismissed && (
        <div className="alignment-warning" role="status">
          <p>
            The screenshot changed shape (aspect {shape(screens[String(frame.id)].alignment.previous)} →{' '}
            {shape(screens[String(frame.id)].alignment.next)}). Check that annotations still line up.
          </p>
          <Button
            className="row"
            onClick={() => e.commitIntent(dismissAlignment(e.intent, frame.id))}
          >
            Dismiss
          </Button>
        </div>
      )}
      {e.screenImage(frame) && (
        <Row icon={ImageUp} onClick={() => e.replaceImage(e.screenImage(frame), frame)}>
          Replace screenshot
        </Row>
      )}
      <label className="notes">
        Notes
        <textarea
          key={s.notes}
          rows={3}
          maxLength={limits.notes}
          defaultValue={s.notes}
          placeholder="Intent, states, open questions"
          onKeyDown={(ev) => {
            if (ev.key !== 'Escape') return
            ev.target.dataset.cancel = '1'
            ev.target.value = s.notes
            ev.target.blur()
          }}
          onBlur={(ev) => {
            if (ev.target.dataset.cancel) return delete ev.target.dataset.cancel
            const raw = ev.target.value
            if (raw !== s.notes && raw.trim() !== s.notes) set('notes')(raw.trim())
          }}
        />
      </label>
    </section>
  )
}
// Replace a screenshot in place and crop it without losing pixels. The crop is
// [x, y, w, h] of the image box, edited here as insets in percent.
function ImageTools({ E: e, o }) {
  const crop = cropOf(o) || [0, 0, 1, 1]
  const inset = {
    left: crop[0],
    top: crop[1],
    right: 1 - crop[0] - crop[2],
    bottom: 1 - crop[1] - crop[3],
  }
  const pct = (n) => Math.round(n * 1000) / 10
  const set = (k) => (v) => {
    // Round the insets first, so the stored rect never exceeds the image box.
    const r4 = (n) => Math.round(n * 1e4) / 1e4
    const next = Object.fromEntries(Object.entries({ ...inset, [k]: clamp(v, 0, 99) / 100 }).map(([k, n]) => [k, r4(n)]))
    const w = r4(1 - next.left - next.right),
      h = r4(1 - next.top - next.bottom)
    if (w < 0.01 || h < 0.01) return e.notify('Leave at least 1% of the image visible.')
    const r = [next.left, next.top, Math.min(w, 1 - next.left), Math.min(h, 1 - next.top)]
    e.patch({ crop: r.join() === '0,0,1,1' ? undefined : r })
  }
  return (
    <section className="image-tools" aria-label="Image">
      <Row icon={ImageUp} onClick={() => e.replaceImage(o)}>
        Replace screenshot
      </Row>
      <h4>
        <Crop size={15} aria-hidden="true" /> Crop
      </h4>
      <div className="fields">
        {['left', 'top', 'right', 'bottom'].map((k) => (
          <Field
            key={k}
            label={k[0].toUpperCase() + k.slice(1) + ' %'}
            value={pct(inset[k])}
            max={99}
            change={set(k)}
          />
        ))}
      </div>
      {cropOf(o) && <Row onClick={() => e.patch({ crop: undefined })}>Remove crop</Row>}
    </section>
  )
}
function Chips({ label, values, chosen, change, name = (v) => v }) {
  return (
    <fieldset className="chips">
      <legend>{label}</legend>
      {values.map((v) => {
        const on = chosen.includes(v)
        return (
          <button
            key={v}
            type="button"
            className={'chip' + (on ? ' on' : '')}
            aria-pressed={on}
            onClick={() => change(on ? chosen.filter((c) => c !== v) : [...chosen, v])}
          >
            {name(v)}
          </button>
        )
      })}
    </fieldset>
  )
}
const strictness = { strict: 'Strict', flexible: 'Flexible' }
// The inspector for one annotation. Each change is one undo entry.
function NoteInspector({ E: e }) {
  const a = e.selectedNote
  const first = useRef()
  // Opening from the Annotations list moves keyboard focus here.
  useEffect(() => {
    if (e.inspectorFocus.current && first.current) {
      e.inspectorFocus.current = false
      first.current.focus()
    }
  }, [a?.id])
  if (!a) return <p>Select an annotation on the canvas or in the Annotations panel.</p>
  const set = (changes) => e.editNote(a.id, changes)
  const screen = e.intent.screens[a.screen]
  const frame = e.frames.find((f) => String(f.id) === a.screen)
  const pin = a.region[2] === 0 && a.region[3] === 0
  // Preserve: an empty scope list protects every scope and an empty property
  // list protects every property. The chips show that effective state.
  const preserve = a.action === 'Preserve'
  const scopesShown = a.protects.length && a.protects.length < scopes.length ? a.protects : ['all', ...scopes]
  const listKey = preserve ? 'protectedProperties' : 'affects'
  const list = a[listKey]
  const pct = (n) => Math.round(n * 100) + '%'
  return (
    <section className="note-inspector" aria-label="Annotation">
      <h4>
        <span className="note-dot" style={{ background: noteColor(a.action) }} aria-hidden="true" />
        <code>{a.code}</code>
        {a.orphaned ? ' · Orphaned' : screen?.code ? ' · ' + screen.code + (frame ? ' ' + frame.name : '') : ''}
      </h4>
      <label>
        Action
        <select ref={first} value={a.action} onChange={(ev) => set({ action: ev.target.value })}>
          {actions.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="notes">
        Text
        <textarea
          key={a.id + a.text}
          aria-label="Annotation text"
          rows={3}
          maxLength={limits.notes}
          defaultValue={a.text}
          placeholder="What should change, and why"
          onKeyDown={(ev) => {
            if (ev.key !== 'Escape') return
            ev.stopPropagation()
            ev.target.dataset.cancel = '1'
            ev.target.value = a.text
            ev.target.blur()
          }}
          onBlur={(ev) => {
            if (ev.target.dataset.cancel) return delete ev.target.dataset.cancel
            const raw = ev.target.value
            if (raw !== a.text && raw.trim() !== a.text) set({ text: raw.trim() })
          }}
        />
      </label>
      {/* M11 */}
      <VoiceNote e={e} a={a} />
      <Pick
        label="Strictness"
        values={['flexible', 'strict']}
        labels={strictness}
        value={a.strict ? 'strict' : 'flexible'}
        change={(v) => set({ strict: v === 'strict' })}
      />
      <Pick label="Priority" values={priorities} labels={Object.fromEntries(priorities.map((v) => [v, enumLabel(v)]))} value={a.priority} change={(priority) => set({ priority })} />
      <Pick label="Status" values={statuses} labels={Object.fromEntries(statuses.map((v) => [v, enumLabel(v)]))} value={a.status} change={(status) => set({ status })} />
      {preserve && (
        <Chips
          label="Protect"
          values={['all', ...scopes]}
          chosen={scopesShown}
          change={(next) => {
            if (next.includes('all') && !scopesShown.includes('all')) return set({ protects: [...scopes] })
            const chosen = scopes.filter((v) => next.includes(v))
            if (!chosen.length) return e.notify('Keep at least one scope, or choose All.')
            set({ protects: chosen })
          }}
          name={(v) => (v === 'all' ? 'All' : v === 'logic' ? 'Logic & data' : enumLabel(v))}
        />
      )}
      <Chips
        label={preserve ? 'Protected properties' : 'Affected properties'}
        values={[...(preserve ? ['all'] : []), ...properties, ...list.filter((v) => !properties.includes(v))]}
        chosen={preserve && !list.length ? ['all'] : list}
        change={(next) =>
          set({
            [listKey]: next.includes('all') && list.length ? [] : next.filter((v) => v !== 'all'),
          })
        }
        name={(v) => (v === 'all' ? 'All properties' : v)}
      />
      <label>
        Other property
        <input
          type="text"
          maxLength={40}
          placeholder="e.g. empty state"
          onKeyDown={(ev) => {
            if (ev.key === 'Escape') {
              ev.stopPropagation()
              ev.target.value = ''
              return ev.target.blur()
            }
            if (ev.key !== 'Enter') return
            const v = ev.target.value.trim()
            if (!propertyPattern.test(v)) return e.notify('Use letters, numbers, spaces or dashes.')
            if (list.length >= limits.affects) return e.notify('Up to ' + limits.affects + ' properties.')
            if (!list.includes(v)) set({ [listKey]: [...list, v] })
            ev.target.value = ''
          }}
        />
      </label>
      {a.orphaned && <Reattach E={e} a={a} />}
      <LinkedReferences E={e} target={{ kind: 'annotation', id: a.id }} />
      <RuleSection E={e} target={{ kind: 'annotation', id: a.id }} />
      <p>
        {pin ? 'Pin at ' + pct(a.region[0]) + ', ' + pct(a.region[1]) : 'Region ' + pct(a.region[0]) + ', ' + pct(a.region[1]) + ' · ' + pct(a.region[2]) + ' × ' + pct(a.region[3])}
        {a.ink.length > 0 && ' · ' + a.ink.length + ' ink stroke' + (a.ink.length > 1 ? 's' : '')}
      </p>
      <div className="inline">
        <Row icon={ArrowLeft} onClick={() => e.setPanel('annotations')}>
          All annotations
        </Row>
        <B name="Delete annotation" icon={Trash2} onClick={() => e.deleteNote(a.id)} />
      </div>
    </section>
  )
}
function Reattach({ E: e, a }) {
  return (
    <label>
      Reattach to
      <select
        aria-label={'Reattach ' + a.code + ' to a screen'}
        value=""
        onChange={(ev) => ev.target.value && e.editNote(a.id, { screen: ev.target.value })}
      >
        <option value="">Choose a screen</option>
        {e.frames.map((f) => (
          <option key={f.id} value={String(f.id)}>
            {(e.intent.screens[String(f.id)]?.code || '') + ' · ' + f.name}
          </option>
        ))}
      </select>
    </label>
  )
}
const anyOption = (list, labels = {}) => [['', 'All'], ...list.map((v) => [v, labels[v] || enumLabel(v)])]
// Every annotation, grouped by screen in canvas order, with orphans last.
function NotesPanel({ E: e }) {
  const [q, setQ] = useState(''),
    [action, setAction] = useState(''),
    [status, setStatus] = useState(''),
    [strict, setStrict] = useState(''),
    [orphan, setOrphan] = useState('')
  if (!e.intent) return <p>Annotations from a newer version of Crackup are read-only.</p>
  const all = e.intent.annotations
  const needle = q.trim().toLowerCase()
  const shown = all.filter(
    (a) =>
      (!action || a.action === action) &&
      (!status || a.status === status) &&
      (!strict || a.strict === (strict === 'strict')) &&
      (!orphan || !!a.orphaned === (orphan === 'orphaned')) &&
      (!needle || (a.code + ' ' + a.action + ' ' + a.text + ' ' + a.affects.join(' ')).toLowerCase().includes(needle)),
  )
  // One pass groups the records by screen, then frames give the order.
  const byScreen = new Map(),
    orphans = []
  for (const a of shown) {
    if (a.orphaned) orphans.push(a)
    else if (byScreen.has(a.screen)) byScreen.get(a.screen).push(a)
    else byScreen.set(a.screen, [a])
  }
  const groups = []
  for (const o of e.items) if (o.type === 'frame' && byScreen.has(String(o.id))) groups.push([o, byScreen.get(String(o.id))])
  const picks = (label, value, change, options) => (
    <Pick label={label} values={options.map(([v]) => v)} labels={Object.fromEntries(options)} value={value} change={change} />
  )
  const row = (a) => (
    <li key={a.id} className={e.note === a.id ? 'on' : ''}>
      <Button className="note-row" onClick={() => {
        e.inspectorFocus.current = true
        a.orphaned ? e.selectNote(a.id) : e.jumpNote(a)
      }}>
        <b className="note-num" style={{ background: noteColor(a.action) }}>
          {noteNumber(a.code)}
        </b>
        <span>
          <strong>
            {a.code} · {a.action}
            {a.strict ? ' · Strict' : ''}
          </strong>
          <small>{a.text || 'No text'}</small>
        </span>
        <em>{enumLabel(a.status)}</em>
      </Button>
      {a.orphaned && (
        <div className="inline">
          <Reattach E={e} a={a} />
          <B name={'Delete ' + a.code} icon={Trash2} onClick={() => e.deleteNote(a.id)} />
        </div>
      )}
    </li>
  )
  return (
    <section className="notes-panel" aria-label="Annotations list">
      <ListTabs E={e} />
      <div className="search">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Search annotations" placeholder="Search annotations" value={q} onChange={(ev) => setQ(ev.target.value)} />
      </div>
      <div className="note-filters">
        {picks('Action', action, setAction, anyOption(actions, Object.fromEntries(actions.map((v) => [v, v]))))}
        {picks('Status', status, setStatus, anyOption(statuses))}
        {picks('Strictness', strict, setStrict, anyOption(['strict', 'flexible']))}
        {picks('Attachment', orphan, setOrphan, anyOption(['attached', 'orphaned']))}
      </div>
      <p className="note-count" role="status">
        {shown.length === all.length
          ? all.length + ' annotation' + (all.length === 1 ? '' : 's')
          : shown.length + ' of ' + all.length + ' annotations'}
        {all.some((a) => a.orphaned) && ' · ' + all.filter((a) => a.orphaned).length + ' orphaned'}
      </p>
      {!all.length && (
        <p>
          Choose <b>Annotate</b> in the toolbar (N), then drag a region or tap a frame.
        </p>
      )}
      {groups.map(([f, list]) => (
        <div key={f.id} className="note-group">
          <h4>
            {e.intent.screens[String(f.id)]?.code} · {f.name} <span>({list.length})</span>
          </h4>
          <ul>{list.map(row)}</ul>
        </div>
      ))}
      {orphans.length > 0 && (
        <div className="note-group orphans">
          <h4>
            Orphaned <span>({orphans.length})</span>
          </h4>
          <p>Their screen was deleted. Reattach each one to a screen or delete it.</p>
          <ul>{orphans.map(row)}</ul>
        </div>
      )}
    </section>
  )
}
function Style({ E: e }) {
  const o = e.first
  if (!o) return <p>Select an object to edit its style.</p>
  // Look up the shipped reference. Imported documents cannot supply URLs.
  const kit = o.kit && kits.find((k) => k.category === o.kit && k.name === o.kitName)
  const one = e.selected.length === 1,
    frame = o.type === 'frame',
    text = o.type === 'text',
    group = !!o.group
  let b = box(e.selected)
  const patch = e.patch
  const format = () =>
    Object.fromEntries(
      ['font', 'fontSize', 'fill', 'bold', 'italic', 'align', 'underline'].map((k) => [k, o[k]]),
    )
  const toggle = (label, k) => <Toggle label={label} value={o[k]} change={(v) => patch({ [k]: v })} />
  if (e.selected.some((item) => item.locked))
    return (
      <Row icon={LockOpen} onClick={() => patch({ locked: false }, true)}>
        Unlock
      </Row>
    )
  return (
    <>
      {kit && (
        <a className="kit-reference" href={kit.source} target="_blank" rel="noopener noreferrer">
          {kit.category} · {kit.name} ↗
        </a>
      )}
      {one && <Field label="Name" type="text" value={o.name || o.type} change={(v) => patch({ name: v })} />}
      <div className="inline">
        <B name="Duplicate" icon={Copy} onClick={() => e.act('duplicate')} />
        <B name="Bring to front" icon={ArrowUp} onClick={() => e.act('front')} />
        <B name="Send to back" icon={ArrowDown} onClick={() => e.act('back')} />
        <B name="Lock" icon={Lock} onClick={() => patch({ locked: true })} />
        <B name="Delete" icon={Trash2} onClick={() => e.act('delete')} />
      </div>
      {!frame && (
        <>
          {(!one || group) && (
            <Row icon={Box} onClick={() => e.act('group', !group)}>
              {group ? 'Ungroup' : 'Group'}
            </Row>
          )}
          {new Set(e.selected.map((item) => item.group || item)).size >= 3 && (
            <>
              <Row onClick={() => e.act('distribute', 'x')}>Distribute horizontally</Row>
              <Row onClick={() => e.act('distribute', 'y')}>Distribute vertically</Row>
            </>
          )}
          <Row icon={Books} onClick={() => e.act('element')}>
            Add to Library
          </Row>
          <div className="inline">
            {[
              AlignStartVertical,
              AlignCenterVertical,
              AlignEndVertical,
              AlignStartHorizontal,
              AlignCenterHorizontal,
              AlignEndHorizontal,
            ].map((Icon, i) => (
              <B
                name={['Left', 'Center', 'Right', 'Top', 'Middle', 'Bottom'][i]}
                key={i}
                icon={Icon}
                onClick={() => e.act('align', i)}
              />
            ))}
          </div>
        </>
      )}
      {one && (
        <div className="fields">
          {['x', 'y', 'w', 'h'].map((k) => (
            <Field
              key={k}
              label={k.toUpperCase()}
              value={Math.round(o[k])}
              min={'wh'.includes(k) ? 1 : -100000}
              change={(v) => patch({ [k]: v })}
            />
          ))}
        </div>
      )}
      {frame && one && <Screen E={e} frame={o} />}
      {one && (frame || o.type === 'image') && !e.guest && <ReferenceSection E={e} o={o} />}
      {frame && (
        <>
          {o.unit && (
            <p>
              {o.device} · {Math.round(o.w)} × {Math.round(o.h)} {o.unit}
              <br />
              {o.note}
            </p>
          )}
          {toggle('Filled bezel', 'thick')}
          {toggle('Status bar', 'status')}
          <Row
            onClick={() => {
              if (confirm('Clear this frame?')) e.commit({ items: e.items.filter((i) => !inFrame(i, o)) })
            }}
          >
            Clear content
          </Row>
          <Row onClick={() => e.setPanel('export')}>Export frame</Row>
        </>
      )}
      {one && text && (
        <>
          <Row
            icon={Type}
            onClick={() => {
              e.setPanel(null)
              e.act('edit', o)
            }}
          >
            Edit text
          </Row>
          <Pick
            label="Font"
            values={[regular, hand, print, 'Georgia', 'Arial', 'Courier New']}
            value={o.font || regular}
            change={(font) => patch({ font })}
          />
          <Field
            label="Size"
            value={Math.round(o.fontSize)}
            min={4}
            change={(fontSize) => patch({ fontSize })}
          />
          <Pick
            label="Alignment"
            values={['left', 'center', 'right']}
            value={o.align || 'left'}
            change={(align) => patch({ align })}
          />
          {toggle('Bold', 'bold')}
          {toggle('Italic', 'italic')}
          {toggle('Underline', 'underline')}
          <Row
            onClick={() => {
              const name = prompt('Style name')
              if (name) e.commit({ textStyles: [...(e.project.textStyles || []), { name, props: format() }] })
            }}
          >
            Save text style
          </Row>
          {(e.project.textStyles || []).map((s, i) => (
            <Row key={i} onClick={() => patch(s.props)}>
              Apply {s.name}
            </Row>
          ))}
        </>
      )}
      {one && o.type === 'image' && <ImageTools E={e} o={o} />}
      {one && ['frame', 'rect', 'image'].includes(o.type) && (
        <Field
          label="Corner radius"
          value={Math.round(o.radius || 0)}
          change={(radius) => patch({ radius })}
        />
      )}
      {one && ['rect', 'ellipse'].includes(o.type) && (
        <>
          <Pick
            label="Fill type"
            values={['Solid', 'Linear', 'Radial']}
            value={o.gradient || 'Solid'}
            change={(v) => patch({ gradient: v === 'Solid' ? null : v })}
          />
          {o.gradient && (
            <Field
              label="End color"
              type="color"
              value={o.endColor || purple}
              change={(endColor) => patch({ endColor })}
            />
          )}
          {o.gradient === 'Linear' && (
            <Field
              label="Angle"
              min={-360}
              max={360}
              value={o.angle || 0}
              change={(angle) => patch({ angle })}
            />
          )}
        </>
      )}
      {one && o.type === 'ink' && (
        <Row onClick={() => patch({ converted: !o.converted })}>
          {o.converted ? 'Convert to stroke' : 'Convert to object'}
        </Row>
      )}
      {one && !frame && (
        <Field
          label="Rotation"
          value={o.rotation || 0}
          min={-360}
          max={360}
          change={(rotation) => patch({ rotation })}
        />
      )}
      {!frame && (
        <>
          {toggle('Shadow', 'shadow')}
          {o.shadow && (
            <>
              <Field
                label="Shadow X"
                min={-100}
                max={100}
                value={o.shadowX ?? 0}
                change={(shadowX) => patch({ shadowX })}
              />
              <Field
                label="Shadow Y"
                min={-100}
                max={100}
                value={o.shadowY ?? 4}
                change={(shadowY) => patch({ shadowY })}
              />
              <Field label="Blur" max={50} value={o.blur ?? 5} change={(blur) => patch({ blur })} />
            </>
          )}
          <Field
            label="Opacity %"
            value={Math.round((o.opacity ?? 1) * 100)}
            max={100}
            change={(v) => patch({ opacity: v / 100 })}
          />
        </>
      )}
      {one && o.tabler && !o.solid && (
        <Field
          label="Icon weight"
          value={o.strokeWidth || 1.6}
          min={0.3}
          max={6}
          change={(strokeWidth) => patch({ strokeWidth })}
        />
      )}
      {one && ['rect', 'ellipse', 'line', 'arrow'].includes(o.type) && (
        <>
          <Field
            label="Stroke"
            type="color"
            value={o.stroke && o.stroke !== 'none' ? o.stroke : black}
            change={(stroke) => patch({ stroke })}
          />
          <Field
            label="Line width"
            value={o.strokeWidth ?? 1}
            change={(strokeWidth) => patch({ strokeWidth })}
          />
          {toggle('Dashed line', 'dash')}
        </>
      )}
      {one && !['line', 'arrow', 'image', 'icon'].includes(o.type) && (
        <Field
          label="Fill"
          type="color"
          value={o.fill && o.fill !== 'none' ? o.fill : '#ffffff'}
          change={(fill) => patch({ fill })}
        />
      )}
      {one && ['rect', 'ellipse'].includes(o.type) && (
        <Row onClick={() => patch({ fill: 'none', gradient: null })}>Remove fill</Row>
      )}
      <Palette E={e} />
      {o.swift && (
        <details>
          <summary>SwiftUI example</summary>
          <pre>{o.swift}</pre>
          <Row
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(o.swift)
                e.notify('Copied SwiftUI')
              } catch {
                e.notify('Select the code to copy it')
              }
            }}
          >
            Copy code
          </Row>
        </details>
      )}
    </>
  )
}
function Export({ E: e }) {
  const [fmt, format] = useState('PNG'),
    [region, area] = useState(e.selected.length ? 'selected' : e.frames.length ? 'each' : 'canvas'),
    [scale, res] = useState('2×')
  return (
    <>
      <Pick label="Format" values={['PNG', 'PDF', 'Crackup file']} value={fmt} change={format} />
      {fmt !== 'Crackup file' ? (
        <>
          <label>
            Area
            <select value={region} onChange={(ev) => area(ev.target.value)}>
              {e.frames.length > 0 && <option value="each">Each frame</option>}
              <option value="canvas">Whole sketch</option>
              <option value="screen">Visible screen</option>
              {e.selected.length > 0 && <option value="selected">Selection bounds</option>}
            </select>
          </label>
          <Pick label="Resolution" values={['1×', '2×', '3×']} value={scale} change={res} />
          <Toggle label="Mask in frames" value={e.settings.mask} change={(mask) => e.prefs({ mask })} />
          {region === 'each' && e.frames.length > 1 && (
            <p>
              {e.frames.length} {fmt === 'PDF' ? 'pages in one PDF' : 'PNG files in one ZIP'}
            </p>
          )}
        </>
      ) : (
        <p>Editable .crackup project for this web app</p>
      )}
      <Button
        className="primary"
        pendingAnnouncement="Exporting"
        disabled={e.busy || (!e.items.length && fmt !== 'Crackup file')}
        onClick={() =>
          e.output(fmt === 'Crackup file' ? 'project' : fmt.toLowerCase(), region, parseInt(scale))
        }
      >
        {e.busy ? 'Exporting…' : 'Export ' + fmt}
      </Button>
    </>
  )
}
function Settings({ E: e }) {
  let s = e.settings
  const check = (k, label) => <Toggle label={label} value={s[k]} change={(v) => e.prefs({ [k]: v })} />
  return (
    <>
      <Pick
        label="Grid"
        values={['Dots', 'Lines', 'Off']}
        value={s.grid}
        change={(grid) => e.prefs({ grid })}
      />
      {['step', 'columns', 'rows', 'margin', 'gutter'].map((k, i) => (
        <Field
          key={k}
          label={['Spacing', 'Columns', 'Rows', 'Margin', 'Gutter'][i]}
          min={i ? 0 : 4}
          max={i ? 64 : 256}
          value={s[k]}
          change={(v) => e.prefs({ [k]: v })}
        />
      ))}
      <Field
        label="Grid color"
        value={s.gridColor}
        type="color"
        change={(gridColor) => e.prefs({ gridColor })}
      />
      <Field
        label="Background"
        value={s.background}
        type="color"
        change={(background) => e.prefs({ background })}
      />
      {check('snap', 'Snap to guides')}
      {check('align', 'Snap to objects')}
      {check('mask', 'Mask in frames')}
      <h4>Apple Pencil & touch</h4>
      <PencilTest />
      {check('autoPen', 'Draw with Pencil in Select')}
      <Toggle
        label="Palm rejection"
        value={s.palmGuard !== false}
        change={(palmGuard) => e.prefs({ palmGuard })}
      />
      {check('penOnly', 'Ignore all touch on canvas')}
      <Toggle
        label="Finger drawing"
        value={s.finger && !s.penOnly}
        change={(finger) => e.prefs(finger ? { finger, penOnly: false } : { finger })}
      />
      <p>
        Palm rejection filters broad touches and contact near pen use. If the canvas still moves under your
        hand, turn on Ignore all touch and navigate with the zoom controls.
      </p>
      <p>
        Select an ink tool to draw with one finger. Use Pan or two fingers to move the canvas. Pinch to zoom.
        Tap with two fingers to undo or three to redo. Turn off Finger drawing to pan with one finger while
        the Pencil draws.
      </p>
      <Row icon={Plus} onClick={() => e.act('addColumn')}>
        Add frame column
      </Row>
      <Row icon={Plus} onClick={() => e.act('addRow')}>
        Add frame row
      </Row>
    </>
  )
}
export function Panel({ E: e }) {
  const aside = useRef()
  // Coming back from the rule inspector: focus the token that opened it, or
  // the panel heading if that rule is gone.
  useEffect(() => {
    const back = e.returnTo?.current
    if (!back?.focus || back.panel !== e.panel) return
    e.returnTo.current = null
    const same = aside.current?.querySelectorAll(`[data-rule="${CSS.escape(String(back.rule))}"]`) || []
    const el = same[back.nth || 0] || same[0] || aside.current?.querySelector('.panelhead b')
    el?.focus({ preventScroll: false })
  }, [e.panel])
  const k = e.panel,
    go = e.setPanel,
    o = e.first,
    close = () => go(null)
  const titles = {
    menu: 'Sketch',
    pad: 'iPad drawing pad',
    images: 'Image thumbnails',
    zoom: 'Zoom',
    pen: 'Drawing tools',
    style: 'Style',
    prototype: 'Prototype',
    canvas: 'Canvas & input',
    annotation: 'Annotation',
    annotations: 'Annotations',
    references: 'References',
    memory: 'Design memory',
    rule: 'Rule',
    compile: 'Compile',
    review: 'Implementation Review',
    agent: 'Agent report',
    masks: 'Redactions', // M6
    suggestions: 'Suggestions', // M12
    components: 'Components', // M9
  }
  return (
    <aside
      ref={aside}
      className={'panel float ' + k}
      aria-label={titles[k] || (k === 'layers' ? 'Layers' : k)}
      onPointerDown={(evt) => evt.stopPropagation()}
    >
      <div className="panelhead">
        <b tabIndex={-1}>{titles[k] || k[0].toUpperCase() + k.slice(1)}</b>
        {k === 'layers' && <B name="Canvas & input" icon={Settings2} onClick={() => go('canvas')} />}
        <B name="Close panel" icon={X} onClick={close} />
      </div>
      <div className="body">
        {k === 'pad' && <PadPairing pad={e.pad} />}
        {k === 'images' && (
          <div className="image-navigator">
            {e.items.filter(v => v.type === 'image' && !v.hidden).map((v,i) => (
              <Button key={v.id} title={v.name} onClick={() => {
                const frame=e.frames.find(f=>inFrame(v,f))
                e.selectTool('select')
                e.select([v.id])
                if (!e.locked) e.jump(frame || v)
                close()
              }}>
                <img loading="lazy" src={v.src} alt="" />
                <span>{v.name || 'Image ' + (i+1)}</span>
              </Button>
            ))}
          </div>
        )}
        {k === 'menu' && (
          <>
            <Field label="Title" value={e.project.name} type="text" change={(name) => e.commit({ name })} />
            <Row icon={Settings2} onClick={() => go('canvas')}>
              Canvas & input
            </Row>
            {e.openTour && !e.guest && (
              <Row
                icon={Eye}
                onClick={() => {
                  close()
                  e.openTour()
                }}
              >
                Feature tour
              </Row>
            )}
            {!installed() && (
              <Row
                icon={Expand}
                onClick={async () => {
                  close()
                  if (!fullscreenSupported() || !(await toggleFullscreen())) e.notify(fullscreenHint)
                }}
              >
                {fullscreenActive() ? 'Exit full screen' : 'Full screen'}
              </Row>
            )}
            {e.guest ? (
              <Row icon={PenTool} onClick={e.back}>Quick Draw</Row>
            ) : (
              <Row icon={Tablet} onClick={() => go('pad')}>
                iPad drawing pad
              </Row>
            )}
            {e.items.some(v=>v.type==='image' && !v.hidden) && (
              <Row icon={Image} onClick={()=>go('images')}>Image thumbnails</Row>
            )}
            <Row icon={Books} onClick={() => e.act('library', 'Elements')}>
              Elements
            </Row>
            <Row icon={Layers} onClick={() => go('layers')}>
              Layers
            </Row>
            {!e.guest && (
              <>
                <Row icon={MessageSquare} onClick={() => go('annotations')}>
                  Annotations
                </Row>
                <Row icon={EyeOff} onClick={() => go('masks')}>
                  Redactions
                </Row>
                <Row icon={Link} onClick={() => go('references')}>
                  References
                </Row>
                <Row icon={Shapes} onClick={() => go('memory')}>
                  Design memory
                </Row>
                <Row icon={Shapes} onClick={() => go('components')}>
                  Components
                </Row>
                <Row icon={FileCode} onClick={() => go('compile')}>
                  Compile
                </Row>
                <Row icon={CheckCircle} onClick={() => go('review')}>
                  Implementation Review
                </Row>
                <Row icon={Bot} onClick={() => go('agent')}>
                  Import agent report
                </Row>
                {/* M12 */}
                <Row icon={Eye} onClick={() => go('suggestions')}>
                  Suggestions
                </Row>
                <Row
                  icon={Play}
                  onClick={() => {
                    close()
                    e.present()
                  }}
                >
                  Present for review
                </Row>
                <Toggle
                  label="Show annotations"
                  value={e.showNotes}
                  change={(notes) => e.prefs({ notes })}
                />
              </>
            )}
            <Row icon={Shapes} onClick={() => go('colors')}>
              Colors
            </Row>
            <Row
              icon={PenTool}
              onClick={() => {
                e.selectTool('pen')
                go('pen')
              }}
            >
              Drawing tools
            </Row>
            <Row
              icon={Focus}
              onClick={() => {
                close()
                e.focusOn()
              }}
            >
              Focus mode
            </Row>
            <Row
              icon={Play}
              onClick={() => {
                e.setMode(e.mode === 'Design' ? 'Prototype' : 'Design')
                e.selectTool('select')
                go(e.mode === 'Design' ? 'prototype' : null)
              }}
            >
              {e.mode === 'Design' ? 'Prototype' : 'Design'}
            </Row>
            <Row icon={FileDown} onClick={() => go('export')}>
              Export
            </Row>
            <details>
              <summary>Keyboard shortcuts</summary>
              <p>
                V Select · H Pan · P Pen · L Lasso · E Eraser · T Text · R Rectangle · O Ellipse · A Arrow · N
                Annotate · F Focus · 0 Fit
              </p>
              <p>
                ⌘ or Ctrl with Z Undo, ⇧ Z Redo, D Duplicate, G Group, E Export, C Copy, V Paste. Hold Space
                to pan.
              </p>
            </details>
          </>
        )}
        {k === 'zoom' && (
          <>
            {[0.25, 0.5, 0.75, 1, 1.5, 2, 4].map((v) => (
              <Row
                key={v}
                active={e.cam.z === v}
                disabled={e.locked}
                onClick={() => {
                  e.zoom(v)
                  close()
                }}
              >
                {v * 100}%
              </Row>
            ))}
            <Row
              disabled={e.locked}
              onClick={() => {
                e.fit()
                close()
              }}
            >
              Fit content
            </Row>
            <Row onClick={() => go('canvas')}>Canvas & input</Row>
          </>
        )}
        {k === 'library' && <Library E={e} />}
        {k === 'style' && (
          <>
            {e.selected.length === 1 && (
              <div className="layer-caption" dir="auto">
                {layerName(o)}
              </div>
            )}
            <Style E={e} />
          </>
        )}
        {k === 'canvas' && <Settings E={e} />}
        {k === 'colors' && <Palette E={e} />}
        {k === 'export' && <Export E={e} />}
        {k === 'shapes' && (
          <>
            {['rect', 'ellipse', 'line', 'arrow'].map((t, i) => (
              <Row key={t} icon={[Square, Circle, Minus, MoveUpRight][i]} onClick={() => e.selectTool(t)}>
                {['Rectangle', 'Ellipse', 'Line / ruler', 'Arrow'][i]}
              </Row>
            ))}
          </>
        )}
        {k === 'pen' && (
          <>
            <Pick
              label="Tool"
              value={e.tool}
              values={[...penTools, 'eraser']}
              change={(t) => {
                e.selectTool(t)
                go('pen')
              }}
            />
            <label>
              Width · {e.style.size}
              <input
                type="range"
                min="1"
                max="55"
                value={e.style.size}
                onChange={(ev) => e.changeStyle({ size: +ev.target.value })}
              />
            </label>
            {penTools.includes(e.tool) && (
              <Toggle
                label="Finger drawing"
                value={e.settings.finger && !e.settings.penOnly}
                change={(finger) => e.prefs(finger ? { finger, penOnly: false } : { finger })}
              />
            )}
            {e.tool === 'eraser' ? (
              <>
                <Toggle
                  label="Partial eraser"
                  value={e.settings.partial}
                  change={(partial) => e.prefs({ partial })}
                />
                <Toggle
                  label="Include objects"
                  value={e.settings.eraseObjects}
                  change={(eraseObjects) => e.prefs({ eraseObjects })}
                />
                <p>
                  {e.settings.penOnly
                    ? 'Touch is disabled. '
                    : 'One finger erases. Two fingers move the canvas. '}
                  {e.settings.partial
                    ? 'Cut only along the eraser path.'
                    : 'Remove whole strokes and drawn shapes.'}{' '}
                  {e.settings.eraseObjects
                    ? 'All unlocked layers under the eraser are affected, including template parts. Frames are protected.'
                    : 'Turn on Include objects for text, images and template parts.'}
                </p>
              </>
            ) : (
              <>
                <label>
                  Opacity
                  <input
                    type="range"
                    min=".05"
                    max="1"
                    step=".05"
                    value={e.style.opacity}
                    onChange={(ev) => e.changeStyle({ opacity: +ev.target.value })}
                  />
                </label>
                <Pick
                  label="Shape detection"
                  values={['off', 'hold', 'auto']}
                  value={e.settings.detect}
                  change={(detect) => e.prefs({ detect })}
                />
                <Palette E={e} />
              </>
            )}
            <Row icon={Settings2} onClick={() => go('canvas')}>
              Canvas & input
            </Row>
            {!installed() && (
              <Row
                icon={Expand}
                onClick={async () => {
                  close()
                  if (!fullscreenSupported() || !(await toggleFullscreen())) e.notify(fullscreenHint)
                }}
              >
                {fullscreenActive() ? 'Exit full screen' : 'Full screen'}
              </Row>
            )}
          </>
        )}
        {k === 'layers' && <LayerList E={e} />}
        {k === 'annotation' && <NoteInspector E={e} />}
        {k === 'annotations' && <NotesPanel E={e} />}
        {k === 'masks' && <MaskPanel E={e} />}
        {k === 'memory' && <MemoryPanel E={e} />}
        {k === 'suggestions' && <SuggestionsPanel E={e} />}
        {k === 'compile' && (
          <Suspense fallback={<p className="compile-note">Loading the compiler…</p>}>
            <CompilePanel E={e} />
          </Suspense>
        )}
        {k === 'agent' && (
          <Suspense fallback={<p className="compile-note">Loading…</p>}>
            <AgentReportPanel E={e} />
          </Suspense>
        )}
        {k === 'components' && (
          <Suspense fallback={<p className="compile-note">Loading components…</p>}>
            <ComponentsPanel E={e} />
          </Suspense>
        )}
        {k === 'rule' && <RuleInspector E={e} />}
        {k === 'review' && (
          <Suspense fallback={<p className="review-note">Loading review…</p>}>
            <ReviewPanel E={e} />
          </Suspense>
        )}
        {k === 'references' && (
          <>
            <ListTabs E={e} />
            <ReferencesPanel E={e} />
          </>
        )}
        {k === 'prototype' && (
          <>
            <Row
              icon={Play}
              onClick={() => {
                e.selectTool('select')
                e.target('start')
                close()
              }}
            >
              Change starting point
            </Row>
            {o && o.type !== 'frame' ? (
              <>
                <h4>{o.text || o.name || o.type}</h4>
                {o.hotspot && !o.locked && (
                  <Row icon={Trash2} onClick={() => e.act('delete')}>
                    Delete hotspot
                  </Row>
                )}
                <Row
                  icon={Link}
                  onClick={() => {
                    e.selectTool('select')
                    e.target('link')
                    close()
                  }}
                >
                  Go to frame…
                </Row>
                {e.frames.map((f, i) => (
                  <Row key={f.id} active={o.link === f.id} onClick={() => e.patch({ link: f.id })}>
                    {i + 1} · {f.name}
                  </Row>
                ))}
                <Row active={o.link === 'back'} onClick={() => e.patch({ link: 'back' })}>
                  Back
                </Row>
                <Row active={!o.link} onClick={() => e.patch({ link: null })}>
                  None
                </Row>
                <Pick
                  label="Transition"
                  values={['slide', 'fade', 'instant']}
                  value={o.transition || 'slide'}
                  change={(transition) => e.patch({ transition })}
                />
              </>
            ) : (
              <p>Select an object on the canvas to link it to another frame.</p>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

export { Field, Pick, Row, Toggle, Chips }
