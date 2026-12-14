// Original artwork for the Visual direction demo, drawn in code as SVG. Every
// name, email and card number is fake sample data. Screens need raster pixels
// (handover images, redaction and Review read PNGs), so the browser rasterizes
// these with a canvas when the demo is created. Nothing here is a screenshot of
// a real product.
export const brand = '#5b3fd1'
const ink = '#1f1d2b'
const muted = '#6b6880'
const line = '#e4e1ee'
const page = '#f6f5fb'
const font = "Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const t = (x, y, s, size = 14, fill = ink, weight = 400, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`
const r = (x, y, w, h, rx, fill, stroke = 'none') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${font}">${body}</svg>`

// Fake people for the invoice table. The table is masked (RED-001) in every export.
export const samplePeople = [
  ['INV-1042', 'Jordan Example', 'jordan@example.test', '4000 •••• 0002', '$290.00', 'Paid'],
  ['INV-1041', 'Riley Sample', 'riley@example.test', '4000 •••• 0010', '$290.00', 'Paid'],
  ['INV-1040', 'Casey Placeholder', 'casey@example.test', '4000 •••• 0028', '$261.00', 'Overdue'],
  ['INV-1039', 'Morgan Demo', 'morgan@example.test', '4000 •••• 0036', '$290.00', 'Paid'],
  ['INV-1038', 'Alex Fictional', 'alex@example.test', '4000 •••• 0044', '$232.00', 'Paid'],
]

/** Pixel boxes on the 1280 × 800 desktop screen, shared with the annotations. */
export const desktopBoxes = {
  sidebar: [0, 0, 240, 800],
  planCard: [280, 104, 420, 200],
  upgrade: [304, 240, 164, 44],
  price: [560, 140, 124, 56],
  chart: [724, 104, 516, 200],
  filters: [1004, 344, 216, 34],
  tableHead: [280, 396, 960, 40],
  people: [404, 438, 556, 286],
}

