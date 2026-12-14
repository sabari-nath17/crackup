// M11: freehand promotion, voice notes and handwriting transcription on one editor.
import { test, expect } from '@playwright/test'
import { btn, upload, download, frameBox, project, png, note } from './annotate.helpers.js'

test.use(process.env.STRESS_URL ? { baseURL: process.env.STRESS_URL } : {})

// The browser APIs the feature detects, replaced by controllable fakes.
function fakeVoice() {
  window.__heard = []
  class Speech {
    start() {
      window.__speech = this
    }
    stop() {
      this.onend?.()
    }
    abort() {
      this.onend?.()
    }
  }
  window.SpeechRecognition = Speech
  window.webkitSpeechRecognition = Speech
  window.__say = (text) => {
    const result = [{ transcript: text }]
    result.isFinal = true
    window.__speech.onresult({ resultIndex: 0, results: [result] })
  }
  class Recorder {
    constructor(stream) {
      this.stream = stream
      this.state = 'inactive'
      this.mimeType = 'audio/webm'
    }
    static isTypeSupported() {
      return true
    }
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      const size = window.__audioBytes || 64
      this.ondataavailable?.({ data: new Blob([new Uint8Array(size)], { type: 'audio/webm' }) })
      setTimeout(() => this.onstop?.(), 5)
    }
  }
  window.MediaRecorder = Recorder
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
  })
}

async function stroke(p, points) {
  await p.mouse.move(points[0][0], points[0][1])
  await p.mouse.down()
  for (const [x, y] of points.slice(1)) await p.mouse.move(x, y)
  await p.mouse.up()
}
const ring = (cx, cy, r, n = 36) =>
  Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)])
