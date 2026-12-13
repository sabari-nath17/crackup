import { test, expect } from '@playwright/test'

test('wheel bursts preserve distance and anchor without switching modes on fast scrolling', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('.board').waitFor()
  const result = await page.evaluate(async () => {
    const el = document.querySelector('.board'),
      rect = el.getBoundingClientRect()
    const read = () => {
      const m = el.firstElementChild.getCTM()
      return { x: m.e, y: m.f, z: m.a }
    }
    const burst = async (dx, dy, ctrlKey = false) => {
      for (let i = 0; i < 10; i++)
        el.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 210,
            clientY: rect.top + 150,
            deltaX: dx,
            deltaY: dy,
            ctrlKey,
          }),
        )
      await new Promise((resolve) => setTimeout(resolve, 200))
      return read()
    }
    const initial = read(),
      a = await burst(10, 5),
      b = await burst(0, 50),
      c = await burst(0, -5, true)
    return { initial, a, b, c }
  })
  const { initial, a, b, c } = result
  expect(initial.x - a.x).toBeCloseTo(100, 2)
  expect(initial.y - a.y).toBeCloseTo(50, 2)
  expect(a.y - b.y).toBeCloseTo(500, 2)
  expect(b.z).toBeCloseTo(initial.z, 4)
  expect(c.z).toBeCloseTo(b.z * Math.exp(0.175), 4)
  expect((210 - b.x) / b.z).toBeCloseTo((210 - c.x) / c.z, 2)
  expect((150 - b.y) / b.z).toBeCloseTo((150 - c.y) / c.z, 2)
})

test('editor can paint and open Projects while font requests are pending', async ({ page }) => {
  let resume
  const delay = new Promise((resolve) => (resume = resolve))
  await page.route(/\.woff2?($|\?)/, async (r) => {
    await delay
    await r.continue()
  })
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.board')).toBeVisible()
    await page.getByRole('button', { name: 'Projects', exact: true }).click()
    await expect(page.locator('.pr-open')).toBeVisible()
  } finally {
    resume()
  }
})

test('input arriving as the preceding pan settles keeps both distances', async ({ page }) => {
  await page.goto('/')
  const distance = await page.locator('.board').evaluate(async (el) => {
    const y = () => el.firstElementChild.getCTM().f
    const start = y()
    const wheel = (deltaY) =>
      el.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }))
    // Reproduce two ready input tasks without relying on the computer's load.
    const timer = window.setTimeout
    let settled = false
    window.setTimeout = (fn, ms, ...args) => {
      if (ms !== 110) return timer(fn, ms, ...args)
      window.setTimeout = timer
      return timer(() => {
        fn()
        settled = true
        wheel(500)
      }, ms)
    }
    wheel(50)
    await new Promise((resolve) => timer(resolve, 500))
    return settled && start - y()
  })
  expect(distance).toBeCloseTo(550, 2)
})
