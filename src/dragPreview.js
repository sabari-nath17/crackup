import { resize } from './model.js'

// A large selection often covers many adjacent layers. Transform whole runs
// while dragging. The vector model and its undo history change only on release.
function targets(root, moving) {
  const ids = new Set(moving.map((o) => String(o.id)))
  const nodes = []
  // The topmost ink run sits in one wrapper (it takes the eraser's trail mask).
  const children = Array.from(root.children).flatMap((n) =>
    n.hasAttribute('data-ink-run') ? Array.from(n.children) : [n],
  )
  for (const node of children) {
    if (node.hasAttribute('data-batch')) {
      const children = Array.from(node.children)
      const chosen = children.filter((c) => ids.has(c.dataset.id))
      if (chosen.length === children.length) nodes.push(node)
      else nodes.push(...chosen)
    } else if (node.hasAttribute('data-selection') || ids.has(node.dataset.framePiece ?? node.dataset.id)) {
      nodes.push(node)
    }
  }
  return nodes.map((node) => [node, node.getAttribute('transform')])
}

export function previewDrag(svg, drag, to) {
  drag.to = to
  if (drag.raf != null) return
  drag.raf = requestAnimationFrame(() => {
    drag.raf = null
    const from = drag.bounds,
      r = drag.to
    const transform =
      drag.tool === 'resize'
        ? 'translate(' +
          r.x +
          ' ' +
          r.y +
          ') scale(' +
          r.w / (from.w || 1) +
          ' ' +
          r.h / (from.h || 1) +
          ') translate(' +
          -from.x +
          ' ' +
          -from.y +
          ')'
        : 'translate(' + (r.x - from.x) + ' ' + (r.y - from.y) + ')'
    drag.targets ??= Array.from(svg.parentElement.children).flatMap((plane) =>
      targets(plane.firstElementChild, drag.moving),
    )
    for (const [node, original] of drag.targets) node.setAttribute('transform', transform + (original ?? ''))
  })
}
export function resetDrag(drag) {
  if (drag?.raf != null) cancelAnimationFrame(drag.raf)
  for (const [node, original] of drag?.targets ?? []) {
    if (original == null) node.removeAttribute('transform')
    else node.setAttribute('transform', original)
  }
}
export function commitDrag(drag) {
  const { bounds: b, to: r, start, members, moving } = drag
  if (drag.tool === 'resize') {
    const scaled = resize(moving, b, r)
    let i = 0
    return start.map((o) => (members.has(o) ? scaled[i++] : o))
  }
  const dx = r.x - b.x,
    dy = r.y - b.y
  return start.map((o) => (members.has(o) ? { ...o, x: o.x + dx, y: o.y + dy } : o))
}
