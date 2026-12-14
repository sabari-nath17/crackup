// M11: stored voice notes are bounded, safe to play and survive the intent guard.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addAnnotation, applyIntent, canonicalIntent, removeAnnotation } from '../src/intent.ts'
import { validVoice, voiceSrc, setVoice, pruneVoice, voiceLimits, dataUrlSize, validateAudioDataUrl } from '../src/voice.js'

const project = { items: [{ id: 'f', type: 'frame', x: 0, y: 0, w: 100, h: 200 }] }
const base = applyIntent(project, canonicalIntent(project)).intent
const [a, one] = addAnnotation(base, { screen: 'f', region: [0.1, 0.1, 0.2, 0.2], text: 'x' })
const good = { mime: 'audio/webm', data: 'data:audio/webm;base64,AAAA', ms: 1200 }

test('only a bounded base64 audio data URL is a valid, playable note', () => {
  assert.equal(validVoice(good), true)
  assert.equal(voiceSrc(good), good.data)
  const hostile = [
    null,
    {},
    { ...good, data: 'data:text/html;base64,AAAA' },
    { ...good, data: 'data:audio/webm;base64,AA"onerror=alert(1)' },
    { ...good, data: 'javascript:alert(1)' },
    { ...good, data: 'https://example.org/a.webm' },
    { ...good, data: 'data:audio/svg+xml;base64,AAAA' },
    { ...good, ms: -1 },
    { ...good, ms: 61000 },
    { ...good, ms: NaN },
    { ...good, data: 'data:audio/webm;base64,' + 'A'.repeat(voiceLimits.bytes * 2) },
  ]
  for (const v of hostile) {
    assert.equal(validVoice(v), false, JSON.stringify(v)?.slice(0, 80))
    assert.equal(voiceSrc(v), '')
  }
  assert.equal(validateAudioDataUrl('data:video/mp4;base64,AAAA').valid, false)
  assert.equal(dataUrlSize('data:audio/webm;base64,AAAA'), 3)
})

test('a note attaches to an existing annotation and survives the guard', () => {
  const r = setVoice(one, a.id, good)
  assert.ok(r.intent)
  const checked = applyIntent(project, r.intent)
  assert.equal(checked.ok, true)
  assert.deepEqual(checked.intent.voice[a.id], { mime: 'audio/webm', data: good.data, ms: 1200 })
  // Re-recording replaces it.
  const again = setVoice(r.intent, a.id, { ...good, ms: 5 })
  assert.equal(again.intent.voice[a.id].ms, 5)
  assert.ok(setVoice(one, 'nope', good).error)
  assert.ok(setVoice(one, a.id, { ...good, ms: 99999 }).error)
})

test('per-sketch caps hold and a removed annotation takes its note with it', () => {
  let intent = one
  const big = { ...good, data: 'data:audio/webm;base64,' + 'A'.repeat(Math.floor(voiceLimits.bytes * 1.3)) }
  assert.equal(validVoice(big), true)
  let refused = ''
  for (let i = 0; i < 12 && !refused; i++) {
    const [b, next] = addAnnotation(intent, { screen: 'f', region: [0.1, 0.1, 0.1, 0.1] })
    const r = setVoice(next, b.id, big)
    if (r.error) refused = r.error
    else intent = r.intent
  }
  assert.match(refused, /size limit|up to/)
  const withNote = setVoice(one, a.id, good).intent
  const gone = removeAnnotation(withNote, a.id)
  assert.equal(Object.keys(gone.voice).length, 1, 'removeAnnotation alone leaves the note')
  assert.equal(pruneVoice(gone, a.id).voice[a.id], undefined)
  assert.equal(pruneVoice(base, 'x'), base)
})
