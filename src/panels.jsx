import { Switch, SwitchThumb } from '@ui-sdk/react/switch'
import { Button } from '@ui-sdk/react/button'
import React, { useState, useEffect } from 'react'
import {
  X,
  Search,
  ChevronRight,
  Square,
  Circle,
  Minus,
  MoveUpRight,
  PenTool,
  Settings2,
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
} from 'lucide-react'
import { B } from './ui'
import { Scene } from './art'
import { frames, elements } from './catalog'
import { sets } from './sets'
import { uid, box, penTools, palettes, regular, hand, print, black, purple, clamp, inFrame } from './model'
export const all = [...sets, ...elements]
const more = [
  [
    'Phones',
    'phone',
    55,
    [
      ['iPhone 18 Pro', 402, 874],
      ['iPhone 18 Pro Max', 440, 956],
      ['iPhone Duo Outer', 344, 882],
      ['iPhone Duo Inner', 768, 884],
      ['iPhone 17', 402, 874],
      ['iPhone 17 Pro', 402, 874],
      ['iPhone 17 Pro Max', 440, 956],
      ['iPhone Air', 420, 912],
      ['iPhone 16 / 15 Pro', 393, 852],
      ['iPhone 16 Plus / 15 Pro Max', 430, 932],
      ['iPhone 15 / 14 Pro', 393, 852],
      ['iPhone 14 Plus / 13 Pro Max', 428, 926],
      ['iPhone 12 / 12 Pro', 390, 844],
      ['iPhone 12 mini', 375, 812],
      ['iPhone 11 Pro Max', 414, 896],
    ],
  ],
  [
    'Phones',
    'phone',
    8,
    [
      ['iPhone 8', 375, 667],
      ['iPhone 8 Plus', 414, 736],
    ],
  ],
  [
    'Tablets',
    'tablet',
    25,
    [
      ['iPad Pro 13″', 1032, 1376],
      ['iPad Pro 11″ M4', 834, 1210],
      ['iPad Air 13″', 1024, 1366],
      ['iPad mini 6', 744, 1133],
    ],
  ],
  [
    'Watch',
    'watch',
    38,
    [
      ['Watch 42 mm', 187, 223],
      ['Watch 46 mm', 208, 248],
      ['Apple Watch Ultra', 205, 251],
    ],
  ],
  [
    'Web',
    'web',
    0,
    [
      ['Web 4:3', 1024, 768],
      ['Web 16:9', 1366, 768],
      ['Web Long', 1440, 3200],
    ],
  ],
  [
    'Desktop',
    'desktop',
    12,
    [
      ['Mac App', 1152, 740],
      ['iMac', 2240, 1260],
      ['MacBook Air', 1470, 956],
    ],
  ],
].flatMap(([category, kind, radius, sizes]) =>
  sizes.map(([name, w, h]) => ({ name, w, h, radius, kind, category })),
)
export const devices = [...more, ...frames]
function Row({ children, icon: Icon, onClick, active, disabled }) {
  return (
    <Button className={'row' + (active ? ' on' : '')} onClick={onClick} disabled={disabled}>
      {Icon && <Icon size={18} />}
      <span>{children}</span>
      {active && <Check size={17} />}
    </Button>
  )
}
function Field({ label, value, change, type = 'number', min = 0, max = 1e5 }) {
  if (type === 'color')
    return (
      <label>
        {label}
        <input type="color" value={value} onChange={(ev) => change(ev.target.value)} />
      </label>
    )
  return (
    <label>
      {label}
      <input
        key={String(value)}
        type={type}
        defaultValue={value}
        min={min}
        max={max}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur()
        }}
        onBlur={(e) => {
          let v = type === 'number' ? clamp(+e.target.value, min, max) : e.target.value.trim()
          if (v !== '' && v !== value) change(v)
        }}
      />
    </label>
  )
}
function Pick({ label, values, value, change }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {values.map((v) => (
          <option key={v}>{v}</option>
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
function Library({ E: e }) {
  const [query, search] = useState(''),
    [cat, category] = useState('All'),
    [weight, setWeight] = useState('tabler-outline'),
    [data, dataSet] = useState(null),
    [limit, show] = useState(48),
    [rot, rotate] = useState(false)
  const [w, setW] = useState(390),
    [h, setH] = useState(844)
  const isFrame = e.tab === 'Frames',
    sym = e.tab === 'Symbols'
  useEffect(() => {
    if (!sym) return
    let obsolete = false
    dataSet(null)
    const request = (symbolCache[weight] ??= fetch('/symbols-' + weight + '.json').then((r) => r.json()))
    request
      .then((obj) => {
        if (!obsolete) dataSet(obj)
      })
      .catch(() => {
        delete symbolCache[weight]
        e.notify('Could not load symbols')
      })
    return () => {
      obsolete = true
    }
  }, [sym, weight])
  const list = isFrame ? devices : [...e.custom, ...all],
    q = query.toLowerCase()
  const filtered = sym
    ? Object.keys(data || {}).filter((s) => s.includes(q.replaceAll(' ', '-')))
    : list.filter(
        (o) => (cat === 'All' || o.category === cat) && (o.name + ' ' + o.category).toLowerCase().includes(q),
      )
  if (q && sym) {
    const match = q.trim().replaceAll(' ', '-')
    const rank = (s) => (s === match ? 0 : s.startsWith(match) ? 1 : 2)
    filtered.sort((a, b) => rank(a) - rank(b) || a.length - b.length)
  }
  function attrs(el) {
    return {
      draggable: true,
      onDragStart: (ev) => ev.dataTransfer.setData('crackup', JSON.stringify(el)),
      onClick: () => e.insert(el),
    }
  }
  return (
    <>
      <div className="tabs">
        {['Frames', 'Elements', 'Symbols'].map((t) => (
          <button
            key={t}
            className={t === e.tab ? 'on' : ''}
            onClick={() => {
              e.setTab(t)
              search('')
              category('All')
              show(48)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <label className="search">
        <Search size={18} />
        <input
          placeholder={'Search ' + e.tab.toLowerCase()}
          value={query}
          onChange={(ev) => {
            search(ev.target.value)
            show(48)
          }}
        />
      </label>
      {sym ? (
        <Pick
          label="Symbol set"
          values={['tabler-outline', 'tabler-filled', 'thin', 'light', 'regular', 'bold', 'fill']}
          value={weight}
          change={setWeight}
        />
      ) : (
        <Pick
          label="Collection"
          values={['All', ...new Set(list.map((o) => o.category))]}
          value={cat}
          change={(v) => {
            category(v)
            show(48)
          }}
        />
      )}
      {isFrame && (
        <>
          <Toggle label="Rotate frames" value={rot} change={rotate} />
          <details>
            <summary>Custom frame</summary>
            <Field label="Width" min={10} value={w} change={setW} />
            <Field label="Height" min={10} value={h} change={setH} />
            <button
              className="primary"
              onClick={() => e.insert({ kind: 'plain', w, h, name: 'Custom', radius: 0 })}
            >
              Add frame
            </button>
          </details>
        </>
      )}
      <small>{sym && !data ? 'Loading symbols…' : filtered.length + ' ' + e.tab.toLowerCase()}</small>
      <div className={sym ? 'symbols' : 'cards'}>
        {filtered.slice(0, limit).map((o, i) => {
          if (sym) {
            const tabler = weight.startsWith('tabler'),
              solid = weight === 'tabler-filled'
            return (
              <button
                key={o}
                aria-label={'Insert ' + o}
                title={o}
                {...attrs({
                  name: o,
                  w: 48,
                  h: 48,
                  items: [
                    {
                      type: 'icon',
                      symbol: data[o],
                      tabler,
                      solid,
                      x: 0,
                      y: 0,
                      w: 48,
                      h: 48,
                      stroke: e.color,
                    },
                  ],
                })}
              >
                <svg viewBox={tabler ? '0 0 24 24' : '0 0 256 256'}>
                  <path
                    d={data[o]}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                    stroke={tabler && !solid ? 'currentColor' : 'none'}
                    fill={tabler && !solid ? 'none' : 'currentColor'}
                  />
                </svg>
              </button>
            )
          }
          let el = isFrame ? orient(o, rot) : o
          return (
            <button key={o.category + o.name} className="card" {...attrs(el)}>
              {isFrame ? (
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
                <svg viewBox={[-4, -4, o.w + 8, o.h + 8].join(' ')}>
                  <Scene items={o.items.map((v, j) => ({ ...v, id: j }))} scope={'lib' + i + '-'} />
                </svg>
              )}
              <strong>{o.name}</strong>
              <small>{isFrame ? el.w + ' × ' + el.h : o.category}</small>
            </button>
          )
        })}
      </div>
      {filtered.length > limit && (
        <button className="more" onClick={() => show(limit + 72)}>
          Show more
        </button>
      )}
    </>
  )
}
function Style({ E: e }) {
  const o = e.first
  if (!o) return <p>Select an object to edit its style.</p>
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
  if (o.locked)
    return (
      <Row icon={LockOpen} onClick={() => patch({ locked: false }, true)}>
        Unlock
      </Row>
    )
  return (
    <>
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
          {e.selected.length >= 3 && !group && (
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
      {frame && (
        <>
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
      {check('autoPen', 'Draw with Pencil in Select')}
      {check('penOnly', 'Ignore all touch on canvas')}
      {check('finger', 'Finger drawing')}
      <p>Ignore all touch blocks palms before Pencil contact. Use the zoom controls to navigate.</p>
      <p>
        With finger drawing off, use one finger to pan while drawing. Pinch to zoom. Tap with two fingers to
        undo or three to redo.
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
  const k = e.panel,
    go = e.setPanel,
    o = e.first,
    close = () => go(null)
  const titles = {
    menu: 'Sketch',
    zoom: 'Zoom',
    pen: 'Drawing tools',
    style: 'Style',
    prototype: 'Prototype',
    canvas: 'Canvas & input',
  }
  return (
    <aside className={'panel float ' + k} onPointerDown={(evt) => evt.stopPropagation()}>
      <div className="panelhead">
        <b>{titles[k] || k[0].toUpperCase() + k.slice(1)}</b>
        <B name="Close panel" icon={X} onClick={close} />
      </div>
      <div className="body">
        {k === 'menu' && (
          <>
            <Field label="Title" value={e.project.name} type="text" change={(name) => e.commit({ name })} />
            <Row icon={Settings2} onClick={() => go('canvas')}>
              Canvas & input
            </Row>
            <Row icon={Books} onClick={() => e.act('library', 'Elements')}>
              Elements
            </Row>
            <Row icon={Box} onClick={() => go('layers')}>
              Layers
            </Row>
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
                e.setFocus(true)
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
                V Select · H Pan · P Pen · L Lasso · E Eraser · T Text · R Rectangle · O Ellipse · A Arrow · F
                Focus · 0 Fit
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
        {k === 'style' && <Style E={e} />}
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
            {e.tool === 'eraser' ? (
              <Toggle
                label="Partial eraser"
                value={e.settings.partial}
                change={(partial) => e.prefs({ partial })}
              />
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
          </>
        )}
        {k === 'layers' && (
          <>
            <Row icon={Settings2} onClick={() => go('canvas')}>
              Canvas & input
            </Row>
            {[...e.items].reverse().map((v, i) => (
              <Row
                key={v.id}
                active={e.ids.includes(v.id)}
                icon={v.locked ? Lock : v.type === 'text' ? Type : v.type === 'ink' ? PenTool : Square}
                onClick={() => {
                  e.selectTool('select')
                  e.select([v.id])
                  go('style')
                }}
              >
                {v.text || v.name || v.icon || v.type}
              </Row>
            ))}
          </>
        )}
        {k === 'prototype' && (
          <>
            <Row
              icon={Play}
              onClick={() => {
                e.target('start')
                close()
              }}
            >
              Change starting point
            </Row>
            {o && o.type !== 'frame' ? (
              <>
                <h4>{o.text || o.name || o.type}</h4>
                <Row
                  icon={Link}
                  onClick={() => {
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
