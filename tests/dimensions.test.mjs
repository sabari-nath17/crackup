import test from 'node:test'
import assert from 'node:assert/strict'
import { frames } from '../src/catalog.js'
import { devices } from '../src/devices.js'

// Independent expected sizes grouped by logical dimensions. See study/dimensions.md.
const expected = [
  [
    'Phones',
    'phone',
    'pt',
    [
      [320, 568, 'Compact phone'],
      [375, 667, 'iPhone SE', 'iPhone 8'],
      [375, 812, 'iPhone 12 mini', 'iPhone 13 mini'],
      [390, 844, 'iPhone 12 / 12 Pro', 'iPhone 13 / 14'],
      [393, 852, 'iPhone 15 / 14 Pro', 'iPhone 15 Pro', 'iPhone 16 / 15 Pro'],
      [402, 874, 'iPhone 16 Pro', 'iPhone 17', 'iPhone 17 Pro', 'iPhone 18 Pro'],
      [414, 736, 'iPhone 8 Plus'],
      [414, 896, 'iPhone 11', 'iPhone 11 Pro Max'],
      [420, 912, 'iPhone Air'],
      [428, 926, 'iPhone 14 Plus / 13 Pro Max'],
      [430, 932, 'iPhone 15 Plus', 'iPhone 16 Plus / 15 Pro Max'],
      [440, 956, 'iPhone 16 Pro Max', 'iPhone 17 Pro Max', 'iPhone 18 Pro Max'],
      [466, 678, 'iPhone Duo Outer'],
      [951, 669, 'iPhone Duo Inner'],
    ],
  ],
  [
    'Phones',
    'phone',
    'px',
    [
      [344, 882, 'Foldable cover'],
      [360, 640, 'Android small'],
      [360, 800, 'Android standard'],
      [412, 915, 'Android large'],
      [432, 960, 'Android wide'],
      [844, 390, 'Phone landscape'],
    ],
  ],
  [
    'Tablets',
    'tablet',
    'pt',
    [
      [744, 1133, 'iPad mini', 'iPad mini 6'],
      [756, 1158, 'iPad mini A20 Pro'],
      [768, 1024, 'iPad classic'],
      [810, 1080, 'iPad 10.2″'],
      [820, 1180, 'iPad Air 11″'],
      [834, 1194, 'iPad Pro 11″'],
      [834, 1210, 'iPad Pro 11″ M4'],
      [1024, 1366, 'iPad Air 13″', 'iPad Pro 12.9″'],
      [1032, 1376, 'iPad Pro 13″'],
      [1194, 834, 'iPad landscape'],
    ],
  ],
  [
    'Tablets',
    'tablet',
    'px',
    [
      [768, 884, 'Foldable open'],
      [800, 1280, 'Android tablet'],
      [1280, 800, 'Tablet landscape'],
    ],
  ],
  [
    'Watch',
    'watch',
    'pt',
    [
      [136, 170, 'Watch 38 mm'],
      [156, 195, 'Watch 42 mm (legacy)'],
      [162, 197, 'Watch 40 mm'],
      [176, 215, 'Watch 41 mm'],
      [184, 224, 'Watch 44 mm'],
      [187, 223, 'Watch 42 mm'],
      [198, 242, 'Watch 45 mm'],
      [205, 251, 'Apple Watch Ultra', 'Watch 49 mm'],
      [208, 248, 'Watch 46 mm'],
      [211, 257, 'Apple Watch Ultra 3 / 4'],
    ],
  ],
  ['Watch', 'watch', 'px', [[192, 192, 'Round watch']]],
  [
    'Desktop',
    'desktop',
    'pt',
    [
      [1152, 740, 'Mac App'],
      [1470, 956, 'MacBook Air'],
      [1710, 1107, 'MacBook Air 15″'],
      [2240, 1260, 'iMac'],
    ],
  ],
  [
    'Desktop',
    'desktop',
    'px',
    [
      [1280, 800, 'Laptop 13″'],
      [1366, 768, 'Notebook'],
      [1512, 982, 'Laptop 14″'],
      [1600, 900, 'Desktop HD+'],
      [1728, 1117, 'Laptop 16″'],
      [1920, 1080, 'Desktop Full HD'],
      [2560, 1440, 'Desktop QHD'],
      [3440, 1440, 'Ultrawide'],
    ],
  ],
  [
    'Web',
    'web',
    'px',
    [
      [390, 844, 'Mobile web'],
      [640, 720, 'Small browser'],
      [768, 1024, 'Tablet browser'],
      [1024, 768, 'Narrow browser', 'Web 4:3'],
      [1280, 720, 'Laptop browser'],
      [1440, 900, 'Desktop browser'],
      [1440, 2400, 'Landing page'],
      [1440, 3200, 'Web Long'],
      [1536, 864, 'Web 16:9'],
      [1920, 1080, 'Wide browser'],
    ],
  ],
  [
    'TV',
    'tv',
    'px',
    [
      [1280, 720, 'TV HD'],
      [1920, 1080, 'TV Full HD'],
      [3840, 2160, 'TV 4K'],
    ],
  ],
  [
    'Widgets',
    'plain',
    'pt',
    [
      [158, 158, 'Small widget'],
      [338, 158, 'Medium widget'],
      [338, 354, 'Large widget'],
      [748, 356, 'Extra large widget'],
      [72, 72, 'Lock screen circle'],
      [160, 72, 'Lock screen banner'],
    ],
  ],
  [
    'Icons',
    'plain',
    'px',
    [
      [16, 16, 'Favicon'],
      [24, 24, 'Toolbar icon'],
      [32, 32, 'Menu icon'],
      [48, 48, 'Launcher icon'],
      [60, 60, 'Home screen icon'],
      [1024, 1024, 'App icon'],
    ],
  ],
]

