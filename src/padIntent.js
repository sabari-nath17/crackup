// M11: cross-device intent sync over the v3 pad protocol.
//
// Both ends hold the same canonical intent. The pad never sends a whole intent:
// it sends the record-level operations of one edit, keyed by record id, so the
// Mac can three-way merge them against whatever it holds now. Every operation
// list is validated as hostile input and every result goes through applyIntent,
// which runs the survival invariant. The Mac stays the owner of history and
// storage: an accepted pad edit is one ordinary Mac commit with its own undo
// entry. The pad keeps its own undo of its intent edits as inverse operations,
// which travel as new edits and never rewind the Mac's history.
import { applyIntent, limits } from './intent.ts'

/** The intent capability exists only when both ends advertised it. */
export const supportsIntentSync = (caps) => caps?.intent === true

/** Pad modes. Companion is the existing Quick Draw surface. */
export const PadModes = {
  DRAWING_COMPANION: 'drawing-companion',
  MIRRORED: 'mirrored',
  INDEPENDENT: 'independent',
}
export const isValidPadMode = (mode) => Object.values(PadModes).includes(mode)
/** What a mode implies for the Studio editor. */
export function modeFlags(mode) {
  return {
    studio: mode !== PadModes.DRAWING_COMPANION,
    shareCamera: mode === PadModes.MIRRORED,
  }
}

const plain = (v) => v != null && typeof v === 'object' && !Array.isArray(v)
const text = (a) => JSON.stringify(a)
const unsafeKey = (k) => k === '__proto__' || k === 'constructor' || k === 'prototype'
// Collections are arrays of records with an id, or objects of records by id.
const keyed = (v) =>
  Array.isArray(v) ? v.every((r) => plain(r) && typeof r.id === 'string') : plain(v) && Object.values(v).every(plain)
const entries = (v) => (Array.isArray(v) ? v.map((r) => [r.id, r]) : Object.entries(v))
const skipped = new Set(['schemaVersion', 'seq'])

/**
 * The operations that turn intent `a` into intent `b`, or null when equal.
 * `set` upserts records by id, `del` removes ids, `order` is the new id order
 * of an array collection, `seq` the counters (they only grow) and `whole`
 * carries a field that is not a keyed collection.
 */
export function intentOps(a, b) {
  if (!plain(a) || !plain(b) || a === b) return null
  const ops = {}
  const add = (kind, field, value) => ((ops[kind] ??= {})[field] = value)
  if (text(a.seq) !== text(b.seq)) ops.seq = b.seq
  for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (skipped.has(field) || a[field] === b[field]) continue
    const x = a[field],
      y = b[field]
    if (y === undefined) {
      add('whole', field, null)
      continue
    }
    if (!keyed(y) || (x !== undefined && (!keyed(x) || Array.isArray(x) !== Array.isArray(y)))) {
      if (text(x) !== text(y)) add('whole', field, y)
      continue
    }
    const before = new Map(x === undefined ? [] : entries(x)),
      after = new Map(entries(y))
    const set = {},
      del = []
    for (const [id, r] of after) if (before.get(id) !== r && text(before.get(id)) !== text(r)) set[id] = r
    for (const id of before.keys()) if (!after.has(id)) del.push(id)
    if (Object.keys(set).length) add('set', field, set)
    if (del.length) add('del', field, del)
    if (Array.isArray(y)) {
      const was = x === undefined ? [] : x.map((r) => r.id),
        now = y.map((r) => r.id)
      if (was.length !== now.length || was.some((id, i) => id !== now[i])) add('order', field, now)
    }
  }
  return Object.keys(ops).length ? ops : null
}

/** Reject malformed or oversized operations before they touch any intent. */
export function checkOps(ops) {
  const bad = () => {
    throw Error('Invalid intent operations')
  }
  if (!plain(ops)) bad()
  let count = 0
  const fieldOf = (field) => {
    if (typeof field !== 'string' || !/^[a-z][A-Za-z0-9]{0,31}$/.test(field) || skipped.has(field)) bad()
  }
  for (const kind of Object.keys(ops)) {
    if (!['set', 'del', 'order', 'seq', 'whole'].includes(kind)) bad()
    const v = ops[kind]
    if (kind === 'seq') {
      if (!plain(v)) bad()
      for (const [k, n] of Object.entries(v)) if (unsafeKey(k) || !Number.isInteger(n) || n < 0 || n > limits.seq) bad()
      continue
    }
    if (!plain(v)) bad()
    for (const field of Object.keys(v)) {
      fieldOf(field)
      const value = v[field]
      if (kind === 'set') {
        if (!plain(value)) bad()
        for (const [id, r] of Object.entries(value)) {
          if (unsafeKey(id) || id.length > limits.id || !plain(r)) bad()
          count++
        }
      } else if (kind === 'whole') {
        count += 1
      } else {
        if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || unsafeKey(id) || id.length > limits.id)) bad()
        count += value.length
      }
      if (count > limits.list) bad()
    }
  }
  return ops
}

const sameRecord = (a, b) => a === b || text(a) === text(b)
/**
 * Apply operations to `intent`. With `base` (the intent the pad edited) it is a
 * three-way merge: a record the Mac changed or removed since `base` keeps the
 * Mac's version and is listed in `conflicts` as "field/id". Without `base`
 * every operation applies. The result is not yet validated.
 */
