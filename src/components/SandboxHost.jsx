// M9: the host side of the component sandbox. The runtime lives in
// public/sandbox/runtime.html and is loaded as <iframe sandbox="allow-scripts">,
// with no allow-same-origin: an opaque origin with no cookies, storage, IndexedDB,
// parent DOM or top navigation, and a CSP with no network. The only channel is
// postMessage. Every message we accept must come from this iframe's window, carry
// origin "null" (what a sandboxed frame reports), the protocol version, our
// per-frame token and a known type with the right field shapes.
import { acceptMessage, isolated, PROTOCOL as V } from './protocol.ts'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'

export const SANDBOX_URL = '/sandbox/runtime.html'
const newToken = () => {
  const b = new Uint8Array(18)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 32)
}

export const SandboxHost = forwardRef(function SandboxHost({ registryId, props, state = 'default', motion, onError, height = 220, label = 'Live component' }, ref) {
  const frame = useRef(null)
  const token = useMemo(newToken, [])
  const [ready, setReady] = useState(false)
  const [proof, setProof] = useState(null)
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(0)
  const play = useRef(0)
  const post = (type, fields) => frame.current?.contentWindow?.postMessage({ v: V, token, type, ...fields }, '*')
  useEffect(() => {
    const onMessage = (ev) => {
      // Source and origin first. A sandboxed frame without allow-same-origin reports origin "null".
      if (ev.source !== frame.current?.contentWindow || ev.origin !== 'null') return
      const m = acceptMessage(ev.data, token)
      if (!m) return
      if (m.type === 'READY') {
        setReady(true)
        post('PROVE')
      } else if (m.type === 'PROOF') setProof(m.reached)
      else if (m.type === 'MOTION_DONE') setDone(m.id)
      else if (m.type === 'ERROR') {
        setProblem(m.message)
        onError?.(m.message)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [token])
  // Handshake. The frame reads our origin from the HELLO message itself.
  const hello = () => {
    setReady(false)
    post('HELLO', {})
  }
  const propsKey = JSON.stringify(props || {})
  useEffect(() => {
    if (ready && registryId) post('RENDER', { registryId, props: props || {}, state })
  }, [ready, registryId, propsKey, state])
  const motionKey = motion ? JSON.stringify(motion) : ''
  const send = () => {
    if (!ready || !registryId || !motion) return
    const id = ++play.current
    post('MOTION', { id, registryId, props: props || {}, ...motion })
  }
  useEffect(() => {
    if (!motion) return
    const t = setTimeout(send, 120)
    return () => clearTimeout(t)
  }, [ready, registryId, propsKey, motionKey])
  useImperativeHandle(ref, () => ({ replay: send }), [ready, registryId, propsKey, motionKey])
  return (
    <div className="sandbox-host" data-sandbox={proof ? (isolated(proof) ? 'isolated' : 'breach') : 'pending'} data-ready={ready ? '1' : '0'} data-motion-done={done}>
      <iframe
        ref={frame}
        src={SANDBOX_URL}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        title={label}
        style={{ height }}
        onLoad={hello}
      />
      {!ready && <p className="sandbox-note">Loading the live preview…</p>}
      {proof && !isolated(proof) && <p className="sandbox-note bad">The preview is not isolated. It has been disabled.</p>}
      {problem && <p className="sandbox-note bad">{problem}</p>}
    </div>
  )
})
