// Undo keeps whole project snapshots. Screenshots are shared by reference, so
// only replaced ones cost memory.
//
// The cap: undo and redo together may hold at most this many bytes (base64
// characters) of screenshots that are no longer on the canvas. Each distinct
// source counts once. The newest undo step and the next redo step are always
// kept, even when either alone is larger than the cap, so the latest operation
// can always be undone and redone. Past the cap, the oldest undo steps go first,
// then the furthest redo steps.
export const historyBudget = 32 * 1024 * 1024

/** Bytes of image sources held by `snapshots` and absent from `current`. Each
 * distinct source counts once. */
export function heldBytes(snapshots, current) {
  const live = new Set()
  for (const o of current) if (o.type === 'image') live.add(o.src)
  const seen = new Set()
  let n = 0
  for (const p of snapshots)
    for (const o of p.items)
      if (o.type === 'image' && !live.has(o.src) && !seen.has(o.src)) {
        seen.add(o.src)
        n += o.src.length
      }
  return n
}

/** Drop old undo and redo steps until replaced screenshots fit the budget,
 * never the newest undo step or the next redo step. Mutates `history`.
 * Returns how many steps were dropped. */
export function trimHistory(history, current, budget = historyBudget) {
  let dropped = 0
  const over = () => heldBytes([...history.past, ...history.future], current) > budget
  // past[length - 1] is the newest undo step and future[length - 1] the next redo.
  while (history.past.length > 1 && over()) {
    history.past.shift()
    dropped++
  }
  while (history.future.length > 1 && over()) {
    history.future.shift()
    dropped++
  }
  return dropped
}

/** An identical source already in the sketch or its history, so equal bytes
 * are stored once. Returns `src` when there is none. */
export function shareSource(src, snapshots) {
  for (const p of snapshots) for (const o of p.items) if (o.type === 'image' && o.src === src) return o.src
  return src
}