function sidebar(active = 1) {
  const items = ['Overview', 'Billing', 'Team', 'Integrations', 'Settings']
  return (
    r(0, 0, 240, 800, 0, '#ffffff') +
    `<rect x="239" y="0" width="1" height="800" fill="${line}"/>` +
    `<circle cx="44" cy="44" r="14" fill="${brand}"/><circle cx="44" cy="44" r="6" fill="#ffffff"/>` +
    t(68, 50, 'Juniper', 19, ink, 700) +
    t(68, 66, 'sample workspace', 11, muted) +
    items
      .map((name, i) =>
        (i === active ? r(16, 104 + i * 46, 208, 38, 10, '#efeafd') : '') +
        r(32, 116 + i * 46, 14, 14, 4, i === active ? brand : '#c9c5d8') +
        t(58, 128 + i * 46, name, 15, i === active ? brand : ink, i === active ? 650 : 450),
      )
      .join('') +
    r(16, 712, 208, 64, 12, page) +
    t(32, 738, 'Need help?', 13, ink, 600) +
    t(32, 758, 'Docs and support', 12, muted)
  )
}
function header() {
  return (
    t(280, 56, 'Billing', 28, ink, 700) +
    r(860, 28, 260, 40, 10, '#ffffff', line) +
    `<circle cx="884" cy="48" r="7" fill="none" stroke="${muted}" stroke-width="2"/>` +
    t(900, 53, 'Search invoices', 14, muted) +
    `<circle cx="1210" cy="48" r="18" fill="#dcd5f6"/>` +
    t(1210, 54, 'JE', 13, brand, 700, 'middle')
  )
}
function planCard({ primary }) {
  const [x, y, w, h] = desktopBoxes.planCard
  return (
    r(x, y, w, h, 12, '#ffffff', line) +
    t(x + 24, y + 34, 'Current plan', 13, muted, 500) +
    t(x + 24, y + 76, 'Team · $29 per seat', 26, ink, 700) +
    t(x + 24, y + 106, '10 seats · renews 1 February 2027', 14, muted) +
    (primary
      ? r(304, 240, 164, 44, 10, brand) + t(386, 268, 'Upgrade plan', 15, '#ffffff', 650, 'middle')
      : r(304, 240, 164, 44, 10, '#ffffff', '#bdb8cf') + t(386, 268, 'Upgrade plan', 15, ink, 550, 'middle')) +
    t(492, 268, 'Compare plans', 15, brand, 550)
  )
}
function chartCard({ bars, barColor }) {
  const [x, y, w, h] = desktopBoxes.chart
  let plot = ''
  if (bars) {
    for (let i = 0; i < 30; i++) {
      const v = 30 + ((i * 37) % 53) + (i > 20 ? 18 : 0)
      plot += r(x + 28 + i * 15.6, y + 176 - v, 10, v, 3, barColor)
    }
  } else {
    const pts = Array.from({ length: 16 }, (_, i) => `${x + 28 + i * 30},${y + 160 - (20 + ((i * 29) % 47) + i * 2)}`)
    plot =
      `<polyline points="${pts.join(' ')}" fill="none" stroke="#9a96ab" stroke-width="3" stroke-linejoin="round"/>` +
      `<rect x="${x + 28}" y="${y + 176}" width="${w - 56}" height="1" fill="${line}"/>`
  }
  return (
    r(x, y, w, h, 12, '#ffffff', line) +
    t(x + 24, y + 34, 'Seats used this month', 13, muted, 500) +
    t(x + w - 24, y + 34, '8 of 10', 13, ink, 650, 'end') +
    plot
  )
}
function invoices() {
  const [x, y] = [280, 328]
  const cols = [304, 420, 600, 790, 1000, 1120]
  const head = ['Invoice', 'Customer', 'Email', 'Card', 'Amount', 'Status']
  return (
    r(x, y, 960, 440, 12, '#ffffff', line) +
    t(304, 368, 'Invoices', 18, ink, 700) +
    r(394, 352, 104, 22, 11, '#fff3d6') +
    t(446, 367, 'SAMPLE DATA', 11, '#8a5a00', 700, 'middle') +
    ['All', 'Paid', 'Overdue']
      .map((n, i) => r(1004 + i * 72, 344, 64, 34, 17, i ? '#ffffff' : '#efeafd', i ? line : 'none') + t(1036 + i * 72, 366, n, 13, i ? ink : brand, 600, 'middle'))
      .join('') +
    r(280, 396, 960, 40, 0, page) +
    head.map((h, i) => t(cols[i], 421, h, 12, muted, 650)).join('') +
    samplePeople
      .map((row, j) => {
        const ry = 438 + j * 57
        return (
          `<rect x="280" y="${ry + 56}" width="960" height="1" fill="${line}"/>` +
          row
            .map((cell, i) =>
              i === 5
                ? r(cols[i], ry + 17, cell === 'Paid' ? 52 : 74, 24, 12, cell === 'Paid' ? '#e3f6ea' : '#fde8e8') +
                  t(cols[i] + (cell === 'Paid' ? 26 : 37), ry + 33, cell, 12, cell === 'Paid' ? '#17733f' : '#a12a2a', 650, 'middle')
                : t(cols[i], ry + 34, cell, 14, i === 0 ? brand : ink, i === 0 || i === 4 ? 600 : 400),
            )
            .join('')
        )
      })
      .join('') +
    t(304, 752, 'Sample data: every person, email and card number above is fictional.', 12, muted)
  )
}
/** The Billing screen as first designed, or as built (the revision). */
export function desktopSvg({ built = false } = {}) {
  return svg(
    1280,
    800,
    r(0, 0, 1280, 800, 0, page) +
      sidebar() +
      header() +
      planCard({ primary: built }) +
      chartCard({ bars: built, barColor: '#a7a3b6' }) +
      invoices(),
  )
}
export function phoneSvg() {
  const cards = samplePeople
    .slice(0, 4)
    .map(([inv, , , , amount, status], i) => {
      const y = 492 + i * 74
      return (
        r(20, y, 350, 62, 12, '#ffffff', line) +
        t(36, y + 26, inv, 14, brand, 650) +
        t(36, y + 46, status === 'Paid' ? 'Paid · 1 Jan' : 'Overdue · 1 Dec', 12, muted) +
        t(354, y + 37, amount, 15, ink, 650, 'end')
      )
    })
    .join('')
  return svg(
    390,
    844,
    r(0, 0, 390, 844, 0, page) +
      t(195, 26, '9:41', 13, ink, 650, 'middle') +
      t(20, 82, 'Billing', 28, ink, 700) +
      `<circle cx="350" cy="72" r="16" fill="#dcd5f6"/>` +
      t(350, 77, 'JE', 12, brand, 700, 'middle') +
      r(20, 108, 350, 170, 12, '#ffffff', line) +
      t(36, 136, 'Current plan', 12, muted, 500) +
      t(36, 170, 'Team · $29 per seat', 21, ink, 700) +
      t(36, 194, '10 seats · renews 1 Feb 2027', 13, muted) +
      r(36, 216, 150, 42, 10, '#ffffff', '#bdb8cf') +
      t(111, 242, 'Upgrade plan', 14, ink, 550, 'middle') +
      r(20, 294, 350, 150, 12, '#ffffff', line) +
      t(36, 322, 'Seats used this month', 12, muted, 500) +
      `<polyline points="40,410 80,392 120,400 160,376 200,384 240,360 280,370 320,348 350,356" fill="none" stroke="#9a96ab" stroke-width="3" stroke-linejoin="round"/>` +
      t(20, 476, 'Invoices', 17, ink, 700) +
      cards +
      r(0, 784, 390, 60, 0, '#ffffff') +
      `<rect x="0" y="784" width="390" height="1" fill="${line}"/>` +
      ['Overview', 'Billing', 'Team'].map((n, i) => t(65 + i * 130, 818, n, 12, i === 1 ? brand : muted, 600, 'middle')).join(''),
  )
}
/** A calm finance moodboard: palette, type specimen, radius and spacing. */
export function moodboardSvg() {
  const swatches = [brand, '#8e7be6', '#dcd5f6', '#f6f5fb', ink, '#17733f']
  return svg(
    520,
    360,
    r(0, 0, 520, 360, 18, '#ffffff', line) +
      t(28, 44, 'Calm finance moodboard', 17, ink, 700) +
      t(28, 66, 'Original sample reference, drawn in code', 12, muted) +
      swatches.map((c, i) => r(28 + i * 78, 92, 66, 66, 14, c, c === '#f6f5fb' ? line : 'none')).join('') +
      swatches.map((c, i) => t(28 + i * 78, 176, c, 10, muted)).join('') +
      t(28, 254, 'Aa', 64, ink, 700) +
      t(130, 222, 'Inter, 600 for headings', 14, ink, 600) +
      t(130, 244, 'Inter, 400 for body at 16 / 24', 14, muted) +
      r(300, 206, 92, 56, 12, '#efeafd') +
      r(404, 206, 92, 56, 20, '#efeafd') +
      t(346, 280, '12 px', 11, muted, 500, 'middle') +
      t(450, 280, '20 px', 11, muted, 500, 'middle') +
      [8, 16, 24, 32].map((s, i) => r(28 + i * 60, 306, s, s, 3, brand)).join('') +
      t(270, 330, 'Spacing on an 8 px grid', 12, muted),
  )
}
/** A compact table reference: tight rows and left-aligned filters. */
export function tableRefSvg() {
  const rows = Array.from({ length: 6 }, (_, i) => {
    const y = 118 + i * 30
    return (
      `<rect x="24" y="${y + 29}" width="472" height="1" fill="${line}"/>` +
      r(36, y + 10, 60, 8, 4, '#c9c5d8') +
      r(140, y + 10, 120, 8, 4, '#dcd9e6') +
      r(420, y + 10, 52, 8, 4, i % 3 ? '#9be0b5' : '#f5b5b5')
    )
  }).join('')
  return svg(
    520,
    320,
    r(0, 0, 520, 320, 18, '#ffffff', line) +
      t(28, 42, 'Dense table pattern', 17, ink, 700) +
      t(28, 62, 'Filters sit left, under the title', 12, muted) +
      ['All', 'Paid', 'Overdue'].map((n, i) => r(28 + i * 70, 76, 62, 28, 14, i ? '#ffffff' : '#efeafd', i ? line : 'none') + t(59 + i * 70, 95, n, 12, i ? ink : brand, 600, 'middle')).join('') +
      rows +
      t(28, 300, '30 px rows, 12 px cell padding', 12, muted),
  )
}

/** Rasterize an SVG string to a PNG data URL with a canvas (browser only). */
export async function rasterize(markup, width, height) {
  const img = new Image()
  img.decoding = 'async'
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
  await img.decode()
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  c.getContext('2d').drawImage(img, 0, 0, width, height)
  return c.toDataURL('image/png')
}

/** Every image the demo needs, as PNG data URLs. */
export async function demoImages() {
  const [desktop, phone, moodboard, tableRef, built] = await Promise.all([
    rasterize(desktopSvg(), 1280, 800),
    rasterize(phoneSvg(), 390, 844),
    rasterize(moodboardSvg(), 520, 360),
    rasterize(tableRefSvg(), 520, 320),
    rasterize(desktopSvg({ built: true }), 1280, 800),
  ])
  return { desktop, phone, moodboard, tableRef, built }
}
