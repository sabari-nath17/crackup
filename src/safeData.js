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

// Free-text intent fields. These are exempt from the generic `url(` and
// `javascript:` string check, and only these, because they are prose a designer
// writes ("avoid url() in CSS"). Safety is enforced where they are used instead:
// every sink renders them as React text or form values, paint values go through
// the paint guard before swatches or CSS, and the CSS exporter escapes or drops
// values that are not valid for their token type. Exports that write intent into
// other formats (M5 Markdown, M6 ZIP) must escape free-form intent at output.
// The exemption covers every schema from the one that introduced the field, so
// newer, opaque intent keeps the same field contract and passes through.
// A reference source is also exempt: canonicalization repairs it or removes it,
// so one stale address never rejects a whole file. Nothing here rewrites data.
const freeText = {
  annotations: [2, ['text']],
  references: [3, ['title', 'note', 'source']],
  links: [3, ['note']],
}
// Rule value, note and prior values are free text from v3, when rules were reserved.
const ruleTextFrom = 3
// The schema this build writes (intent.ts schemaVersion; safeData stays import-free).
export const currentSchema = 5
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o)
// In a supported schema a free-text field is a string. In a newer one only a
// string is exempt; anything else there gets the generic checks.
let future = false
const textOrNone = (t, depth = 4) => {
  if (t == null || typeof t === 'string' || typeof t === 'boolean') return
  if (typeof t === 'number') return requireValid(Number.isFinite(t))
  requireValid(future)
  checkData(t, depth)
}
/** The data part of the intent boundary check: generic checks everywhere, with
 * the free-text exceptions above. Throws when invalid. */
export function checkIntentData(intent) {
  const { screens, annotations, references, links, rules, ...rest } = intent
  checkData(rest, 1)
  const v = Number.isInteger(intent.schemaVersion) ? intent.schemaVersion : 0
  future = v > currentSchema
  if (v >= ruleTextFrom && isObj(rules)) {
    for (const [key, r] of Object.entries(rules)) {
      requireValid(!reservedKeys.has(key))
      if (!isObj(r)) {
        checkData(r, 3)
        continue
      }
      const { value, note, history, ...fields } = r
      for (const t of [value, note]) textOrNone(t)
      if (Array.isArray(history))
        for (const h of history) {
          if (isObj(h)) {
            const { value: hv, ...hf } = h
            textOrNone(hv)
            checkData(hf, 4)
          } else checkData(h, 4)
        }
      else checkData(history, 3)
      checkData(fields, 3)
    }
  } else checkData(rules, 1)
  for (const [key, list] of Object.entries({ annotations, references, links })) {
    const [from, exempt] = freeText[key]
    if (v < from || !Array.isArray(list)) {
      checkData(list, 2)
      continue
    }
    for (const o of list) {
      if (!isObj(o)) {
        checkData(o, 3)
        continue
      }
      const fields = { ...o }
      for (const k of exempt) {
        textOrNone(fields[k])
        delete fields[k]
      }
      checkData(fields, 3)
    }
  }
  if (isObj(screens)) {
    for (const [key, screen] of Object.entries(screens)) {
      requireValid(!reservedKeys.has(key))
      if (isObj(screen)) {
        const { route, notes, ...meta } = screen
        for (const t of [route, notes]) requireValid(t == null || typeof t !== 'object')
        checkData(meta, 3)
      } else checkData(screen, 3)
    }
  } else checkData(screens, 2)
}
