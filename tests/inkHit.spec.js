// The arithmetic eraser hit test agrees with the canvas test it replaces.
import { test, expect } from '@playwright/test'

test('ink hit test matches canvas isPointInPath and isPointInStroke on real strokes', async ({ page }) => {
  await page.goto('/')
  const r = await page.evaluate(async () => {
    const { strokePath } = await import('/src/ink.js')
    const { inkShape } = await import('/src/inkHit.js')
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.lineJoin = ctx.lineCap = 'round'
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    let tested = 0,
      wrong = 0,
      worst = 0
    for (const tool of ['pen', 'pencil', 'marker', 'brush', 'fountain', 'highlighter']) {
      for (let s = 0; s < 6; s++) {
        // A wandering stroke with reversals, a loop and pressure changes.
        const pts = []
        let x = 40,
          y = 40,
          a = rnd() * 6
        for (let k = 0; k < 80; k++) {
          a += (rnd() - 0.5) * (k % 23 === 0 ? 3 : 0.6)
          x += Math.cos(a) * 4
          y += Math.sin(a) * 4
          pts.push({ x, y, pressure: 0.2 + rnd() * 0.8, pointerType: 'pen' })
        }
        const d = strokePath(pts, tool, 2 + s * 3)
        if (!d) continue
        const path = new Path2D(d)
        for (const reach of [0.5, 4, 15]) {
          const hit = inkShape(d, 1, 1, reach)
          ctx.lineWidth = reach * 2
          for (let i = 0; i < 1500; i++) {
            const px = -20 + rnd() * 460,
              py = -20 + rnd() * 460
            // Sample close to the ink too, where the two could disagree.
            const q = i % 2 ? pts[Math.floor(rnd() * pts.length)] : null
            const X = q ? q.x + (rnd() - 0.5) * (reach * 2 + 30) : px,
              Y = q ? q.y + (rnd() - 0.5) * (reach * 2 + 30) : py
            const exact = ctx.isPointInPath(path, X, Y) || ctx.isPointInStroke(path, X, Y)
            tested++
            if (hit(X, Y) !== exact) {
              wrong++
              // How far is the point from flipping? Probe nearby.
              let flip = Infinity
              for (const e of [0.01, 0.03, 0.06, 0.1, 0.2, 0.5])
                for (let k = 0; k < 8 && flip === Infinity; k++) {
                  const ax = X + e * Math.cos(k),
                    ay = Y + e * Math.sin(k)
                  if ((ctx.isPointInPath(path, ax, ay) || ctx.isPointInStroke(path, ax, ay)) !== exact)
                    flip = e
                }
              worst = Math.max(worst, flip)
            }
          }
        }
      }
    }
    return { tested, wrong, worst }
  })
  console.log(JSON.stringify(r))
  expect(r.tested).toBeGreaterThan(100000)
  // Disagreements sit on the outline: within a quarter unit of a point where
  // the canvas itself flips. The canvas flattens curves more coarsely than the
  // 0.02-unit tolerance here. Measured: 0.03–0.05% of points, at most 0.2.
  expect(r.wrong / r.tested).toBeLessThan(0.002)
  expect(r.worst).toBeLessThanOrEqual(0.25)
})
