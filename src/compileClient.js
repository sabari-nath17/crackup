// Compile in a Web Worker when the project is large, synchronously otherwise.
// Both paths run the same compile() from compiler.ts, so results are identical.
// The API is always promise-based: any failure to start or use the worker,
// synchronous (a SecurityError from the constructor) or asynchronous, falls
// back to compiling on the main thread.
import { compile } from './compiler.ts'

/** Layers, annotations, links and rules together, past which compiling moves off the main thread. */
export const workerThreshold = 3000
export function compileSize(project) {
  const i = project?.intent
  const n = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0)
  return n(project?.items) + n(i?.annotations) + n(i?.links) + n(i?.rules)
}
let worker = null,
  broken = false,
  seq = 0
const pending = new Map()
const local = (project, options) =>
  new Promise((resolve, reject) => {
    try {
      resolve(compile(project, options))
    } catch (error) {
      reject(error)
    }
  })
function fallBack() {
  // The worker cannot run here: finish every waiting job on the main thread.
  broken = true
  const jobs = [...pending.values()]
  pending.clear()
  try {
    worker?.terminate()
  } catch {
    // Already gone.
  }
  worker = null
  for (const job of jobs) local(job.project, job.options).then(job.resolve, job.reject)
}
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
    fallBack()
  }
}
/** Compile, off the main thread for large projects. Always resolves to compile()'s result. */
export function compileAsync(project, options, { threshold = workerThreshold } = {}) {
  if (broken || typeof Worker === 'undefined' || compileSize(project) < threshold) return local(project, options)
  try {
    if (!worker) startWorker()
    const id = ++seq
    const job = new Promise((resolve, reject) => pending.set(id, { resolve, reject, project, options }))
    worker.postMessage({ id, project, options })
    return job
  } catch {
    // Construction or posting failed synchronously, for example a SecurityError.
    fallBack()
    return local(project, options)
  }
}
