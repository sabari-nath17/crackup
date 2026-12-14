// DOM metadata for a capture (M10). Pure functions of a window and document, so
// the same code runs in the page and in the mock-DOM unit tests. It is a classic
// script: in the page it defines globalThis.CrackupMeta, nothing else.
//
// Privacy rules, enforced here and again by the app's bridge validator:
//  - never read `.value`, never read the text of a form control, a select option,
//    a textarea or a contenteditable region;
//  - sensitive fields (password, email, phone, card, token, one-time codes and
//    anything with a matching name or autocomplete) also lose their label,
//    placeholder, ARIA text and data attributes, and are marked `sensitive`;
//  - URLs lose their query, hash and credentials. Browsing history is never read.
;(function (root) {
  'use strict'

  var MAX_ELEMENTS = 40
  var MAX_TEXT = 80
  // Attribute names copied verbatim: test ids and a few state hooks, nothing else.
  var DATA_ATTRS = ['data-testid', 'data-test', 'data-cy', 'data-qa', 'data-state', 'data-variant', 'data-theme']
  var ARIA_ATTRS = [
    'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-expanded', 'aria-selected',
    'aria-checked', 'aria-pressed', 'aria-current', 'aria-disabled', 'aria-hidden', 'aria-haspopup', 'aria-controls',
  ]
  var SENSITIVE_TYPES = ['password', 'email', 'tel', 'number', 'url', 'search', 'date', 'datetime-local', 'month', 'week', 'time', 'hidden']
  var SENSITIVE_NAME = /pass|pwd|secret|token|otp|2fa|mfa|pin\b|cvv|cvc|card|iban|ssn|social|account|routing|email|e-mail|phone|mobile|tel\b|birth|dob|address|zip|postal|api[-_ ]?key|auth/i
  var FORM_TAGS = ['input', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'output']
  var SKIP_TEXT = ['script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe']

  // The app's data guard refuses url( and javascript: anywhere, so they are cut here.
  function cleanText(value, max) {
    if (value == null) return ''
    var s = String(value)
    s = s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    s = s.replace(/url\s*\(/gi, 'url[').replace(/javascript\s*:/gi, 'javascript-')
    s = s.replace(/\s+/g, ' ').trim()
    return s.length > max ? s.slice(0, max) : s
  }

  function tagOf(el) {
    return String((el && el.tagName) || '').toLowerCase()
  }

  function attr(el, name) {
    return el && typeof el.getAttribute === 'function' ? el.getAttribute(name) : null
  }

  function isEditable(el) {
    var ce = attr(el, 'contenteditable')
    return ce != null && ce !== 'false'
  }

  function isFormControl(el) {
    return FORM_TAGS.indexOf(tagOf(el)) >= 0 || isEditable(el)
  }

  // A field whose label, placeholder and attributes could describe a person.
  function isSensitive(el) {
    var tag = tagOf(el)
    if (tag === 'textarea' || tag === 'select' || isEditable(el)) return true
    if (tag !== 'input') return false
    var type = String(attr(el, 'type') || 'text').toLowerCase()
    if (['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'range', 'color', 'file'].indexOf(type) >= 0) return false
    if (SENSITIVE_TYPES.indexOf(type) >= 0) return true
    var ac = String(attr(el, 'autocomplete') || '').toLowerCase()
    if (ac && ac !== 'off' && ac !== 'on') return true
    var hints = [attr(el, 'name'), el.id, attr(el, 'aria-label'), attr(el, 'placeholder')].join(' ')
    return SENSITIVE_NAME.test(hints)
  }

  // Text the user can see, never from a form control or an editable region.
  function safeText(el, budget) {
    budget = budget || MAX_TEXT
    var out = ''
    function walk(node, depth) {
      if (out.length >= budget || depth > 5) return
      var kids = node.childNodes || []
      for (var i = 0; i < kids.length && out.length < budget; i++) {
        var k = kids[i]
        if (k.nodeType === 3) out += ' ' + (k.nodeValue || k.textContent || '')
        else if (k.nodeType === 1 && SKIP_TEXT.indexOf(tagOf(k)) < 0 && !isFormControl(k)) walk(k, depth + 1)
      }
    }
    if (isFormControl(el)) return ''
    walk(el, 0)
    return cleanText(out, budget)
  }

  function cssEscape(win, s) {
    if (win && win.CSS && typeof win.CSS.escape === 'function') return win.CSS.escape(s)
    return String(s).replace(/[^a-zA-Z0-9_\u00a0-\uffff-]/g, function (c) {
      return '\\' + c
    })
  }

  function quote(s) {
    return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
  }

  function count(doc, selector) {
    try {
      return doc.querySelectorAll(selector).length
    } catch (e) {
      return 0
    }
  }

  // data-testid, then a unique id, then a unique class on the tag, then a path
  // anchored at the nearest unique id. Always a valid selector for the element.
  function buildSelector(el, doc, win) {
    var tag = tagOf(el)
    var tid = attr(el, 'data-testid')
    if (tid) {
      var s1 = '[data-testid=' + quote(tid) + ']'
      if (count(doc, s1) <= 1) return s1
    }
    if (el.id) {
      var s2 = '#' + cssEscape(win, el.id)
      if (count(doc, s2) === 1) return s2
    }
    var classes = el.classList ? Array.prototype.slice.call(el.classList) : []
    for (var i = 0; i < classes.length; i++) {
      if (/^(active|hover|focus|selected|open|is-|has-)/.test(classes[i])) continue
      var s3 = tag + '.' + cssEscape(win, classes[i])
      if (count(doc, s3) === 1) return s3
    }
    var path = []
    var cur = el
    while (cur && cur.nodeType === 1 && tagOf(cur) !== 'html') {
      var part = tagOf(cur)
      if (cur.id && count(doc, '#' + cssEscape(win, cur.id)) === 1) {
        path.unshift('#' + cssEscape(win, cur.id))
        break
      }
      var parent = cur.parentElement
      if (parent && parent.children) {
        var same = Array.prototype.filter.call(parent.children, function (c) {
          return c.tagName === cur.tagName
        })
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')'
      }
      path.unshift(part)
      cur = parent
      if (tagOf(cur) === 'body') {
        path.unshift('body')
        break
      }
    }
    return path.join(' > ')
  }

  var IMPLICIT = {
    a: 'link', button: 'button', input: 'textbox', select: 'combobox', textarea: 'textbox', img: 'img',
    nav: 'navigation', main: 'main', header: 'banner', footer: 'contentinfo', h1: 'heading', h2: 'heading',
    h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', ul: 'list', ol: 'list', li: 'listitem', form: 'form',
  }
  function roleOf(el) {
    var explicit = attr(el, 'role')
    if (explicit) return cleanText(explicit, 30)
    var tag = tagOf(el)
    if (tag === 'input') {
      var t = String(attr(el, 'type') || 'text').toLowerCase()
      if (t === 'checkbox') return 'checkbox'
      if (t === 'radio') return 'radio'
      if (t === 'button' || t === 'submit' || t === 'reset') return 'button'
    }
    return IMPLICIT[tag] || ''
  }

  function round(n, places) {
    var p = Math.pow(10, places == null ? 4 : places)
    return Math.round(n * p) / p
  }
  function clamp01(n) {
    return n < 0 ? 0 : n > 1 ? 1 : n
  }

  // [x, y, w, h] as fractions of the captured area, clamped into 0..1.
  function normalizedBox(rect, area, offset) {
    var ox = (offset && offset.x) || 0
    var oy = (offset && offset.y) || 0
    var x = (rect.left + ox - area.x) / area.w
    var y = (rect.top + oy - area.y) / area.h
    var x2 = (rect.left + ox + rect.width - area.x) / area.w
    var y2 = (rect.top + oy + rect.height - area.y) / area.h
    var cx = clamp01(x)
    var cy = clamp01(y)
    return [round(cx), round(cy), round(clamp01(x2) - cx), round(clamp01(y2) - cy)]
  }

  function describe(el, win, doc, area, offset) {
    var rect = el.getBoundingClientRect()
    var cs = win.getComputedStyle(el)
    var sensitive = isSensitive(el)
    var rec = {
      sel: cleanText(buildSelector(el, doc, win), 240),
      tag: tagOf(el),
      role: roleOf(el),
      box: normalizedBox(rect, area, offset),
      px: [round(rect.left + ((offset && offset.x) || 0), 1), round(rect.top + ((offset && offset.y) || 0), 1), round(rect.width, 1), round(rect.height, 1)],
      styles: {
        color: cleanText(cs.color, 40),
        background: cleanText(cs.backgroundColor, 40),
        font: cleanText(cs.fontFamily, 60),
        size: cleanText(cs.fontSize, 20),
        weight: cleanText(cs.fontWeight, 20),
        line: cleanText(cs.lineHeight, 20),
        padding: cleanText(cs.padding || [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '), 60),
        margin: cleanText(cs.margin || [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft].join(' '), 60),
        radius: cleanText(cs.borderRadius, 60),
        display: cleanText(cs.display, 30),
        position: cleanText(cs.position, 30),
      },
    }
    var parent = el.parentElement
    if (parent) {
      var ps = win.getComputedStyle(parent)
      rec.parent = { tag: tagOf(parent), display: cleanText(ps.display, 30), direction: cleanText(ps.flexDirection, 30), columns: cleanText(ps.gridTemplateColumns, 60) }
    }
    if (sensitive) {
      rec.sensitive = true
      return rec
    }
    var text = safeText(el)
    if (text) rec.text = text
    var label = attr(el, 'aria-label')
    if (label) rec.label = cleanText(label, 80)
    var aria = []
    var i
    for (i = 0; i < ARIA_ATTRS.length; i++) {
      var v = attr(el, ARIA_ATTRS[i])
      if (v != null && aria.length < 8) aria.push([ARIA_ATTRS[i], cleanText(v, 80)])
    }
    for (i = 0; i < DATA_ATTRS.length; i++) {
      var d = attr(el, DATA_ATTRS[i])
      if (d != null && aria.length < 12) aria.push([DATA_ATTRS[i], cleanText(d, 80)])
    }
    if (aria.length) rec.attrs = aria
    var tid = attr(el, 'data-testid')
    if (tid) rec.testid = cleanText(tid, 80)
    if (tagOf(el) === 'input' || tagOf(el) === 'button') {
      var type = attr(el, 'type')
      if (type) rec.type = cleanText(type, 20)
    }
    return rec
  }

  function visible(el, win) {
    var r = el.getBoundingClientRect()
    if (!(r.width > 0 && r.height > 0)) return false
    var cs = win.getComputedStyle(el)
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'
  }

  var CANDIDATES = 'a,button,input,select,textarea,[role=button],[role=link],[data-testid],h1,h2,h3,nav,main,header,footer,img,form'

  // `area` is the captured area {x,y,w,h} in the same space as the element boxes
  // plus `offset`. `root` limits the search to one element and its descendants.
  function collect(win, doc, options) {
    options = options || {}
    var area = options.area || { x: 0, y: 0, w: win.innerWidth, h: win.innerHeight }
    if (!(area.w > 0 && area.h > 0)) area = { x: 0, y: 0, w: Math.max(win.innerWidth, 1), h: Math.max(win.innerHeight, 1) }
    var offset = options.offset || { x: 0, y: 0 }
    var scope = options.root || doc
    var list = []
    var nodes = Array.prototype.slice.call(scope.querySelectorAll(CANDIDATES))
    if (options.root) nodes.unshift(options.root)
    // Elements with test ids first: they are the ones designers and agents name.
    nodes.sort(function (a, b) {
      return (attr(b, 'data-testid') ? 1 : 0) - (attr(a, 'data-testid') ? 1 : 0)
    })
    for (var i = 0; i < nodes.length && list.length < MAX_ELEMENTS; i++) {
      var el = nodes[i]
      if (!visible(el, win)) continue
      var r = el.getBoundingClientRect()
      var x1 = r.left + offset.x, y1 = r.top + offset.y
      if (x1 + r.width <= area.x || y1 + r.height <= area.y || x1 >= area.x + area.w || y1 >= area.y + area.h) continue
      list.push(describe(el, win, doc, area, offset))
    }
    var loc = win.location
    var origin = cleanText(loc.origin && loc.origin !== 'null' ? loc.origin : loc.protocol + '//' + loc.host, 200)
    var route = cleanText(loc.pathname || '/', 200)
    var bg = ''
    try {
      bg = win.getComputedStyle(doc.body).backgroundColor
    } catch (e) {}
    return {
      url: origin + route,
      route: route,
      title: cleanText(doc.title, 120),
      viewport: { width: Math.round(win.innerWidth), height: Math.round(win.innerHeight) },
      dpr: round(win.devicePixelRatio || 1, 2),
      theme: theme(bg),
      timestamp: options.now || Date.now(),
      elements: list,
    }
  }

  function theme(color) {
    var rgb = String(color || '').match(/\d+(\.\d+)?/g)
    if (!rgb || rgb.length < 3) return 'light'
    var alpha = rgb.length > 3 ? Number(rgb[3]) : 1
    if (alpha === 0) return 'light'
    var b = (Number(rgb[0]) * 299 + Number(rgb[1]) * 587 + Number(rgb[2]) * 114) / 1000
    return b < 128 ? 'dark' : 'light'
  }

  root.CrackupMeta = {
    MAX_ELEMENTS: MAX_ELEMENTS,
    cleanText: cleanText,
    isSensitive: isSensitive,
    safeText: safeText,
    buildSelector: buildSelector,
    normalizedBox: normalizedBox,
    describe: describe,
    collect: collect,
    theme: theme,
  }
})(typeof globalThis !== 'undefined' ? globalThis : this)
