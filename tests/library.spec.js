import { test, expect } from '@playwright/test'
import { kits } from '../src/kits.js'
test('each picker card can be inserted from the real library', async ({ page: p }) => {
  test.setTimeout(180000)
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto('/')
  await p.locator('.board').waitFor()
  let inserted = await p.evaluate(async () => {
    const { devices, all } = await import('/src/panels.jsx')
    const one = (s) => document.querySelector(s),
      button = (name) => one('button[aria-label="' + name + '"]')
    const wait = async (check, label) => {
      for (let tries = 0; tries < 240; tries++) {
        if (check()) return
        await new Promise(requestAnimationFrame)
      }
      throw Error(label)
    }
    const set = (el, value) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value)
      el.dispatchEvent(new Event(el.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }))
    }
    const count = () => document.querySelectorAll('.board [data-id]:not([cursor])').length
    const n = count(),
      names = []
    for (let el of [...devices, ...all]) {
      const label = el.name.trim()
      button('Open Library').click()
      await wait(() => one('.library .card'), label + ' library')
      if (!el.kind && one('.library .tabs .on').innerText !== 'Elements') {
        document.querySelectorAll('.library .tabs button')[1].click()
        await Promise.resolve()
      }
      set(one('.library select'), el.category)
      await Promise.resolve()
      set(one('.library .search input'), label)
      const find = () =>
        Array.from(document.querySelectorAll('.library .card')).find(
          (c) =>
            c.querySelector('strong').innerText.trim() === label &&
            (!el.items || c.querySelector('small').innerText === el.category),
        )
      await wait(find, 'Missing ' + label)
      find().click()
      await wait(() => !one('.library') && count() === n + (el.items?.length || 1), 'Insertion ' + label)
      if (!one('.selection')) throw Error('No active selection for ' + label)
      button('Undo').click()
      await wait(() => count() === n, 'Undo ' + label)
      names.push(label)
    }
    return names.length
  })
  expect(inserted).toBe(424 + kits.length)
})
test('all symbol variations have non-empty path geometry', async ({ page: p }) => {
  await p.goto('/')
  await p.locator('.board').waitFor()
  const result = await p.evaluate(async () => {
    let bad = [],
      count = 0
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    document.querySelector('.board').appendChild(path)
    for (let variant of ['regular', 'thin', 'light', 'bold', 'fill', 'tabler-outline', 'tabler-filled']) {
      const shapes = await (await fetch('/symbols-' + variant + '.json')).json()
      for (let [name, d] of Object.entries(shapes)) {
        count++
        path.setAttribute('d', d)
        const b = path.getBBox()
        if (!d || !(b.width + b.height > 0)) bad.push(variant + ' ' + name)
      }
    }
    path.remove()
    return { count, bad }
  })
  expect(result.bad).toEqual([])
  expect(result.count).toBe(14512)
})
