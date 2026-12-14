// Milestone 6 in the browser: draw masks with the Redact tool, undo/redo, save and
// reload, then export through EVERY path (handover ZIP, PDF brief, and the Export
// panel's PNG, ZIP and PDF) and check the pixels of each exported image.
// Run on your own port: PORT=5201 npx playwright test tests/handover.spec.js --project=Chrome
import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import { unzipSync, unzlibSync, strFromU8 } from 'fflate'
import { btn, upload, download, frameBox, drag } from './annotate.helpers.js'

test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (err) => {
    throw err
  })
  await p.goto('/')
  await expect(btn(p, 'Preview')).toBeVisible()
})

// A 400×800 screenshot of dense 2px black and white squares, so any mask is
// unmistakable: solid is all black, blur is flat, and untouched pixels vary.
const checker = (p, w = 400, h = 800) =>
  p.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const x = c.getContext('2d')
      x.fillStyle = '#fff'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#000'
      for (let j = 0; j < h; j += 2) for (let i = (j / 2) % 2 ? 2 : 0; i < w; i += 4) x.fillRect(i, j, 2, 2)
      return c.toDataURL('image/png')
    },
    [w, h],
  )

const sketch = (src, extra = {}) => ({
  id: 'm6',
  name: 'Handover <b>test</b>',
  updated: 1,
  items: [
    { id: 'a', type: 'frame', name: 'Home', x: 0, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shot', type: 'image', name: 'Shot', src, x: 0, y: 0, w: 400, h: 800 },
    { id: 'b', type: 'frame', name: 'Detail', x: 500, y: 0, w: 400, h: 800, fill: '#ffffff' },
    { id: 'shotb', type: 'image', name: 'Shot B', src, x: 500, y: 0, w: 400, h: 800 },
  ],
  intent: {
    schemaVersion: 2,
    annotations: [
      { id: 'n1', code: 'ANN-001', screen: 'a', region: [0.1, 0.7, 0.3, 0.1], text: 'Bigger title' },
      { id: 'n2', code: 'ANN-002', screen: 'b', region: [0.1, 0.7, 0.3, 0.1], text: 'Move the button' },
    ],
  },
  ...extra,
})

// Pixel statistics of normalized rects of a PNG (base64), interior only.
const stats = (p, base64, rects) =>
  p.evaluate(
    async ([base64, rects]) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + base64
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const x = c.getContext('2d', { willReadFrequently: true })
      x.drawImage(img, 0, 0)
      return rects.map(([rx, ry, rw, rh]) => {
        // Stay 8% inside the rect so rounding at the edges never counts.
        const x0 = Math.round((rx + rw * 0.08) * img.width),
          y0 = Math.round((ry + rh * 0.08) * img.height),
          w = Math.max(1, Math.round(rw * 0.84 * img.width)),
          h = Math.max(1, Math.round(rh * 0.84 * img.height))
        const d = x.getImageData(x0, y0, w, h).data
        let sum = 0,
          sq = 0,
          max = 0,
          alpha = 255
        const n = d.length / 4
        for (let i = 0; i < d.length; i += 4) {
          const v = (d[i] + d[i + 1] + d[i + 2]) / 3
          sum += v
          sq += v * v
          max = Math.max(max, d[i], d[i + 1], d[i + 2])
          alpha = Math.min(alpha, d[i + 3])
        }
        const mean = sum / n
        return { width: img.width, height: img.height, mean, std: Math.sqrt(Math.max(0, sq / n - mean * mean)), max, alpha }
      })
    },
    [base64, rects],
  )

const BLUR = [0.2, 0.2, 0.4, 0.15] // normalized, in the frame
const SOLID = [0.2, 0.5, 0.4, 0.15]
const OPEN = [0.2, 0.85, 0.4, 0.1] // never masked: must stay detailed

// A blur mask is flat; a solid mask is black; open pixels keep their detail.
async function expectMasked(p, base64, label, rects = { blur: BLUR, solid: SOLID, open: OPEN }, detail = 100) {
  const [blur, solid, open] = await stats(p, base64, [rects.blur, rects.solid, rects.open])
  expect(solid.max, label + ' solid is black').toBe(0)
  expect(solid.alpha, label + ' solid is opaque').toBe(255)
  expect(blur.alpha, label + ' blur is opaque').toBe(255)
  expect(blur.std, label + ' blur is flat').toBeLessThan(40)
  expect(open.std, label + ' open area keeps detail').toBeGreaterThan(detail)
}

