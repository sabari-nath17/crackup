// Relay between the extension and an open Crackup tab (M10). It is the only
// content script, and it runs only on localhost, 127.0.0.1 and the hosted app.
//
// Pairing: the app announces itself with a per-session nonce, posted to its own
// window with its own origin as the target. The relay accepts that only from the
// same window and origin, keeps the nonce in memory and echoes it with every
// delivery. The app rejects any capture without that nonce, from any other
// window, or from any other origin.
;(function () {
  'use strict'
  var nonce = null
  var pending = Object.create(null)

  function announce() {
    if (!nonce) return
    try {
      chrome.runtime.sendMessage({ action: 'relayReady', origin: location.origin, title: String(document.title || '').slice(0, 80) })
    } catch (e) {}
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window || event.origin !== location.origin) return
    var d = event.data
    if (!d || typeof d !== 'object' || d.app !== 'crackup') return
    if (d.type === 'bridge-ready' && typeof d.nonce === 'string' && /^[0-9a-f]{32}$/.test(d.nonce)) {
      nonce = d.nonce
      announce()
    } else if (d.type === 'bridge-result' && typeof d.id === 'string' && pending[d.id]) {
      var done = pending[d.id]
      delete pending[d.id]
      done({ ok: d.ok === true, message: String(d.message || '').slice(0, 300) })
    }
  })

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (sender.id !== chrome.runtime.id || !message || message.action !== 'deliver') return
    if (!nonce) {
      sendResponse({ ok: false, message: 'Crackup is not ready on this tab. Reload it and try again.' })
      return
    }
    var id = String(message.id)
    pending[id] = sendResponse
    window.postMessage({ app: 'crackup', type: 'capture', source: 'crackup-extension', id: id, nonce: nonce, payload: message.payload }, location.origin)
    setTimeout(function () {
      if (pending[id]) {
        delete pending[id]
        sendResponse({ ok: false, message: 'Crackup did not answer in time.' })
      }
    }, 20000)
    return true
  })

  // Ask a Crackup that loaded before us to announce itself again.
  window.postMessage({ app: 'crackup', type: 'bridge-hello' }, location.origin)
})()
