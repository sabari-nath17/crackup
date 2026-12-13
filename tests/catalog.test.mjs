import test from 'node:test'
import assert from 'node:assert/strict'
import * as lucide from 'lucide-react'
import { frames, elements } from '../src/catalog.js'

function dimensions(object, context) {
  for (const key of ['w', 'h']) {
    assert.ok(Number.isFinite(object[key]) && object[key] > 0, `${context} has invalid ${key}`)
  }
}

function checkEntries(entries, minimum) {
  assert.ok(entries.length >= minimum)
  const names = new Set()
  for (const entry of entries) {
    assert.ok(entry.name.trim() && entry.category.trim())
    assert.ok(!names.has(entry.name), `Duplicate preset: ${entry.name}`)
    names.add(entry.name)
    dimensions(entry, entry.name)
  }
}

test('viewport presets cover all device families and have usable corner radii', () => {
  checkEntries(frames, 45)
  const categories = new Map([
    ['Phones', 'phone'],
    ['Tablets', 'tablet'],
    ['Desktop', 'desktop'],
    ['Web', 'web'],
    ['Watch', 'watch'],
    ['TV', 'tv'],
    ['Widgets', 'plain'],
    ['Icons', 'plain'],
  ])
  assert.deepEqual(new Set(frames.map((f) => f.category)), new Set(categories.keys()))
  for (const f of frames) {
    assert.equal(f.kind, categories.get(f.category), f.name)
    assert.ok(Number.isFinite(f.radius) && f.radius >= 0 && f.radius <= Math.min(f.w, f.h) / 2, f.name)
  }
  assert.ok(frames.some((f) => f.kind === 'phone' && f.w === 390 && f.h === 844))
})

test('component presets have unique names, editable layers and independent serializable data', () => {
  checkEntries(elements, 100)
  assert.ok(new Set(elements.map((e) => e.category)).size >= 8)
  assert.ok(elements.some((e) => e.swift))
  const layers = new Set()
  for (const e of elements) {
    assert.ok(Array.isArray(e.items) && e.items.length, e.name)
    if ('swift' in e) assert.match(e.swift, /[A-Z]\w*\(/, e.name)
    assert.deepEqual(JSON.parse(JSON.stringify(e)), e, e.name)
    for (const item of e.items) {
      assert.equal(Object.getPrototypeOf(item), Object.prototype, e.name)
      assert.ok(!layers.has(item), `Shared layer in ${e.name}`)
      layers.add(item)
    }
  }
})

test('each component fits a phone and each layer fits its local bounds', () => {
  for (const e of elements) {
    assert.ok(e.w <= 390 && e.h <= 844, e.name)
    for (const [index, item] of e.items.entries()) {
      const context = `${e.name} layer ${index} (${item.type})`
      dimensions(item, context)
      assert.ok(Number.isFinite(item.x) && item.x >= 0 && item.x + item.w <= e.w, context)
      assert.ok(Number.isFinite(item.y) && item.y >= 0 && item.y + item.h <= e.h, context)
    }
  }
})

test('layers use the supported renderer properties and installed Lucide icons', () => {
  const color = /^#[0-9a-f]{6}$/i
  const types = new Set()
  for (const e of elements) {
    for (const item of e.items) {
      types.add(item.type)
      if ('fill' in item) assert.match(item.fill, color, e.name)
      if ('stroke' in item) assert.match(item.stroke, color, e.name)
      if ('strokeWidth' in item) assert.ok(Number.isFinite(item.strokeWidth) && item.strokeWidth >= 0, e.name)
      if ('radius' in item) assert.ok(item.radius >= 0 && item.radius <= Math.min(item.w, item.h) / 2, e.name)
      switch (item.type) {
        case 'text':
          assert.ok(item.text.trim(), e.name)
          assert.ok(Number.isFinite(item.fontSize) && item.fontSize > 0 && item.h >= item.fontSize, e.name)
          assert.equal(typeof item.bold, 'boolean', e.name)
          assert.ok(['left', 'center', 'right'].includes(item.align), e.name)
          assert.match(item.fill, color, e.name)
          break
        case 'icon':
          assert.match(item.icon, /^[A-Z][a-zA-Z0-9]*$/, e.name)
          assert.ok(Object.hasOwn(lucide, item.icon), `${e.name} uses unknown icon ${item.icon}`)
          assert.match(item.stroke, color, e.name)
          break
        case 'line':
          assert.equal(typeof item.flipY, 'boolean', e.name)
          assert.ok(item.strokeWidth > 0, e.name)
          assert.match(item.stroke, color, e.name)
          break
      }
    }
  }
  assert.deepEqual(types, new Set(['rect', 'ellipse', 'line', 'icon', 'text']))
})
