import { test, expect } from '@playwright/test'
// The central config supplies baseURL from PORT. STRESS_URL explicitly targets another origin.
test.use(process.env.STRESS_URL ? { baseURL: process.env.STRESS_URL } : {})

const button = (page, name) => page.getByRole('button', { name, exact: true })
const item = (page, shape) => page.locator(`.board [data-id] > ${shape}`)
const selection = (page) => page.locator('[data-selection] > rect')

async function drag(page, from, ...points) {
  await page.mouse.move(...from)
  await page.mouse.down()
  for (const point of points) await page.mouse.move(...point, { steps: 5 })
  await page.mouse.up()
}

async function draw(page, name, from, to) {
  await button(page, 'Shapes').click()
  await button(page, name).click()
  await drag(page, from, to)
  await expect(button(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
}

// SVG geometry in viewport pixels, excluding stroke and browser-specific hit areas.
async function bounds(locator) {
  return locator.evaluate((node) => {
    const { x, y, width, height } = node.getBBox()
    const m = node.getScreenCTM()
    return [x * m.a + m.e, y * m.d + m.f, width * m.a, height * m.d].map(Math.round)
  })
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.goto('/')
  await button(page, 'Projects').click()
  await button(page, 'New sketch').click()
  await expect(page.locator('.board [data-id]')).toHaveCount(0)
})

test('box-select, group, move, resize together, then ungroup and move one member', async ({ page }) => {
  const rect = item(page, 'rect')
  const ellipse = item(page, 'ellipse')
  await draw(page, 'Rectangle', [200, 200], [320, 280])
  await draw(page, 'Ellipse', [400, 300], [500, 400])
  await drag(page, [550, 450], [150, 150])
  await button(page, 'Style').click()
  await button(page, 'Group').click()
  await button(page, 'Close panel').click()
  await button(page, 'Deselect').click()

  await drag(page, [250, 245], [300, 265])
  expect(await bounds(rect)).toEqual([250, 220, 120, 80])
  expect(await bounds(ellipse)).toEqual([450, 320, 100, 100])
  const corner = page.locator('[data-handle="se"]')
  const [x, y, w, h] = await bounds(corner)
  await drag(page, [x + w / 2, y + h / 2], [700, 520])
  const [, , width, height] = await bounds(rect)
  expect(width).toBeGreaterThan(170)
  expect(width / height).toBeCloseTo(1.5, 1)
  const [ex, ey, ew, eh] = await bounds(ellipse)
  expect(Math.abs(ex - (250 + (width * 200) / 120))).toBeLessThan(2)
  expect(Math.abs(ey - (220 + (height * 100) / 80))).toBeLessThan(2)
  expect(ew).toEqual(eh)

  await button(page, 'Style').click()
  await button(page, 'Ungroup').click()
  await button(page, 'Close panel').click()
  await button(page, 'Deselect').click()
  await drag(page, [ex + 50, ey + 50], [ex + 90, ey + 60])
  expect(await bounds(ellipse)).toEqual([ex + 40, ey + 10, ew, eh])
  expect(await bounds(rect)).toEqual([250, 220, width, height])
})

test('lasso excludes the shape outside its polygon and aligns only the selected pair', async ({ page }) => {
  await draw(page, 'Rectangle', [200, 200], [300, 280])
  await draw(page, 'Ellipse', [400, 400], [500, 500])
  await draw(page, 'Rectangle', [420, 200], [500, 280])
  await button(page, 'Lasso').click()
  await drag(page, [150, 150], [320, 150], [570, 440], [570, 550], [370, 550], [150, 300], [150, 150])
  await button(page, 'Style').click()
  await button(page, 'Left').click()
  expect(await bounds(item(page, 'ellipse'))).toEqual([200, 400, 100, 100])
  expect(await bounds(item(page, 'rect').last())).toEqual([420, 200, 80, 80])
})

test('layer order changes which overlapping object is picked and locks prevent edits', async ({ page }) => {
  await draw(page, 'Rectangle', [200, 200], [400, 380])
  await draw(page, 'Ellipse', [300, 250], [460, 410])
  await button(page, 'Style').click()
  await button(page, 'Send to back').click()
  await button(page, 'Close panel').click()
  await page.mouse.click(350, 320)
  await expect(selection(page)).toHaveAttribute('width', '208')
  await button(page, 'Layers').click()
  await button(page, 'ellipse').click()
  await button(page, 'Bring to front').click()
  await button(page, 'Lock').click()
  await button(page, 'Close panel').click()
  await button(page, 'Deselect').click()
  await drag(page, [350, 320], [430, 360])
  await expect(selection(page)).toHaveAttribute('width', '168')
  await expect(page.locator('[data-handle]')).toHaveCount(0)
  await expect(button(page, 'Delete')).toHaveCount(0)
  expect(await bounds(item(page, 'ellipse'))).toEqual([300, 250, 160, 160])
  await page.keyboard.down('Shift')
  await page.mouse.click(250, 260)
  await page.keyboard.up('Shift')
  await expect(selection(page)).toHaveAttribute('width', '268')
  await expect(page.locator('[data-handle]')).toHaveCount(0)
  await button(page, 'Unlock').click()
  await expect(page.locator('[data-handle="se"]')).toBeVisible()
  await button(page, 'Deselect').click()
  await drag(page, [350, 320], [430, 360])
  expect(await bounds(item(page, 'ellipse'))).toEqual([380, 290, 160, 160])
})

test('pan moves the whole view, respects canvas lock and leaves object history alone', async ({ page }) => {
  await draw(page, 'Line / ruler', [220, 220], [380, 300])
  await draw(page, 'Arrow', [600, 500], [450, 400])
  const line = item(page, 'line').first()
  const arrow = item(page, 'line').last()
  await expect(arrow).toHaveAttribute('x1', '150')
  await expect(item(page, 'path')).toHaveCount(1)
  await button(page, 'Pan').click()
  await drag(page, [300, 260], [360, 300])
  expect(await bounds(line)).toEqual([280, 260, 160, 80])
  expect(await bounds(arrow)).toEqual([510, 440, 150, 100])
  await button(page, 'Lock canvas').click()
  await drag(page, [500, 250], [420, 180])
  expect(await bounds(line)).toEqual([280, 260, 160, 80])
  await button(page, 'Unlock canvas').click()
  await button(page, 'Undo').click()
  await expect(item(page, 'line')).toHaveCount(1)
  expect(await bounds(line)).toEqual([280, 260, 160, 80])
})

test('object snapping catches shape endpoints and the moving selection, then releases outside tolerance', async ({
  page,
}) => {
  await draw(page, 'Rectangle', [400, 300], [500, 400])
  await button(page, 'Layers').click()
  await button(page, 'Canvas & input').click()
  await page.getByRole('switch', { name: 'Snap to objects' }).click()
  await button(page, 'Close panel').click()
  await draw(page, 'Ellipse', [200, 160], [397, 297])
  const ellipse = item(page, 'ellipse')
  expect(await bounds(ellipse)).toEqual([200, 160, 200, 140])
  await drag(page, [300, 230], [504, 200])
  expect(await bounds(ellipse)).toEqual([400, 130, 200, 140])
  await page.mouse.click(750, 300)
  await drag(page, [500, 200], [512, 200])
  expect(await bounds(ellipse)).toEqual([412, 130, 200, 140])
})

test('guide snapping places a moved rectangle on the configured grid', async ({ page }) => {
  await draw(page, 'Rectangle', [200, 200], [320, 280])
  await button(page, 'Layers').click()
  await button(page, 'Canvas & input').click()
  await page.getByRole('switch', { name: 'Snap to guides' }).click()
  await button(page, 'Close panel').click()
  const [x, y] = await page.locator('.board > g').evaluate((g) => {
    const m = g.getScreenCTM()
    return [Math.round(m.e), Math.round(m.f)]
  })
  await drag(page, [260, 240], [x + 57, y + 46])
  expect(await bounds(item(page, 'rect'))).toEqual([x, y, 120, 80])
})

test('align a group against another layer without collapsing member offsets', async ({ page }) => {
  await draw(page, 'Rectangle', [240, 210], [325, 280])
  await draw(page, 'Ellipse', [400, 300], [500, 400])
  await drag(page, [550, 450], [150, 150])
  await button(page, 'Style').click()
  await button(page, 'Group').click()
  await button(page, 'Left').click()
  expect((await bounds(item(page, 'ellipse')))[0]).toBe(400)
  await button(page, 'Close panel').click()
  await draw(page, 'Rectangle', [105, 310], [160, 410])
  await drag(page, [550, 450], [70, 150])
  await button(page, 'Style').click()
  await button(page, 'Left').click()
  expect((await bounds(item(page, 'rect').first()))[0]).toBe(105)
  expect((await bounds(item(page, 'ellipse')))[0]).toBe(265)
})
