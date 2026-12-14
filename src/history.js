// Undo keeps whole project snapshots. Screenshots are shared by reference, so
// only replaced ones cost memory. Past this many bytes (base64 characters) of
// screenshots that are no longer on the canvas, the oldest undo steps go.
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

/** Drop the oldest undo steps until replaced screenshots fit the budget.
 * Mutates `history.past`. Returns how many steps were dropped. */
export function trimHistory(history, current, budget = historyBudget) {
  let dropped = 0
  while (history.past.length && heldBytes([...history.past, ...history.future], current) > budget) {
    history.past.shift()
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
