import test from 'node:test'
import assert from 'node:assert/strict'
import { devices } from '../src/devices.js'
import { box } from '../src/model.js'
import { autoTemplate, imageGrid } from '../src/imageGrid.js'

const point = { x: 60, y: 90 }
const inputs = [
  [100, 500],
  [400, 80],
  [594, 840],
  [1024, 1024],
  [1170, 2532],
].map(([width, height], i) => ({ width, height, name: i + '.jpg', src: 'data:image/jpeg;base64,AA==' }))
test('every template preserves image ratios, inset, grid spacing and order', () => {
  for (const template of [...devices, ...inputs.map(autoTemplate)]) {
    for (const columns of [1, 2, 5]) {
      const list = imageGrid(inputs, template, columns, 80, 5, point, [])
      const { w, h } = template
      const inset = Math.min(w, h) * 0.05
      assert.equal(new Set(list.map((o) => o.id)).size, inputs.length * 2)
      inputs.forEach((input, i) => {
        const frame = list[2 * i],
          img = list[2 * i + 1]
        assert.deepEqual(
          [frame.w, frame.h, frame.x - list[0].x, frame.y - list[0].y],
          [w, h, (i % columns) * (w + 80), Math.floor(i / columns) * (h + 80)],
        )
        assert.equal(img.name, input.name)
        assert.ok(Math.abs(img.w / img.h - input.width / input.height) < 1e-8)
        assert.ok(img.w <= w - inset * 2 + 1e-8 && img.h <= h - inset * 2 + 1e-8)
        assert.ok(Math.abs(img.x + img.w / 2 - frame.x - w / 2) < 1e-8)
        assert.ok(Math.abs(img.y + img.h / 2 - frame.y - h / 2) < 1e-8)
      })
    }
  }
})
test('repeated imports leave space between batches and respect clear drop positions', () => {
  const grid = (existing, center = point) => imageGrid(inputs, devices[0], 2, 120, 0, center, existing)
  const existing = grid([])
  const b = box(existing)
  assert.equal(box(grid(existing)).x, b.x + b.w + 120)
  const far = { x: -50000, y: -50000 }
  assert.deepEqual(box(grid(existing, far)), box(grid([], far)))
})