export function mergeOps(intent, ops, base = null) {
  const out = { ...intent },
    conflicts = []
  const get = (f) => out[f]
  for (const [field, set] of Object.entries(ops.set || {})) {
    const list = get(field)
    const current = new Map(list === undefined ? [] : entries(list))
    const was = base && base[field] !== undefined && keyed(base[field]) ? new Map(entries(base[field])) : null
    for (const [id, r] of Object.entries(set)) {
      const now = current.get(id)
      // The Mac changed this record since the pad's copy: the Mac wins.
      if (base && !sameRecord(was?.get(id), now) && !sameRecord(now, r)) {
        conflicts.push(field + '/' + id)
        continue
      }
      current.set(id, r)
    }
    out[field] = Array.isArray(list) || (list === undefined && ops.order?.[field]) ? [...current.values()] : Object.fromEntries(current)
  }
  for (const [field, ids] of Object.entries(ops.del || {})) {
    const list = out[field]
    if (list === undefined) continue
    const was = base && base[field] !== undefined && keyed(base[field]) ? new Map(entries(base[field])) : null
    const drop = new Set()
    const current = new Map(entries(list))
    for (const id of ids) {
      if (base && current.has(id) && !sameRecord(was?.get(id), current.get(id))) conflicts.push(field + '/' + id)
      else drop.add(id)
    }
    out[field] = Array.isArray(list) ? list.filter((r) => !drop.has(r.id)) : Object.fromEntries([...current].filter(([id]) => !drop.has(id)))
  }
  for (const [field, ids] of Object.entries(ops.order || {})) {
    if (!Array.isArray(out[field])) continue
    const byId = new Map(out[field].map((r) => [r.id, r]))
    const ordered = ids.filter((id) => byId.has(id)).map((id) => byId.get(id))
    const seen = new Set(ordered.map((r) => r.id))
    // Records only the Mac has keep their relative order after the pad's.
    out[field] = [...ordered, ...out[field].filter((r) => !seen.has(r.id))]
  }
  for (const [field, value] of Object.entries(ops.whole || {})) {
    if (base && !sameRecord(base[field], intent[field]) && !sameRecord(intent[field], value)) conflicts.push(field)
    else if (value === null) delete out[field]
    else out[field] = value
  }
  if (ops.seq) {
    // Counters never go back, whichever side issued the code.
    out.seq = { ...intent.seq }
    for (const [k, n] of Object.entries(ops.seq)) out.seq[k] = Math.max(out.seq[k] || 0, n)
  }
  // Two devices can issue the same code to different new records. The record the
  // receiver already holds keeps its code; the newcomer gets the next free one.
  if (base) recode(out, intent, ops, conflicts)
  return { intent: out, conflicts }
}
const codeShape = /^([A-Z]{3})-(\d{3,6})$/
function recode(out, was, ops, conflicts) {
  for (const field of Object.keys(ops.set || {})) {
    if (!keyed(out[field]) || !keyed(was[field] ?? {})) continue
    const mine = new Map(entries(was[field] ?? {}))
    const taken = new Set([...mine.values()].map((r) => r.code).filter((c) => typeof c === 'string'))
    let changed = null
    for (const [id, r] of Object.entries(ops.set[field])) {
      const m = !mine.has(id) && typeof r.code === 'string' && codeShape.exec(r.code)
      if (!m || !taken.has(r.code)) {
        if (typeof r.code === 'string') taken.add(r.code)
        continue
      }
      const kind = m[1]
      // Kinds with a counter (SCR, ANN, REF, RUL, REV, CMP) advance it. Others,
      // such as M6's RED, derive codes from the codes in use and have no counter.
      const counted = Object.hasOwn(was.seq || {}, kind)
      const inUse = [...taken].filter((c) => c.startsWith(kind + '-')).map((c) => Number(codeShape.exec(c)?.[2]) || 0)
      let n = Math.max(counted ? out.seq[kind] || 0 : 0, ...inUse) + 1
      const code = kind + '-' + String(n).padStart(3, '0')
      if (counted) out.seq = { ...out.seq, [kind]: n }
      taken.add(code)
      ;(changed ??= new Map()).set(id, code)
      conflicts.push('code/' + field + '/' + id)
    }
    if (!changed) continue
    const fix = (r, id) => (changed.has(id) ? { ...r, code: changed.get(id) } : r)
    out[field] = Array.isArray(out[field])
      ? out[field].map((r) => fix(r, r.id))
      : Object.fromEntries(Object.entries(out[field]).map(([k, r]) => [k, fix(r, k)]))
  }
}

/**
 * Receive intent from the peer. `payload` is `{ full }` or `{ ops }`. The result
 * always passes the guard against `items`, so a hostile or stale message can
 * never put invalid intent on screen or lose a record.
 */
export function receiveIntent(items, current, payload, base = null) {
  try {
    if (!plain(payload)) return { ok: false }
    if (payload.full) return applyIntent({ items }, payload.full)
    checkOps(payload.ops)
    if (!current) return { ok: false }
    const { intent, conflicts } = mergeOps(current, payload.ops, base)
    const result = applyIntent({ items, intent: current }, intent)
    return result.ok ? { ...result, conflicts } : result
  } catch (error) {
    return { ok: false, message: error.message }
  }
}

/** A bounded per-device undo of intent edits, as operations and their inverses. */
export function createIntentUndo(limit = 50) {
  let past = [],
    future = []
  return {
    record(before, after) {
      const ops = intentOps(before, after),
        inverse = intentOps(after, before)
      if (!ops || !inverse) return
      past.push({ ops, inverse })
      if (past.length > limit) past.shift()
      future = []
    },
    undo() {
      const step = past.pop()
      if (step) future.push(step)
      return step?.inverse ?? null
    },
    redo() {
      const step = future.pop()
      if (step) past.push(step)
      return step?.ops ?? null
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear() {
      past = []
      future = []
    },
  }
}
