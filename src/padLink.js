// Signaling only: the invitation secret remains in the URL fragment.
// The mailbox capability and the encryption key use different derivations.
const enc = new TextEncoder()
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const invalid = 'This link expired or was already used. Make a new link on the Mac.'
export const invite = () => hex(crypto.getRandomValues(new Uint8Array(24)))
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function mailbox(secret, signal) {
  if (!/^[a-f0-9]{48}$/.test(secret)) throw Error(invalid)
  const hash = (prefix) => crypto.subtle.digest('SHA-256', enc.encode(prefix + secret))
  const authorization = 'Bearer ' + hex(new Uint8Array(await hash('pair:')))
  const key = await crypto.subtle.importKey('raw', await hash('key:'), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
  return async (method, kind, description) => {
    let body
    const parameters = (iv) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) })
    if (description) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const cipher = await crypto.subtle.encrypt(parameters(iv), key, enc.encode(description.sdp))
      body = new Blob([iv, cipher], { type: 'application/octet-stream' })
    }
    const clean = method === 'DELETE'
    const res = await fetch('/api/pad', {
      method,
      headers: { authorization, 'X-Pad': kind },
      body,
      cache: 'no-store',
      keepalive: clean,
      signal: clean ? undefined : signal,
    })
    if ([404, 409, 410].includes(res.status)) throw Error(invalid)
    if (!res.ok) throw Error('Pairing service unavailable. Check your internet connection and retry.')
    if (method !== 'GET' || res.status === 204) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    const plain = await crypto.subtle.decrypt(parameters(bytes.slice(0, 12)), key, bytes.slice(12))
    return { type: kind, sdp: new TextDecoder().decode(plain) }
  }
}

async function localDescription(pc, description) {
  await pc.setLocalDescription(description)
  if (pc.iceGatheringState !== 'complete')
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3500)
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer)
          resolve()
        }
      }
    })
  return pc.localDescription
}

// Ordered WebRTC messages keep stroke endpoints and history commands in order.
// Transfer the initial drawing in small frames with a bounded send buffer.
export function packets(channel, receive, fail) {
  const queue = []
  let partial = '',
    queued = 0
  const max = 110 * 1024 * 1024
  channel.bufferedAmountLowThreshold = 128 * 1024
  function pump() {
    try {
      while (queue.length && channel.readyState === 'open' && channel.bufferedAmount < 256 * 1024) {
        const chunk = queue.shift()
        queued -= chunk.length
        channel.send(chunk)
      }
    } catch {
      fail('Transfer interrupted. Pair again.')
    }
  }
  channel.onbufferedamountlow = pump
  channel.onmessage = ({ data }) => {
    try {
      if (typeof data !== 'string' || partial.length + data.length > max || !/^[.+]/.test(data)) throw Error()
      partial += data.slice(1)
      if (data[0] === '.') {
        const value = JSON.parse(partial)
        partial = ''
        receive(value)
      }
    } catch {
      fail('Could not read the sketch or input. Disconnect and pair again.')
    }
  }
  return (value) => {
    // Intermediate camera positions are obsolete when traffic catches up.
    if (value.type === 'view' && value.preview && (queued || channel.bufferedAmount > 32768)) return
    const text = JSON.stringify(value)
    if (queued + text.length > max) return fail('This transfer is too large. Try a smaller sketch.')
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 12000, text.length)
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
      const chunk = (end === text.length ? '.' : '+') + text.slice(start, end)
      queue.push(chunk)
      queued += chunk.length
      start = end
    }
    pump()
  }
}

export function connectPad({ host, secret, status, receive, ready }) {
  const ctl = new AbortController()
  let pc,
    channel,
    box,
    linkTimer,
    connectTimer,
    lostTimer,
    closed = false,
    published = false
  const cleanup = () => {
    if (published) {
      published = false
      box('DELETE', 'offer').catch(() => {})
    }
  }
  function close(error) {
    if (closed) return
    closed = true
    clearTimeout(linkTimer)
    clearTimeout(connectTimer)
    clearTimeout(lostTimer)
    ctl.abort()
    cleanup()
    channel?.close()
    pc?.close()
    window.removeEventListener('pagehide', leave)
    status(error ? 'error' : 'idle', error)
  }
  const leave = () => close()
  const lost = () => close('The other device disconnected. Pair again to continue.')
  const timeout = () =>
    close(
      'Could not connect directly. Use Chrome on your Mac, allow local network access and pair again on the same Wi-Fi.',
    )
  function bind(ch) {
    if (closed || channel || ch.label !== 'ink') {
      ch.close()
      return
    }
    channel = ch
    const send = packets(
      ch,
      (m) => {
        if (!closed) receive(m)
      },
      close,
    )
    ch.onclose = lost
    ch.onerror = lost
    ch.onopen = () => {
      if (closed) return
      clearTimeout(linkTimer)
      clearTimeout(connectTimer)
      cleanup()
      status('live')
      ready(send)
    }
  }
  async function run() {
    if (!window.RTCPeerConnection || !crypto.subtle)
      throw Error('Use a current browser over HTTPS to pair devices.')
    status('preparing')
    linkTimer = setTimeout(() => close(invalid), 180000)
    pc = new RTCPeerConnection({ iceServers: [] })
    pc.oniceconnectionstatechange = () => {
      clearTimeout(lostTimer)
      if (pc.iceConnectionState === 'failed') timeout()
      if (pc.iceConnectionState === 'disconnected') lostTimer = setTimeout(lost, 8000)
    }
    box = await mailbox(secret, ctl.signal)
    if (closed) return
    if (host) {
      bind(pc.createDataChannel('ink', { ordered: true }))
      const offer = await localDescription(pc, await pc.createOffer())
      await box('PUT', 'offer', offer)
      published = true
      if (closed) {
        cleanup()
        return
      }
      status('waiting')
      while (!closed) {
        await delay(1800)
        if (closed) return
        const answer = await box('GET', 'answer')
        if (!answer) continue
        cleanup()
        status('connecting')
        await pc.setRemoteDescription(answer)
        break
      }
    } else {
      pc.ondatachannel = (e) => bind(e.channel)
      const offer = await box('GET', 'offer')
      await pc.setRemoteDescription(offer)
      const answer = await localDescription(pc, await pc.createAnswer())
      status('connecting')
      await box('PUT', 'answer', answer)
    }
    if (!closed && channel?.readyState !== 'open') connectTimer = setTimeout(timeout, 22000)
  }
  window.addEventListener('pagehide', leave)
  run().catch((e) =>
    close(e.name === 'Error' ? e.message : 'Pairing failed. Check the network and make a new link.'),
  )
  return leave
}