// The Redact tool: drag a region in normalized frame coordinates.
async function draw(p, id, r) {
  await drag(p, id, [r[0], r[1]], [r[0] + r[2], r[1] + r[3]])
}
const masks = (p) => p.locator('[data-mask]')
const closePanel = async (p) => {
  const x = p.getByRole('button', { name: 'Close panel' })
  if (await x.isVisible()) await x.click()
}

async function setup(p, extra) {
  const src = await checker(p)
  await upload(p, sketch(src, extra))
  await btn(p, 'Redact').click()
  await btn(p, 'Mosaic').click()
  await draw(p, 'a', BLUR)
  await expect(masks(p)).toHaveCount(1)
  await btn(p, 'Solid').click()
  await draw(p, 'a', SOLID)
  await expect(masks(p)).toHaveCount(2)
  await closePanel(p)
}

test('draw masks with the Redact tool, undo/redo, toggle the overlay, save and round trip', async ({ page: p }) => {
  const src = await checker(p)
  await upload(p, sketch(src))
  await btn(p, 'Redact').click()
  await expect(btn(p, 'Redact')).toHaveAttribute('aria-pressed', 'true')
  // Solid is the default; a mosaic is opt-in, since it can be partly reversible.
  await expect(btn(p, 'Solid')).toHaveAttribute('aria-pressed', 'true')
  await draw(p, 'a', SOLID)
  await expect(masks(p)).toHaveCount(1)
  await expect(masks(p).first()).toHaveAttribute('data-style', 'solid')
  await expect(masks(p).first()).toHaveAttribute('data-code', 'RED-001')
  // The style button sets the style of new masks.
  await btn(p, 'Mosaic').click()
  await draw(p, 'a', BLUR)
  await expect(masks(p)).toHaveCount(2)
  await expect(masks(p).nth(1)).toHaveAttribute('data-style', 'blur')
  await expect(masks(p).nth(1)).toHaveAttribute('data-code', 'RED-002')
  // A tap hides nothing and adds nothing.
  await drag(p, 'a', [0.8, 0.9])
  await expect(masks(p)).toHaveCount(2)

  // Undo and redo are the project history.
  await p.keyboard.press('Control+z')
  await expect(masks(p)).toHaveCount(1)
  await p.keyboard.press('Control+z')
  await expect(masks(p)).toHaveCount(0)
  await p.keyboard.press('Control+Shift+z')
  await p.keyboard.press('Control+Shift+z')
  await expect(masks(p)).toHaveCount(2)

  // The overlay toggle hides the overlay, not the masks.
  await btn(p, 'Hide overlay').click()
  await expect(masks(p)).toHaveCount(0)
  await btn(p, 'Show overlay').click()
  await expect(masks(p)).toHaveCount(2)

  // Saved, with normalized and clamped regions, a style and codes.
  const saved = await download(p)
  expect(saved.intent.redactions).toHaveLength(2)
  for (const r of saved.intent.redactions) {
    expect(r.screen).toBe('a')
    expect(r.region.every((n) => n >= 0 && n <= 1)).toBe(true)
    expect(['blur', 'solid']).toContain(r.style)
    // Each mask records what its screen's screenshot looked like when it was drawn.
    expect(r.basis).toMatch(/^v1:[0-9a-f]{16}$/)
  }
  expect(saved.intent.redactions.map((r) => r.code)).toEqual(['RED-001', 'RED-002'])
  expect(saved.intent.redactions[0].region[0]).toBeCloseTo(SOLID[0], 1)

  // .crackup round trip: import the saved file, the masks come back identical.
  await upload(p, { ...saved, id: 'copy', name: 'Copy' })
  await expect(masks(p)).toHaveCount(2)
  const again = await download(p)
  expect(again.intent.redactions.map((r) => [r.screen, r.region, r.style])).toEqual(
    saved.intent.redactions.map((r) => [r.screen, r.region, r.style]),
  )

  // Reload keeps them: the library autosaves.
  await p.reload()
  await expect(btn(p, 'Preview')).toBeVisible()
  await expect(masks(p)).toHaveCount(2)
})

