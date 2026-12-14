// Sandboxed iframe host for rendering live components safely.
// No allow-same-origin, strict CSP, postMessage-only communication.

import { useEffect, useRef, useState } from 'react'

const SANDBOX_URL = '/sandbox/runtime.html'
const MESSAGE_TIMEOUT = 5000

export function SandboxHost({ registryId, props, state, onStateChange, onError, width, height }) {
  const iframeRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [sandboxProof, setSandboxProof] = useState(null)
  const pendingMessages = useRef(new Map())
  const messageId = useRef(0)

  useEffect(() => {
    const handleMessage = (event) => {
      // Validate origin (same as sandbox expects from us)
      const originOk = event.origin === window.location.origin
      if (!originOk) {
        console.warn('Message from unexpected origin:', event.origin)
        return
      }

      const { type, payload, _replyTo } = event.data || {}

      // Handle replies to our messages
      if (_replyTo !== undefined) {
        const pending = pendingMessages.current.get(_replyTo)
        if (pending) {
          clearTimeout(pending.timeout)
          pending.resolve(payload)
          pendingMessages.current.delete(_replyTo)
        }
        return
      }

      // Handle sandbox-initiated messages
      switch (type) {
        case 'READY':
          setReady(true)
          break
        case 'SANDBOX_PROOF':
          setSandboxProof(payload)
          break
        case 'STATE_CHANGED':
          onStateChange?.(payload.state)
          break
        case 'ERROR':
          onError?.(payload.message)
          break
        default:
          console.warn('Unknown message type:', type)
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onStateChange, onError])

  // Send message to sandbox and optionally wait for reply
  const send = (type, payload, waitForReply = false) => {
    const iframe = iframeRef.current
    if (!iframe || !iframe.contentWindow) {
      return Promise.reject(new Error('Iframe not ready'))
    }

    const id = messageId.current++
    const message = { type, payload, _id: id }

    if (waitForReply) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pendingMessages.current.delete(id)
          reject(new Error(`Message ${type} timed out`))
        }, MESSAGE_TIMEOUT)

        pendingMessages.current.set(id, { resolve, reject, timeout })
        iframe.contentWindow.postMessage(message, window.location.origin)
      })
    } else {
      iframe.contentWindow.postMessage(message, window.location.origin)
      return Promise.resolve()
    }
  }

  // Render component when ready
  useEffect(() => {
    if (ready && registryId) {
      send('RENDER', { registryId, props, state }).catch((err) => {
        onError?.(err.message)
      })
    }
  }, [ready, registryId, props, state])

  // Prove sandbox isolation on mount
  useEffect(() => {
    if (ready) {
      send('PROVE_SANDBOX')
    }
  }, [ready])

  return (
    <div style={{ position: 'relative', width: width || '100%', height: height || '400px' }}>
      <iframe
        ref={iframeRef}
        src={SANDBOX_URL}
        sandbox="allow-scripts"
        title="Component Sandbox"
        style={{
          width: '100%',
          height: '100%',
          border: '1px solid #e5e7eb',
          borderRadius: '8px',
          background: '#fff',
        }}
      />
      {!ready && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255,255,255,0.9)',
            fontSize: '14px',
            color: '#6b7280',
          }}
        >
          Loading sandbox...
        </div>
      )}
      {sandboxProof && Object.values(sandboxProof).some((v) => v) && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            padding: '4px 8px',
            background: '#fef3c7',
            border: '1px solid #f59e0b',
            borderRadius: '4px',
            fontSize: '11px',
            color: '#92400e',
            fontFamily: 'monospace',
          }}
          title={JSON.stringify(sandboxProof, null, 2)}
        >
          ⚠ Sandbox breach detected
        </div>
      )}
    </div>
  )
}

// Hook for managing component state
export function useComponentState(initialState = 'default') {
  const [state, setState] = useState(initialState)

  const transitions = {
    default: ['hover', 'pressed', 'focused', 'disabled'],
    hover: ['default', 'pressed'],
    pressed: ['default', 'hover'],
    focused: ['default'],
    disabled: ['default'],
    loading: ['populated', 'error', 'empty'],
    populated: ['loading', 'empty'],
    empty: ['loading', 'populated'],
    error: ['loading'],
    collapsed: ['expanded'],
    expanded: ['collapsed'],
    hidden: ['entering', 'visible'],
    entering: ['visible'],
    visible: ['exiting'],
    exiting: ['hidden'],
  }

  const availableTransitions = transitions[state] || ['default']

  return { state, setState, availableTransitions }
}

// Motion playback helper
export function playMotion(sandboxHost, motionSpec) {
  if (!sandboxHost.current) return Promise.resolve()

  const { from, to, durationMs, easing } = motionSpec
  return sandboxHost.current.send('PLAY_MOTION', { from, to, durationMs, easing }, true)
}
