// A budget filler that stays valid as the schema grows: M7 revisions, which are
// typed, validated and canonical as written. `filler(n)` returns a revisions list
// that adds exactly `n` entries to intentCost when it replaces an empty list
// (each record is 1 list entry, 6 keys and k ticked checklist keys, 1 <= k <= 500).
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
export function filler(n, screen = 'filler') {
  if (n < 8) throw new Error('filler needs at least 8 entries')
  const sizes = []
  let left = n
  while (left > 0) {
    // Keep the remainder representable: never leave 1..7 entries behind.
    let k = Math.min(500, left - 7)
    if (left - (k + 7) > 0 && left - (k + 7) < 8) k -= 8
    sizes.push(k)
    left -= k + 7
  }
  return sizes.map((k, i) => ({
    id: 'fill-' + i,
    code: 'REV-' + String(i + 1).padStart(3, '0'),
    screen,
    image: png,
    created: 1,
    checked: Array.from({ length: k }, (_, j) => 'k' + j),
  }))
}
