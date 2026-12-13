import { hand, regular, uid, purple, black, project } from './model'
export function trails() {
  const items = []
  let offset = 0,
    group,
    link
  const add = (type, x, y, w, h, props = {}) =>
    items.push({ id: uid(), type, x: x + offset, y, w, h, group, link, ...props })
  const text = (text, x, y, fontSize, w, opts = {}) =>
    add('text', x, y, w, fontSize * 1.18, { text, fontSize, font: hand, fill: black, ...opts })
  const icon = (icon, x, y, s, opts = {}) => add('icon', x, y, s, s, { icon, stroke: black, ...opts })
  const rect = (x, y, w, h, radius, fill = 'none', stroke = black) =>
    add('rect', x, y, w, h, { radius, fill, stroke, strokeWidth: 1.4 })
  const art = (art, x, y, w, h, radius) =>
    add('icon', x, y, w, h, {
      art,
      radius,
      name: ['Pine Ridge', 'Mirror Lake', 'Alpine Pass'][art] + ' sketch',
    })
  const line = (x, y, w, h, stroke = black) => add('line', x, y, w, h, { stroke, strokeWidth: 1.4 })
  function bundle(fn, dest) {
    group = uid()
    link = dest
    fn()
    group = link = undefined
  }
  function circButton(name, x, y, dest) {
    bundle(() => {
      rect(x, y, 46, 46, 23, '#ffffff')
      icon(name, x + 10, y + 10, 26, { strokeWidth: 2 })
    }, dest)
  }
  function phone(id, x, name) {
    offset = x
    add('frame', 0, 0, 390, 844, {
      id,
      name,
      kind: 'phone',
      radius: 54,
      fill: '#ffffff',
      device: 'iPhone 13 / 14',
      status: true,
    })
  }
  function heading(title) {
    text(title, 22, 49, 62, 260, { bold: true })
    add('ink', 35, 114, title === 'Explore' ? 154 : 130, 23, {
      d: 'M1 19 Q58 -3 152 3 Q155 4 151 7 Q74 3 4 23 Z',
      vw: 155,
      vh: 23,
      fill: '#d9afff',
      converted: true,
    })
  }
  function tabs(saved) {
    line(14, 766, 362, 0)
    ;['Compass', 'Heart', 'UserRound'].forEach((name, i) =>
      bundle(() => {
        if (i === Number(saved)) rect(38 + i * 119, 775, 76, 51, 19, '#efe5ff', 'none')
        icon(name, 57 + i * 119, 782, 38)
      }, ['explore', 'saved', null][i]),
    )
  }
  const names = ['Pine Ridge', 'Mirror Lake', 'Alpine Pass'],
    meta = ['7.4 km  •  Moderate', '5.2 km  •  Easy', '11.8 km  •  Moderate']
  phone('explore', 0, 'Explore')
  heading('Explore')
  icon('CircleUserRound', 310, 67, 58, { strokeWidth: 1 })
  bundle(() => {
    rect(19, 152, 352, 47, 18)
    icon('Search', 36, 162, 27)
    text('Search trails', 74, 156, 28, 256, { fill: '#4a4853' })
  })
  ;[
    ['All', 19, 89],
    ['Easy', 123, 100],
    ['Moderate', 238, 133],
  ].forEach(([name, x, w], i) =>
    bundle(() => {
      rect(x, 220, w, 40, 20, i ? 'none' : '#ebdbff')
      text(name, x, 222, 28, w, { align: 'center' })
    }),
  )
  for (let i = 0; i < 2; i++) {
    let y = 285 + 239 * i
    bundle(
      () => {
        art(i, 19, y + 1, 352, 152, 17)
        rect(18, y, 354, 222, 18)
        text(names[i], 32, y + 148, 34, 240, { bold: true })
        icon('MapPin', 34, y + 188, 21)
        text(meta[i], 61, y + 181, 24, 279)
      },
      i ? undefined : 'details',
    )
    circButton('Heart', 315, y + 9, 'saved')
  }
  tabs(false)
  phone('details', 460, 'Trail details')
  art(0, 2, 52, 386, 364, 0)
  circButton('ChevronLeft', 18, 69, 'back')
  circButton('Heart', 326, 69, 'saved')
  text('Pine Ridge', 22, 417, 52, 340, { bold: true })
  bundle(() => {
    for (let i = 0; i < 5; i++)
      icon('Star', 25 + i * 25, 486, 21, i < 4 ? { fill: purple, stroke: purple } : {})
    text('(128)', 158, 482, 23, 120)
  })
  ;[
    ['MapPin', 'Distance', '7.4 km'],
    ['Mountain', 'Elevation', '+620 m'],
    ['Clock', 'Time', '2 h 45 m'],
  ].forEach(([ic, label, value], i) =>
    bundle(() => {
      const x = 10 + i * 124
      if (i) line(x - 2, 536, 0, 70, '#aaaaaf')
      icon(ic, x + 48, 528, 27)
      text(label, x, 553, 23, 124, { align: 'center' })
      text(value, x, 577, 26, 124, { align: 'center' })
    }),
  )
  text('About', 22, 618, 35, 230, { bold: true })
  ;[328, 296, 204].forEach((w, i) =>
    add('ink', 27, 665 + i * 23, w, 7, {
      vw: 330,
      vh: 7,
      d: 'M 1 4 Q 49 0 86 2 T180 1 L329 2 L328 5 L244 4 Q190 6 116 5 T1 7 Z',
      fill: '#96959e',
      converted: true,
    }),
  )
  bundle(() => {
    rect(17, 749, 356, 63, 23, purple, 'none')
    icon('Mountain', 107, 762, 36, { stroke: '#ffffff' })
    text('Start hike', 153, 757, 36, 176, { fill: '#ffffff', bold: true })
  }, 'saved')
  phone('saved', 920, 'Saved')
  heading('Saved')
  names.forEach((name, i) => {
    let y = 158 + 116 * i
    bundle(
      () => {
        art(i, 18, y + 1, 129, 96, 14)
        rect(17, y, 356, 98, 15)
        text(name, 155, y + 10, 30, 184, { bold: true })
        text(meta[i], 155, y + 51, 20, 175)
      },
      i ? undefined : 'details',
    )
    icon('Heart', 331, y + 35, 29, { fill: purple, stroke: purple })
  })
  tabs(true)
  offset = 0
  text('Tap to view', 289, -92, 39, 202, { fill: purple, bold: true, rotation: -7 })
  add('ink', 393, -43, 52, 54, {
    d: 'M1 0 Q39 0 46 45 L50 31 L52 33 L48 54 L32 40 L34 38 L43 46 Q35 5 1 3Z',
    vw: 52,
    vh: 54,
    fill: purple,
  })
  return project('Trail Finder', items)
}
