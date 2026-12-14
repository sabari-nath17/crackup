import { validateProject } from './io.js'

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
  check(Object.keys(changes).length > 0)
  validateProject({ id: 'pad', name: project.name, updated: 0, ...changes, items: changed })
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
// matched by id. A layer both sides changed keeps the Mac's version and counts
// as a conflict, as does a reorder that cannot be replayed.
export function mergeItems(base, changes, current) {
  const out = {}
  let conflicts = 0
  for (const key of metadata)
    if (Object.hasOwn(changes, key)) {
      if (current[key] === base[key]) out[key] = changes[key]
      else if (current[key] !== changes[key]) conflicts++
    }
  if (changes.items) {
    const id = (o) => String(o.id)
    const before = new Map(base.items.map((o) => [id(o), o]))
    const after = new Map(changes.items.map((o) => [id(o), o]))
    const items = []
    for (const o of current.items) {
      const k = id(o),
        b = before.get(k)
      const a = after.get(k)
      if (!b || a === b) items.push(o)
      else if (o !== b) {
        conflicts++
        items.push(o)
      } else if (a) items.push(a)
    }
    const present = new Set(items.map(id))
    changes.items.forEach((a, i) => {
      if (before.has(id(a)) || present.has(id(a))) return
      let at = 0
      for (let j = i - 1; j >= 0; j--) {
        const p = items.findIndex((o) => id(o) === id(changes.items[j]))
        if (p >= 0) {
          at = p + 1
          break
        }
      }
      items.splice(at, 0, a)
      present.add(id(a))
    })
    const order = (list) => list.map(id).filter((k) => before.has(k) && after.has(k))
    if (order(base.items).join() !== order(changes.items).join()) conflicts++
    if (items.length !== current.items.length || items.some((o, i) => o !== current.items[i]))
      out.items = items
  }
  return { changes: out, conflicts }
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
  const pump = () => {
    while (flight < 8 && flight < edits.length) {
      const { request } = edits[flight++]
      send(request)
    }
  }
  function reset(reason) {
    edits.length = 0
    flight = 0
    current = confirmed
    display(confirmed)
    notify(reason)
  }
  return {
    scene(incoming) {
      confirmed = incoming
      if (edits.length && incoming.receipt === edits[0].request.seq) {
        incoming.items = edits.shift().items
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
      if (m.merged)
        reset(
          m.conflicts || dropped
            ? 'Merged with changes from the Mac. Some of your edits conflicted and were not applied.'
            : 'Merged with changes made on the Mac.',
        )
      else
        reset(m.busy ? 'Mac is editing. Please try again.' : 'Edit not applied. The Mac copy was restored.')
    },
    // The Mac holds the edit until it is idle. Keep showing it.
    busy(m) {
      if (edits.length && m.seq === edits[0].request.seq) notify('Waiting for the Mac to finish editing…')
    },
    commit(changes, baseItems = current.items) {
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
      if (next.items.length > 20000) return notify('This sketch is limited to 20,000 layers.')
      const delta = editDelta(current, next)
      if (!delta) return
      const previous = edits.at(-1)?.request
      const revision = previous ? previous.revision + 1 : confirmed.revision
      edits.push({
        items: next.items,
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
}
