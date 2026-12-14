import { validateProject } from './io.js'
// M11
import { applyIntent } from './intent.ts'
import { checkOps, createIntentUndo, intentOps, mergeOps } from './padIntent.js'

// Both ends keep the same ordered layer array. A move references the old index
// instead of retransmitting images or stroke paths. Only send fields the host
// explicitly grants to the connected editor.
const metadata = ['name', 'start', 'textStyles']
const check = (condition) => {
  if (!condition) throw Error('Invalid drawing pad edit')
}

export function editDelta(before, after) {
  const delta = {}
  for (const key of metadata) if (after[key] !== before[key]) delta[key] = after[key] ?? null
  if (before.items !== after.items) {
    const patch = []
    let old
    after.items.forEach((item, i) => {
      if (before.items[i] === item) return
      if (i < before.items.length) {
        old ??= new Map(before.items.map((o, index) => [o, index]))
      }
      // A photo can dwarf the rest of a sketch. Moving, resizing, locking
      // or styling it must not send all those bytes over the channel again.
      const prior = before.items[i]
      if (item.type === 'image' && prior?.id === item.id && prior.src === item.src)
        patch.push([i, { ...item, src: i }])
      // Erasing only appends cuts. Send the new cuts, not the stroke again.
      else if (prior?.id === item.id && addsCuts(prior, item))
        patch.push([i, { id: item.id, cutsFrom: i, cuts: item.cuts.slice(prior.cuts?.length || 0) }])
      else patch.push([i, old?.get(item) ?? item])
    })
    if (patch.length || before.items.length !== after.items.length) {
      delta.patch = patch
      delta.count = after.items.length
    }
  }
  // M11: intent travels as record-level operations, never as a whole intent.
  if (before.intent !== after.intent && after.intent) {
    const ops = intentOps(before.intent, after.intent)
    if (ops) delta.intent = ops
  }
  return Object.keys(delta).length ? delta : null
}

function addsCuts(prior, item) {
  const a = prior.cuts || [],
    b = item.cuts
  if (!Array.isArray(b) || b.length <= a.length || a.some((cut, i) => b[i] !== cut)) return false
  const keys = Object.keys(item)
  if (keys.length !== Object.keys(prior).length + (prior.cuts ? 0 : 1)) return false
  return keys.every((k) => k === 'cuts' || item[k] === prior[k])
}

// Rebuild a layer sent by reference: a photo that kept its source, or a
// stroke that gained eraser cuts.
export function restoreImage(previous, item) {
  if (item && Number.isInteger(item.cutsFrom)) {
    const prior = previous[item.cutsFrom]
    check(prior && String(prior.id) === String(item.id) && Array.isArray(item.cuts))
    check(Object.keys(item).length === 3)
    return { ...prior, cuts: [...(prior.cuts || []), ...item.cuts] }
  }
  if (item?.type !== 'image' || !Number.isInteger(item.src)) return item
  const prior = previous[item.src]
  check(prior?.type === 'image' && prior.id === item.id)
  return { ...item, src: prior.src }
}

export function applyDelta(project, delta) {
  const changes = {}
  for (const key of metadata) if (Object.hasOwn(delta, key)) changes[key] = delta[key]
  const changed = []
  if (Object.hasOwn(delta, 'patch')) {
    check(Number.isInteger(delta.count) && delta.count >= 0 && delta.count <= 20000)
    check(Array.isArray(delta.patch) && delta.patch.length <= delta.count)
    const next = project.items.slice(0, delta.count)
    let last = -1
    for (const [i, value] of delta.patch) {
      check(Number.isInteger(i) && i > last && i < delta.count)
      last = i
      if (Number.isInteger(value)) {
        check(value >= 0 && value < project.items.length)
        next[i] = project.items[value]
      } else {
        next[i] = restoreImage(project.items, value)
        changed.push(next[i])
      }
    }
    check(next.length === delta.count)
    const ids = new Set()
    for (const o of next) {
      check(o && !ids.has(String(o.id)))
      ids.add(String(o.id))
    }
    changes.items = next
  }
  // M11: validated here, merged and guarded by the host when it commits.
  if (Object.hasOwn(delta, 'intent')) {
    // The pad's own result is what it shows and what a dependent edit builds on.
    check(project.intent)
    try {
      changes.intentOps = checkOps(delta.intent)
    } catch {
      check(false)
    }
    const result = applyIntent(
      { items: changes.items || project.items, intent: project.intent },
      mergeOps(project.intent, changes.intentOps).intent,
    )
    check(result.ok)
    changes.intent = result.intent
  }
  check(Object.keys(changes).length > 0)
  // The intent was guarded above against the whole sketch, not just changed layers.
  const { intentOps: _ops, intent: _intent, ...rest } = changes
  validateProject({ id: 'pad', name: project.name, updated: 0, ...rest, items: changed })
  return changes
}