test('a mask follows its screen: move, resize handles, rotated frame, and the panel', async ({ page: p }) => {
  const src = await checker(p)
  await upload(p, sketch(src))
  await btn(p, 'Redact').click()
  await draw(p, 'a', BLUR)
  const rel = async (id) => {
    const f = await frameBox(p, 'a')
    const r = await masks(p).locator('rect.mask-body').first().boundingBox()
    return [(r.x - f.x) / f.width, (r.y - f.y) / f.height, r.width / f.width, r.height / f.height]
  }
  const before = await rel()
  // Move the frame with the keyboard: the mask keeps its place on the screen.
  await btn(p, 'Select').click()
  await p.locator('.board g[data-id="a"][cursor]').first().click({ position: { x: 5, y: 5 } })
  await p.keyboard.press('Shift+ArrowRight')
  await p.keyboard.press('Shift+ArrowDown')
  const moved = await rel()
  moved.forEach((v, i) => expect(v).toBeCloseTo(before[i], 2))

  // Resize with a handle: select the mask by its outline, drag the se handle.
  const stored = async () => (await download(p)).intent.redactions[0].region
  const start = await stored()
  await masks(p).locator('rect.mask-body').first().click({ force: true, position: { x: 2, y: 2 } }).catch(() => {})
  await masks(p).first().locator('rect[stroke="transparent"]').click({ position: { x: 3, y: 3 }, force: true })
  const handle = masks(p).first().locator('[data-mask-handle="se"]')
  await expect(handle).toBeAttached()
  const hb = await handle.boundingBox()
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await p.mouse.down()
  await p.mouse.move(hb.x + hb.width / 2 + 40, hb.y + hb.height / 2 + 30, { steps: 6 })
  await p.mouse.up()
  const grown = await stored()
  expect(grown[2]).toBeGreaterThan(start[2])
  expect(grown[3]).toBeGreaterThan(start[3])
  expect(grown[0]).toBeCloseTo(start[0], 3)
  await p.keyboard.press('Control+z')
  expect(await stored()).toEqual(start)

  // The Redactions panel lists, restyles and deletes.
  await expect(p.locator('.mask-panel')).toBeVisible()
  await p.locator('.mask-panel select').first().selectOption('solid')
  await expect(masks(p).first()).toHaveAttribute('data-style', 'solid')
  await p.getByRole('button', { name: 'Delete RED-001' }).click()
  await expect(masks(p)).toHaveCount(0)
  await p.keyboard.press('Control+z')
  await expect(masks(p)).toHaveCount(1)
})

test('a rotated frame keeps the mask on the same part of the screen', async ({ page: p }) => {
  const src = await checker(p)
  const data = sketch(src)
  data.items[0].rotation = 90
  data.items[1].rotation = 90
  await upload(p, data)
  await btn(p, 'Redact').click()
  // Drawn on the turned frame, the saved region is in the frame's own axes.
  const f = await frameBox(p, 'a')
  await p.mouse.move(f.x + f.width * 0.3, f.y + f.height * 0.3)
  await p.mouse.down()
  await p.mouse.move(f.x + f.width * 0.6, f.y + f.height * 0.6, { steps: 6 })
  await p.mouse.up()
  await expect(masks(p)).toHaveCount(1)
  const saved = await download(p)
  const r = saved.intent.redactions[0]
  expect(r.screen).toBe('a')
  expect(r.region[2]).toBeGreaterThan(0.1)
  expect(r.region[3]).toBeGreaterThan(0.1)
  // The overlay sits inside the frame on screen.
  const m = await masks(p).locator('rect.mask-body').first().boundingBox()
  const g = await frameBox(p, 'a')
  expect(m.x).toBeGreaterThanOrEqual(g.x - 2)
  expect(m.x + m.width).toBeLessThanOrEqual(g.x + g.width + 2)
})

// ---- Exports. Every path, with pixels. -------------------------------------

