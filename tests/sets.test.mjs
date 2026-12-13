import test from 'node:test'
import assert from 'node:assert/strict'
import * as icons from 'lucide-react'
import { sets } from '../src/sets.js'

const counts = {
  'iOS 27': 66,
  'iPadOS 18': 13,
  'iOS 18': 70,
  Basics: 28,
  'Web kit': 18,
  'iPadOS 27': 11,
  'iPhone Duo': 7,
}

test('all seven sets have distinct names within each family and distinct layouts', () => {
  assert.equal(sets.length, 213)
  const layouts = new Set()
  for (const [category, count] of Object.entries(counts)) {
    const entries = sets.filter((entry) => entry.category === category)
    assert.equal(entries.length, count, category)
    const names = entries.map((entry) => entry.name.trim().toLowerCase())
    assert.ok(names.every(Boolean))
    assert.equal(new Set(names).size, count, category)
    for (const entry of entries) {
      const value = JSON.stringify(entry.items)
      assert.ok(!layouts.has(value), category + ' ' + entry.name)
      layouts.add(value)
    }
  }
})

test('all layers are independently editable, serializable and fit a phone', () => {
  const layers = new Set()
  for (const entry of sets) {
    const name = entry.category + ' ' + entry.name
    assert.deepEqual(JSON.parse(JSON.stringify(entry)), entry, name)
    assert.ok(entry.w > 0 && entry.w <= 390 && entry.h > 0 && entry.h <= 844, name)
    assert.ok(entry.items.length >= 2, name)
    for (const [index, item] of entry.items.entries()) {
      const label = name + ' layer ' + index + ' (' + item.type + ')'
      assert.equal(Object.getPrototypeOf(item), Object.prototype, label)
      assert.ok(!layers.has(item), label)
      layers.add(item)
      assert.ok(!('id' in item || 'group' in item || 'src' in item), label)
      assert.ok(['rect', 'ellipse', 'text', 'line', 'icon'].includes(item.type), label)
      assert.ok([item.x, item.y, item.w, item.h].every(Number.isFinite), label)
      assert.ok(item.x >= 0 && item.w > 0 && item.x + item.w <= entry.w, label)
      assert.ok(item.y >= 0 && item.h > 0 && item.y + item.h <= entry.h, label)
      for (const key of ['fill', 'stroke']) {
        if (key in item) assert.match(item[key], /^#[0-9a-f]{6}$/i, label)
      }
      if ('radius' in item) assert.ok(item.radius >= 0 && item.radius <= Math.min(item.w, item.h) / 2, label)
      if ('opacity' in item) assert.ok(item.opacity > 0 && item.opacity <= 1, label)
      if (item.type === 'icon') {
        assert.match(item.icon, /^[A-Z][a-zA-Z0-9]*$/, label)
        assert.ok(Object.hasOwn(icons, item.icon) && icons[item.icon].$$typeof, label + ' ' + item.icon)
      }
      if (item.type === 'text') {
        assert.ok(item.text.trim(), label)
        assert.ok(item.fontSize >= 10 && item.h >= item.fontSize, label)
        assert.ok(['left', 'right', 'center'].includes(item.align), label)
      }
    }
  }
})

test('tab, toolbar, segment, page and swipe variants have the requested counts', () => {
  for (const { name, category, items } of sets) {
    const label = category + ' ' + name
    const n = Number(name.match(/\((\d+)/)?.[1])
    if (!n) continue
    const count = (type) => items.filter((item) => item.type === type).length
    if (/^Tab bar|^Segmented Control/i.test(name)) assert.equal(count('text'), n, label)
    if (/^Toolbar \(\d+ items\)/i.test(name)) assert.equal(count('icon'), n, label)
    if (/^Page Control/.test(name)) assert.equal(count('ellipse'), n, label)
    if (/Actions?/.test(name)) {
      const actions = items.filter((item) => item.type === 'rect' && item.h > 40 && item.w < 100)
      assert.equal(actions.length, n, label)
    }
  }
})

test('sliders place the thumb in the correct order and ticked variants expose individual ticks', () => {
  for (const { category, name, items } of sets.filter((entry) => entry.name.startsWith('Slider'))) {
    if (!name.endsWith('(Mid)')) continue
    const position = (state) =>
      sets
        .find((entry) => entry.category === category && entry.name === name.replace('Mid', state))
        .items.at(-1).x
    assert.ok(position('Min') < position('Mid') && position('Mid') < position('Max'), name)
    if (name.includes('Ticked')) assert.equal(items.filter((item) => item.type === 'ellipse').length, 9)
  }
})
