// Signaling only: the invitation secret remains in the URL fragment.
// The mailbox capability and the encryption key use different derivations.
const enc = new TextEncoder()
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const invalid = 'This link expired or was already used. Make a new link on the Mac.'
// A Home Screen app starts without the QR fragment. Accept the copied link or
// the bare 48-character code instead.
export function pairingCode(text) {
  const m = String(text || '').match(/(?:#pad=|^\s*)([a-f0-9]{48})(?![a-f0-9])/i)
  return m ? m[1].toLowerCase() : null
}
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

// Both ends ship together. A mismatch means one tab runs a cached release.
// Version 3: control channel and held edits. 14a3eaa and f0cd516 both said 2
// with different messages, so neither may pair with this one.
export const version = 3
// What this build can do. Features turn on only when both ends agree.
// M11: `intent` carries project.intent as record-level operations. A peer that
// does not advertise it simply never sees or sends intent.
export const capabilities = { control: true, hold: true, merge: true, intent: true }
export const mismatch = 'Update both devices: reload this page on the iPad and on the Mac, then pair again.'
// Camera, presence and probe messages do not depend on document order. They
// use a separate control channel, or a priority lane on older hosts, so a large
// photo transfer cannot delay them.
const urgent = new Set(['view', 'ping', 'pong', 'presence'])
// Liveness. Quiet for 5 s shows "reconnecting". The session ends when the
// transport reports failure, or when nothing at all arrives for the whole grace
// period: 15 s, 30 s while this page is hidden and its timers are throttled,
// or 2 min after the peer said it is going to sleep. The grace restarts at an
// ICE change, a genuine resume (visibilitychange or pageshow) or a presence
// message. A long gap between timer callbacks is not a resume. Independently,
// no peer progress for `limit` ends the session however many transitions
// happened, except within one grace period of a genuine resume.
export const liveness = {
  probe: 2000,
  stall: 5000,
  grace: 15000,
  hiddenSelf: 30000,
  hiddenGrace: 120000,
  limit: 135000,
}

// Ordered WebRTC messages keep stroke endpoints and history commands in order.
// Transfer the initial drawing in small frames with a bounded send buffer.
// Chunks start with '+' (more follows), '.' (last chunk) or '!' (a complete
// priority message that may arrive between the chunks of a large one, or on
// the control channel).
export function packets(channel, receive, fail, stats, heard) {
  const queue = [],
    fast = []
  let partial = '',
    queued = 0,
    control,
    useControl = false
  const max = 110 * 1024 * 1024
  channel.bufferedAmountLowThreshold = 64 * 1024
  function pump() {
    try {
      while (channel.readyState === 'open') {
        const buffered = channel.bufferedAmount
        let chunk
        if (fast.length && buffered < 1024 * 1024) chunk = fast.shift()
        else if (queue.length && buffered < 128 * 1024) chunk = queue.shift()
        else break
        queued -= chunk.length
        channel.send(chunk)
      }
      stats?.buffered(channel.bufferedAmount)
    } catch {
      fail('Transfer interrupted. Pair again.')
    }
  }
  function deliver(text, control) {
    const value = JSON.parse(text)
    stats?.count('in', value.type, text.length)
    const t = performance.now()
    receive(value, control)
    stats?.time('handler', performance.now() - t)
  }
  const frame =
    (bulk) =>
    ({ data }) => {
      try {
        heard?.()
        if (typeof data !== 'string' || partial.length + data.length > max || !/^[.+!]/.test(data))
          throw Error()
        if (data[0] === '!') return deliver(data.slice(1), !bulk)
        if (!bulk) throw Error()
        partial += data.slice(1)
        if (data[0] === '.') {
          const text = partial
          partial = ''
          deliver(text)
        }
      } catch {
        fail('Could not read the sketch or input. Disconnect and pair again.')
      }
    }
  channel.onbufferedamountlow = pump
  channel.onmessage = frame(true)
  const send = (value) => {
    const fastControl = useControl && control?.readyState === 'open'
    // Intermediate camera positions are obsolete when traffic catches up.
    if (
      value.type === 'view' &&
      value.preview &&
      (fastControl ? control.bufferedAmount > 16384 : fast.length || channel.bufferedAmount > 65536)
    )
      return
    const text = JSON.stringify(value)
    stats?.count('out', value.type, text.length)
    if (urgent.has(value.type) && text.length < 12000) {
      if (fastControl) {
        // A small bounded buffer: a stale probe is worthless.
        if (value.type === 'ping' && control.bufferedAmount > 65536) return
        try {
          control.send('!' + text)
        } catch {
          fail('Transfer interrupted. Pair again.')
        }
        return
      }
      fast.push('!' + text)
      queued += text.length + 1
    } else {
      if (queued + text.length > max) return fail('This transfer is too large. Try a smaller sketch.')
      for (let start = 0; start < text.length;) {
        let end = Math.min(start + 12000, text.length)
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
        const chunk = (end === text.length ? '.' : '+') + text.slice(start, end)
        queue.push(chunk)
        queued += chunk.length
        start = end
      }
    }
    pump()
  }
  // Listen on the control channel at once; send on it only once enabled,
  // after both ends accepted the handshake and its capabilities.
  send.attach = (ch, enable = true) => {
    control = ch
    ch.onmessage = frame(false)
    if (enable) useControl = true
  }
  send.enableControl = () => (useControl = true)
  // Bytes accepted by the browser but not yet sent, plus the app queue.
  send.backlog = () => channel.bufferedAmount + queued
  return send
}

export function connectPad({ host, secret, status, receive, ready, stats, health }) {
  const ctl = new AbortController()
  let pc,
    channel,
    control,
    send,
    box,
    linkTimer,
    connectTimer,
    watch,
    heard = 0,
    since = 0,
    resumed = -Infinity,
    opened = false,
    early = [],
    caps = {},
    backlog = 0,
    probe = 0,
    peerHidden = false,
    stalled = false,
    greeted = false,
    closed = false,
    published = false
  const cleanup = () => {
    if (published) {
      published = false
      box('DELETE', 'offer').catch(() => {})
    }
  }
  function close(error, linger) {
    if (closed) return
    closed = true
    clearTimeout(linkTimer)
    clearTimeout(connectTimer)
    clearInterval(watch)
    ctl.abort()
    cleanup()
    // Keep a v1 peer's explanation on screen for a while before hanging up.
    const end = () => {
      control?.close()
      channel?.close()
      pc?.close()
    }
    if (linger) setTimeout(end, linger)
    else end()
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('pageshow', resume)
    document.removeEventListener('visibilitychange', visibility)
    status(error ? 'error' : 'idle', error)
  }
  const leave = () => close()
  const lost = () => close('The other device disconnected. Pair again to continue.')
  const timeout = () =>
    close(
      'Could not connect directly. Use Chrome on your Mac, allow local network access and pair again on the same Wi-Fi.',
    )
  const stall = (value) => {
    if (stalled === value) return
    stalled = value
    health?.(value)
  }
  // Start a fresh recovery interval and probe at once.
  function transition() {
    since = performance.now()
    if (greeted) send({ type: 'ping', id: ++probe, t: since })
  }
  function resume() {
    if (!greeted || document.hidden) return
    resumed = performance.now()
    transition()
  }
  function visibility() {
    if (!greeted) return
    send({ type: 'presence', hidden: document.hidden })
    resume()
  }
  function tick() {
    if (closed || !greeted) return
    const now = performance.now()
    // A draining send buffer means the peer is still accepting bulk data.
    const left = send.backlog()
    if (left < backlog) heard = Math.max(heard, now)
    backlog = left
    if (['failed', 'closed'].includes(pc.connectionState) || pc.iceConnectionState === 'failed') return lost()
    if (channel.readyState !== 'open') return lost()
    const grace = peerHidden ? liveness.hiddenGrace : document.hidden ? liveness.hiddenSelf : liveness.grace
    if (now - Math.max(heard, since) > grace) return lost()
    if (now - heard > liveness.limit && now - resumed > liveness.grace) return lost()
    const silent = now - heard
    stall(
      silent > liveness.stall || (pc.iceConnectionState === 'disconnected' && silent > liveness.probe * 1.5),
    )
    if (now - (tick.last || 0) >= liveness.probe) {
      tick.last = now
      send({ type: 'ping', id: ++probe, t: now })
    }
  }
  function greet(peer) {
    greeted = true
    clearTimeout(linkTimer)
    clearTimeout(connectTimer)
    cleanup()
    caps = Object.fromEntries(Object.keys(capabilities).map((k) => [k, peer?.[k] === true]))
    if (caps.control && control) send.enableControl()
    heard = since = performance.now()
    watch = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pageshow', resume)
    status('live')
    ready(send, caps)
    if (document.hidden) send({ type: 'presence', hidden: true })
    // Control messages that overtook the handshake, in order.
    for (const m of early.splice(0)) handle(m)
  }
  // A v1 pad cannot read v2 frames. Show it a v1 scene whose title says what
  // to do, then hang up.
  function explainToOldPad(ch) {
    try {
      ch.send('.' + JSON.stringify({ type: 'view', x: 0, y: 0, scale: 0.002 }))
      ch.send(
        '.' +
          JSON.stringify({
            type: 'scene',
            revision: 1,
            name: 'Update Crackup: reload this page on the iPad and the Mac',
            settings: { step: 20, background: '#faf9ff' },
            locked: true,
            patch: [],
            count: 0,
            undo: false,
            redo: false,
          }),
      )
    } catch {
      // The channel may already be closing.
    }
  }
  function handle(m) {
    if (m.type === 'ping') return send({ type: 'pong', id: m.id, t: m.t })
    if (m.type === 'pong') {
      if (Number.isFinite(m.t)) stats?.time('rtt', performance.now() - m.t)
      return
    }
    if (m.type === 'presence') {
      peerHidden = m.hidden === true
      return transition()
    }
    if (m.type === 'hello') return
    receive(m)
  }
  function bind(ch) {
    if (closed) return ch.close()
    if (ch.label === 'ctl') {
      if (control) return ch.close()
      control = ch
      if (send) send.attach(ch, greeted && caps.control)
      return
    }
    if (channel || ch.label !== 'ink') return ch.close()
    channel = ch
    send = packets(
      ch,
      (m, viaControl) => {
        if (closed) return
        if (!greeted) {
          // The control channel can overtake the bulk hello. Hold its
          // messages until the handshake is accepted.
          if (viaControl) {
            if (early.length < 32) early.push(m)
            return
          }
          if (m.type === 'hello' && m.v === version) {
            if (host) send({ type: 'hello', v: version, caps: capabilities })
            return greet(m.caps)
          }
          // A v2 pad reads a v3 hello and shows its own reload advice.
          if (host && m.type === 'hello') {
            send({ type: 'hello', v: version, caps: capabilities })
            return close(mismatch, 5000)
          }
          if (host && m.type === 'studio') {
            explainToOldPad(ch)
            return close(mismatch, 120000)
          }
          return close(mismatch)
        }
        handle(m)
      },
      close,
      stats,
      () => {
        heard = performance.now()
        if (stalled) stall(false)
      },
    )
    if (control) send.attach(control, false)
    // Hanging up right after opening, before any hello, is how an older Mac
    // reacts to an unknown version.
    const ended = () => (opened && !greeted && !host ? close(mismatch) : lost())
    ch.onclose = ended
    ch.onerror = ended
    ch.onopen = () => {
      if (closed) return
      opened = true
      // The pad speaks first, so a v1 host's first scene marks a mismatch.
      if (!host) send({ type: 'hello', v: version, caps: capabilities })
    }
  }
  async function run() {
    if (!window.RTCPeerConnection || !crypto.subtle)
      throw Error('Use a current browser over HTTPS to pair devices.')
    status('preparing')
    linkTimer = setTimeout(() => close(invalid), 180000)
    pc = new RTCPeerConnection({ iceServers: [] })
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState
      if (state === 'failed') return greeted ? lost() : timeout()
      if (state === 'disconnected' && stats) stats.disconnects++
      if (!greeted) return
      // Each change, including recovery, gets its own grace period.
      transition()
      if (state === 'disconnected') stall(true)
    }
    box = await mailbox(secret, ctl.signal)
    if (closed) return
    if (host) {
      bind(pc.createDataChannel('ink', { ordered: true }))
      bind(pc.createDataChannel('ctl', { ordered: true }))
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
