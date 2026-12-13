import { test, expect } from '@playwright/test'
test('insert, scale, save, restore and render the entire catalog', async ({ page: p }) => {
  test.setTimeout(90000)
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto('/')
  await p.locator('.board').waitFor()
  const result = await p.evaluate(async () => {
    const { devices, all, orient } = await import('/src/panels.jsx')
    const { box, instantiate, resize, project } = await import('/src/model.js')
    const { readProject, saveProjects, loadProjects } = await import('/src/io.js')
    const { Scene, lines } = await import('/src/art.jsx')
    const icons = await import('/src/icons.js')
    const { createElement: h, createRoot } = await import('/tests/mount.js')
    await document.fonts.ready
    const templates = [...devices, ...devices.map((d) => orient(d, true)), ...all]
    const failures = [],
      warnings = []
    const fixtures = []
    for (const [index, el] of templates.entries()) {
      const name = el.category + '/' + el.name
      let items = instantiate(el, 20, 40)
      const b = box(items),
        target = { x: 0, y: 0, w: b.w * 1.25, h: b.h * 1.25 }
      if (el.kind && (b.w !== el.w || b.h !== el.h || items[0].unit !== el.unit))
        failures.push([name, 'wrong viewport or units'])
      if (b.x < 19.99 || b.y < 39.99 || b.x + b.w > 20 + el.w + 0.01 || b.y + b.h > 40 + el.h + 0.01)
        failures.push([name, 'outside declared bounds'])
      let scaled = resize(items, b, target),
        after = box(scaled)
      if (Math.abs(after.w - target.w) > 0.01 || Math.abs(after.h - target.h) > 0.01)
        failures.push([name, 'resize'])
      if (!items.length || items.some((o) => !o.id || (o.type === 'icon' && !icons[o.icon])))
        failures.push([name, 'missing layer'])
      if (items.length > 1 && (!items[0].group || new Set(items.map((o) => o.group)).size !== 1))
        failures.push([name, 'bad group'])
      for (const o of items)
        if (o.type === 'text' && lines(o).length * o.fontSize * 1.18 > o.h + 1) warnings.push([name, o.text])
      const doc = project(name, scaled)
      try {
        const restored = await readProject(new Blob([JSON.stringify(doc)]))
        if (JSON.stringify(restored) !== JSON.stringify(doc)) failures.push([name, 'file data changed'])
        fixtures.push(restored)
      } catch (error) {
        failures.push([name, error.message])
      }
    }
    await saveProjects(fixtures)
    let restored = await loadProjects()
    if (JSON.stringify(restored) !== JSON.stringify(fixtures))
      failures.push(['IndexedDB', 'snapshot mismatch'])
    let host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let layerCount = 0
    for (let index = 0; index < restored.length; index += 24) {
      let batch = restored.slice(index, index + 24)
      root.render(
        h(
          'div',
          { key: index },
          batch.map((doc) =>
            h(
              'svg',
              { key: doc.id, 'data-doc': doc.id, width: 240, height: 180 },
              h(Scene, { items: doc.items, scope: doc.id }),
            ),
          ),
        ),
      )
      for (
        let attempts = 0;
        attempts < 15 && !host.querySelector('[data-doc="' + batch[0].id + '"]');
        attempts++
      )
        await new Promise(requestAnimationFrame)
      for (let doc of batch) {
        let svg = host.querySelector('[data-doc="' + doc.id + '"]')
        if (!svg || svg.querySelectorAll('[data-id]').length !== doc.items.length) {
          failures.push([doc.name, 'layer count mismatch'])
          continue
        }
        const frame = doc.items[0]
        if (frame.type === 'frame') {
          const { width, height } = svg.querySelector('[data-id] rect').getBBox()
          if (Math.abs(frame.w - width) > 0.01 || Math.abs(frame.h - height) > 0.01)
            failures.push([doc.name, 'rendered dimensions'])
        }
        for (const node of svg.querySelectorAll('[data-id] text')) {
          const layer = doc.items.find((o) => o.id === node.closest('[data-id]').dataset.id)
          if (layer?.type === 'text' && node.getBBox().width > layer.w + 1)
            warnings.push([doc.name, layer.text, node.getBBox().width, layer.w])
        }
        const b = svg.getBBox()
        if (!Number.isFinite(b.width) || b.width <= 0 || b.height <= 0) failures.push([doc.name, 'blank'])
        layerCount += doc.items.length
      }
    }
    root.unmount()
    host.remove()
    return {
      failures,
      warnings,
      layerCount,
      frames: devices.length,
      components: all.length,
      restored: restored.length,
    }
  })
  console.log(JSON.stringify(result).slice(0, 2300))
  expect(result.failures).toEqual([])
  expect(result.frames).toBe(97)
  expect(result.components).toBeGreaterThanOrEqual(327)
  expect(result.restored).toEqual(result.frames * 2 + result.components)
  expect(result.warnings).toEqual([])
})
