// Regression benchmark: erasing on a paired pad that runs on a slow CPU.
// The pad is Chromium with CDP CPU throttling (4× by default, an iPad-class
// proxy for main-thread work). The Mac is Chrome. Each case erases 400 dense
// freehand strokes for two seconds in Quick Draw, then checks the frame budget,
// that the Mac's copy equals a standalone erase of the same samples, and that
// one Undo restores the sketch. See tests/pad-eraser-bench.mjs for the matrix.
//
// PAD_PERF_STRICT=0 keeps the correctness checks and reports timing only.
import { test, expect } from '@playwright/test'
import { run } from './pad-eraser-bench.mjs'

const throttle = Number(process.env.PAD_THROTTLE || 4)
const strict = process.env.PAD_PERF_STRICT !== '0'

for (const erase of ['partial', 'whole']) {
  test(`a ${throttle}× throttled pad erases 400 strokes (${erase}) within the frame budget`, async ({
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'One run covers both browsers: a Chromium pad and a Chrome Mac')
    test.setTimeout(180000)
    const r = await run({
      N: 400,
      erase,
      surface: 'quick',
      padEngine: 'chromium',
      throttle,
      ms: 2000,
      verify: true,
    })
    console.log(JSON.stringify(r))
    expect(r.errors).toEqual([])
    expect(r.verify).toEqual({ erased: true, standalone: true, undo: true, redo: true })
    if (erase === 'partial') expect(r.masks).toBeGreaterThan(50)
    else expect(r.left).toBeLessThan(400)
    if (strict) {
      // One display interval at 60 Hz, allowing timer rounding.
      expect(r.frameP95).toBeLessThanOrEqual(17)
      expect(r.stalls50).toBe(0)
      expect(r.latencyP95).toBeLessThan(34)
    }
  })
}