const byName = new Map(devices.map((d) => [d.name, d]))

test('every picker frame is covered exactly once, including the base catalog', () => {
  const names = expected.flatMap(([, , , sizes]) => sizes.flatMap(([, , ...names]) => names))
  assert.deepEqual(devices.map((d) => d.name).sort(), names.sort())
  assert.equal(byName.size, devices.length)
  assert.deepEqual(devices.slice(-frames.length), frames)
})

for (const [category, kind, unit, sizes] of expected) {
  test(`${category} in ${unit} have the expected layout sizes, units, notes and usable radii`, () => {
    for (const [w, h, ...names] of sizes) {
      for (const name of names) {
        const d = byName.get(name)
        assert.ok(d, name)
        assert.deepEqual([d.w, d.h, d.unit, d.kind, d.category], [w, h, unit, kind, category], name)
        assert.match(d.note, unit === 'px' || name === 'Mac App' ? /^Generic / : /\S/, name)
        assert.ok(Number.isFinite(d.radius) && d.radius >= 0 && d.radius <= Math.min(w, h) / 2, name)
      }
    }
  })
}

test('picker notes distinguish generations and expand ambiguous names', () => {
  for (const [name, detail] of [
    ['iPhone SE', '2nd and 3rd'],
    ['Compact phone', 'iPhone SE 1st'],
    ['iPhone 13 / 14', 'iPhone 14'],
    ['iPhone 16 Plus / 15 Pro Max', 'iPhone 15 Pro Max'],
    ['iPad Pro 11″', '2018–2022'],
    ['iPad Pro 11″ M4', 'iPad Pro 11″ M5'],
    ['iPad mini', 'A17 Pro'],
    ['Watch 42 mm', 'Series 10–12'],
    ['Watch 42 mm (legacy)', 'Series 1–3'],
    ['Watch 49 mm', 'Ultra 2'],
    ['Apple Watch Ultra 3 / 4', 'Watch 49 mm'],
    ['MacBook Air', '13″'],
  ])
    assert.ok(byName.get(name).note.includes(detail), name)
})
