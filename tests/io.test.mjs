import assert from 'node:assert/strict'
import test from 'node:test'
import { exportArt, loadProjects, readProject, saveProjects } from '../src/io.js'

const item = { id: 'one', type: 'rect', x: -20, y: 5.5, w: 40, h: 10 }
const project = { id: 'project-1', name: 'A/B', updated: 123, items: [item] }
const file = (data) => new Blob([JSON.stringify(data)])
const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('imports plain project JSON and preserves layer data and order', async () => {
  const input = {
    ...project,
    start: 'phone',
    items: [
      { ...item, id: 'phone', type: 'frame', radius: 10, fill: '#fff' },
      { ...item, id: 'label', type: 'text', text: '<b>url(example)</b>', font: 'Caveat Variable' },
      { ...item, id: 'rule', type: 'line', h: 0, stroke: 'none' },
      { ...item, id: 'ink', type: 'ink', d: 'M1 0Q0 2 3 4Z', vw: 4, vh: 5, cuts: [[0, 1, 0.5]] },
      { ...item, type: 'image', src: pixel, group: 'group-id' },
    ],
  }
  assert.deepEqual(await readProject(file(input)), input)
  assert.deepEqual(await readProject(file({ ...project, items: [] })), { ...project, items: [] })
})

test('rejects invalid JSON, corrupt geometry, duplicate IDs and unsafe metadata', async () => {
  await assert.rejects(readProject(new Blob(['{'])), /valid Crackup/)
  await assert.rejects(readProject({ size: 101 * 1024 ** 2 }), /100 MB/)
  for (const value of [
    null,
    [],
    {},
    { ...project, updated: 'soon' },
    { ...project, settings: { rows: 1e9 } },
    { ...project, textStyles: [null] },
    { ...project, items: [item, item] },
    { ...project, options: JSON.parse('{"__proto__":{"polluted":true}}') },
    { ...project, items: [null] },
  ])
    await assert.rejects(readProject(file(value)), /Invalid/)
  for (const data of [
    { id: '' },
    { type: 'script' },
    { x: '5' },
    { w: -1 },
    { h: Infinity },
    { y: 1e12 },
    { fill: 'url(https://example.com)' },
    { stroke: 'u\\72l(x)' },
    { text: {} },
    { dangerouslySetInnerHTML: { __html: 'x' } },
    { href: 'https://example.com' },
    { type: 'ink', d: 'M0 0', vw: 0, vh: 3 },
    { cuts: 'x' },
    { cuts: [[0, 1, null]] },
  ])
    await assert.rejects(readProject(file({ ...project, items: [{ ...item, ...data }] })), /Invalid/)
})

test('rejects remote, non-raster and disguised image sources', async () => {
  const svg = btoa('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
  for (const src of [
    undefined,
    'https://example.com/test.jpg',
    'data:image/png;base64,!',
    'data:image/svg+xml;base64,' + svg,
    'data:image/jpeg;base64,' + svg,
  ]) {
    await assert.rejects(
      readProject(file({ ...project, items: [{ ...item, type: 'image', src }] })),
      /Invalid/,
    )
  }
})

test('fallback storage distinguishes empty from missing and recovers after a failed save', async (t) => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  for (const [name, value] of Object.entries({ indexedDB: undefined, localStorage: storage })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => (previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]))
  }
  assert.equal(await loadProjects(), null)
  await saveProjects([])
  assert.deepEqual(await loadProjects(), [])
  const put = storage.setItem
  storage.setItem = () => {
    throw new Error('quota')
  }
  await assert.rejects(saveProjects([project]), /Could not save/)
  storage.setItem = put
  await Promise.all([saveProjects([]), saveProjects([project])])
  assert.deepEqual(await loadProjects(), [project])
})

test('checks every region before allocating a canvas', async () => {
  await assert.rejects(exportArt(null, [], 'png', 1), /region/)
  await assert.rejects(exportArt(null, [item], 'pdf', 0), /scale/)
  await assert.rejects(exportArt(null, [item, { ...item, w: NaN }], 'png', 1), /dimensions/)
  await assert.rejects(exportArt(null, [{ ...item, w: 9000, h: 9000 }], 'png', 1), /too large/)
})
