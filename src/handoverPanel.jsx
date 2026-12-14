// Handover controls (Milestone 6), part of the Compile panel: the package file
// list with include/exclude, the redaction check with a baked preview, Copy
// Markdown, Download ZIP and the PDF brief. Everything here is gated on
// result.ready, which already counts the acknowledgements stored in intent.acks.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Download, FileText, CircleAlert, ShieldCheck } from 'lucide-react'
import { compile } from './compiler.ts'
import { buildBrief, buildPackage, canvasRasterizer, download, planPackage } from './handover.ts'
import { redactionsForScreen } from './redact.ts'

export function HandoverControls({ E: e, result, options }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [excluded, setExcluded] = useState([])
  const [clean, setClean] = useState(false)
  const [preview, setPreview] = useState(null)
  const [thumbs, setThumbs] = useState({})
  const urls = useRef([])
  const opts = useMemo(() => ({ exclude: excluded, unredacted: clean }), [excluded, clean])
  const plan = useMemo(() => planPackage(e.project, result, opts), [e.project, result, opts])
  const intent = e.intent
  const hasMasks = plan.redacted.length > 0

  // Baked previews are rendered on demand, by the same code the package uses.
  useEffect(() => {
    let live = true
    const made = []
    setThumbs({})
    if (preview) {
      const s = plan.redacted.find((x) => x.code === preview)
      const frame = s && e.items.find((i) => String(i.id) === s.frame)
      if (frame)
        canvasRasterizer
          .screen(e.items, frame, { masks: redactionsForScreen(intent, s.frame), maxSide: 900 })
          .then((r) => {
            if (!live || !r) return
            const url = URL.createObjectURL(new Blob([r.png], { type: 'image/png' }))
            made.push(url)
            setThumbs({ [preview]: url })
          })
          .catch((err) => live && setError(err.message))
    }
    return () => {
      live = false
      made.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [preview, e.items, intent])

  const toggle = (path, on) => setExcluded((list) => (on ? list.filter((p) => p !== path) : [...list, path]))
  // Recompile at the click, so a result that went stale can never be exported.
  const fresh = () => {
    const r = compile(e.project, options)
    if (!r.ready) throw new Error('The sketch changed and is no longer ready. Review the issues above.')
    return r
  }
  const run = async (name, work) => {
    setBusy(name)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message || 'Could not build the handover.')
    } finally {
      setBusy('')
    }
  }
  const zip = () =>
    run('zip', async () => {
      const r = fresh()
      const data = await buildPackage(e.project, r, opts)
      const name = `crackup-handover-${r.mode}${clean ? '-internal' : ''}.zip`
      download(name, data)
      setClean(false) // A clean copy is confirmed per export, never remembered.
      e.notify('Downloaded ' + name)
    })
  const pdf = () =>
    run('pdf', async () => {
      const r = fresh()
      download(`crackup-brief-${r.mode}.pdf`, await buildBrief(e.project, r, opts), 'application/pdf')
      e.notify('Downloaded the PDF brief.')
    })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.files['instructions.md'] + '\n\n---\n\n' + result.files['acceptance-criteria.md'])
      e.notify('Copied the instructions and acceptance criteria.')
    } catch {
      e.notify('Copy is not available here. Select the preview text instead.')
    }
  }
  const ok = result.ready && !busy

  return (
    <section className="handover-controls" aria-label="Handover">
      <h3>Handover package</h3>
      <fieldset className="handover-files">
        <legend>Files</legend>
        {plan.files.map((f) => (
          <label key={f.path} data-path={f.path}>
            <input type="checkbox" checked={f.included} onChange={(ev) => toggle(f.path, ev.target.checked)} />
            <code>{f.path}</code>
          </label>
        ))}
      </fieldset>

      <div className="handover-redaction" aria-label="Redaction check">
        <p className="status-row">
          <ShieldCheck size={16} aria-hidden="true" />
          {hasMasks
            ? plan.redacted.length + ' screen' + (plan.redacted.length > 1 ? 's' : '') + ' with redactions, baked into every image.'
            : 'No redactions. Every screen is exported as it is.'}
        </p>
        {hasMasks && (
          <ul className="redaction-list">
            {plan.redacted.map((s) => (
              <li key={s.code} data-redacted={s.code}>
                <span>
                  {s.code}: {s.masks} mask{s.masks > 1 ? 's' : ''}
                </span>
                <Button className="link" onClick={() => setPreview(preview === s.code ? null : s.code)} aria-expanded={preview === s.code}>
                  {preview === s.code ? 'Hide preview' : 'Preview'}
                </Button>
                {preview === s.code && thumbs[s.code] && <img className="redaction-preview" alt={s.code + ' with redactions applied'} src={thumbs[s.code]} />}
              </li>
            ))}
          </ul>
        )}
        {hasMasks && (
          <label className="confirm-unredacted">
            <input type="checkbox" checked={clean} onChange={(ev) => setClean(ev.target.checked)} />
            <span>
              <strong>Internal copy:</strong> export the <code>-original.png</code> files without redactions. Annotated images stay
              redacted. Do not share this package.
            </span>
          </label>
        )}
      </div>

      {error && (
        <p className="handover-error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
      <div className="handover-actions">
        <Button className="primary" onClick={zip} disabled={!ok}>
          <Download size={16} aria-hidden="true" />
          {busy === 'zip' ? 'Building…' : 'Download ZIP'}
        </Button>
        <Button onClick={copy} disabled={!result.ready}>
          <FileText size={16} aria-hidden="true" />
          Copy Markdown
        </Button>
        <Button onClick={pdf} disabled={!ok}>
          <FileText size={16} aria-hidden="true" />
          {busy === 'pdf' ? 'Building…' : 'PDF brief'}
        </Button>
      </div>
      {!result.ready && (
        <p className="handover-note">
          <CircleAlert size={14} aria-hidden="true" />
          Fix the errors and acknowledge the warnings before handing over.
        </p>
      )}
    </section>
  )
}
