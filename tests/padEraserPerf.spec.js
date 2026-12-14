// Regression benchmark: erasing on a paired pad that runs on a slow CPU.
// The pad is Chromium with CDP CPU throttling (4× by default, an iPad-class
// proxy for main-thread work). The Mac is Chrome. Each case erases 400 dense
// freehand strokes for two seconds in Quick Draw, then checks the frame budget,
// that the Mac's copy equals a standalone erase of the same samples, and that
// one Undo restores the sketch. See tests/pad-eraser-bench.mjs for the matrix.
//
// In the full suite other workers share the CPU, so the default ceilings only
// catch gross regressions: the 06f4820 draft ran at a 133 ms p95 here. For the
// release budget, run this file alone on an otherwise idle machine. The
// checks import /src modules, so it needs the dev server, whose development
// React build is slower than production:
//
//   PORT=5210 PAD_PERF_STRICT=1 npx playwright test tests/padEraserPerf.spec.js --project=Chrome
//
// which requires one display interval at p95 and no frame over 50 ms.
import { test, expect } from '@playwright/test'
import { run } from './pad-eraser-bench.mjs'

const throttle = Number(process.env.PAD_THROTTLE || 4)
const strict = process.env.PAD_PERF_STRICT === '1'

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
    // The preview must change while the pen is down, not only at lift.
    expect(r.latencyP50).not.toBeNull()
    if (strict) {
      // One display interval at 60 Hz, allowing timer rounding.
      expect(r.frameP95).toBeLessThanOrEqual(17)
      expect(r.stalls50).toBe(0)
      expect(r.latencyP95).toBeLessThan(34)
    } else {
      expect(r.frameP95).toBeLessThanOrEqual(50)
      expect(r.latencyP95).toBeLessThan(100)
    }
  })
}
