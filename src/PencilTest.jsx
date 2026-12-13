import React, { useRef } from 'react'
import { penReading } from './pen'
import { strokePath } from './ink'
import { eachSample } from './liveInk'
import './pencil-test.css'

// A scratch surface isolated from the document, its undo stack and autosave.
// Retain the last contact values on lift, when pressure normally returns to 0.
export function PencilTest() {
  const pad = useRef(),
    message = useRef(),
    values = useRef()
  const pen = useRef(null)
  function reset() {
    const node = pad.current
    node.getContext('2d').clearRect(0, 0, node.width, node.height)
    pen.current = null
    message.current.textContent = 'Draw here with Pencil'
    values.current.textContent = 'Pressure —  ·  Tilt —  ·  Roll —'
  }
  function sample(e) {
    if (e.pointerType !== 'pen') {
      if (!pen.current && e.type === 'pointerdown')
        message.current.textContent =
          e.pointerType === 'touch' ? 'Touch ignored in test area' : 'Use a pen to try pressure'
      return
    }
    const node = pad.current
    if (e.type === 'pointerdown') {
      if (e.isTrusted) node.setPointerCapture(e.pointerId)
      pen.current = {
        id: e.pointerId,
        rect: node.getBoundingClientRect(),
        color: getComputedStyle(node).color,
      }
    }
    const d = pen.current
    const p = penReading(e)
    if (!d) {
      message.current.textContent = 'Pen hovering'
      return
    }
    if (d.id !== e.pointerId) return
    const ctx = node.getContext('2d')
    ctx.setTransform(node.width / d.rect.width, 0, 0, node.height / d.rect.height, 0, 0)
    ctx.fillStyle = d.color
    const points = d.last ? [d.last] : []
    eachSample(
      e,
      d.rect,
      (point) => point,
      (point) => points.push(point),
    )
    const path = strokePath(points, 'pencil', 5)
    if (path) ctx.fill(new Path2D(path))
    ctx.resetTransform()
    d.last = points.at(-1)
    message.current.textContent = 'Pen contact'
    values.current.textContent =
      'Pressure ' +
      Math.round(p.pressure * 100) +
      '%  ·  Tilt ' +
      Math.round(p.tiltX) +
      '° / ' +
      Math.round(p.tiltY) +
      '°  ·  Roll ' +
      Math.round(p.twist) +
      '°'
  }
  function release(e) {
    if (e.pointerId !== pen.current?.id) return
    pen.current = null
    message.current.textContent = 'Last pen contact'
  }
  return (
    <details
      className="pencil-test"
      onToggle={(ev) => {
        if (ev.currentTarget.open) ev.currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>Test Pencil input</summary>
      <div>
        <span ref={message}>Draw here with Pencil</span>
        <button onClick={reset}>Clear</button>
      </div>
      <canvas
        aria-label="Pencil test area"
        ref={pad}
        width={600}
        height={220}
        onPointerDown={sample}
        onPointerMove={sample}
        onPointerUp={release}
        onLostPointerCapture={release}
        onPointerCancel={release}
      />
      <div ref={values}>Pressure — · Tilt — · Roll —</div>
      <p>
        Only pen strokes mark this area. Tilt shows X and Y. Values can stay at zero if the browser omits a
        sensor. Your sketch stays unchanged.
      </p>
    </details>
  )
}
