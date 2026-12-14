// Compile in a Web Worker when the project is large, synchronously otherwise.
// Both paths run the same compile() from compiler.ts, so results are identical.
import { compile } from './compiler.ts'

/** Layers, annotations, links and rules together, past which compiling moves off the main thread. */
export const workerThreshold = 3000
export function compileSize(project) {
  const i = project?.intent
  const n = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0)
  return n(project?.items) + n(i?.annotations) + n(i?.links) + n(i?.rules)
}
let worker = null,
  seq = 0
const pending = new Map()
function startWorker() {
  worker = new Worker(new URL('./compileWorker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id)
    if (!job) return
    pending.delete(data.id)
    if (data.error) job.reject(new Error(data.error))
    else job.resolve(data.result)
  }
  worker.onerror = (event) => {
    event.preventDefault?.()
    // A worker that cannot start or crashed: finish every job on the main thread.
    const jobs = [...pending.values()]
    pending.clear()
    worker?.terminate()
    worker = null
    for (const job of jobs) {
      try {
        job.resolve(compile(job.project, job.options))
      } catch (error) {
        job.reject(error)
      }
    }
  }
}
/** Compile, off the main thread for large projects. Resolves to compile()'s result. */
export function compileAsync(project, options, { threshold = workerThreshold } = {}) {
  if (typeof Worker === 'undefined' || compileSize(project) < threshold)
    return new Promise((resolve, reject) => {
      try {
        resolve(compile(project, options))
      } catch (error) {
        reject(error)
      }
    })
  if (!worker) startWorker()
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, project, options })
    worker.postMessage({ id, project, options })
  })
}
