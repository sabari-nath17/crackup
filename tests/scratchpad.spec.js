import { test, expect } from '@playwright/test'
test('Pencil diagnostics keep test marks out of a sketch and persist palm preference', async ({ page }) => {
  await page.goto('/')
  const open = async () => {
    await page.getByRole('button', { name: 'Sketch menu' }).click()
    await page.getByRole('button', { name: 'Canvas & input' }).click()
  }
  await open()
  const preference = page.getByRole('switch', { name: 'Palm rejection' })
  await expect(preference).toBeChecked()
  await preference.click()
  const count = await page.locator('.board [data-id]').count()
  await page.getByText('Test Pencil input').click()
  const surface = page.locator('.pencil-test canvas')
  const checkInk = () =>
    surface.evaluate((node) =>
      node
        .getContext('2d')
        .getImageData(0, 0, node.width, node.height)
        .data.some((x) => x),
    )
  await surface.evaluate((node) => {
    const { x, y } = node.getBoundingClientRect()
    for (const [type, pointerType, pointerId, dx] of [
      ['move', 'pen', 1, 20],
      ['down', 'pen', 1, 20],
      ['down', 'touch', 2, 99],
      ['move', 'pen', 1, 84],
      ['up', 'pen', 1, 85],
    ]) {
      node.dispatchEvent(
        new PointerEvent('pointer' + type, {
          pointerType,
          pointerId,
          bubbles: true,
          pressure: 0.75,
          tiltX: 26,
          tiltY: -14,
          twist: 80,
          clientX: x + dx,
          clientY: y + 35,
        }),
      )
    }
  })
  await expect(page.locator('.pencil-test')).toContainText('Pressure 75%')
  await expect(page.locator('.pencil-test')).toContainText('Tilt 26° / -14°')
  expect(await checkInk()).toBe(true)
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  expect(await checkInk()).toBe(false)
  expect(await page.locator('.board [data-id]').count()).toBe(count)
  await page.reload()
  await open()
  await expect(preference).not.toBeChecked()
})
