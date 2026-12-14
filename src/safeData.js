// Generic data checks shared by the file and sync boundary (io.js) and the
// intent mutation guard (intent.ts), so both apply exactly the same rule.
// No DOM besides atob, which Node also provides.
export const reservedKeys = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'dangerouslySetInnerHTML',
  'srcDoc',
  'href',
  'xlinkHref',
])
// Shown only as React text or form values, never as attributes or CSS.
export const plainText = new Set(['text', 'name', 'src'])

export function requireValid(condition) {
  if (!condition) throw new Error('Invalid or unsupported Crackup project.')
}

// Preserve editor-specific metadata, but never pass through prototype setters,
// raw HTML, unbounded nesting, non-finite numbers, or external paint servers.
// Names and text are plain strings for React text nodes, never HTML.
export function checkData(value, depth = 0) {
  requireValid(depth <= 20)
  if (Array.isArray(value)) {
    for (const child of value) checkData(child, depth + 1)
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      requireValid(!reservedKeys.has(key))
      if (key === 'src') {
        requireValid(value.type === 'image')
        checkImage(child)
      }
      if (typeof child === 'string' && !plainText.has(key)) {
        requireValid(!/url\s*\(|javascript\s*:/i.test(child))
      }
      checkData(child, depth + 1)
    }
  } else if (typeof value === 'number') {
    requireValid(Number.isFinite(value))
  }
}

// Require both a raster MIME type and matching magic bytes. In particular, a
// base64 SVG must not become importable by changing its declared media type.
export function isRaster(src) {
  try {
    checkImage(src)
    return true
  } catch {
    return false
  }
}
export function checkImage(src) {
  requireValid(typeof src === 'string')
  const match = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,/i.exec(src)
  requireValid(match)
  const encoded = src.slice(match[0].length)
  requireValid(encoded.length >= 16 && encoded.length % 4 === 0 && /^[a-z0-9+/]+={0,2}$/i.test(encoded))
  const header = atob(encoded.slice(0, 16))
  const signatures = {
    png: /^\x89PNG\r\n\x1a\n/,
    jpg: /^\xff\xd8\xff/,
    jpeg: /^\xff\xd8\xff/,
    gif: /^GIF8[79]a/,
    webp: /^RIFF[\s\S]{4}WEBP/,
    bmp: /^BM/,
    avif: /^[\s\S]{4}ftypavi[fs]/,
  }
  requireValid(signatures[match[1].toLowerCase()].test(header))
}

// Plain-text fields of supported records: shown only in form fields and React
// text nodes, never as markup, attributes or CSS. Each is a string when present.
// A reference source is also exempt here: canonicalization repairs it or removes
// it, so one stale address never rejects a whole file.
// Every schema version this build reads lists its plain-text fields here.
const plainFields = {
  annotations: { 2: ['text'], 3: ['text'], 4: ['text'] },
  references: { 3: ['title', 'source'], 4: ['title', 'source'] },
  links: { 3: ['note'], 4: ['note'] },
}
const ruleText = new Set([3, 4])
/** The data part of the intent boundary check: generic checks everywhere, with
 * plain-text exceptions for fields of the supported schema. Throws when invalid. */
export function checkIntentData(intent) {
  const { screens, annotations, references, links, rules, ...rest } = intent
  checkData(rest, 1)
  // Rule text (value, note, prior values) in schema 3 is plain text, cleaned at
  // canonicalization: an unsafe value is removed and flagged, never fatal.
  if (ruleText.has(intent.schemaVersion) && rules && typeof rules === 'object' && !Array.isArray(rules)) {
    for (const [key, r] of Object.entries(rules)) {
      requireValid(!reservedKeys.has(key))
      if (r && typeof r === 'object' && !Array.isArray(r)) {
        const { value, note, history, ...fields } = r
        for (const t of [value, note]) requireValid(t == null || typeof t !== 'object')
        if (Array.isArray(history))
          for (const h of history) {
            if (h && typeof h === 'object' && !Array.isArray(h)) {
              const { value: hv, ...hf } = h
              requireValid(hv == null || typeof hv !== 'object')
              checkData(hf, 4)
            } else checkData(h, 4)
          }
        else checkData(history, 3)
        checkData(fields, 3)
      } else checkData(r, 3)
    }
  } else checkData(rules, 1)
  // Legacy records before migration and opaque newer ones get the generic checks.
  const v = intent.schemaVersion
  for (const [key, list] of Object.entries({ annotations, references, links })) {
    const exempt = plainFields[key][v]
    if (!exempt || !Array.isArray(list)) {
      checkData(list, 2)
      continue
    }
    for (const o of list) {
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        const fields = { ...o }
        for (const k of exempt) {
          requireValid(fields[k] == null || typeof fields[k] === 'string')
          delete fields[k]
        }
        checkData(fields, 3)
      } else checkData(o, 3)
    }
  }
  if (screens && typeof screens === 'object' && !Array.isArray(screens)) {
    for (const [key, screen] of Object.entries(screens)) {
      requireValid(!reservedKeys.has(key))
      if (screen && typeof screen === 'object' && !Array.isArray(screen)) {
        const { route, notes, ...meta } = screen
        for (const v of [route, notes]) requireValid(v == null || typeof v !== 'object')
        checkData(meta, 3)
      } else checkData(screen, 3)
    }
  } else checkData(screens, 2)
}

// Wire format. Older readers apply the generic data check, which refuses
// `url(` and `javascript:` in strings, to intent from schemas they do not know.
// So writers encode any such plain-text string as { $text: base64 } in files
// and cloud snapshots, and readers decode it before validation. Screen routes
// and notes are exempt in every reader and stay as they are. An object whose
// only key is `$text` is reserved for this encoding.
const wireRisk = /url\s*\(|javascript\s*:/i
const toB64 = (s) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const fromB64 = (b) => new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)))
function encode(v, depth) {
  if (typeof v === 'string') return wireRisk.test(v) ? { $text: toB64(v) } : v
  if (depth > 24 || !v || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((x) => encode(x, depth + 1))
  const out = {}
  for (const [k, x] of Object.entries(v)) out[k] = encode(x, depth + 1)
  return out
}
function decode(v, depth) {
  if (depth > 24 || !v || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((x) => decode(x, depth + 1))
  const keys = Object.keys(v)
  if (keys.length === 1 && keys[0] === '$text' && typeof v.$text === 'string') {
    try {
      return fromB64(v.$text)
    } catch {
      return v
    }
  }
  const out = {}
  for (const [k, x] of Object.entries(v)) out[k] = decode(x, depth + 1)
  return out
}
/** A project as written to a file or cloud snapshot. Only schema 4+ intent is encoded. */
export function toWire(project) {
  const i = project?.intent
  if (!i || typeof i !== 'object' || Array.isArray(i) || !(i.schemaVersion >= 4)) return project
  const { screens, ...rest } = i
  const out = encode(rest, 0)
  if (screens && typeof screens === 'object' && !Array.isArray(screens)) {
    out.screens = {}
    for (const [k, s] of Object.entries(screens)) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) {
        out.screens[k] = s
        continue
      }
      const { route, notes, ...meta } = s
      out.screens[k] = {
        ...encode(meta, 2),
        ...(route !== undefined ? { route } : {}),
        ...(notes !== undefined ? { notes } : {}),
      }
    }
  } else if (screens !== undefined) out.screens = screens
  return { ...project, intent: out }
}
/** A project as read from a file or cloud snapshot, before validation. */
export function fromWire(project) {
  const i = project?.intent
  if (!i || typeof i !== 'object' || Array.isArray(i)) return project
  return { ...project, intent: decode(i, 0) }
}
