// Eraser benchmark: N freehand strokes, a 120 Hz eraser drag, frame gaps and a CPU profile.
import { chromium } from '@playwright/test'
const url = process.env.URL || 'http://localhost:5192'
const N = +(process.env.N || 400), partial = process.env.PARTIAL === '1', objects = process.env.OBJECTS === '1'
// A freehand-looking filled outline, like real pen ink: ~180 points per stroke.
function stroke(i) {
  const pts = [], rnd = (k) => Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1
  const L = 90
  for (let k = 0; k < L; k++) pts.push([k * 4, 20 + 14 * Math.sin(k / 7 + i) + 4 * rnd(k)])
  const top = pts.map(([x, y]) => [x, y - 2.5]), bot = pts.map(([x, y]) => [x, y + 2.5]).reverse()
  const all = [...top, ...bot]
  const minX = 0, maxX = 360, minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]))
  const d = 'M' + all.map(([x, y]) => x.toFixed(2) + ' ' + (y - minY).toFixed(2)).join('L') + 'Z'
  const col = i % 20, row = Math.floor(i / 20)
  return { id: 'ink' + i, type: 'ink', x: 40 + (col % 4) * 60 + (row % 3) * 9, y: 40 + row * 30 + col * 1.3, w: maxX - minX, h: maxY - minY, vw: maxX - minX, vh: maxY - minY, d, fill: '#1d4ed8' }
}
const items = [{ id: 'screen', type: 'frame', kind: 'plain', x: 0, y: 0, w: 1000, h: 700, fill: '#ffffff' }, ...Array.from({ length: N }, (_, i) => stroke(i))]
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(url)
await p.getByRole('button', { name: 'Projects', exact: true }).click()
await p.locator('input[type=file]').setInputFiles({ name: 'E.crackup', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'E', id: 'e', updated: 1, items })) })
await p.locator('.board [data-id="ink0"]').first().waitFor()
const click = (name) => p.getByRole('button', { name, exact: true }).click()
await click('Eraser'); await click('Eraser')
if (partial) await p.getByRole('switch', { name: 'Partial eraser' }).click()
if (objects) await p.getByRole('switch', { name: /objects/i }).click().catch(() => {})
if (await p.getByRole('button', { name: 'Close panel' }).isVisible()) await click('Close panel')
const cdp = await p.context().newCDPSession(p)
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
await cdp.send('Profiler.start')
await cdp.send('Performance.enable')
const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
const before = await metric()
const r = await p.evaluate(async () => {
  const board = document.querySelector('.board'), box = board.getBoundingClientRect()
  const gaps = []; let last = performance.now(), on = true
  const tick = (t) => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  const ev = (type, x, y, b) => board.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0, buttons: b, bubbles: true, clientX: x, clientY: y }))
  const t0 = performance.now()
  ev('pointerdown', box.left + 60, box.top + 60, 1)
  // A zigzag scrub at 120 Hz for ~2 s, like rubbing out a sketch.
  for (let k = 0; k < 240; k++) {
    const x = box.left + 60 + (k % 40) * 14, y = box.top + 60 + k * 2.2 + (Math.floor(k / 40) % 2) * 20
    ev('pointermove', x, y, 1)
    await new Promise((res) => setTimeout(res, 8))
  }
  ev('pointerup', box.left + 600, box.top + 600, 0)
  const t1 = performance.now()
  await new Promise((res) => setTimeout(res, 500))
  on = false
  gaps.sort((a, b) => a - b)
  return { dragMs: Math.round(t1 - t0), frames: gaps.length, p50: +gaps[gaps.length >> 1].toFixed(1), p95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), max: +gaps.at(-1).toFixed(1), left: document.querySelectorAll('.board [data-id^="ink"]').length }
})
const after = await metric()
const ms = (k) => Math.round((after[k] - before[k]) * 1000)
r.task = ms('TaskDuration'); r.script = ms('ScriptDuration'); r.style = ms('RecalcStyleDuration'); r.layout = ms('LayoutDuration')
r.other = r.task - r.script - r.style - r.layout
const { profile } = await cdp.send('Profiler.stop')
const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]))
const dt = profile.timeDeltas; const counts = new Map()
profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)))
for (const [id, us] of counts) { const n = byId.get(id); const k = (n.callFrame.functionName || '(anon)') + ' ' + n.callFrame.url.split('/').pop().split('?')[0] + ':' + n.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + us) }
console.log(JSON.stringify({ N, partial, ...r }))
console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, us]) => (us / 1000).toFixed(0).padStart(6) + 'ms ' + k).join('\n'))
await browser.close()
