// Runs the analyzers off the main thread. The same analyze() runs synchronously in tests.
import { analyze } from './index.js'

self.onmessage = (event) => {
  const { id, input } = event.data || {}
  try {
    self.postMessage({ id, result: { ...analyze(input), via: 'worker' } })
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) })
  }
}
