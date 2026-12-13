import { test, expect } from '@playwright/test'
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => btn(p, name).click()
test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (e) => {
    throw e
  })
  await p.goto('/?ui-test')
  await p.waitForFunction(() => window.testAgent && document.querySelector('.board'))
})
test('named UI SDK controls, agent actions and keyboard focus', async ({ page: p }) => {
  let labels = await p.evaluate(() =>
    window.testAgent
      .snapshot()
      .filter((x) => !x.offPage && x.component !== 'more')
      .map((x) => x.label),
  )
  expect(labels.every(Boolean)).toBeTruthy()
  expect(labels).toEqual(
    expect.arrayContaining(['Editor mode', 'Drawing tools', 'Open Library', 'Preview', 'Sketch menu']),
  )
  const result = await p.evaluate(() =>
    window.testAgent.act({ steps: [{ ref: 'Editor mode', action: 'setValue', args: ['Prototype'] }] }),
  )
  expect(result.ok).toBeTruthy()
  await expect(p.getByRole('radio', { name: 'Prototype' })).toBeChecked()
  await p.getByRole('radio', { name: 'Prototype' }).press('ArrowLeft')
  await expect(p.getByRole('radio', { name: 'Design' })).toBeChecked()
  await btn(p, 'Select').focus()
  await p.keyboard.press('ArrowRight')
  await expect(btn(p, 'Pan')).toBeFocused()
  await p.keyboard.press('Space')
  await expect(btn(p, 'Pan')).toHaveAttribute('aria-pressed', 'true')
  await click(p, 'Sketch menu')
  await click(p, 'Canvas & input')
  for (let s of await p.getByRole('switch').all()) {
    const checked = await s.isChecked()
    await s.press('Space')
    expect(await s.isChecked()).toBe(!checked)
    await s.press('Space')
    expect(await s.isChecked()).toBe(checked)
  }
  await p.keyboard.press('Escape')
  await expect(p.locator('.panel')).toHaveCount(0)
})
test('all twelve ink tools produce visible marks with a width setting', async ({ page: p }) => {
  await click(p, 'Pen')
  await click(p, 'Pen')
  const names = await p.locator('.pen select').first().locator('option').allTextContents()
  expect(names.length).toBe(13)
  await click(p, 'Close panel')
  for (let [i, t] of names.slice(0, -1).entries()) {
    await click(p, 'Sketch menu')
    await click(p, 'Drawing tools')
    await p.locator('.pen select').first().selectOption(t)
    await p.locator('.pen input[type=range]').first().fill('9')
    await click(p, 'Close panel')
    const strokes = p.locator('.board path[transform^="scale"]'),
      count = await strokes.count()
    await p.mouse.move(75, 95 + i * 43)
    await p.mouse.down()
    await p.mouse.move(161, 103 + i * 43, { steps: 6 })
    await p.mouse.up()
    await expect(strokes).toHaveCount(count + 1)
    expect((await strokes.last().boundingBox()).height).toBeGreaterThan(5)
  }
})
test('viewport lock, zoom, frames and image file', async ({ page: p }) => {
  const zoom = btn(p, 'Zoom options'),
    before = await zoom.innerText()
  await click(p, 'Lock canvas')
  await expect(btn(p, 'Zoom in')).toBeDisabled()
  await click(p, 'Unlock canvas')
  await click(p, 'Zoom in')
  await expect(zoom).not.toHaveText(before)
  await click(p, 'Fit content')
  await expect(zoom).toHaveText(before)
  await click(p, 'Sketch menu')
  await click(p, 'Canvas & input')
  await click(p, 'Add frame row')
  await expect(p.locator('.board [data-id][cursor]')).toHaveCount(6)
  await click(p, 'Undo')
  await expect(p.locator('.board [data-id][cursor]')).toHaveCount(3)
  await p.locator('input[type=file]').setInputFiles('src/trails.webp')
  await expect(p.locator('.board image')).toHaveCount(1)
  await click(p, 'Style')
  await p.getByLabel('Corner radius').fill('27')
  await p.getByLabel('Corner radius').press('Enter')
  await expect(p.locator('.board clipPath rect[rx="27"]')).toHaveCount(1)
})
test('iPad-sized finger strokes, pinch zoom, undo gesture and locked pan', async ({ browser }) => {
  const p = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true })
  await p.goto('/')
  // Opt out explicitly to test Pencil-first navigation, then switch back below.
  await btn(p, 'Pen').tap()
  await btn(p, 'Pen').tap()
  await p.getByRole('switch', { name: 'Finger drawing' }).tap()
  await btn(p, 'Close panel').tap()
  const emit = (points) =>
    p.evaluate((pts) => {
      const el = document.querySelector('.board')
      el.setPointerCapture = () => {}
      for (let [type, id, x, y] of pts)
        el.dispatchEvent(
          new PointerEvent('pointer' + type, {
            bubbles: true,
            pointerId: id,
            clientX: x,
            clientY: y,
            pointerType: 'touch',
            button: 0,
          }),
        )
    }, points)
  const g = p.locator('.board>g').first()
  const before = await g.getAttribute('transform')
  let drag = [
    ['down', 2, 60, 300],
    ['move', 2, 170, 260],
    ['up', 2, 170, 260],
  ]
  await emit(drag)
  await expect(g).not.toHaveAttribute('transform', before)
  await btn(p, 'Lock canvas').tap()
  const locked = await g.getAttribute('transform')
  await emit(drag)
  await expect(g).toHaveAttribute('transform', locked)
  await btn(p, 'Unlock canvas').tap()
  await emit([
    ['down', 2, 250, 250],
    ['down', 3, 500, 250],
    ['move', 3, 750, 250],
    ['up', 3, 750, 250],
    ['up', 2, 250, 250],
  ])
  await expect(g).not.toHaveAttribute('transform', locked)
  await btn(p, 'Sketch menu').tap()
  await btn(p, 'Canvas & input').tap()
  await p.getByRole('switch', { name: 'Finger drawing' }).tap()
  await btn(p, 'Close panel').tap()
  const n = await p.locator('.board [data-id]').count()
  await emit(drag)
  await expect(p.locator('.board [data-id]')).toHaveCount(n + 1)
  await emit([
    ['down', 2, 250, 250],
    ['down', 3, 500, 250],
    ['up', 3, 500, 250],
    ['up', 2, 250, 250],
  ])
  await expect(p.locator('.board [data-id]')).toHaveCount(n)
  await p.close()
})
test('file backup, trash, reload, recovery and import use different IDs', async ({ page: p }) => {
  await click(p, 'Export')
  await p.locator('.panel select').first().selectOption('Crackup file')
  const download = p.waitForEvent('download')
  await click(p, 'Export Crackup file')
  const file = await (await download).path()
  await click(p, 'Projects')
  await click(p, 'Options for Trail Finder')
  await click(p, 'Move to Trash')
  await expect(p.locator('.pr-open')).toHaveCount(0)
  await p.waitForTimeout(200)
  await p.reload()
  await click(p, 'Trash')
  await click(p, 'Options for Trail Finder')
  await click(p, 'Restore')
  await click(p, 'Recents')
  await expect(p.locator('.pr-open')).toHaveCount(1)
  await p.locator('input[type=file]').setInputFiles(file)
  await expect(p.locator('.board')).toContainText('Pine Ridge')
  await click(p, 'Projects')
  await expect(p.locator('.pr-open')).toHaveCount(2)
})
test('lasso and grouping preserve editable objects, then save reusable component', async ({ page: p }) => {
  for (let y of [220, 300]) {
    await click(p, 'Shapes')
    await click(p, 'Rectangle')
    await p.mouse.move(50, y)
    await p.mouse.down()
    await p.mouse.move(110, y + 40)
    await p.mouse.up()
  }
  await click(p, 'Lasso')
  await p.mouse.move(22, 180)
  await p.mouse.down()
  for (let [x, y] of [
    [158, 180],
    [158, 390],
    [22, 390],
    [22, 180],
  ])
    await p.mouse.move(x, y, { steps: 3 })
  await p.mouse.up()
  await click(p, 'Style')
  await click(p, 'Group')
  await expect(btn(p, 'Ungroup')).toBeVisible()
  p.once('dialog', (d) => d.accept('Custom pair'))
  await click(p, 'Add to Library')
  await click(p, 'Close panel')
  await click(p, 'Open Library')
  await click(p, 'Elements')
  await p.getByPlaceholder('Search elements').fill('Custom pair')
  await p.locator('.card').click()
  await click(p, 'Style')
  await click(p, 'Ungroup')
  await click(p, 'Close panel')
  await click(p, 'Layers')
  await p.locator('.layers .row').filter({ hasText: 'Custom pair' }).first().click()
  await p.getByLabel('Fill type').selectOption('Linear')
  await expect(p.locator('.board linearGradient')).toHaveCount(1)
})
test('phone frame navigator keeps projects usable at small sizes', async ({ page: p }) => {
  for (let width of [320, 390, 768, 1024, 1536]) {
    await p.setViewportSize({ width, height: width === 320 ? 570 : 844 })
    await expect(p.locator('.board')).toBeVisible()
    const rect = await btn(p, 'Open Library').boundingBox()
    expect(rect.x + rect.width).toBeLessThanOrEqual(width)
    if (width < 600) {
      await click(p, 'Zoom to Saved')
      let b = await p.locator('.board [data-id=saved]').first().boundingBox()
      expect(Math.abs(b.x + b.width / 2 - width / 2)).toBeLessThan(2)
    }
  }
})

test('phone tools and frame controls stay clear of the fitted artwork', async ({ page: p }) => {
  for (const [width, height] of [
    [320, 660],
    [390, 844],
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await expect
      .poll(async () =>
        p.evaluate(() => {
          const bounds = (selector) => document.querySelector(selector).getBoundingClientRect()
          const frame = bounds('.board [data-id="explore"]:not([cursor])')
          const dock = bounds('.dock'),
            nav = bounds('.frameJump'),
            zoom = bounds('.zoom'),
            locks = bounds('.locks')
          const overlap = (a, b) =>
            a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom
          return (
            frame.bottom <= dock.top &&
            !overlap(zoom, dock) &&
            !overlap(locks, dock) &&
            (!nav.width ||
              (!overlap(nav, locks) && !overlap(nav, zoom) && !overlap(nav, dock) && frame.bottom <= nav.top))
          )
        }),
      )
      .toBe(true)
  }
})