const sharedPrefs = {
  grid: (v) => ['Dots', 'Lines', 'Off'].includes(v),
  step: (v) => Number.isFinite(v) && v >= 4 && v <= 256,
  columns: guide,
  rows: guide,
  margin: guide,
  gutter: guide,
  gridColor: color,
  background: color,
  mask: bool,
  align: bool,
  snap: bool,
}
function guide(v) {
  return Number.isInteger(v) && v >= 0 && v <= 64
}
function color(v) {
  return typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
}
function bool(v) {
  return typeof v === 'boolean'
}
export const canvasPrefs = (settings) =>
  Object.fromEntries(
    Object.entries(settings).filter(([key, v]) => Object.hasOwn(sharedPrefs, key) && sharedPrefs[key](v)),
  )

// Three-way merge of a held tablet edit. `base` is the project the tablet
// edited, `changes` its result and `current` the Mac's project now. Layers are
// matched by id. `conflicts` lists the ids of layers the tablet changed that
// the Mac also changed or removed: those keep the Mac's state. A reorder that
// cannot be replayed is listed as 'order'. `over` reports a result above the
// 20,000-layer budget, which the caller must not commit.
export function mergeItems(base, changes, current) {
  const out = {},
    conflicts = []
  for (const key of metadata)
    if (Object.hasOwn(changes, key)) {
      if (current[key] === base[key]) out[key] = changes[key]
      else if (current[key] !== changes[key]) conflicts.push(key)
    }
  if (changes.items) {
    const id = (o) => String(o.id)
    const before = new Map(base.items.map((o) => [id(o), o]))
    const after = new Map(changes.items.map((o) => [id(o), o]))
    const now = new Set(current.items.map(id))
    const items = []
    for (const o of current.items) {
      const k = id(o),
        b = before.get(k)
      const a = after.get(k)
      if (!b || a === b) items.push(o)
      else if (o !== b) {
        conflicts.push(k)
        items.push(o)
      } else if (a) items.push(a)
    }
    // The tablet changed a layer the Mac has since removed.
    for (const [k, b] of before) if (!now.has(k) && after.has(k) && after.get(k) !== b) conflicts.push(k)
    const present = new Set(items.map(id))
    const index = new Map(items.map((o, i) => [id(o), i]))
    const additions = []
    changes.items.forEach((a, i) => {
      if (before.has(id(a)) || present.has(id(a))) return
      let at = 0
      for (let j = i - 1; j >= 0; j--) {
        const p = index.get(id(changes.items[j]))
        if (p != null) {
          at = p + 1
          break
        }
      }
      additions.push([at, i, a])
    })
    // Insert from the back so earlier positions stay valid, keeping the
    // tablet's order among additions at the same position.
    additions.sort((x, y) => y[0] - x[0] || y[1] - x[1])
    for (const [at, , a] of additions) items.splice(at, 0, a)
    const order = (list) => list.map(id).filter((k) => before.has(k) && after.has(k) && now.has(k))
    if (order(base.items).join() !== order(changes.items).join()) conflicts.push('order')
    if (items.length !== current.items.length || items.some((o, i) => o !== current.items[i]))
      out.items = items
  }
  const over = (out.items || current.items).length > 20000
  return { changes: out, conflicts, over }
}

