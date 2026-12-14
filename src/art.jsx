import React, { memo } from 'react'
import * as icons from './icons'
import { regular, black, purple, inFrame } from './model'
import { cutGeometry } from './eraser.js'
import art from './trails.webp'
import { ordered, freeInk } from './stack'
export { ordered }
export function lines(o) {
  if (o.noWrap) return [o.text]
  const ctx = (lines.ctx ??= document.createElement('canvas').getContext('2d'))
  ctx.font = (o.bold ? 'bold ' : '') + (o.fontSize || 20) + 'px "' + (o.font || regular) + '"'
  return String(o.text || '')
    .split('\n')
    .flatMap((row) => {
      let out = [],
        line = ''
      for (let part of row.split(' ')) {
        if (line && ctx.measureText(line + ' ' + part).width > o.w + 1) {
          out.push(line)
          line = part
        } else line += (line ? ' ' : '') + part
      }
      return [...out, line]
    })
}
const FontMetrics = React.createContext(false)
export function FontProvider({ children }) {
  const [ready, setReady] = React.useState(false)
  React.useEffect(() => {
    let active = true
    Promise.allSettled([
      document.fonts.load('700 32px "Caveat Variable"'),
      document.fonts.load('450 14px "Inter Variable"'),
    ]).then(() => {
      if (active) setReady(true)
    })
    return () => {
      active = false
    }
  }, [])
  return <FontMetrics.Provider value={ready}>{children}</FontMetrics.Provider>
}
function WrappedText({ o, x, size }) {
  React.useContext(FontMetrics)
  return lines(o).map((line, i) => (
    <tspan key={i} x={x} y={size * (0.93 + i * 1.18)}>
      {line}
    </tspan>
  ))
}
function Content({ o, id }) {
  let { w, h, fill = 'none', stroke = 'none', strokeWidth = 1.6, radius = 0 } = o
  const paint = {
    fill: o.gradient ? 'url(#grad' + id + ')' : fill,
    stroke,
    strokeWidth,
    strokeLinejoin: 'round',
    strokeLinecap: 'round',
    strokeDasharray: o.dash ? '8 6' : null,
  }
  switch (o.type) {
    case 'frame':
      return <rect width={w} height={h} rx={radius} fill={fill} />
    case 'rect':
      return <rect width={w} height={h} rx={radius} pointerEvents="all" {...paint} />
    case 'ellipse':
      return <ellipse pointerEvents="all" cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...paint} />
    case 'line':
    case 'arrow': {
      let [x, y] = [o.flipX ? w : 0, o.flipY ? h : 0]
      const a = (Math.atan2(h - 2 * y, w - 2 * x) * 180) / Math.PI,
        s = 10 + strokeWidth * 2
      return (
        <>
          <line x1={x} y1={y} x2={w - x} y2={h - y} {...paint} />
          {o.type === 'arrow' && (
            <path
              transform={`translate(${w - x} ${h - y}) rotate(${a})`}
              d={`M${-s} ${-s * 0.6}L0 0L${-s} ${s * 0.6}`}
              {...paint}
              fill="none"
            />
          )}
        </>
      )
    }
    case 'text': {
      let size = o.fontSize || 20,
        x = o.align === 'center' ? w / 2 : o.align === 'right' ? w : 0
      return (
        <text
          fontFamily={o.font || regular}
          fontWeight={o.bold ? 700 : 450}
          fontStyle={o.italic ? 'italic' : 'normal'}
          textDecoration={o.underline ? 'underline' : 'none'}
          fontSize={size}
          textAnchor={o.align === 'center' ? 'middle' : o.align === 'right' ? 'end' : 'start'}
          fill={o.fill || black}
        >
          <WrappedText o={o} x={x} size={size} />
        </text>
      )
    }
    case 'image':
      return (
        <image href={o.src} width={w} height={h} preserveAspectRatio={o.cover ? 'xMidYMid slice' : 'none'} />
      )
    case 'ink':
      return <path d={o.d} transform={`scale(${w / o.vw} ${h / o.vh})`} fill={fill} />
    case 'icon': {
      if (o.art != null)
        return (
          <svg
            width={w}
            height={h}
            viewBox={`0 ${o.art * 418 + 5} 1254 407`}
            overflow="hidden"
            preserveAspectRatio="xMidYMid slice"
          >
            <use href="#scenery" />
          </svg>
        )
      if (o.tabler)
        return (
          <path
            d={o.symbol}
            fill={o.solid ? stroke : 'none'}
            stroke={o.solid ? 'none' : stroke}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            strokeLinecap="round"
            transform={`scale(${w / 24} ${h / 24})`}
          />
        )
      if (o.symbol) return <path d={o.symbol} fill={stroke} transform={`scale(${w / 256} ${h / 256})`} />
      const Icon = Object.hasOwn(icons, o.icon) && icons[o.icon]?.$$typeof ? icons[o.icon] : icons.Square
      return <Icon width={w} height={h} color={stroke} fill={fill} strokeWidth={strokeWidth} />
    }
  }
}
function EraseMask({ o, id }) {
  const paths = new Map()
  // Batch same-width cuts into one SVG path, including legacy single dabs.
  for (const cut of o.cuts) {
    const [x, y, rx, ry, x2, y2] = cutGeometry(cut, o.w, o.h)
    if (!(rx > 0 && ry > 0)) continue
    const key = rx + ',' + ry
    let batch = paths.get(key)
    if (!batch) paths.set(key, (batch = { rx, ry, parts: [], end: null }))
    // A drag's cuts chain end to start: draw them as one polyline with round
    // joins, the same shape as separate capsules but far cheaper to rasterize.
    const ax = x / rx,
      ay = y / ry,
      bx = x2 / rx + (x === x2 && y === y2 ? 0.00001 : 0),
      by = y2 / ry
    if (batch.end && batch.end[0] === x && batch.end[1] === y) batch.parts.push('L' + bx + ' ' + by)
    else batch.parts.push('M' + ax + ' ' + ay + 'L' + bx + ' ' + by)
    batch.end = [x2, y2]
  }
  const pad = Math.max(32, (o.strokeWidth || 0) * 4)
  const region = { x: -pad, y: -pad, width: o.w + 2 * pad, height: o.h + 2 * pad }
  return (
    <mask id={'cut' + id} maskUnits="userSpaceOnUse" {...region}>
      <rect {...region} fill="white" />
      {[...paths].map(([key, { rx, ry, parts }]) => (
        <path
          key={key}
          d={parts.join('')}
          transform={'scale(' + rx + ' ' + ry + ')'}
          fill="none"
          stroke="black"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </mask>
  )
}
export const Item = memo(function Item({ o, clip, scope = 'main' }) {
  if (o.hotspot && o.type === 'rect') return null
  const id = scope + o.id
  const round = o.radius > 0 && (o.type === 'image' || o.type === 'icon')
  // A non-destructive crop, [x, y, w, h] of the image box. Removing it restores the image.
  const crop = o.type === 'image' && Array.isArray(o.crop) && o.crop.length === 4 ? o.crop : null
  if (!clip && !round && !crop && !o.cuts && !o.shadow && !o.gradient) {
    const transform =
      'translate(' +
      o.x +
      ' ' +
      o.y +
      ')' +
      (o.rotation ? ' rotate(' + o.rotation + ' ' + o.w / 2 + ' ' + o.h / 2 + ')' : '')
    return (
      <g data-id={o.id} transform={transform} opacity={o.opacity}>
        <Content o={o} id={id} />
      </g>
    )
  }
  return (
    <g clipPath={clip ? `url(#clip${scope}${clip})` : undefined} data-id={o.id}>
      <g
        transform={`translate(${o.x} ${o.y}) rotate(${o.rotation || 0} ${o.w / 2} ${o.h / 2})`}
        opacity={o.opacity ?? 1}
      >
        {o.gradient && (
          <defs>
            {o.gradient === 'Linear' ? (
              <linearGradient id={'grad' + id} gradientTransform={'rotate(' + (o.angle || 0) + ' .5 .5)'}>
                <stop stopColor={o.fill === 'none' ? 'white' : o.fill} />
                <stop offset="1" stopColor={o.endColor || purple} />
              </linearGradient>
            ) : (
              <radialGradient id={'grad' + id}>
                <stop stopColor={o.fill === 'none' ? 'white' : o.fill} />
                <stop offset="1" stopColor={o.endColor || purple} />
              </radialGradient>
            )}
          </defs>
        )}
        {o.shadow && (
          <defs>
            <filter id={'sh' + id} x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow
                dx={o.shadowX ?? 0}
                dy={o.shadowY ?? 4}
                stdDeviation={o.blur ?? 5}
                floodOpacity=".18"
              />
            </filter>
          </defs>
        )}
        {round && (
          <clipPath id={'round' + id}>
            <rect width={o.w} height={o.h} rx={o.radius} />
          </clipPath>
        )}
        {o.cuts && <EraseMask o={o} id={id} />}
        {crop && (
          <clipPath id={'crop' + id}>
            <rect x={crop[0] * o.w} y={crop[1] * o.h} width={crop[2] * o.w} height={crop[3] * o.h} />
          </clipPath>
        )}
        <g clipPath={crop ? 'url(#crop' + id + ')' : undefined}>
        <g
          filter={o.shadow ? 'url(#sh' + id + ')' : undefined}
          mask={o.cuts ? 'url(#cut' + id + ')' : undefined}
          clipPath={o.radius && ['image', 'icon'].includes(o.type) ? 'url(#round' + id + ')' : undefined}
        >
          <Content o={o} id={id} />
        </g>
        </g>
      </g>
    </g>
  )
})
export const Scenery = memo(() => (
  <defs>
    <image id="scenery" href={art} width="1254" height="1254" />
  </defs>
))
function Rim({ o, scope }) {
  const { x, y, w, h, radius = 0 } = o
  return (
    <g
      data-frame-piece={o.id}
      transform={`translate(${x} ${y})`}
      pointerEvents="none"
      color={o.stroke || black}
    >
      <rect
        width={w}
        height={h}
        rx={radius}
        stroke="currentColor"
        strokeWidth={o.thick ? 13 : 3.5}
        fill="none"
      />
      {o.status && w >= 260 && (
        <g fill="currentColor">
          <text x="38" y="36" fontFamily={regular} fontWeight="650" fontSize="18">
            9:41
          </text>
          <rect x={w / 2 - 50} y="15" width="100" height="27" rx="14" />
          <icons.Signal x={w - 105} y="16" size="22" strokeWidth="3" />
          <icons.Wifi x={w - 78} y="18" size="19" strokeWidth="3" />
          <icons.BatteryFull x={w - 54} y="14" size="27" />
        </g>
      )}
    </g>
  )
}
// Stable chunks keep a new pen stroke independent of the layout beneath it.
// Comparing immutable item references avoids a full React reconciliation.
const same = (a, b) => a === b || !!(a && b && a.length === b.length && a.every((item, i) => item === b[i]))
const renderItem = (o, scope, frames) => (
  <Item key={o.id} o={o} scope={scope} clip={freeInk(o) ? undefined : frames?.find((f) => inFrame(o, f))?.id} />
)
const Block = memo(
  function Block({ items, scope, frames }) {
    return <g data-batch="">{items.map((o) => renderItem(o, scope, frames))}</g>
  },
  (a, b) => a.scope === b.scope && same(a.frames, b.frames) && same(a.items, b.items),
)
function batches(items, scope, frames = null) {
  if (scope !== 'main' || items.length < 128) return items.map((o) => renderItem(o, scope, frames))
  const blocks = []
  for (let i = 0; i < items.length; i += 64)
    blocks.push(<Block key={i} items={items.slice(i, i + 64)} scope={scope} frames={frames} />)
  return blocks
}
export const Scene = memo(function Scene({ items, mask, scope = 'main', guides, trail }) {
  const { frames, objects, ink } = ordered(items)
  return (
    <>
      <Layout frames={frames} objects={objects} mask={mask} scope={scope} guides={guides} />
      <TrailMasked trail={trail}>{batches(ink, scope)}</TrailMasked>
    </>
  )
})
export const InkLayer = memo(function InkLayer({ ink, trail }) {
  return <TrailMasked trail={trail}>{batches(ink, 'main')}</TrailMasked>
})
// A partial-erase drag in progress: the topmost ink run is masked by the
// eraser's trail as one layer. The group is always there, so starting or
// ending a drag never remounts the strokes inside it.
function TrailMasked({ trail, children }) {
  return (
    <g data-ink-run="" mask={trail ? 'url(#erase-trail)' : undefined}>
      {trail && (
        <mask id="erase-trail" maskUnits="userSpaceOnUse" {...rect(trail.box)}>
          <rect {...rect(trail.box)} fill="white" />
          <path
            d={trail.d}
            fill="none"
            stroke="black"
            strokeWidth={trail.r * 2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      )}
      {children}
    </g>
  )
}
const rect = (b) => ({ x: b.x, y: b.y, width: b.w, height: b.h })
export const Layout = memo(
  function Layout({ frames, objects, mask, scope, guides }) {
    return (
      <>
        {frames.map((o) => (
          <g key={o.id} data-frame-piece={o.id}>
            <clipPath id={'clip' + scope + o.id}>
              <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={o.radius} />
            </clipPath>
            <Item o={o} scope={scope} />
          </g>
        ))}
        {guides &&
          frames.map((o) => (
            <g key={o.id} data-frame-piece={o.id} pointerEvents="none" fill={purple} opacity=".08">
              {['columns', 'rows'].flatMap((key) => {
                let n = guides[key] || 0,
                  v = key === 'columns',
                  m = guides.margin || 0,
                  g = guides.gutter || 0,
                  len = ((v ? o.w : o.h) - 2 * m - (n - 1) * g) / n
                return (
                  len > 0 &&
                  Array.from({ length: n }, (_, i) => (
                    <rect
                      key={key + i}
                      x={o.x + (v ? m + i * (len + g) : 0)}
                      y={o.y + (!v ? m + i * (len + g) : 0)}
                      width={v ? len : o.w}
                      height={v ? o.h : len}
                    />
                  ))
                )
              })}
            </g>
          ))}
        {batches(objects, scope, mask ? frames : null)}
        {frames.map((o) => (
          <Rim key={o.id} o={o} scope={scope} />
        ))}
      </>
    )
  },
  (a, b) =>
    a.mask === b.mask &&
    a.scope === b.scope &&
    a.guides === b.guides &&
    same(a.frames, b.frames) &&
    same(a.objects, b.objects),
)
