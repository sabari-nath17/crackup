// Pre-send review. Everything from the page is untrusted text: it is only ever
// assigned with textContent, never as markup.
const $ = (id) => document.getElementById(id)
let current = null

function el(tag, text, attrs) {
  const n = document.createElement(tag)
  if (text != null) n.textContent = text
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v)
  return n
}

function render(reply) {
  current = reply
  const { capture } = reply
  $('shots').replaceChildren()
  $('meta').replaceChildren()
  for (const [i, c] of capture.captures.entries()) {
    const fig = el('figure')
    const img = el('img', null, { alt: 'Captured screen ' + (i + 1) })
    img.src = c.image
    fig.append(img, el('figcaption', [c.label, c.imageSize && c.imageSize.w + '×' + c.imageSize.h + ' px'].filter(Boolean).join(' · ')))
    $('shots').append(fig)
  }
  const first = capture.captures[0].metadata
  const dl = el('dl')
  const row = (k, v) => v != null && v !== '' && dl.append(el('dt', k), el('dd', String(v)))
  row('Mode', capture.mode + (capture.captures.length > 1 ? ' · ' + capture.captures.length + ' screens' + (capture.linked ? ' (linked flow)' : '') : ''))
  if (first) {
    row('Page', first.url)
    row('Route', first.route)
    row('Viewport', first.viewport.width + '×' + first.viewport.height + ' @' + first.dpr + 'x')
    row('Theme', first.theme)
    row('Elements', first.elements.length + ' (' + first.elements.filter((e) => e.sensitive).length + ' sensitive, details removed)')
  } else row('Metadata', 'not captured')
  $('meta').append(el('h2', 'Capture'), dl)
  if (first && first.elements.length) {
    const table = el('table')
    const head = el('tr')
    for (const h of ['Selector', 'Role', 'Text', 'Box (x y w h)']) head.append(el('th', h))
    table.append(head)
    for (const e of first.elements) {
      const r = el('tr')
      const sel = el('td'); sel.append(el('code', e.sel))
      r.append(sel, el('td', e.role || e.tag), el('td', e.sensitive ? '' : e.text || ''), el('td', e.box.join(' ')))
      if (e.sensitive) r.children[2].append(el('span', 'sensitive', { class: 'badge' }))
      table.append(r)
    }
    const wrap = el('div', null, { class: 'tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Captured elements' })
    wrap.append(table)
    $('meta').append(el('h2', 'Elements'), wrap)
  }
  const target = $('target')
  target.replaceChildren()
  for (const t of reply.tabs) target.append(el('option', t.origin + (t.title ? ' · ' + t.title : ''), { value: String(t.id) }))
  $('send').disabled = !reply.tabs.length
  $('result').textContent = reply.tabs.length ? '' : 'Open Crackup in a tab, then reload this page.'
  $('body').hidden = false
}

async function load() {
  const reply = await chrome.runtime.sendMessage({ action: 'getPending' })
  if (!reply || !reply.ok) {
    $('empty').hidden = false
    $('intro').hidden = true
    return
  }
  render(reply)
}

$('send').addEventListener('click', async () => {
  $('send').disabled = true
  $('result').className = ''
  $('result').textContent = 'Sending…'
  const reply = await chrome.runtime.sendMessage({ action: 'send', id: current.id, tabId: Number($('target').value) })
  if (reply && reply.ok) {
    $('result').textContent = reply.message || 'Sent to Crackup.'
    $('result').dataset.state = 'sent'
    $('discard').textContent = 'Close'
  } else {
    $('result').className = 'error'
    $('result').textContent = (reply && (reply.message || reply.error)) || 'Crackup did not accept the capture.'
    $('send').disabled = false
  }
})
$('discard').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ action: 'discard' })
  window.close()
})
load()
