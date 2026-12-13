import React, { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { X, Images, ArrowLeft, ArrowRight } from 'lucide-react'
import { devices } from './devices'
import { autoTemplate, readImage } from './imageGrid'
import './imageImport.css'

const presets = [
  { name: 'Square', w: 480, h: 480, kind: 'plain', radius: 16 },
  { name: 'Phone', w: 390, h: 844, kind: 'phone', radius: 44 },
  { name: 'Landscape', w: 800, h: 450, kind: 'plain', radius: 16 },
  ...devices,
]
export function ImageImport({ batch, close, place, notify }) {
  const ref = useRef(null)
  const [images, setImages] = useState(null)
  const [loaded, setLoaded] = useState(0)
  const [template, pick] = useState(0)
  const [gap, setGap] = useState(80)
  const [padding, setPadding] = useState(5)
  const [columns, setColumns] = useState(Math.min(5, Math.ceil(Math.sqrt(batch.files.length))))
  const [active, focus] = useState(0)
  const latest = useRef()
  useLayoutEffect(() => {
    latest.current = { place, close, notify }
  })
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    let cancelled = false
    async function read() {
      const ready = []
      let error
      for (const file of batch.files) {
        try {
          ready.push(await readImage(file))
        } catch (e) {
          error = e
        }
        if (cancelled) return
        setLoaded((n) => n + 1)
      }
      if (!ready.length) {
        latest.current.close()
        latest.current.notify(error?.message || 'No readable images')
      } else if (batch.files.length === 1) latest.current.place(ready)
      else {
        setColumns((n) => Math.min(n, ready.length))
        setImages(ready)
      }
    }
    read()
    return () => {
      cancelled = true
    }
  }, [batch])
  if (batch.files.length === 1) return null
  const formats = images ? [autoTemplate(images[0]), ...presets] : []
  const format = formats[template]
  const tile = format ? Math.min(190, (195 * format.w) / format.h) : 0
  const pitch = format ? Math.min(42, Math.max(12, (gap * tile) / format.w)) : 0
  function swap(offset) {
    const next = images.slice(),
      dest = active + offset
    ;[next[active], next[dest]] = [next[dest], next[active]]
    setImages(next)
    focus(dest)
    ref.current
      .querySelectorAll('.image-preview button')
      [dest]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  return (
    <dialog className="image-import" aria-labelledby="import-title" ref={ref} onCancel={close}>
      <header>
        <Images aria-hidden="true" />
        <h2 id="import-title">Arrange images</h2>
        <button onClick={close} aria-label="Cancel import">
          <X size={20} />
        </button>
      </header>
      {!images ? (
        <p role="status">
          Reading images… {loaded} / {batch.files.length}
        </p>
      ) : (
        <>
          <section className="image-options">
            <label>
              Frame template
              <select value={template} onChange={(e) => pick(+e.target.value)}>
                {formats.map((f, i) => (
                  <option key={i} value={i}>
                    {f.name} · {f.w} × {f.h}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Columns
              <select value={columns} onChange={(e) => setColumns(+e.target.value)}>
                {Array.from({ length: Math.min(images.length, 12) }, (_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
            </label>
            <label>
              Spacing
              <select value={gap} onChange={(e) => setGap(+e.target.value)}>
                {[48, 64, 80, 100, 120, 160].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Inset
              <select value={padding} onChange={(e) => setPadding(+e.target.value)}>
                {[0, 3, 5, 8, 10, 15].map((v) => (
                  <option key={v} value={v}>
                    {v}%
                  </option>
                ))}
              </select>
            </label>
          </section>
          {images.length < batch.files.length && (
            <p role="alert">Skipped {batch.files.length - images.length} unreadable or unsupported files.</p>
          )}
          <section className="image-scroll" aria-label="Image layout preview">
            <div
              className="image-preview"
              style={{
                gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))',
                gap: pitch,
                minWidth: columns * 80 + (columns - 1) * pitch,
                maxWidth: columns * tile + (columns - 1) * pitch,
              }}
            >
              {images.map((image, i) => (
                <button key={i} title={image.name} aria-pressed={active === i} onClick={() => focus(i)}>
                  <div
                    style={{
                      aspectRatio: format.w + '/' + format.h,
                      borderRadius:
                        ((format.radius || 0) / format.w) * 100 +
                        '% / ' +
                        ((format.radius || 0) / format.h) * 100 +
                        '%',
                    }}
                  >
                    <img
                      src={image.src}
                      alt=""
                      style={{ padding: (padding * Math.min(format.w, format.h)) / format.w + '%' }}
                    />
                  </div>
                  <span>
                    {i + 1}. {image.name}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <footer>
            <button disabled={!active} onClick={() => swap(-1)} aria-label="Move image earlier">
              <ArrowLeft size={19} />
            </button>
            <button
              disabled={active === images.length - 1}
              onClick={() => swap(1)}
              aria-label="Move image later"
            >
              <ArrowRight size={19} />
            </button>
            <span title={images[active].name}>{images[active].name}</span>
            <button className="place-images" onClick={() => place(images, format, columns, gap, padding)}>
              Place {images.length} {images.length === 1 ? 'image' : 'images'}
            </button>
          </footer>
        </>
      )}
    </dialog>
  )
}