async function openCompile(p) {
  await closePanel(p)
  await p.locator('.board').click({ position: { x: 5, y: 5 } })
  await p.keyboard.press('ControlOrMeta+Shift+E')
  await expect(p.locator('.compile-panel')).toBeVisible()
}
async function compileProject(p) {
  await p.locator('.compile-panel').getByLabel('Mode').selectOption('project')
  // Acknowledge every warning, as the handover requires.
  await expect(p.locator('.compile-status')).not.toHaveText('Compiling…')
  for (const box of await p.locator('.compile-issues .ack input:not(:checked)').all()) {
    await box.check()
    await expect(p.locator('.compile-status')).not.toHaveText('Compiling…')
  }
}

// PNG scanline reconstruction for PDF image streams (Predictor 15).
function unfilter(raw, width, height, bpp) {
  const stride = width * bpp
  const out = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]
      const a = x >= bpp ? out[y * stride + x - bpp] : 0
      const b = y ? out[(y - 1) * stride + x] : 0
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0
      let add = 0
      if (f === 1) add = a
      else if (f === 2) add = b
      else if (f === 3) add = (a + b) >> 1
      else if (f === 4) {
        const pp = a + b - c,
          pa = Math.abs(pp - a),
          pb = Math.abs(pp - b),
          pc = Math.abs(pp - c)
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      out[y * stride + x] = (v + add) & 255
    }
  }
  return out
}
// The RGB images embedded in a PDF, as {width, height, rgb}.
function pdfImages(buf) {
  const s = Buffer.from(buf).toString('latin1')
  const out = []
  for (const m of s.matchAll(/\/Subtype\s*\/Image/g)) {
    const start = s.lastIndexOf(' obj', m.index)
    const sIdx = s.indexOf('stream', m.index)
    const dict = s.slice(start, sIdx)
    if (!/\/FlateDecode/.test(dict) || !/\/DeviceRGB/.test(dict)) continue
    const width = +/\/Width (\d+)/.exec(dict)[1],
      height = +/\/Height (\d+)/.exec(dict)[1]
    const from = sIdx + (s[sIdx + 6] === '\r' ? 8 : 7)
    const to = s.indexOf('endstream', from)
    const raw = unzlibSync(new Uint8Array(Buffer.from(s.slice(from, to), 'latin1')))
    const predicted = /\/Predictor\s*1[0-5]/.test(dict)
    const colors = +(/\/Colors (\d)/.exec(dict)?.[1] || 3)
    const rgb = predicted ? unfilter(raw, width, height, colors) : raw
    out.push({ width, height, rgb, colors })
  }
  return out
}
// Convert an embedded RGB image to a PNG base64 so the page can analyse it.
const toPng = (p, img) =>
  p.evaluate(
    ({ width, height, rgb, colors }) => {
      const c = document.createElement('canvas')
      c.width = width
      c.height = height
      const x = c.getContext('2d')
      const d = x.createImageData(width, height)
      for (let i = 0, j = 0; i < width * height; i++, j += 4) {
        d.data[j] = rgb[i * colors]
        d.data[j + 1] = rgb[i * colors + 1]
        d.data[j + 2] = rgb[i * colors + 2]
        d.data[j + 3] = 255
      }
      x.putImageData(d, 0, 0)
      return c.toDataURL('image/png').split(',')[1]
    },
    { width: img.width, height: img.height, rgb: Array.from(img.rgb), colors: img.colors },
  )

