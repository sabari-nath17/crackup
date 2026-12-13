import { kit, rect, dot, text, center, right, button, icon, gradient, paper } from './layers.js'

const meta = kit(
  'Meta Horizon OS',
  () => 'https://developers.meta.com/vr/documentation/android-apps/ui-overview/',
  'meta ui sdk horizon os ui set quest vr xr spatial',
)
const plate = (w, h, r = 25) => gradient(rect(0, 0, w, h, '#343948', r, '#4d5361'), '#1b1e29', 76)
const blue = '#1467de',
  tint = '#364f77',
  light = '#c5ccda',
  surface = '#454b5a',
  accent = '#80c1ff'
const label = (s, x, y, w, size = 16, bold = true) => text(s, x, y, w, size, paper, bold)
const glyph = (symbol, x, y, size = 22) => icon(symbol, x, y, size, paper)
const action = (s, x, y, w, fill = blue) => button(s, x, y, w, 44, fill, paper, 22, 15)
const choice = (x, cy, on) => [
  dot(x, cy, 22, on ? accent : light),
  dot(x, cy, 18, '#282d3a'),
  on ? dot(x, cy, 12, accent) : [],
]

export const horizon = [
  meta(
    'Spatial button shelf',
    'ButtonShelf',
    'quick actions toolbar dock camera mic',
    plate(336, 80, 40),
    ['House', 'Compass', 'Camera', 'Mic', 'Settings'].map((symbol, i) => {
      const x = 40 + i * 64
      return [dot(x, 40, 52, i === 2 ? blue : surface), glyph(symbol, x - 12, 40, 24)]
    }),
  ),
  meta(
    'World invitation dialog',
    'SpatialIconDialog',
    'party friend invite multiplayer join decline',
    plate(346, 246),
    dot(173, 50, 56, tint),
    icon('Users', 159, 50, 28, accent),
    center('Join Kai’s room?', 17, 108, 312, 22, paper, true),
    center('Kai and 3 friends are exploring', 17, 140, 312, 15, light),
    center('the Lunar Gallery.', 17, 160, 312, 15, light),
    action('Decline', 18, 184, 150, surface),
    action('Join room', 178, 184, 150),
  ),
  meta(
    'Headset audio slider',
    'SpatialSliderLarge',
    'volume sound mixer adjust',
    plate(350, 116),
    glyph('Volume2', 20, 32),
    label('Headset volume', 53, 32, 208),
    right('65%', 265, 32, 65, 16, light, true),
    rect(20, 67, 310, 24, surface, 12),
    rect(20, 67, 202, 24, blue, 12),
    dot(222, 79, 32, paper),
  ),
  meta(
    'Quick settings tiles',
    'TextTileButton',
    'wifi brightness bluetooth settings grid',
    plate(350, 218),
    [
      ['Wifi', 'Studio Wi-Fi'],
      ['Sun', 'Brightness'],
      ['Scan', 'Room setup'],
      ['Lock', 'Privacy'],
    ].map(([symbol, s], i) => {
      const x = 14 + (i % 2) * 165,
        y = 14 + Math.floor(i / 2) * 100
      return [
        rect(x, y, 157, 90, i === 0 ? blue : surface, 17),
        glyph(symbol, x + 16, y + 27, 24),
        label(s, x + 16, y + 63, 132, 15),
      ]
    }),
  ),
  meta(
    'Explore side navigation',
    'SpatialSideNavItem',
    'library explore people saved sidebar navigation',
    plate(238, 294),
    label('Discover', 22, 34, 195, 21),
    [
      ['Compass', 'Explore'],
      ['Users', 'People'],
      ['Bookmark', 'Saved'],
      ['Clock', 'Recently visited'],
    ].map(([symbol, s], i) => {
      const cy = 87 + i * 54
      return [
        i === 0 ? rect(12, cy - 24, 214, 48, tint, 17) : [],
        glyph(symbol, 27, cy),
        label(s, 64, cy, 150, 16, !i),
      ]
    }),
    dot(205, 141, 9, accent),
  ),
  meta(
    'Immersion controls',
    'SpatialSwitch',
    'passthrough switch hand tracking toggle',
    plate(352, 184),
    label('Environment', 20, 32, 310, 19),
    [
      ['Passthrough', 'See the room around you'],
      ['Hand tracking', 'Use hands as controllers'],
    ].map(([s, hint], i) => {
      const cy = 81 + 63 * i
      return [
        label(s, 20, cy - 10, 226),
        text(hint, 20, cy + 12, 246, 14, light),
        rect(283, cy - 14, 49, 28, i ? surface : blue, 14),
        dot(i ? 297 : 318, cy, 22, paper),
      ]
    }),
  ),
  meta(
    'Space search results',
    'SpatialSearchBar',
    'search input recent worlds locations',
    plate(358, 196),
    rect(14, 14, 330, 50, '#171c29', 25, '#697484'),
    glyph('Search', 30, 39, 21),
    label('Gallery', 63, 39, 220, 16, false),
    icon('CircleX', 305, 39, 21, light),
    [
      ['Mountain', 'Lunar Gallery', '24 visitors'],
      ['Image', 'Gallery of light', '8 visitors'],
    ].map(([symbol, s, sub], i) => {
      const cy = 100 + i * 58
      return [
        rect(21, cy - 21, 42, 42, i ? '#6b426c' : tint, 12),
        glyph(symbol, 31, cy),
        label(s, 77, cy - 10, 220),
        text(sub, 77, cy + 11, 216, 13, light),
        icon('ChevronRight', 308, cy, 20, light),
      ]
    }),
  ),
  meta(
    'Voice channel dropdown',
    'SpatialIconDropdown',
    'voice chat microphone list audio input',
    plate(294, 232),
    rect(13, 13, 268, 48, surface, 17),
    glyph('Mic', 30, 37, 20),
    label('Party only', 63, 37, 159),
    glyph('ChevronUp', 244, 37, 19),
    ['Everyone', 'Party only', 'Mute microphone'].map((s, i) => {
      const cy = 94 + 50 * i
      return [
        i === 1 ? rect(13, cy - 22, 268, 44, tint, 15) : [],
        label(s, 30, cy, 201, 16, i === 1),
        i === 1 ? icon('Check', 241, cy, 22, accent) : [],
      ]
    }),
  ),
  meta(
    'Movement choice dialog',
    'SpatialChoiceListDialog',
    'radio selection comfort travel move',
    plate(336, 299),
    label('Movement style', 21, 35, 297, 21),
    ['Teleport', 'Smooth movement', 'Use world default'].map((s, i) => {
      const cy = 88 + i * 52
      return [choice(34, cy, i === 0), label(s, 61, cy, 246, 16, i === 0)]
    }),
    action('Apply', 18, 236, 300),
  ),
  meta(
    'Featured world card',
    'PrimaryCard',
    'world explore event spatial gallery artwork',
    plate(334, 262),
    gradient(rect(12, 12, 310, 155, '#5754af', 17), '#fd9785', 66),
    dot(248, 69, 65, '#ffdaa9'),
    dot(65, 78, 4, paper),
    dot(108, 90, 3, paper),
    dot(164, 41, 4, paper),
    icon('Mountain', 117, 111, 100, '#302952'),
    button('Live now', 24, 24, 83, 29, '#252638', paper, 14, 13),
    label('Sunset Peaks', 19, 201, 192, 19),
    icon('Users', 20, 231, 17, light),
    text('32 exploring', 45, 231, 144, 14, light),
    action('Visit', 223, 193, 93),
  ),
]