// Pipeline up to eight edits on the ordered channel while the Mac validates
// the first change. If another writer wins the revision, abandon the dependent
// edits together instead of applying their indexes to a different document.
export function studioQueue(send, display, notify) {
  const edits = []
  let confirmed,
    current,
    seq = 0,
    flight = 0
  // M11: this device's own intent undo. It never touches the Mac's history.
  const intentUndo = createIntentUndo()
  const pump = () => {
    while (flight < 8 && flight < edits.length) {
      const { request } = edits[flight++]
      send(request)
    }
  }
  function reset(reason) {
    edits.length = 0
    flight = 0
    intentUndo.clear()
    current = confirmed
    display(confirmed)
    notify(reason)
  }
  const api = {
    scene(incoming) {
      confirmed = incoming
      if (edits.length && incoming.receipt === edits[0].request.seq) {
        // A merged acknowledgement carries the Mac's result, not our copy.
        const done = edits.shift()
        if (!incoming.merged) {
          incoming.items = done.items
          if (done.intent) incoming.intent = done.intent
        } else if (incoming.conflicts?.length)
          notify('Some layers also changed on the Mac and kept the Mac version.')
        flight--
        // Accepted changes are applied as sent. Preserve reference identity so an
        // acknowledgement cannot interrupt the next stroke or object drag.
        pump()
      }
      if (!edits.length) {
        current = incoming
        display(current)
      }
      return confirmed.items
    },
    reject(m) {
      if (!edits.length || m.seq !== edits[0].request.seq) return
      const dropped = edits.length > 1
      const later = dropped ? ' Later edits were also undone.' : ''
      if (m.reason === 'limit')
        reset('This sketch is limited to 20,000 layers. Your edit was not applied.' + later)
      else
        reset(
          m.busy
            ? 'Mac is editing. Please try again.'
            : 'Edit not applied. The Mac copy was restored.' + later,
        )
    },
    // The Mac holds the edit until it is idle. Keep showing it.
    busy(m) {
      if (edits.length && m.seq === edits[0].request.seq) notify('Waiting for the Mac to finish editing…')
    },
    // M11
    intentUndo,
    confirmedIntent: () => confirmed?.intent,
    undoIntent: () => step(intentUndo.undo()),
    redoIntent: () => step(intentUndo.redo()),
    commit(changes, baseItems = current.items, record = true) {
      // Several strokes can finish before the UI renders the first one. Append
      // their new layers to the latest snapshot, never replace a newer array.
      if (changes.items && baseItems !== current.items) {
        if (
          changes.items.length <= baseItems.length ||
          !baseItems.every((item, i) => changes.items[i] === item)
        )
          return notify('This layer changed. Please try again.')
        changes = { ...changes, items: [...current.items, ...changes.items.slice(baseItems.length)] }
      }
      const next = { ...current, ...changes }
      if (changes.intent) {
        // The pad runs the same guard as the Mac before it shows or sends anything.
        const result = applyIntent({ items: next.items, intent: current.intent }, changes.intent)
        if (!result.ok) return notify(result.message)
        next.intent = result.intent
        if (record && next.intent !== current.intent) intentUndo.record(current.intent, next.intent)
      }
      if (next.items.length > 20000) return notify('This sketch is limited to 20,000 layers.')
      const delta = editDelta(current, next)
      if (!delta) return
      const previous = edits.at(-1)?.request
      const revision = previous ? previous.revision + 1 : confirmed.revision
      edits.push({
        items: next.items,
        intent: next.intent,
        request: { type: 'edit', revision, parent: previous?.seq, seq: ++seq, delta },
      })
      current = { ...next, pending: true, undo: true, redo: false }
      display(current)
      pump()
    },
    get pending() {
      return edits.length > 0
    },
  }
  return api
  // Apply an undo or redo of this device's intent edits as a new edit.
  function step(ops) {
    if (!ops || !current?.intent) return false
    const { intent } = mergeOps(current.intent, ops)
    api.commit({ intent }, current.items, false)
    return true
  }
}