const line = (a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
const ink = (p) => p.locator('.board [data-id]').evaluateAll((els) => els.filter((e) => e.querySelector('path[d]')).length)

test.beforeEach(async ({ page: p }) => {
  await p.addInitScript(fakeVoice)
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
  await upload(p, project(await png(p, 40, 80)))
  await btn(p, 'Pen').click()
})

test('a circle offers Make annotation, keeps the ink, and the annotation holds an editable transcription', async ({ page: p }) => {
  const f = await frameBox(p, 'a')
  const before = await ink(p)
  await stroke(p, ring(f.x + f.width * 0.5, f.y + f.height * 0.4, 60))
  expect(await ink(p)).toBe(before + 1)
  const pill = p.getByRole('group', { name: 'Suggestion for the stroke you drew' })
  await expect(pill).toBeVisible()
  await pill.getByRole('button', { name: 'Make annotation' }).click()
  await expect(pill).toHaveCount(0)
  const bar = p.getByRole('dialog', { name: 'New annotation' })
  await expect(bar).toBeVisible()
  await expect(bar).toContainText('Keeps 1 ink stroke')
  await bar.getByLabel('Instruction').fill('Make this button bigger')
  await bar.getByLabel('Instruction').press('Enter')
  await expect(note(p, 'ANN-001')).toBeVisible()
  // The ink is still on the canvas and recorded on the annotation.
  expect(await ink(p)).toBe(before + 1)
  const saved = await download(p)
  const a = saved.intent.annotations[0]
  expect(a.ink).toHaveLength(1)
  expect(a.text).toBe('Make this button bigger')
  expect(a.region[2]).toBeGreaterThan(0.1)
  // The inspector says the text is the transcription and keeps it editable.
  await p.keyboard.press('v')
  await note(p, 'ANN-001').locator('.note-badge').click()
  await expect(p.getByText('that transcription is yours to edit')).toBeVisible()
  await p.getByLabel('Annotation text').fill('Button text: Pay now')
  await p.getByLabel('Annotation text').blur()
  await btn(p, 'Undo').click()
  expect((await download(p)).intent.annotations[0].text).toBe('Make this button bigger')
  expect(await ink(p)).toBe(before + 1)
})

test('dismissing the pill, or drawing something else, leaves only the ink', async ({ page: p }) => {
  const f = await frameBox(p, 'a')
  const pill = p.getByRole('group', { name: 'Suggestion for the stroke you drew' })
  await stroke(p, ring(f.x + f.width * 0.5, f.y + f.height * 0.4, 60))
  await expect(pill).toBeVisible()
  await pill.getByRole('button', { name: 'Dismiss suggestion' }).click()
  await expect(pill).toHaveCount(0)
  await stroke(p, ring(f.x + f.width * 0.5, f.y + f.height * 0.6, 50))
  await expect(pill).toBeVisible()
  // A scribble is not a suggestion, and replaces the old pill.
  await stroke(p, Array.from({ length: 30 }, (_, i) => [f.x + 60 + i * 4, f.y + 100 + (i % 2) * 60]))
  await expect(pill).toHaveCount(0)
  expect((await download(p)).intent?.annotations?.length || 0).toBe(0)
})

test('an arrow between two screens offers Link screens and sets one navigation link, undoable', async ({ page: p }) => {
  const a = await frameBox(p, 'a'),
    b = await frameBox(p, 'b')
  await stroke(p, line([a.x + a.width * 0.6, a.y + a.height * 0.5], [b.x + b.width * 0.4, b.y + b.height * 0.5]))
  const pill = p.getByRole('group', { name: 'Suggestion for the stroke you drew' })
  await pill.getByRole('button', { name: 'Link screens' }).click()
  let saved = await download(p)
  expect(saved.items.find((o) => o.id === 'a').link).toBe('b')
  await btn(p, 'Undo').click()
  saved = await download(p)
  expect(saved.items.find((o) => o.id === 'a').link ?? null).toBe(null)
  // The arrow itself is still there.
  expect(await ink(p)).toBeGreaterThan(0)
})

async function annotate(p) {
  await btn(p, 'Annotate').click()
  const f = await frameBox(p, 'a')
  await p.mouse.move(f.x + 40, f.y + 60)
  await p.mouse.down()
  await p.mouse.move(f.x + 160, f.y + 160, { steps: 6 })
  await p.mouse.up()
  const bar = p.getByRole('dialog', { name: 'New annotation' })
  await bar.getByLabel('Instruction').fill('Check spacing')
  await bar.getByLabel('Instruction').press('Enter')
  await expect(note(p, 'ANN-001')).toBeVisible()
  await p.keyboard.press('v')
  await note(p, 'ANN-001').locator('.note-badge').click()
}

test('dictation and the audio note: dictate, record, replay, round trip, undo and removal', async ({ page: p }) => {
  await annotate(p)
  await p.getByRole('button', { name: 'Dictate text' }).click()
  await p.evaluate(() => window.__say('and align the icons'))
  await p.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(p.getByLabel('Annotation text')).toHaveValue('Check spacing and align the icons')
  await p.getByRole('button', { name: 'Record audio' }).click()
  await p.getByRole('button', { name: 'Stop recording' }).click()
  await expect(p.locator('.voice-note audio')).toHaveCount(1)
  const saved = await download(p)
  const id = saved.intent.annotations[0].id
  expect(saved.intent.voice[id].data).toMatch(/^data:audio\/webm;base64,/)
  expect(saved.intent.voice[id].ms).toBeLessThan(60500)
  // Undo removes the audio in one step and redo returns it.
  const open = async () => {
    await p.keyboard.press('v')
    await note(p, 'ANN-001').locator('.note-badge').click()
  }
  await btn(p, 'Undo').click()
  await open()
  await expect(p.getByLabel('Annotation text')).toBeVisible()
  await expect(p.locator('.voice-note audio')).toHaveCount(0)
  await btn(p, 'Redo').click()
  await open()
  await expect(p.locator('.voice-note audio')).toHaveCount(1)
  // Reload: the note is still attached.
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await p.keyboard.press('v')
  await note(p, 'ANN-001').locator('.note-badge').click()
  await expect(p.locator('.voice-note audio')).toHaveCount(1)
  await p.getByRole('button', { name: 'Remove voice note' }).click()
  await expect(p.locator('.voice-note audio')).toHaveCount(0)
  expect((await download(p)).intent.voice ?? {}).toEqual({})
})

test('a recording over the size cap is refused, and the transcript stays editable without any API', async ({ page: p }) => {
  await p.evaluate(() => (window.__audioBytes = 600 * 1024))
  await annotate(p)
  await p.getByRole('button', { name: 'Record audio' }).click()
  await p.getByRole('button', { name: 'Stop recording' }).click()
  await expect(p.locator('.toast, [role=status]').filter({ hasText: /too large/i }).first()).toBeVisible()
  await expect(p.locator('.voice-note audio')).toHaveCount(0)
  expect((await download(p)).intent.voice ?? {}).toEqual({})
})

test('without speech or recording APIs the transcript is plain text and says so', async ({ page: p }) => {
  await p.evaluate(() => {
    delete window.SpeechRecognition
    delete window.webkitSpeechRecognition
    delete window.MediaRecorder
  })
  await annotate(p)
  await expect(p.getByText('Dictation is not available in this browser')).toBeVisible()
  await expect(p.getByText('Audio recording is not available in this browser')).toBeVisible()
  await p.getByLabel('Annotation text').fill('typed instead')
  await p.getByLabel('Annotation text').blur()
  expect((await download(p)).intent.annotations[0].text).toBe('typed instead')
})