test('the handover ZIP: layout, codes, gate, and redaction pixels in every image', async ({ page: p }) => {
  await setup(p)
  await openCompile(p)
  await compileProject(p)
  await expect(p.locator('.compile-status')).toHaveText('Ready to hand over.')
  const panel = p.locator('.handover-controls')
  await expect(panel).toBeVisible()
  // The redaction check lists every screen with masks and previews the baked image.
  await expect(panel.locator('[data-redacted="SCR-001"]')).toContainText('2 masks')
  await expect(panel.locator('[data-redacted="SCR-002"]')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Preview' }).click()
  const preview = panel.locator('img.redaction-preview')
  await expect(preview).toBeVisible()
  const previewPng = await p.evaluate(async () => {
    const img = document.querySelector('img.redaction-preview')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  })
  await expectMasked(p, previewPng, 'preview')

  const pending = p.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download ZIP' }).click()
  const dl = await pending
  expect(dl.suggestedFilename()).toBe('crackup-handover-project.zip')
  const files = unzipSync(new Uint8Array(await fs.readFile(await dl.path())))
  const names = Object.keys(files).sort()
  expect(names).toEqual([
    'README.md',
    'acceptance-criteria.md',
    'components/',
    'design-tokens.json',
    'instructions.md',
    'intent.json',
    'screens/SCR-001-annotated.png',
    'screens/SCR-001-original.png',
    'screens/SCR-002-annotated.png',
    'screens/SCR-002-original.png',
  ])
  // Names come from codes; the hostile sketch name stays out of paths and tags.
  for (const n of names) expect(n).toMatch(/^[A-Za-z0-9./-]+$/)
  expect(strFromU8(files['README.md'])).not.toContain('<b>')
  const spec = JSON.parse(strFromU8(files['intent.json']))
  expect(spec.targets.map((t) => t.screenId)).toEqual(['SCR-001', 'SCR-002'])
  expect(strFromU8(files['instructions.md'])).toContain('ANN-001')
  JSON.parse(strFromU8(files['design-tokens.json']))

  const b64 = (n) => Buffer.from(files[n]).toString('base64')
  // The masked screen: original AND annotated are baked.
  await expectMasked(p, b64('screens/SCR-001-original.png'), 'SCR-001 original')
  await expectMasked(p, b64('screens/SCR-001-annotated.png'), 'SCR-001 annotated')
  // The annotated image really carries the annotation outline (it differs from the original).
  expect(Buffer.compare(Buffer.from(files['screens/SCR-001-original.png']), Buffer.from(files['screens/SCR-001-annotated.png']))).not.toBe(0)
  // The unmasked screen is untouched in both.
  for (const n of ['SCR-002-original', 'SCR-002-annotated']) {
    const [a, b] = await stats(p, b64(`screens/${n}.png`), [BLUR, SOLID])
    expect(a.std, n).toBeGreaterThan(100)
    expect(b.std, n).toBeGreaterThan(100)
  }

  // The clean internal copy needs an explicit confirmation, defaults off, and never touches annotated.
  const confirm = panel.locator('.confirm-unredacted input')
  await expect(confirm).not.toBeChecked()
  await confirm.check()
  const pending2 = p.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download ZIP' }).click()
  const dl2 = await pending2
  expect(dl2.suggestedFilename()).toBe('crackup-handover-project-internal.zip')
  const internal = unzipSync(new Uint8Array(await fs.readFile(await dl2.path())))
  const [cleanSolid] = await stats(p, Buffer.from(internal['screens/SCR-001-original.png']).toString('base64'), [SOLID])
  expect(cleanSolid.std).toBeGreaterThan(100) // visible: the explicit internal copy
  await expectMasked(p, Buffer.from(internal['screens/SCR-001-annotated.png']).toString('base64'), 'internal annotated')
  expect(strFromU8(internal['README.md'])).toContain('Internal copy')
  // The confirmation is per export: it resets.
  await expect(confirm).not.toBeChecked()

  // File list: exclude a file.
  await panel.locator('[data-path="design-tokens.json"] input').uncheck()
  const pending3 = p.waitForEvent('download')
  await panel.getByRole('button', { name: 'Download ZIP' }).click()
  const slim = unzipSync(new Uint8Array(await fs.readFile(await (await pending3).path())))
  expect('design-tokens.json' in slim).toBe(false)
})

test('the PDF brief carries the redacted annotated screens', async ({ page: p }) => {
  await setup(p)
  await openCompile(p)
  await compileProject(p)
  const pending = p.waitForEvent('download')
  await p.locator('.handover-controls').getByRole('button', { name: 'PDF brief' }).click()
  const dl = await pending
  expect(dl.suggestedFilename()).toBe('crackup-brief-project.pdf')
  const buf = await fs.readFile(await dl.path())
  expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
  const images = pdfImages(buf)
  expect(images.length).toBeGreaterThanOrEqual(2)
  // SCR-001 is the first screen page.
  await expectMasked(p, await toPng(p, images[0]), 'brief SCR-001')
})

test('the Export panel bakes masks into PNG, ZIP and PDF', async ({ page: p }) => {
  await setup(p)
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  const panel = p.locator('.panel.export, .panel').first()
  // ZIP of PNGs: one file per frame.
  await panel.getByLabel('Area').selectOption('each')
  const pendingZip = p.waitForEvent('download')
  await btn(p, 'Export PNG').click()
  const zipDl = await pendingZip
  expect(zipDl.suggestedFilename()).toMatch(/\.zip$/)
  const zip = unzipSync(new Uint8Array(await fs.readFile(await zipDl.path())))
  const entries = Object.keys(zip).sort()
  expect(entries).toHaveLength(2)
  const first = Buffer.from(zip[entries[0]]).toString('base64')
  await expectMasked(p, first, 'export zip frame 1', undefined, 50)
  const [openB] = await stats(p, Buffer.from(zip[entries[1]]).toString('base64'), [SOLID])
  expect(openB.std, 'unmasked frame untouched').toBeGreaterThan(50)

  // One PNG of a single frame: a selection of the frame.
  await p.locator('.board g[data-id="a"][cursor]').first().click({ position: { x: 5, y: 5 } }).catch(() => {})
  await closePanel(p)
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Area').selectOption('canvas')
  const pendingPng = p.waitForEvent('download')
  await btn(p, 'Export PNG').click()
  const pngDl = await pendingPng
  expect(pngDl.suggestedFilename()).toMatch(/\.png$/)
  const whole = Buffer.from(await fs.readFile(await pngDl.path())).toString('base64')
  // Whole sketch spans x 0..900, y 0..800; frame a is the left 400/900.
  const k = 400 / 900
  const rects = { blur: [BLUR[0] * k, BLUR[1], BLUR[2] * k, BLUR[3]], solid: [SOLID[0] * k, SOLID[1], SOLID[2] * k, SOLID[3]], open: [OPEN[0] * k, OPEN[1], OPEN[2] * k, OPEN[3]] }
  await expectMasked(p, whole, 'export png', rects, 40)

  // PDF, each frame on a page.
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Format').selectOption('PDF')
  await p.locator('.panel').getByLabel('Area').selectOption('each')
  const pendingPdf = p.waitForEvent('download')
  await btn(p, 'Export PDF').click()
  const pdfDl = await pendingPdf
  expect(pdfDl.suggestedFilename()).toMatch(/\.pdf$/)
  const pdf = await fs.readFile(await pdfDl.path())
  const imgs = pdfImages(pdf)
  expect(imgs.length).toBe(2)
  await expectMasked(p, await toPng(p, imgs[0]), 'export pdf page 1', undefined, 50)
})

// Integrator (M6 privacy): masks are frame-relative, so a screenshot moved inside
// its frame after masking could slide its sensitive pixels out from under them.
// Every export path refuses until the masks are reviewed, and then bakes them.
test('a screenshot moved after masking blocks every export until the masks are confirmed', async ({ page: p }) => {
  await setup(p)
  const saved = await download(p)
  // The screenshot slides down 120 px (0.15 of the frame) inside frame a.
  const moved = { ...saved, id: 'moved', name: 'Moved', items: saved.items.map((o) => (o.id === 'shot' ? { ...o, y: o.y + 120 } : o)) }
  await upload(p, moved)
  await expect(masks(p)).toHaveCount(2)

  // The Export panel refuses and opens Redactions; nothing is downloaded.
  let downloads = 0
  p.on('download', () => downloads++)
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Area').selectOption('each')
  await btn(p, 'Export PNG').click()
  await expect(p.locator('.toast')).toContainText('Review redactions first: RED-001, RED-002')
  const stale = p.locator('[data-stale-screen="SCR-001"]')
  await expect(stale).toBeVisible()
  await expect(p.locator('[data-mask-row][data-stale]')).toHaveCount(2)

  // The handover is blocked by a compile error naming the masks.
  await openCompile(p)
  await compileProject(p)
  await expect(p.locator('.compile-issues')).toContainText('E-REDACTION-REVIEW')
  await expect(p.locator('.handover-controls').getByRole('button', { name: 'Download ZIP' })).toBeDisabled()
  expect(downloads).toBe(0)

  // Confirming the masks is one undo step and lifts every block.
  await closePanel(p)
  await btn(p, 'Sketch menu').click()
  await p.locator('.panel').getByRole('button', { name: 'Redactions' }).click()
  await p.locator('[data-stale-screen="SCR-001"]').getByRole('button', { name: 'Masks still cover it' }).click()
  await expect(p.locator('[data-stale-screen]')).toHaveCount(0)
  await btn(p, 'Undo').click()
  await expect(p.locator('[data-stale-screen="SCR-001"]')).toBeVisible()
  await btn(p, 'Redo').click()
  await expect(p.locator('[data-stale-screen]')).toHaveCount(0)

  // The export now bakes both masks where they are drawn.
  await closePanel(p)
  await p.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await p.locator('.panel').getByLabel('Area').selectOption('each')
  const pendingZip = p.waitForEvent('download')
  await btn(p, 'Export PNG').click()
  const zip = unzipSync(new Uint8Array(await fs.readFile(await (await pendingZip).path())))
  const first = Buffer.from(zip[Object.keys(zip).sort()[0]]).toString('base64')
  await expectMasked(p, first, 'confirmed export', undefined, 50)
  await openCompile(p)
  await compileProject(p)
  await expect(p.locator('.compile-panel').getByText('E-REDACTION-REVIEW')).toHaveCount(0)
  await expect(p.locator('.handover-controls').getByRole('button', { name: 'Download ZIP' })).toBeEnabled()
})

test('an unacknowledged warning blocks the handover until it is acknowledged', async ({ page: p }) => {
  const src = await checker(p)
  // A screen with no screenshot-sized annotation set and a stray frame: whatever warns must be acknowledged first.
  await upload(p, sketch(src))
  await openCompile(p)
  await p.locator('.compile-panel').getByLabel('Mode').selectOption('project')
  await expect(p.locator('.compile-status')).not.toHaveText('Compiling…')
  const zip = p.locator('.handover-controls').getByRole('button', { name: 'Download ZIP' })
  const unchecked = await p.locator('.compile-issues .ack input:not(:checked)').count()
  if (unchecked > 0) {
    await expect(zip).toBeDisabled()
    await expect(p.locator('.compile-status')).toContainText('to acknowledge')
  }
  await compileProject(p)
  await expect(zip).toBeEnabled()
  // Acknowledgements persist in the sketch.
  const saved = await download(p)
  expect(Array.isArray(saved.intent.acks)).toBe(unchecked > 0)
})

// ---- UI audit. Screenshots under test-results/m6-audit/. ---------------------

for (const [name, viewport, touch] of [
  ['desktop-1280x800', { width: 1280, height: 800 }, false],
  ['ipad-1024x1366-touch', { width: 1024, height: 1366 }, true],
  ['phone-390x844', { width: 390, height: 844 }, true],
]) {
  test('UI audit ' + name, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, hasTouch: touch, acceptDownloads: true })
    const p = await ctx.newPage()
    p.on('pageerror', (err) => {
      throw err
    })
    await p.goto('/')
    await expect(btn(p, 'Preview')).toBeVisible()
    await setup(p)
    await fs.mkdir('test-results/m6-audit', { recursive: true })
    await p.screenshot({ path: `test-results/m6-audit/${name}-canvas.png` })
    await btn(p, 'Redact').click()
    await p.screenshot({ path: `test-results/m6-audit/${name}-redact-tool.png` })
    await openCompile(p)
    await compileProject(p)
    await p.locator('.handover-controls').scrollIntoViewIfNeeded()
    await p.locator('.handover-controls').getByRole('button', { name: 'Preview' }).click()
    await expect(p.locator('img.redaction-preview')).toBeVisible()
    await p.locator('.handover-controls').scrollIntoViewIfNeeded()
    await p.screenshot({ path: `test-results/m6-audit/${name}-handover.png` })
    await p.locator('.handover-actions').scrollIntoViewIfNeeded()
    await p.screenshot({ path: `test-results/m6-audit/${name}-handover-actions.png` })
    // Touch targets and overflow: nothing wider than the viewport, controls reachable.
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    const small = await p.evaluate(() =>
      [...document.querySelectorAll('.handover-controls button, .handover-controls label, .mask-bar button')]
        .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 30 })
        .map((b) => b.className + ' ' + (b.textContent || '').slice(0, 20)),
    )
    expect(small, 'controls under 30px tall').toEqual([])
    await ctx.close()
  })
}
