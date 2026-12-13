import React, { memo } from 'react'
import * as icons from './icons'
import { regular, black, purple, inFrame } from './model'
import art from './trails.webp'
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
          {lines(o).map((line, i) => (
            <tspan key={i} x={x} y={size * (0.93 + i * 1.18)}>
              {line}
            </tspan>
          ))}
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
export const Item = memo(function Item({ o, clip, scope = 'main' }) {
  const id = scope + o.id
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
        {o.radius > 0 && (
          <clipPath id={'round' + id}>
            <rect width={o.w} height={o.h} rx={o.radius} />
          </clipPath>
        )}
        {o.cuts && (
          <mask id={'cut' + id}>
            <rect width={o.w} height={o.h} fill="white" />
            {o.cuts.map(([x, y, r], i) => (
              <circle key={i} cx={x * o.w} cy={y * o.h} r={r * o.w} fill="black" />
            ))}
          </mask>
        )}
        <g
          filter={o.shadow ? 'url(#sh' + id + ')' : undefined}
          mask={o.cuts ? 'url(#cut' + id + ')' : undefined}
          clipPath={o.radius && ['image', 'icon'].includes(o.type) ? 'url(#round' + id + ')' : undefined}
        >
          <Content o={o} id={id} />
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
    <g transform={`translate(${x} ${y})`} pointerEvents="none" color={o.stroke || black}>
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
export function ordered(items) {
  let objects = [],
    ink = [],
    frames = []
  for (let o of items) {
    if (o.hidden) continue
    if (o.type === 'frame') frames.push(o)
    else if (o.type === 'ink' && !o.converted && !o.group) ink.push(o)
    else objects.push(o)
  }
  return { frames, objects, ink }
}
export const Scene = memo(function Scene({ items, mask, scope = 'main', guides }) {
  let { frames, objects, ink } = ordered(items)
  return (
    <>
      {frames.map((o) => (
        <g key={o.id}>
          <clipPath id={'clip' + scope + o.id}>
            <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={o.radius} />
          </clipPath>
          <Item o={o} scope={scope} />
        </g>
      ))}
      {guides &&
        frames.map((o) => (
          <g key={o.id} pointerEvents="none" fill={purple} opacity=".08">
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
      {objects.map((o) => (
        <Item key={o.id} o={o} scope={scope} clip={mask ? frames.find((f) => inFrame(o, f))?.id : null} />
      ))}
      {frames.map((o) => (
        <Rim key={o.id} o={o} scope={scope} />
      ))}
      {ink.map((o) => (
        <Item key={o.id} scope={scope} o={o} />
      ))}
    </>
  )
})
