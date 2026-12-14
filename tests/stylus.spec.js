import { test, expect } from '@playwright/test'

// Pointer Events fixture. Native device-to-screen latency is outside this test.
test('pen arbitration and dispatch cost on a populated document', async ({ page }) => {
  await page.goto('/')
  await page.locator('.board').waitFor()
  const result = await page.evaluate(async () => {
    const svg = document.querySelector('.board'),
      layerCount = () => svg.querySelectorAll(':scope > g > g[data-id]:not([cursor]), :scope > g > g[data-ink-run] > g[data-id]:not([cursor])').length
    const tick = () => new Promise(requestAnimationFrame)
    const emit = (type, id, x, y, kind = 'pen') => {
      const t = performance.now()
      svg.dispatchEvent(
        new PointerEvent('pointer' + type, {
          pointerId: id,
          pointerType: kind,
          bubbles: true,
          cancelable: true,
          buttons: type === 'up' ? 0 : 1,
          button: 0,
          clientX: x,
          clientY: y,
          pressure: 0.5 + 0.3 * Math.sin(x),
          tiltX: 22,
          tiltY: 19,
          twist: 45,
        }),
      )
      return performance.now() - t
    }
    // Synthetic events do not create a UA-managed pointer capture session.
    svg.setPointerCapture = () => {}
    await tick()
    const n = layerCount(),
      initial = svg.querySelector('g').getAttribute('transform')
    let times = []
    emit('down', 91, 120, 150)
    emit('down', 92, 20, 20, 'touch')
    await tick()
    for (let i = 0; i < 120; i++) {
      for (let j = 0; j < 8; j++)
        times.push(emit('move', 91, 120 + i * 7 + j * 0.875, 280 + 90 * Math.sin((i * 8 + j) / 20)))
      emit('move', 92, 20 + i, 20 + i, 'touch')
      await tick()
    }
    emit('up', 91, 960, 210)
    emit('up', 92, 295, 295, 'touch')
    await tick()
    await tick()
    times.sort((a, b) => a - b)
    const item = svg.querySelectorAll(':scope > g > g[data-id]:not([cursor]), :scope > g > g[data-ink-run] > g[data-id]:not([cursor])')
    return {
      n,
      delta: layerCount() - n,
      steady: initial === svg.querySelector('g').getAttribute('transform'),
      path: item[item.length - 1].querySelector('path')?.getAttribute('d').length,
      p95: times[Math.floor(times.length * 0.95)],
      max: times.at(-1),
    }
  })
  console.log(result)
  expect(result.delta).toBe(1)
  expect(result.steady).toBe(true)
  expect(result.path).toBeGreaterThan(10000)
})
test('a new hotspot navigates to a chosen frame and tapping outside reveals links', async ({ page: p }) => {
  await p.goto('/')
  const button = (name) => p.getByRole('button', { name, exact: true })
  await p.getByRole('radio', { name: 'Prototype' }).click()
  await p.locator('.board').getByText('Search trails', { exact: true }).click()
  await button('3 · Saved').click()
  await button('Preview').click()
  await p.locator('.screen').getByText('Explore', { exact: true }).click()
  const target = p.locator('.screen [data-link=saved]').first()
  await expect(target).toHaveAttribute('opacity', '0.27')
  await target.click()
  await expect(p.locator('.viewbar b')).toHaveText('Saved')
})
