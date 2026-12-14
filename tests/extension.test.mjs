// Unit and mock-DOM tests for the M10 extension: the real extension/lib/meta.js
// (loaded into a vm context, not a copy) and the real src/bridge.js.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { applyIntent, normalizeIntent, preserves, limits } from '../src/intent.ts'
import { cleanElement, cleanMetadata, findScreenByRoute, initBridge, planCapture, text, validatePayload } from '../src/bridge.js'

const meta = (() => {
  const ctx = { globalThis: null }
  ctx.globalThis = ctx
  vm.runInNewContext(readFileSync(new URL('../extension/lib/meta.js', import.meta.url), 'utf8'), ctx)
  return ctx.CrackupMeta
})()

// Objects built inside the vm realm have another prototype: compare their JSON.
const J = (x) => JSON.parse(JSON.stringify(x))
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
const SVG = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='

// ---- a small mock DOM ----
function el(tag, o = {}, kids = []) {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id: o.id || '',
    classList: o.classes || [],
    attrs: o.attrs || {},
    value: o.value, // a real input would expose this; extraction must never read it
    parentElement: null,
    children: [],
    childNodes: [],
    rect: o.rect || { left: 10, top: 20, width: 100, height: 40 },
    style: o.style || {},
    getAttribute(n) {
      return n in this.attrs ? this.attrs[n] : null
    },
    getBoundingClientRect() {
      return { ...this.rect, right: this.rect.left + this.rect.width, bottom: this.rect.top + this.rect.height }
    },
  }
  if (o.type) node.attrs.type = o.type
  for (const k of kids) add(node, k)
  return node
}
function add(parent, kid) {
  if (typeof kid === 'string') {
    parent.childNodes.push({ nodeType: 3, nodeValue: kid })
    return
  }
  kid.parentElement = parent
  parent.children.push(kid)
  parent.childNodes.push(kid)
}
function walk(n, out = []) {
  out.push(n)
  for (const c of n.children) walk(c, out)
  return out
}
function dom(root, { href = 'http://localhost:3000/app/settings', innerWidth = 1000, innerHeight = 800 } = {}) {
  const all = walk(root)
  const matches = (n, sel) =>
    sel.split(',').some((part) => {
      part = part.trim()
      let m
      if ((m = /^\[data-testid="(.*)"\]$/.exec(part))) return n.attrs['data-testid'] === m[1].replace(/\\"/g, '"')
      if ((m = /^#(.+)$/.exec(part))) return n.id === m[1].replace(/\\(.)/g, '$1')
      if ((m = /^([a-z0-9]+)\.(.+)$/.exec(part))) return n.tagName.toLowerCase() === m[1] && n.classList.includes(m[2])
      if ((m = /^\[(role|data-testid)=(\w+)\]$/.exec(part))) return n.attrs[m[1]] === m[2]
      if (/^[a-z0-9]+$/.test(part)) return n.tagName.toLowerCase() === part
      return false
    })
  const url = new URL(href)
  return {
    doc: { title: 'Settings', body: root, querySelectorAll: (sel) => all.filter((n) => matches(n, sel)) },
    win: {
      innerWidth,
      innerHeight,
      devicePixelRatio: 2,
      location: { origin: url.origin, pathname: url.pathname, href: url.href, search: url.search, hash: url.hash },
      getComputedStyle: (n) => ({
        color: 'rgb(17, 24, 39)', backgroundColor: 'rgb(255, 255, 255)', fontFamily: 'Inter, sans-serif', fontSize: '16px',
        fontWeight: '400', lineHeight: '24px', padding: '8px', margin: '0px', borderRadius: '6px', display: 'block',
        position: 'static', visibility: 'visible', opacity: '1', flexDirection: 'row', gridTemplateColumns: 'none', ...(n.style || {}),
      }),
    },
  }
}

describe('selector', () => {
  const button = el('button', { attrs: { 'data-testid': 'save' }, id: 'b1' }, ['Save'])
  const dup1 = el('li', { classes: ['row'] }), dup2 = el('li', { classes: ['row'] })
  const plain = el('span')
  const list = el('ul', {}, [dup1, dup2])
  const root = el('body', {}, [button, list, el('div', { id: 'main' }, [plain]), el('a', { id: 'we"ird' })])
  const { doc, win } = dom(root)
  test('prefers data-testid, then a unique id, then a unique class', () => {
    assert.equal(meta.buildSelector(button, doc, win), '[data-testid="save"]')
    assert.equal(meta.buildSelector(root.children[2], doc, win), '#main')
    const solo = el('p', { classes: ['solo'] })
    add(root, solo)
    assert.equal(meta.buildSelector(solo, dom(root).doc, win), 'p.solo')
  })
  test('falls back to a path with nth-of-type, anchored at the nearest unique id', () => {
    assert.equal(meta.buildSelector(dup2, doc, win), 'body > ul > li:nth-of-type(2)')
    assert.equal(meta.buildSelector(plain, doc, win), '#main > span')
  })
  test('escapes quotes in ids and test ids', () => {
    const q = el('b', { attrs: { 'data-testid': 'a"b' } })
    assert.equal(meta.buildSelector(q, { querySelectorAll: () => [q] }, win), '[data-testid="a\\"b"]')
    assert.equal(meta.buildSelector(root.children[3], doc, win), '#we\\"ird')
  })
})

describe('sensitive fields', () => {
  const field = (attrs) => el('input', { attrs })
  test('passwords, email, phone, cards, tokens and free-text fields are sensitive', () => {
    for (const a of [
      { type: 'password' }, { type: 'email' }, { type: 'tel' }, { type: 'number' }, { type: 'hidden' },
      { type: 'text', autocomplete: 'cc-number' }, { type: 'text', name: 'api_key' }, { type: 'text', placeholder: 'Your email' },
      { type: 'text', 'aria-label': 'One-time code', name: 'otp' },
    ])
      assert.equal(meta.isSensitive(field(a)), true, JSON.stringify(a))
    assert.equal(meta.isSensitive(el('textarea')), true)
    assert.equal(meta.isSensitive(el('select')), true)
    assert.equal(meta.isSensitive(el('div', { attrs: { contenteditable: 'true' } })), true)
  })
  test('buttons, checkboxes and ordinary elements are not', () => {
    for (const t of ['button', 'submit', 'checkbox', 'radio']) assert.equal(meta.isSensitive(field({ type: t })), false)
    assert.equal(meta.isSensitive(el('a')), false)
  })
  test('a record for a sensitive field has geometry and styles only, never the value', () => {
    const pw = el('input', { type: 'password', value: 'hunter2', id: 'pw', attrs: { 'aria-label': 'Password', 'data-testid': 'pw', placeholder: 'secret', 'data-user': 'ada@example.com' } }, ['hunter2'])
    const { doc, win } = dom(el('body', {}, [pw]))
    const rec = meta.describe(pw, win, doc, { x: 0, y: 0, w: 1000, h: 800 })
    assert.equal(rec.sensitive, true)
    for (const k of ['text', 'label', 'attrs', 'testid']) assert.equal(k in rec, false, k)
    assert.ok(!JSON.stringify(rec).includes('hunter2'))
    assert.ok(!JSON.stringify(rec).includes('ada@example.com'))
  })
  test('text never comes from form controls, textareas or editable regions', () => {
    const card = el('div', {}, [
      'Hello ',
      el('textarea', { value: 'my diary' }, ['my diary']),
      el('div', { attrs: { contenteditable: 'true' } }, ['draft email to bob']),
      el('select', {}, [el('option', {}, ['Secret option'])]),
      el('script', {}, ['var token = 1']),
      el('b', {}, ['world']),
    ])
    assert.equal(meta.safeText(card), 'Hello world')
    assert.equal(meta.safeText(el('input', { value: 'abc' }, ['abc'])), '')
  })
  test('only whitelisted attributes are copied', () => {
    const b = el('button', { attrs: { 'aria-label': 'Go', 'data-testid': 'go', 'data-user-email': 'a@b.c', 'data-token': 'xyz', onclick: 'steal()' } }, ['Go'])
    const { doc, win } = dom(el('body', {}, [b]))
    const rec = meta.describe(b, win, doc, { x: 0, y: 0, w: 1000, h: 800 })
    assert.deepEqual(J(rec.attrs), [['aria-label', 'Go'], ['data-testid', 'go']])
    assert.ok(!JSON.stringify(rec).includes('xyz') && !JSON.stringify(rec).includes('a@b.c'))
  })
})

describe('metadata', () => {
  test('cleanText cuts url( and javascript: and control characters', () => {
    const s = meta.cleanText('a url( b JavaScript : c \u0000 d', 100)
    assert.ok(!/url\s*\(|javascript\s*:/i.test(s))
    assert.ok(!s.includes('\u0000'))
    assert.equal(meta.cleanText('x'.repeat(500), 10).length, 10)
  })
  test('page URL has no query, hash or credentials, and the route is the path', () => {
    const body = el('body', {}, [el('button', {}, ['ok'])])
    const { doc, win } = dom(body, { href: 'http://user:pw@localhost:3000/app/settings?token=abc#session=xyz' })
    const m = meta.collect(win, doc, { now: 5 })
    assert.equal(m.url, 'http://localhost:3000/app/settings')
    assert.equal(m.route, '/app/settings')
    assert.ok(!JSON.stringify(m).match(/token|abc|session|xyz|user|pw@/))
    assert.deepEqual(J(m.viewport), { width: 1000, height: 800 })
    assert.equal(m.timestamp, 5)
    assert.equal(m.dpr, 2)
  })
  test('boxes are normalized to the captured area, offset and clamped into 0..1', () => {
    assert.deepEqual(J(meta.normalizedBox({ left: 100, top: 200, width: 200, height: 100 }, { x: 0, y: 0, w: 1000, h: 1000 })), [0.1, 0.2, 0.2, 0.1])
    assert.deepEqual(J(meta.normalizedBox({ left: 100, top: 50, width: 200, height: 100 }, { x: 0, y: 0, w: 1000, h: 1000 }, { x: 0, y: 150 })), [0.1, 0.2, 0.2, 0.1])
    assert.deepEqual(J(meta.normalizedBox({ left: -50, top: 0, width: 200, height: 100 }, { x: 0, y: 0, w: 100, h: 100 })), [0, 0, 1, 1])
    assert.deepEqual(J(meta.normalizedBox({ left: 60, top: 60, width: 100, height: 20 }, { x: 50, y: 50, w: 100, h: 100 })), [0.1, 0.1, 0.9, 0.2])
  })
  test('collect keeps visible elements in the area, test ids first, and caps the list', () => {
    const kids = []
    for (let i = 0; i < 60; i++) kids.push(el('button', { rect: { left: 0, top: i * 10, width: 50, height: 8 } }, ['b' + i]))
    kids.push(el('button', { attrs: { 'data-testid': 'late' }, rect: { left: 0, top: 5, width: 50, height: 8 } }, ['late']))
    kids.push(el('button', { style: { display: 'none' } }, ['hidden']))
    kids.push(el('button', { rect: { left: 5000, top: 0, width: 10, height: 10 } }, ['offscreen']))
    const { doc, win } = dom(el('body', {}, kids))
    const m = meta.collect(win, doc, {})
    assert.equal(m.elements.length, 40)
    assert.equal(m.elements[0].testid, 'late')
    assert.ok(!m.elements.some((e) => e.text === 'hidden' || e.text === 'offscreen'))
  })
  test('theme follows the background', () => {
    assert.equal(meta.theme('rgb(255, 255, 255)'), 'light')
    assert.equal(meta.theme('rgb(10, 10, 10)'), 'dark')
    assert.equal(meta.theme('rgba(0, 0, 0, 0)'), 'light')
    assert.equal(meta.theme('nonsense'), 'light')
  })
})

// ---- the app side ----
const element = (o = {}) => ({ sel: '#a', tag: 'button', role: 'button', box: [0.1, 0.1, 0.2, 0.1], text: 'Save', ...o })
const wire = (o = {}) => ({
  v: 1,
  mode: 'viewport',
  captures: [{ image: PNG, metadata: { url: 'http://localhost:3000/a?x=1#y', route: '/a', title: 'A', viewport: { width: 1000, height: 800 }, dpr: 2, theme: 'dark', timestamp: 1700000000000, elements: [element()] } }],
  ...o,
})
const measure = async () => ({ w: 2000, h: 1600 })
const state = (items = []) => ({ items, intent: normalizeIntent(null, items) })

describe('payload validation', () => {
  test('a good payload is cleaned and accepted', async () => {
    const p = await validatePayload(wire(), measure)
    assert.equal(p.ok, true)
    assert.equal(p.captures[0].metadata.url, 'http://localhost:3000/a')
    assert.equal(p.captures[0].metadata.theme, 'dark')
    assert.deepEqual(p.captures[0].size, { w: 2000, h: 1600 })
  })
  test('rejects wrong versions, modes, non-rasters, SVG, bad counts and undecodable images', async () => {
    for (const bad of [
      null, [], 'x', wire({ v: 2 }), wire({ mode: 'steal' }), wire({ captures: [] }), wire({ captures: Array(11).fill(wire().captures[0]) }),
      wire({ captures: [{ image: SVG }] }), wire({ captures: [{ image: 'data:image/png;base64,AAAA' }] }), wire({ captures: [{ image: 5 }] }), wire({ captures: ['x'] }),
    ])
      assert.equal((await validatePayload(bad, measure)).ok, false, JSON.stringify(bad)?.slice(0, 60))
    assert.equal((await validatePayload(wire(), async () => null)).ok, false)
    assert.equal((await validatePayload(wire(), async () => ({ w: 99999, h: 5 }))).ok, false)
    assert.equal((await validatePayload(wire(), async () => { throw new Error('x') })).ok, false)
  })
  test('hostile metadata is cleaned: keys, strings, numbers, sizes', () => {
    const evil = JSON.parse('{"url":"javascript:alert(1)","route":"/a?x#y","title":"url(http://evil)","viewport":{"width":-5,"height":1e99},"dpr":"x","theme":"neon","timestamp":-1,"__proto__":{"polluted":1},"elements":[]}')
    for (let i = 0; i < 500; i++) evil.elements.push(element({ sel: 'url(x)' + i, text: 'javascript:go', href: 'http://evil', __proto__: { x: 1 } }))
    const m = cleanMetadata(evil)
    assert.equal(m.url, '')
    assert.equal(m.route, '')
    assert.equal(m.viewport, null)
    assert.equal(m.theme, 'light')
    assert.equal(m.timestamp, 0)
    assert.equal(m.elements.length, 40)
    assert.ok(!JSON.stringify(m).match(/url\s*\(|javascript\s*:|href|polluted/i))
    assert.equal({}.polluted, undefined)
    assert.equal(cleanMetadata('x'), null)
    assert.equal(cleanElement({ ...element(), box: [0, 0, NaN, 1] }), null)
    assert.equal(cleanElement({ ...element(), tag: '<script>' }), null)
    assert.deepEqual(cleanElement({ ...element(), box: [-3, 2, 9, 1e9] }).box, [0, 1, 1, 1])
  })
  test('the app strips again what the extension should already have stripped', () => {
    const input = cleanElement(element({ tag: 'input', type: 'password', text: 'hunter2', label: 'Password', testid: 'pw', attrs: [['aria-label', 'Password']] }))
    assert.equal(input.sensitive, true)
    for (const k of ['text', 'label', 'testid', 'attrs']) assert.equal(k in input, false)
    const bare = cleanElement(element({ tag: 'input', text: 'typed', type: undefined }))
    assert.equal(bare.sensitive, true)
    assert.equal('text' in bare, false)
    assert.equal(cleanElement(element({ tag: 'textarea', text: 'diary' })).sensitive, true)
    const ok = cleanElement(element({ tag: 'input', type: 'checkbox', text: 'x' }))
    assert.equal(ok.sensitive, undefined)
    assert.deepEqual(cleanElement(element({ attrs: [['aria-label', 'Go'], ['onclick', 'x'], ['data-user', 'u'], ['data-testid', 'go']] })).attrs, [['aria-label', 'Go'], ['data-testid', 'go']])
  })
  test('text() cuts the patterns the data guard refuses', () => {
    assert.ok(!/url\s*\(|javascript\s*:/i.test(text('a URL ( b JAVASCRIPT: c', 100)))
  })
})

describe('committing a capture', () => {
  const frame = { type: 'frame', id: 'f1', x: 0, y: 0, w: 400, h: 300, name: 'Home' }

  async function plan(items, payload, choice) {
    const p = await validatePayload(payload, measure)
    assert.equal(p.ok, true)
    return planCapture(state(items), p, choice, 1700000000000)
  }
  const accept = (items, out) => {
    const s = state(items)
    const r = applyIntent({ items: out.items, intent: s.intent }, out.intent)
    assert.equal(r.ok, true, r.message)
    return r.intent
  }

  test('a single capture becomes a frame, an image and a screen, and passes the guard', async () => {
    const out = await plan([frame], wire())
    const intent = accept([frame], out)
    assert.equal(out.items.length, 3)
    const key = String(out.items[1].id)
    assert.equal(intent.screens[key].route, '/a')
    assert.equal(intent.screens[key].viewport, '1000×800')
    assert.equal(intent.screens[key].theme, 'dark')
    assert.match(intent.screens[key].code, /^SCR-\d{3}$/)
    assert.equal(intent.extensionCaptures[key].source, 'extension')
    assert.equal(intent.extensionCaptures[key].elements[0].sel, '#a')
    assert.ok(out.items[1].x >= 400, 'placed beside existing work')
    assert.equal(out.items[2].src, PNG)
    // CSS size, not device pixels
    assert.deepEqual([out.items[1].w, out.items[1].h], [1000, 800])
  })
  test('survival invariant and round trip: nothing lost or moved, re-import is identical', async () => {
    const out = await plan([frame], wire())
    const intent = accept([frame], out)
    assert.equal(preserves(JSON.parse(JSON.stringify(intent)), intent, out.items), '')
    const again = normalizeIntent(JSON.parse(JSON.stringify(intent)), out.items)
    assert.deepEqual(again, intent)
    // an edit by another path keeps the field
    const edited = applyIntent({ items: out.items, intent }, { ...intent, rules: { ...intent.rules } })
    assert.equal(edited.ok, true)
    assert.deepEqual(edited.intent.extensionCaptures, intent.extensionCaptures)
  })
  test('hostile text in the page cannot make the guard refuse the capture', async () => {
    const p = wire()
    p.captures[0].metadata.title = 'url(http://x) javascript:alert(1)'
    p.captures[0].metadata.elements = [element({ sel: 'a[href="javascript:x"]', text: 'url(evil)', label: 'javascript:1' })]
    const out = await plan([], p)
    accept([], out)
  })
  test('sequential captures form a linked group, responsive a plain group', async () => {
    const seq = wire({ mode: 'sequential', group: true, linked: true, captures: [wire().captures[0], wire().captures[0], wire().captures[0]] })
    const out = await plan([], seq)
    const intent = accept([], out)
    const frames = out.items.filter((o) => o.type === 'frame')
    assert.equal(frames.length, 3)
    assert.equal(frames[0].link, frames[1].id)
    assert.equal(frames[1].link, frames[2].id)
    assert.equal(frames[2].link, undefined)
    assert.deepEqual(intent.groups.at(-1).screens, frames.map((f) => String(f.id)))
    const resp = await plan([], wire({ mode: 'responsive', group: true, captures: [wire().captures[0], wire().captures[0]] }))
    assert.equal(resp.items.filter((o) => o.link).length, 0)
    assert.equal(accept([], resp).groups.length, 1)
  })
  test('a known route becomes an M7 revision of its screen, with no layer added', async () => {
    const items = [frame]
    const base = state(items)
    const withRoute = applyIntent({ items, intent: base.intent }, { ...base.intent, screens: { f1: { ...base.intent.screens.f1, route: '/a' } } })
    assert.equal(withRoute.ok, true)
    const st = { items, intent: withRoute.intent }
    assert.equal(findScreenByRoute(st, '/a').key, 'f1')
    assert.equal(findScreenByRoute(st, '/zzz'), null)
    const p = await validatePayload(wire(), measure)
    const out = planCapture(st, p, 'revision', 5)
    // Nothing joins the artwork, Layers or exports: the image lives on the revision.
    assert.equal(out.items, st.items)
    const r = applyIntent({ items: out.items, intent: st.intent }, out.intent)
    assert.equal(r.ok, true, r.message)
    const rev = r.intent.revisions[0]
    assert.equal(rev.code, 'REV-001')
    assert.equal(rev.screen, 'f1')
    assert.equal(rev.image, p.captures[0].image)
    assert.match(rev.note, /browser extension/)
    // Pending means no verdict yet, as M7 Review lists it.
    assert.deepEqual(r.intent.verifications, [])
    assert.equal(r.intent.seq.REV, 1)
    assert.equal(Object.keys(r.intent.screens).length, 1, 'no new screen')
    assert.deepEqual(normalizeIntent(JSON.parse(JSON.stringify(r.intent)), out.items), r.intent)
  })
  test('captures that fill the intent budget keep the screen but drop element details', async () => {
    let items = [], intent = state().intent, notes = 0
    for (let i = 0; i < 40; i++) {
      const p = wire()
      p.captures[0].metadata.elements = Array.from({ length: 40 }, (_, j) => element({ sel: '#e' + j, styles: { color: 'red', size: '1px' } }))
      const v = await validatePayload(p, measure)
      const out = planCapture({ items, intent }, v, 'new')
      const r = applyIntent({ items: out.items, intent }, out.intent)
      assert.equal(r.ok, true, r.message)
      items = out.items
      intent = r.intent
      if (out.note) notes++
    }
    assert.ok(notes > 0, 'the budget trimmed some')
    assert.equal(items.filter((o) => o.type === 'frame').length, 40)
  })
  test('records of deleted screens are pruned', async () => {
    const first = await plan([], wire())
    const k = String(first.items[0].id)
    const intent = accept([], first)
    // frame removed from the canvas: its screen is tombstoned, its record goes on the next capture
    const next = planCapture({ items: first.items.filter((o) => String(o.id) !== k && o.type !== 'image'), intent }, await validatePayload(wire(), measure), 'new')
    assert.equal(k in next.intent.extensionCaptures, false)
  })
  test('without intent (read-only, opaque or guest) the capture is refused, not applied', async () => {
    const out = planCapture({ items: [], intent: null }, await validatePayload(wire(), measure), 'new')
    assert.ok(out.refuse)
    assert.ok(limits.extra > 0)
  })
})

describe('the message receiver', () => {
  function harness(opts = {}) {
    const posted = [], listeners = []
    globalThis.location = { origin: 'http://localhost:5205' }
    globalThis.window = {
      addEventListener: (t, f) => listeners.push(f),
      removeEventListener() {},
      postMessage: (m) => posted.push(m),
    }
    let st = state()
    const committed = [], notes = []
    const dispose = initBridge(
      {
        getState: () => st,
        notify: (m) => notes.push(m),
        commit: (fn) => {
          const patch = fn(st)
          if (!patch) return false
          const r = applyIntent({ items: patch.items, intent: st.intent }, patch.intent)
          if (!r.ok) return false
          st = { items: patch.items, intent: r.intent }
          committed.push(st)
          return true
        },
      },
      { measure, ask: opts.ask },
    )
    const nonce = posted.find((m) => m.type === 'bridge-ready').nonce
    const send = (data, over = {}) =>
      listeners[0]({ source: globalThis.window, origin: 'http://localhost:5205', data, ...over })
    const msg = (o = {}) => ({ app: 'crackup', type: 'capture', source: 'crackup-extension', id: 'm1', nonce, payload: wire(), ...o })
    const results = () => posted.filter((m) => m.type === 'bridge-result')
    return { posted, send, msg, nonce, committed, notes, results, state: () => st, dispose }
  }
  const settle = () => new Promise((r) => setTimeout(r, 20))

  test('announces a 32 hex nonce to its own origin only', () => {
    const h = harness()
    assert.match(h.nonce, /^[0-9a-f]{32}$/)
    assert.equal(harness().nonce === h.nonce, false)
  })
  test('a valid message is committed and acknowledged', async () => {
    const h = harness()
    h.send(h.msg())
    await settle()
    assert.equal(h.committed.length, 1)
    assert.equal(h.results()[0].ok, true)
    assert.equal(h.results()[0].id, 'm1')
  })
  test('wrong nonce, no nonce, other window, other origin, wrong source and shapes are ignored silently', async () => {
    const h = harness()
    h.send(h.msg({ nonce: 'a'.repeat(32) }))
    h.send(h.msg({ nonce: undefined }))
    h.send(h.msg({ nonce: 5 }))
    h.send(h.msg(), { source: {} })
    h.send(h.msg(), { source: null })
    h.send(h.msg(), { origin: 'https://evil.example' })
    h.send(h.msg(), { origin: 'http://localhost:5206' })
    h.send(h.msg({ source: 'other' }))
    h.send(h.msg({ app: 'x' }))
    h.send(h.msg({ type: 'other' }))
    h.send(h.msg({ id: 7 }))
    h.send(null)
    h.send('crackupReceiveCapture')
    h.send([1])
    await settle()
    assert.equal(h.committed.length, 0)
    assert.equal(h.results().length, 0)
  })
  test('an invalid payload with the right nonce is refused with a reason and commits nothing', async () => {
    const h = harness()
    h.send(h.msg({ payload: wire({ captures: [{ image: SVG }] }) }))
    await settle()
    assert.equal(h.committed.length, 0)
    assert.equal(h.results()[0].ok, false)
  })
  test('a known route asks first and honours cancel', async () => {
    let asked = 0
    const h = harness({ ask: async () => (asked++, null) })
    h.send(h.msg())
    await settle()
    assert.equal(h.committed.length, 1) // first time: no matching route yet
    h.send(h.msg({ id: 'm2' }))
    await settle()
    assert.equal(asked, 1)
    assert.equal(h.committed.length, 1)
    assert.equal(h.results()[1].ok, false)
    h.dispose()
  })
  test('choosing revision stores an M7 revision against the latest state', async () => {
    const h = harness({ ask: async () => 'revision' })
    h.send(h.msg())
    await settle()
    h.send(h.msg({ id: 'm2' }))
    await settle()
    assert.equal(h.state().intent.revisions.length, 1)
    // Pending is an M7 revision with no verdict yet.
    assert.match(h.state().intent.revisions[0].image, /^data:image\//)
    assert.equal(h.state().intent.verifications.length, 0)
    assert.match(h.results()[1].message, /revision/)
  })
})
