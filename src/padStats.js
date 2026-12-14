// Opt-in link diagnostics, kept in memory only. Records message types, sizes
// and timings. Never records layer content, samples or the pairing secret.
// Enable with ?paddiag in the address or localStorage 'crackup.paddiag' = '1'.
const keep = 4000
const push = (list, v) => {
  list.push(v)
  if (list.length > keep) list.splice(0, list.length - keep)
}
const pct = (list, p) => {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b)
  return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10
}

// Remember the address flag from page load: pairing cleans up the address.
const requested = typeof location !== 'undefined' && /[?&]paddiag\b/.test(location.search)
export function diagnosticsEnabled() {
  try {
    return (
      requested || /[?&]paddiag\b/.test(location.search) || localStorage.getItem('crackup.paddiag') === '1'
    )
  } catch {
    return false
  }
}

export function padStats() {
  if (!diagnosticsEnabled()) return null
  const s = {
    started: performance.now(),
    out: {},
    in: {},
    maxBuffered: 0,
    rtt: [],
    ack: [],
    handler: [],
    gaps: [],
    longtasks: [],
    lift: [],
    disconnects: 0,
    count(dir, type, bytes) {
      const t = (s[dir][type] ??= { n: 0, bytes: 0 })
      t.n++
      t.bytes += bytes
    },
    buffered(n) {
      if (n > s.maxBuffered) s.maxBuffered = n
    },
    time: (list, ms) => push(s[list], ms),
    reset() {
      Object.assign(s, { started: performance.now(), out: {}, in: {}, maxBuffered: 0 })
      for (const k of ['rtt', 'ack', 'handler', 'gaps', 'longtasks', 'lift']) s[k] = []
      s.disconnects = 0
    },
    summary() {
      const sec = (performance.now() - s.started) / 1000
      const total = (dir) => Object.values(s[dir]).reduce((a, t) => [a[0] + t.n, a[1] + t.bytes], [0, 0])
      const [no, bo] = total('out'),
        [ni, bi] = total('in')
      const r = (v) => Math.round(v * 10) / 10
      return {
        seconds: r(sec),
        msgsOutPerSec: r(no / sec),
        bytesOutPerSec: Math.round(bo / sec),
        msgsInPerSec: r(ni / sec),
        bytesInPerSec: Math.round(bi / sec),
        maxBuffered: s.maxBuffered,
        rttP50: pct(s.rtt, 0.5),
        rttP95: pct(s.rtt, 0.95),
        ackP50: pct(s.ack, 0.5),
        ackP95: pct(s.ack, 0.95),
        handlerMax: r(Math.max(0, ...s.handler)),
        frameGapMax: r(Math.max(0, ...s.gaps)),
        frameGapP95: pct(s.gaps, 0.95),
        longTaskMax: r(Math.max(0, ...s.longtasks)),
        liftP95: pct(s.lift, 0.95),
        liftMax: r(Math.max(0, ...s.lift)),
        disconnects: s.disconnects,
        out: s.out,
        in: s.in,
      }
    },
  }
  // Frame gaps work in every engine. Long task entries are Chromium only.
  let last = performance.now()
  const frame = (now) => {
    push(s.gaps, now - last)
    last = now
    if (!s.stopped) s.raf = requestAnimationFrame(frame)
  }
  s.raf = requestAnimationFrame(frame)
  try {
    s.observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) push(s.longtasks, e.duration)
    })
    s.observer.observe({ type: 'longtask', buffered: false })
  } catch {
    // Not supported in WebKit.
  }
  s.stop = () => {
    s.stopped = true
    cancelAnimationFrame(s.raf)
    s.observer?.disconnect()
  }
  globalThis.crackupPadStats = s
  return s
}
