// Page-side helpers for a capture (M10). Injected on demand with chrome.scripting
// (activeTab or a granted host permission), never as a standing content script.
// Everything here is idempotent, and nothing is sent anywhere from the page:
// results go back to the background worker, which owns the review step.
;(function (root) {
  'use strict'
  if (root.CrackupPage) return
  var UI = 'crackup-capture-ui'
  var state = { picked: null, done: null }

  function frames(n) {
    return new Promise(function (resolve) {
      function tick() {
        if (n-- <= 0) return resolve()
        requestAnimationFrame(tick)
      }
      tick()
    })
  }
  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms) })
  }

  function layer(css) {
    var d = document.createElement('div')
    d.setAttribute('data-crackup-ui', '1')
    d.style.cssText = 'position:fixed;z-index:2147483647;font:14px/1.3 system-ui,sans-serif;' + css
    return d
  }
  function clearUI() {
    var all = document.querySelectorAll('[data-crackup-ui]')
    for (var i = 0; i < all.length; i++) all[i].remove()
    if (state.done) {
      var done = state.done
      state.done = null
      done(null)
    }
  }
  function mount(node, done) {
    clearUI()
    document.documentElement.appendChild(node)
    state.done = done
  }
  function finish(value) {
    var done = state.done
    state.done = null
    var all = document.querySelectorAll('[data-crackup-ui]')
    for (var i = 0; i < all.length; i++) all[i].remove()
    // Two frames so the overlay is gone before the screenshot is taken.
    return frames(2).then(function () { if (done) done(value) })
  }
  function rectOf(r) {
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  }

  var api = {
    info: function () {
      var de = document.documentElement, b = document.body
      return {
        w: root.innerWidth, h: root.innerHeight, dpr: root.devicePixelRatio || 1,
        docW: Math.max(de.scrollWidth, b ? b.scrollWidth : 0, root.innerWidth),
        docH: Math.max(de.scrollHeight, b ? b.scrollHeight : 0, root.innerHeight),
        sx: root.scrollX, sy: root.scrollY,
      }
    },
    scrollTo: function (y) {
      root.scrollTo(root.scrollX, y)
      return wait(250).then(function () { return root.scrollY })
    },
    restoreScroll: function (x, y) {
      root.scrollTo(x, y)
    },
    metadata: function (options) {
      var o = options || {}
      var opts = { area: o.area, offset: o.offset }
      if (o.picked && state.picked && state.picked.isConnected) opts.root = state.picked
      return root.CrackupMeta.collect(root, document, opts)
    },
    // Hover to highlight, click to choose. Resolves with the element's box, or null.
    pickElement: function (timeout) {
      return new Promise(function (resolve) {
        var shade = layer('inset:0;cursor:crosshair;background:rgba(99,102,241,.06)')
        var box = layer('pointer-events:none;border:2px solid #6366f1;background:rgba(99,102,241,.12);display:none')
        var tip = layer('pointer-events:none;top:12px;left:50%;transform:translateX(-50%);background:#111;color:#fff;padding:6px 12px;border-radius:8px')
        tip.textContent = 'Click an element to capture. Esc cancels.'
        var target = null
        function under(e) {
          shade.style.pointerEvents = 'none'
          var t = document.elementFromPoint(e.clientX, e.clientY)
          shade.style.pointerEvents = 'auto'
          return t && t.getAttribute && t.getAttribute('data-crackup-ui') ? null : t
        }
        shade.addEventListener('mousemove', function (e) {
          target = under(e)
          if (!target) return
          var r = target.getBoundingClientRect()
          box.style.display = 'block'
          box.style.left = r.left + 'px'; box.style.top = r.top + 'px'
          box.style.width = r.width + 'px'; box.style.height = r.height + 'px'
        })
        shade.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation()
          var t = under(e) || target
          if (!t) return
          state.picked = t
          finish(rectOf(t.getBoundingClientRect()))
        }, true)
        var holder = layer('inset:0;pointer-events:none')
        holder.appendChild(shade); holder.appendChild(box); holder.appendChild(tip)
        shade.style.pointerEvents = 'auto'
        mount(holder, resolve)
        document.addEventListener('keydown', function esc(e) {
          if (e.key === 'Escape') { document.removeEventListener('keydown', esc, true); clearUI() }
        }, true)
        setTimeout(clearUI, timeout || 120000)
      })
    },
    pickRegion: function (timeout) {
      return new Promise(function (resolve) {
        var shade = layer('inset:0;cursor:crosshair;background:rgba(99,102,241,.05)')
        var sel = layer('pointer-events:none;border:2px dashed #6366f1;background:rgba(99,102,241,.12);display:none')
        var tip = layer('pointer-events:none;top:12px;left:50%;transform:translateX(-50%);background:#111;color:#fff;padding:6px 12px;border-radius:8px')
        tip.textContent = 'Drag a region to capture. Esc cancels.'
        var sx = 0, sy = 0, drawing = false, last = null
        shade.addEventListener('mousedown', function (e) {
          e.preventDefault()
          sx = e.clientX; sy = e.clientY; drawing = true
          sel.style.display = 'block'
        })
        shade.addEventListener('mousemove', function (e) {
          if (!drawing) return
          var x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY)
          last = { x: x, y: y, w: Math.abs(e.clientX - sx), h: Math.abs(e.clientY - sy) }
          sel.style.left = x + 'px'; sel.style.top = y + 'px'
          sel.style.width = last.w + 'px'; sel.style.height = last.h + 'px'
        })
        shade.addEventListener('mouseup', function () {
          if (!drawing) return
          drawing = false
          if (last && last.w >= 8 && last.h >= 8) finish(last)
          else { sel.style.display = 'none'; last = null }
        })
        var holder = layer('inset:0;pointer-events:none')
        holder.appendChild(shade); holder.appendChild(sel); holder.appendChild(tip)
        shade.style.pointerEvents = 'auto'
        mount(holder, resolve)
        document.addEventListener('keydown', function esc(e) {
          if (e.key === 'Escape') { document.removeEventListener('keydown', esc, true); clearUI() }
        }, true)
        setTimeout(clearUI, timeout || 120000)
      })
    },
    countdown: function (seconds) {
      return new Promise(function (resolve) {
        var n = Math.max(1, Math.min(10, Math.floor(seconds) || 3))
        var big = layer('top:50%;left:50%;transform:translate(-50%,-50%);font-size:96px;font-weight:700;color:#6366f1;text-shadow:0 0 20px rgba(99,102,241,.5);pointer-events:none')
        mount(big, resolve)
        big.textContent = String(n)
        var timer = setInterval(function () {
          n -= 1
          if (n <= 0) { clearInterval(timer); finish(true) }
          else big.textContent = String(n)
        }, 1000)
      })
    },
    // One step of a flow. Resolves 'capture', 'finish' or null (cancelled).
    step: function (index, total) {
      return new Promise(function (resolve) {
        var card = layer('top:16px;right:16px;background:#fff;color:#111;padding:12px 16px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center')
        var label = document.createElement('span')
        label.textContent = 'Step ' + index + ' of ' + total
        function button(text, value, primary) {
          var b = document.createElement('button')
          b.type = 'button'
          b.textContent = text
          b.setAttribute('data-crackup-action', value)
          b.style.cssText = 'padding:6px 12px;border-radius:8px;border:1px solid #6366f1;cursor:pointer;font:inherit;' + (primary ? 'background:#6366f1;color:#fff' : 'background:#fff;color:#6366f1')
          b.addEventListener('click', function () { finish(value) })
          return b
        }
        card.appendChild(label)
        card.appendChild(button('Capture step', 'capture', true))
        if (index > 1) card.appendChild(button('Finish', 'finish', false))
        mount(card, resolve)
      })
    },
    cancel: clearUI,
  }
  root.CrackupPage = api
})(globalThis)
