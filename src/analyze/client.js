// M12: gather a project's screenshots, then run the analyzers in a Web Worker (main thread when no worker can start).
import { analyze } from './index.js'
import { rasterize, edge } from './raster.js'
import { screenRole } from '../intent.ts'

let worker = null,
  broken = false,
  seq = 0
const pending = new Map()
function fallBack() {
  broken = true
  const jobs = [...pending.values()]
  pending.clear()
  try {
    worker?.terminate()
  } catch {
    // Already gone.
  }
  worker = null
  for (const job of jobs) job.resolve(analyze(job.input))
}
function start() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id)
    if (!job) return
    pending.delete(data.id)
    if (data.error) job.reject(new Error(data.error))
    else job.resolve(data.result)
  }
  worker.onerror = (event) => {
    event.preventDefault?.()
    fallBack()
  }
}
/** Run analyze() in the worker; resolves to its result, with `via` saying where it ran. */
export function run(input) {
  if (broken || typeof Worker === 'undefined') return Promise.resolve(analyze(input))
  try {
    if (!worker) start()
    const id = ++seq
    const job = new Promise((resolve, reject) => pending.set(id, { resolve, reject, input }))
    // Copied, not transferred: shrunk images are small, and a failed worker's job reruns here with the same pixels.
    worker.postMessage({ id, input })
    return job
  } catch {
    fallBack()
    return Promise.resolve(analyze(input))
  }
}
// The layers a worker needs: geometry and the few paint fields, never image data URLs.
const slim = (o) => ({
  id: o.id, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, rotation: o.rotation, name: o.name, hidden: o.hidden,
  fill: o.fill, radius: o.radius, fontSize: o.fontSize, bold: o.bold, text: typeof o.text === 'string' ? o.text.slice(0, 80) : undefined,
})
const area = (o) => o.w * o.h
/** Screenshots of every screen and reference, as the analyzers read them. `pick(frame)` is the editor's screenImage. */
export async function gather(project, pick) {
  const { items, intent } = project
  const roles = screenRole(project, intent)
  const byId = new Map(items.map((o) => [String(o.id), o]))
  const jobs = []
  for (const f of items) if (f.type === 'frame' && roles.screen(String(f.id))) jobs.push({ id: String(f.id), subject: 'screen', item: pick(f) })
  for (const r of intent.references) {
    if (r.orphaned) continue
    const o = byId.get(r.item)
    jobs.push({ id: r.id, subject: 'reference', code: r.code, item: o?.type === 'image' ? o : o?.type === 'frame' ? pick(o) : null })
  }
  const pictures = []
  for (const j of jobs.filter((j) => j.item?.src).sort((a, b) => area(b.item) - area(a.item) || (a.id < b.id ? -1 : 1))) {
    try {
      pictures.push({ id: j.id, subject: j.subject, code: j.code, image: await rasterize(j.item.src, edge) })
    } catch {
      // An undecodable image is skipped; the rest still analyze.
    }
  }
  return { items: items.map(slim), intent, images: pictures }
}
export async function analyzeProject(project, pick) {
  return run(await gather(project, pick))
}
