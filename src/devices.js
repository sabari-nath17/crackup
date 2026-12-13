import { frames, viewports } from './catalog.js'

// All named displays use logical screen bounds. See study/dimensions.md for
// scales, sources and exceptions where the panel and render sizes differ.
const more = [
  ...viewports('Phones', 'phone', 'pt', [
    ['iPhone 18 Pro', 402, 874, 62, '6.3″ display · 3×'],
    ['iPhone 18 Pro Max', 440, 956, 62, '6.9″ display · 3×'],
    ['iPhone Duo Outer', 466, 678, 59, 'Closed cover · 3×'],
    ['iPhone Duo Inner', 951, 669, 59, 'Unfolded full screen · 3×'],
    ['iPhone 17', 402, 874, 62, '6.3″ display · 3×'],
    ['iPhone 17 Pro', 402, 874, 62, '6.3″ display · 3×'],
    ['iPhone 17 Pro Max', 440, 956, 62, '6.9″ display · 3×'],
    ['iPhone Air', 420, 912, 62, '6.5″ display · 3×'],
    ['iPhone 16 / 15 Pro', 393, 852, 55, 'iPhone 16 and iPhone 15 Pro'],
    ['iPhone 16 Plus / 15 Pro Max', 430, 932, 55, 'iPhone 16 Plus and iPhone 15 Pro Max'],
    ['iPhone 15 / 14 Pro', 393, 852, 55, 'iPhone 15 and iPhone 14 Pro'],
    ['iPhone 14 Plus / 13 Pro Max', 428, 926, 55, 'iPhone 14 Plus and iPhone 13 Pro Max'],
    ['iPhone 12 / 12 Pro', 390, 844, 47, 'iPhone 12 and iPhone 12 Pro'],
    ['iPhone 12 mini', 375, 812, 44, '5.4″ display · scaled from 3×'],
    ['iPhone 11 Pro Max', 414, 896, 44, '6.5″ display · 3×'],
    ['iPhone 8', 375, 667, 0, '4.7″ display · 2×'],
    ['iPhone 8 Plus', 414, 736, 0, '5.5″ display · scaled from 3×'],
  ]),
  ...viewports('Tablets', 'tablet', 'pt', [
    ['iPad Pro 13″', 1032, 1376, 30, 'M4 and M5'],
    ['iPad Pro 11″ M4', 834, 1210, 30, 'Also iPad Pro 11″ M5'],
    ['iPad Air 13″', 1024, 1366, 25, 'M2, M3 and M4'],
    ['iPad mini A20 Pro', 756, 1158, 47, '2026 · 2×'],
    ['iPad mini 6', 744, 1133, 22, '8.3″ · 6th generation'],
  ]),
  ...viewports('Watch', 'watch', 'pt', [
    ['Watch 42 mm', 187, 223, 38, 'Apple Watch Series 10–12'],
    ['Watch 42 mm (legacy)', 156, 195, 24, 'Apple Watch Series 1–3'],
    ['Watch 46 mm', 208, 248, 38, 'Apple Watch Series 10–12'],
    ['Apple Watch Ultra', 205, 251, 38, '49 mm · 1st generation'],
    ['Apple Watch Ultra 3 / 4', 211, 257, 44, 'Watch 49 mm · Ultra 3 and Apple Watch Ultra 4'],
  ]),
  ...viewports(
    'Web',
    'web',
    'px',
    [
      ['Web 4:3', 1024, 768],
      ['Web 16:9', 1536, 864],
      ['Web Long', 1440, 3200],
    ],
    'Generic CSS viewport',
  ),
  ...viewports('Desktop', 'desktop', 'pt', [
    ['Mac App', 1152, 740, 12, 'Generic macOS window'],
    ['iMac', 2240, 1260, 12, '24″ Retina 4.5K · 2× mode'],
    ['MacBook Air', 1470, 956, 12, 'MacBook Air 13″ · scaled mode'],
    ['MacBook Air 15″', 1710, 1107, 12, '15.3″ display · scaled mode'],
  ]),
]

export const devices = [...more, ...frames]
