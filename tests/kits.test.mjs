import assert from 'node:assert/strict'
import test from 'node:test'
import { kits } from '../src/kits.js'
import { sets } from '../src/sets.js'
import * as icons from '../src/icons.js'
import { instantiate, project, box } from '../src/model.js'
import { readProject, validateProject } from '../src/io.js'

test('each design system has distinct searchable designs with source references', () => {
  for (const category of ['Frosted UI', 'ShadcnSpace', 'Meta Horizon OS', 'Vercel']) {
    assert.ok(kits.filter((k) => k.category === category).length >= 10, category)
  }
  const names = new Set(sets.map((s) => s.name.toLowerCase()))
  const layouts = new Set()
  for (const { name, keywords, source, items } of kits) {
    assert.ok(name.trim() && !names.has(name.toLowerCase()), name)
    names.add(name.toLowerCase())
    assert.ok(keywords.trim(), name)
    assert.equal(new URL(source).protocol, 'https:', name)
    const layout = JSON.stringify(items.map(({ type, x, y, w, h }) => [type, x, y, w, h]))
    assert.ok(!layouts.has(layout), name)
    layouts.add(layout)
  }
})

test('kit layers fit the declared phone bounds and use only local editable primitives', () => {
  const refs = new Set()
  for (const { name, w, h, items } of kits) {
    assert.ok(w > 0 && w <= 390 && h > 0 && h <= 844, name)
    assert.deepEqual(box(items), { x: 0, y: 0, w, h }, name)
    assert.ok(items.length > 1, name)
    const labels = []
    for (const o of items) {
      const label = name + ' ' + (o.text || o.icon || o.type)
      assert.ok(!refs.has(o), label)
      refs.add(o)
      assert.ok(['rect', 'ellipse', 'icon', 'text'].includes(o.type), label)
      assert.ok(!('id' in o || 'group' in o || 'src' in o || 'art' in o), label)
      assert.ok([o.x, o.y, o.w, o.h].every(Number.isFinite), label)
      assert.ok(o.w > 0 && o.h > 0 && o.x >= 0 && o.y >= 0 && o.x + o.w <= w && o.y + o.h <= h, label)
      if ('radius' in o) assert.ok(o.radius >= 0 && o.radius <= Math.min(o.w, o.h) / 2, label)
      for (const key of ['stroke', 'fill', 'endColor'])
        if (key in o) assert.match(o[key], /^#[a-f0-9]{6}$/i, label)
      if (o.type === 'icon') assert.ok(icons[o.icon]?.$$typeof, label)
      if (o.type === 'text') {
        assert.ok(o.text.trim() && o.fontSize >= 11 && o.h >= o.fontSize * 1.2, label)
        assert.ok(['left', 'center', 'right'].includes(o.align), label)
      }
      if (o.type === 'text' || o.type === 'icon') {
        for (const a of labels) {
          const overlap = o.x < a.x + a.w && a.x < o.x + o.w && o.y < a.y + a.h && a.y < o.y + o.h
          assert.ok(!overlap, label + ' overlaps ' + (a.text || a.icon))
        }
        labels.push(o)
      }
    }
  }
})

test('inserting each kit twice creates independent groups that round-trip through the project reader', async () => {
  assert.deepEqual(JSON.parse(JSON.stringify(kits)), kits)
  for (const kit of kits) {
    const layers = instantiate(kit, 11, 23)
    const second = instantiate(kit, 502, 23)
    assert.deepEqual(box(layers), { x: 11, y: 23, w: kit.w, h: kit.h }, kit.name)
    assert.ok(layers[0].group && layers.every((o) => o.group === layers[0].group), kit.name)
    assert.notEqual(layers[0].group, second[0].group, kit.name)
    layers[0].fill = '#123456'
    assert.equal(second[0].fill, kit.items[0].fill, kit.name)
    const doc = project(kit.name, [...layers, ...second])
    assert.equal(validateProject(doc), doc)
    const json = JSON.stringify(doc)
    assert.deepEqual(await readProject(new Blob([json])), JSON.parse(json), kit.name)
  }
})
