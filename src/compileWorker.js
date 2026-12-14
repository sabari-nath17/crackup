// Runs the design intent compiler off the main thread for large projects. The
// same module compiles synchronously for small projects and in tests.
import { compile } from './compiler.ts'

self.onmessage = (event) => {
  const { id, project, options } = event.data || {}
  try {
    self.postMessage({ id, result: compile(project, options) })
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) })
  }
}
