// Editable component families. Each composition is measured in logical pixels
// and expands to independent layers in its own local coordinate system.
const ink = '#24242c',
  gray = '#656572',
  pale = '#9999a7'
const paper = '#ffffff',
  cloud = '#f3f3f7',
  edge = '#dcdce6',
  dim = '#e8e8ef'
const violet = '#7842e5',
  lilac = '#eee7ff',
  blue = '#1969dc',
  sky = '#e8f1ff'
const green = '#209661',
  red = '#dc4056',
  orange = '#ce6719',
  teal = '#006e6b',
  mint = '#dcf5ed'
const modern = { color: violet, tint: lilac, radius: 22 }
const classic = { color: blue, tint: sky, radius: 10 }
const basic = { color: ink, tint: dim, radius: 5 }
const web = { color: teal, tint: mint, radius: 8 }
const counts = [2, 3, 4, 5]
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const rect = (x, y, w, h, radius = 0, fill = paper, stroke = fill, strokeWidth = 0) => ({
  type: 'rect',
  x,
  y,
  w,
  h,
  radius,
  fill,
  stroke,
  strokeWidth,
})
const panel = (x, y, w, h, radius = 12, fill = paper) => rect(x, y, w, h, radius, fill, edge, 1)
const dot = (x, y, d, fill) => ({ type: 'ellipse', x, y, w: d, h: d, fill })
const rule = (x, y, w) => rect(x, y, w, 1, 0, edge)
const divider = (x, y, h) => rect(x, y, 1, h, 0, edge)
const icon = (icon, x, y, size = 20, stroke = ink) => ({ type: 'icon', icon, x, y, w: size, h: size, stroke })
const text = (text, x, y, w, fontSize = 15, fill = ink, bold = false, align = 'left') => ({
  type: 'text',
  text,
  x,
  y,
  w,
  h: Math.ceil(fontSize * 1.25),
  fontSize,
  fill,
  bold,
  align,
})
const middle = (s, x, y, w, size, fill, bold) => text(s, x, y, w, size, fill, bold, 'center')
const right = (s, x, y, w, size, fill, bold) => text(s, x, y, w, size, fill, bold, 'right')
const layout = (w, h, ...parts) => ({ w, h, items: parts.flat(Infinity) })
const place = (part, x, y) => part.items.map((item) => ({ ...item, x: x + item.x, y: y + item.y }))
const family = (category, entries) => entries.map(([name, part]) => ({ category, name, ...part }))
const roundTool = (symbol, x, y, active = false) => [
  panel(x, y, 44, 44, 22, active ? violet : paper),
  icon(symbol, x + 11, y + 11, 22, active ? paper : ink),
]
const toolGroup = (symbols, x, y) => [
  panel(x, y, symbols.length * 44 + 4, 44, 22),
  symbols.map((s, i) => icon(s, x + 13 + i * 44, y + 11, 22)),
]

// Navigation
function searchBar(theme, w = 358) {
  const floating = theme === modern
  return layout(
    w,
    floating ? 44 : 40,
    panel(0, 0, w, floating ? 44 : 40, theme.radius, floating ? paper : cloud),
    icon('Search', 13, floating ? 12 : 10, 20, gray),
    text('Search', 42, floating ? 12 : 10, w - 88, 16, gray),
    icon(theme === basic ? 'SlidersHorizontal' : 'Mic', w - 32, floating ? 12 : 10, 20, gray),
  )
}

function navigation(theme, { large, search, pad, document } = {}) {
  const h = 52 + (large ? 48 : 0) + (search ? 52 : 0)
  return layout(
    390,
    h,
    rect(0, 0, 390, h, 0, theme === basic ? paper : '#fafafd'),
    pad
      ? [icon('PanelLeft', 16, 15, 22, blue), icon('ChevronLeft', 56, 15, 22, blue)]
      : [icon('ChevronLeft', 10, 14, 24, theme.color), text('Back', 35, 16, 70, 16, theme.color)],
    document
      ? [
          icon('FileText', 113, 15, 21, blue),
          text('Trip notes', 142, 15, 98, 17, ink, true),
          icon('CircleChevronDown', 240, 17, 18, gray),
          icon('Share', 314, 15, 21, blue),
        ]
      : large
        ? []
        : middle(pad ? 'Library' : 'Collection', 98, 15, 194, 17, ink, true),
    large ? text(pad ? 'Library' : 'Collection', 16, 49, 330, 32, ink, true) : [],
    pad
      ? icon(document ? 'Ellipsis' : 'SquarePen', 350, 14, 24, blue)
      : right('Edit', 302, 16, 70, 16, theme.color),
    search ? place(searchBar(theme), 16, h - 51) : [],
    rule(0, h - 1, 390),
  )
}

function topBar(mode, pad = false, tabs = false) {
  const large = mode === 'large',
    compact = mode === 'compact'
  const left = mode === 'left',
    two = mode === 'two' || left
  const h = (large ? 103 : 56) + (tabs ? 46 : 0)
  return layout(
    358,
    h,
    roundTool(pad ? 'PanelLeft' : 'ChevronLeft', 0, 6),
    large
      ? text(pad ? 'Workspace' : 'Albums', 4, 58, 330, 32, ink, true)
      : text(
          pad ? 'Workspace' : 'Albums',
          56,
          two ? 8 : compact ? 11 : 17,
          left || compact ? 197 : 190,
          compact ? 25 : 17,
          ink,
          true,
          left || compact ? 'left' : 'center',
        ),
    two
      ? text(pad ? 'Personal • 8 files' : '24 photos', 56, 31, 190, 13, gray, false, left ? 'left' : 'center')
      : [],
    toolGroup(pad ? ['Search', 'Plus'] : ['Plus', 'Ellipsis'], 266, 6),
    tabs
      ? [
          panel(0, h - 40, 358, 40, 20),
          rect(4, h - 36, 112, 32, 16, lilac),
          ['Recent', 'Shared', 'Starred'].map((s, i) => [
            icon(['Clock', 'Users', 'Star'][i], 17 + 118 * i, h - 29, 18, i ? gray : violet),
            text(s, 42 + 118 * i, h - 29, 76, 14, i ? gray : violet, !i),
          ]),
        ]
      : [],
  )
}

function pageDots(n, theme) {
  const padded = theme === modern
  const w = (n - 1) * 17 + 8 + (padded ? 28 : 0)
  return layout(
    w,
    padded ? 30 : 8,
    padded ? rect(0, 0, w, 30, 15, cloud) : [],
    repeat(n, (i) =>
      dot((padded ? 14 : 0) + 17 * i, padded ? 11 : 0, 8, i === Math.floor((n - 1) / 2) ? theme.color : pale),
    ),
  )
}

function bottomBar(mode) {
  if (mode === 'pages')
    return layout(
      358,
      44,
      toolGroup(['Undo2', 'Redo2'], 0, 0),
      place(pageDots(5, modern), 129, 7),
      toolGroup(['Share', 'SquarePen'], 266, 0),
    )
  if (mode === 'tools')
    return layout(
      358,
      44,
      roundTool('Trash2', 0, 0),
      toolGroup(['Folder', 'Tag', 'Share', 'Ellipsis'], 89, 0),
      roundTool('SquarePen', 314, 0, true),
    )
  return layout(
    358,
    44,
    place(searchBar(modern, mode === 'search' ? 358 : 304), mode === 'leading' ? 54 : 0, 0),
    mode === 'leading' ? roundTool('ListFilter', 0, 0) : [],
    mode === 'trailing' ? roundTool('Plus', 314, 0, true) : [],
  )
}

const tabLabels = ['Home', 'Library', 'Saved', 'Inbox', 'Profile']
const tabIcons = ['House', 'Library', 'Bookmark', 'Mail', 'UserRound']
function tabBar(n, theme, separated = false) {
  const floating = theme === modern
  const w = floating ? 358 : 390,
    h = floating ? 62 : 66
  const main = separated ? 286 : w,
    cell = (main - 8) / n
  return layout(
    w,
    h,
    panel(0, 0, main, h, floating ? 31 : 0),
    floating ? rect(4, 4, cell, 54, 27, lilac) : [],
    repeat(n, (i) => {
      const x = 4 + i * cell,
        color = i ? gray : theme.color
      return [
        icon(tabIcons[i], x + cell / 2 - 12, 9, 24, color),
        middle(tabLabels[i], x, 37, cell, 11, color, i === 0),
        i === 3 ? dot(x + cell / 2 + 8, 8, 8, red) : [],
      ]
    }),
    separated ? [panel(296, 0, 62, 62, 31), icon('Search', 315, 19, 24)] : [],
    floating ? [] : rect(142, 59, 106, 4, 2, ink),
  )
}
function padTabs(n) {
  const w = 358,
    cell = 350 / n
  return layout(
    w,
    44,
    panel(0, 0, w, 44, 17, cloud),
    rect(4, 4, cell, 36, 14, paper),
    repeat(n, (i) => middle(tabLabels[i], 4 + cell * i, 13, cell, 14, i ? gray : blue, !i)),
    divider(4 + cell * (n - 1), 13, 18),
  )
}
function toolStrip(n) {
  const tools = ['Share', 'Folder', 'Bookmark', 'Trash2', 'SquarePen']
  return layout(
    390,
    50,
    rect(0, 0, 390, 50, 0, '#fafafd'),
    rule(0, 0, 390),
    repeat(n, (i) => icon(tools[i], 20 + (i * 326) / (n - 1), 13, 24, blue)),
  )
}

function sidebar(mode) {
  const nested = mode === 'nested',
    floating = nested || mode === 'modern'
  const sections = mode !== 'list',
    theme = floating ? modern : classic
  const h = (sections ? 490 : 424) + (nested ? 96 : 0)
  const row = (s, glyph, y, depth = 0, selected = false, count) => {
    const x = 22 + 20 * depth
    return [
      selected ? rect(10, y, 266, 42, theme.radius - 2, theme.tint) : [],
      icon(glyph, x, y + 11, 20, theme.color),
      text(s, x + 32, y + 12, 130, 15, ink, selected),
      count ? right(count, 204, y + 12, 56, 14, gray) : [],
    ]
  }
  const start = sections ? 142 : 114,
    lower = start + (sections ? 162 : 132)
  return layout(
    286,
    h,
    panel(0, 0, 286, h, floating ? 24 : 0, floating ? paper : '#fafafd'),
    text('Library', 18, 18, 192, 24, ink, true),
    icon('PanelLeft', 243, 22, 22, theme.color),
    place(searchBar(theme, 256), 15, 60),
    sections
      ? [
          text('Favorites', 22, 117, 210, 13, gray, true),
          icon('ChevronDown', 244, 118, 16, gray),
          text('Locations', 22, lower - 25, 210, 13, gray, true),
          icon('ChevronDown', 244, lower - 25, 16, gray),
        ]
      : [],
    row('Recent', 'Clock', start, 0, true, '12'),
    row('Shared', 'Users', start + 44, 0, false, '3'),
    row('Starred', 'Star', start + 88),
    row('Projects', 'Folder', lower),
    nested
      ? [
          icon('ChevronDown', 242, lower + 11, 18),
          row('Design', 'FolderOpen', lower + 44, 1),
          row('Research', 'FileText', lower + 88, 2),
        ]
      : [],
    row('Downloads', 'Download', lower + (nested ? 132 : 44)),
    row('Trash', 'Trash2', lower + (nested ? 176 : 88)),
    rule(18, h - 49, 250),
    icon('FolderPlus', 22, h - 34, 20, theme.color),
    text('New folder', 54, h - 33, 190, 15, theme.color),
  )
}

// Selection, inputs and feedback
function segments(n, theme) {
  const labels = n === 2 ? ['List', 'Grid'] : ['Day', 'Week', 'Month', 'Year', 'All']
  const h = theme === modern ? 40 : 34,
    r = Math.min(h / 2, theme.radius)
  const cell = 352 / n
  return layout(
    358,
    h,
    rect(0, 0, 358, h, r, dim),
    rect(3, 3, cell, h - 6, r - 3, paper),
    repeat(n, (i) => [
      i > 1 ? divider(3 + cell * i, 9, h - 18) : [],
      middle(labels[i], 3 + cell * i, h / 2 - 8, cell, 13, i ? gray : theme.color, !i),
    ]),
  )
}
function slider(theme, fraction, symbols = false, ticks = false) {
  const x = symbols ? 37 : 0,
    width = 320 - 2 * x
  const modernStyle = theme === modern,
    thumb = modernStyle ? 34 : 26,
    h = modernStyle ? 8 : 4
  const pos = x + thumb / 2 + (width - thumb) * fraction
  return layout(
    320,
    32,
    symbols ? [icon('Volume1', 0, 5, 22, gray), icon('Volume2', 298, 5, 22, gray)] : [],
    rect(x, 16 - h / 2, width, h, h / 2, edge),
    rect(x, 16 - h / 2, pos - x, h, h / 2, theme.color),
    ticks
      ? repeat(9, (i) =>
          dot(x + thumb / 2 - 2 + (i * (width - thumb)) / 8, 14, 4, i / 8 <= fraction ? paper : gray),
        )
      : [],
    panel(pos - thumb / 2, 3, thumb, 26, 13),
  )
}
function sliders(theme, label, glyphs = false, ticks = false) {
  const states = theme === modern ? ['Max', 'Mid', 'Min'] : ['Mid', 'Min', 'Max']
  return states.map((state) => [
    label + ' (' + state + ')',
    slider(theme, { Min: 0, Mid: 0.5, Max: 1 }[state], glyphs, ticks),
  ])
}
function progress(theme) {
  return layout(
    320,
    theme === modern ? 8 : 4,
    rect(0, 0, 320, theme === modern ? 8 : 4, 2, dim),
    rect(0, 0, 192, theme === modern ? 8 : 4, 2, theme.color),
  )
}
function spinner(theme) {
  const n = theme === modern ? 10 : 8
  return layout(
    36,
    36,
    repeat(n, (i) => {
      const a = (2 * Math.PI * i) / n
      const x = 18 + Math.sin(a) * 13,
        y = 18 - Math.cos(a) * 13
      return {
        ...(theme === modern ? dot(x - 3, y - 3, 6, violet) : rect(x - 1.5, y - 4, 3, 8, 1.5, gray)),
        opacity: (i + 1) / n,
        rotation: (360 * i) / n,
      }
    }),
  )
}
function button(theme, solid, w = 132, symbol = false, title = 'Continue') {
  const color = solid ? paper : theme.color
  const r = Math.min(24, theme.radius)
  return layout(
    w,
    48,
    rect(0, 0, w, 48, r, solid ? theme.color : paper, theme.color, solid ? 0 : 1.5),
    symbol ? icon('Plus', title ? w / 2 - 68 : 13, 13, 22, color) : [],
    title ? middle(title, symbol ? 26 : 0, 14, symbol ? w - 26 : w, 16, color, true) : [],
  )
}
function stepper(theme) {
  const h = theme === modern ? 42 : 36
  return layout(
    110,
    h,
    panel(0, 0, 110, h, Math.min(theme.radius, h / 2), cloud),
    icon('Minus', 17, h / 2 - 10, 20, theme.color),
    divider(55, 8, h - 16),
    icon('Plus', 72, h / 2 - 10, 20, theme.color),
  )
}
function toggle(theme, on) {
  const w = theme === modern ? 60 : 52,
    knob = theme === modern ? 32 : 26
  return layout(
    w,
    32,
    rect(0, 0, w, 32, theme === basic ? 8 : 16, on ? (theme === basic ? ink : green) : '#c7c7d1'),
    rect(on ? w - knob - 3 : 3, 3, knob, 26, theme === basic ? 6 : 13, paper),
  )
}
function field(theme, mode, password = false) {
  const named = mode === 'named',
    filled = mode === 'filled'
  const w = 358,
    x = named ? 116 : 16
  return layout(
    w,
    48,
    panel(0, 0, w, 48, theme.radius, filled ? cloud : paper),
    named ? text(password ? 'Password' : 'Name', 16, 14, 96, 15, ink, true) : [],
    text(
      password ? '••••••••' : named ? 'Alex Morgan' : 'Enter text',
      x,
      14,
      w - x - 56,
      16,
      password || named ? ink : gray,
    ),
    password ? icon('EyeOff', 320, 14, 20, gray) : icon('CircleX', 322, 15, 18, pale),
  )
}
function stackedFields() {
  return layout(
    358,
    102,
    panel(0, 0, 358, 102, 22),
    icon('UserRound', 16, 16, 20, gray),
    text('Email address', 48, 16, 268, 16, gray),
    rule(48, 51, 310),
    icon('LockKeyhole', 16, 67, 20, gray),
    text('Password', 48, 67, 230, 16, gray),
    icon('Eye', 320, 67, 20, gray),
  )
}

// Rows use the same content model before and after swiping. The exposed
// action area shortens the row so every action remains independently editable.
function table(theme, style = 'regular', count = 1, move = false, actions = 0, left = false) {
  const tall = style === 'large',
    symbol = style === 'symbol',
    image = tall || theme === basic
  const h = tall ? 78 : theme === modern ? 58 : 54,
    size = tall ? 50 : 32,
    rowWidth = 358 - actions * 58
  const start = left ? actions * 58 : 0
  const x = start + (image || symbol ? size + 27 : 16)
  const end = start + rowWidth
  const labels = image
    ? ['Alex Morgan', 'Kai Lee', 'Jordan Fox']
    : symbol
      ? ['Notifications', 'Privacy', 'Appearance']
      : ['Favorites', 'Downloads', 'Archive']
  const icons = ['Bell', 'LockKeyhole', 'Sun']
  const swipes = left
    ? [
        ['MailOpen', blue],
        ['Pin', orange],
      ]
    : [
        ['Trash2', red],
        ['Archive', orange],
        ['Ellipsis', gray],
      ]
  return layout(
    358,
    h * count,
    panel(0, 0, 358, h * count, count > 1 ? theme.radius : 0),
    repeat(count, (i) => {
      const y = i * h,
        cy = y + h / 2
      return [
        i ? rule(x, y, 358 - x) : [],
        image
          ? [
              dot(start + 14, cy - size / 2, size, theme.tint),
              icon('UserRound', start + 14 + size / 4, cy - size / 4, size / 2, theme.color),
            ]
          : [],
        symbol
          ? [
              rect(start + 14, cy - 16, 32, 32, 8, [red, blue, violet][i]),
              icon(icons[i], start + 20, cy - 10, 20, paper),
            ]
          : [],
        text(
          labels[i],
          x,
          cy - (tall ? 21 : 10),
          end - x - (actions ? 12 : 39),
          tall && actions === 3 ? 14 : 15,
          ink,
          tall,
        ),
        tall ? text(['Design', 'Engineering', 'Marketing'][i], x, cy + 3, end - x - 32, 13, gray) : [],
        actions ? [] : icon(move ? 'Menu' : 'ChevronRight', end - 32, cy - 10, 20, pale),
        repeat(actions, (j) => {
          const [glyph, fill] = swipes[j],
            sx = left ? j * 58 : 358 - (j + 1) * 58
          return [rect(sx, y, 58, h, 0, fill), icon(glyph, sx + 18, cy - 11, 22, paper)]
        }),
      ]
    }),
  )
}
function tableFamily(style, suffix) {
  return [
    ['Table' + suffix, table(classic, style, 3)],
    ['Table Row' + suffix, table(classic, style)],
    [(suffix ? '' : ' ') + 'Table Row' + suffix + ' (Move)', table(classic, style, 1, true)],
    ...[1, 2, 3].map((n) => [
      'Table Row' + suffix + ' (' + n + ' Action' + (n > 1 ? 's' : '') + ')',
      table(classic, style, 1, false, n),
    ]),
  ]
}

// Calendars and wheels
function calendar(theme) {
  const compact = theme === web,
    w = compact ? 328 : 358,
    cell = (w - 22) / 7
  const dy = compact ? 37 : 42,
    h = 5 * dy + 99
  return layout(
    w,
    h,
    panel(0, 0, w, h, theme.radius),
    text('November 2026', 18, 17, 172, 17, ink, true),
    icon('ChevronDown', 166, 19, 17, theme.color),
    icon('ChevronLeft', w - 87, 16, 22, theme.color),
    icon('ChevronRight', w - 42, 16, 22, theme.color),
    ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((s, i) =>
      middle(s, 11 + cell * i, 56, cell, 13, gray, true),
    ),
    repeat(35, (i) => {
      const x = 11 + (i % 7) * cell,
        y = 81 + Math.floor(i / 7) * dy
      return [
        i === 17 ? rect(x + cell / 2 - 17, y, 34, 34, compact ? 7 : 17, theme.color) : [],
        middle(
          String(i < 30 ? i + 1 : i - 29),
          x,
          y + 7,
          cell,
          15,
          i === 17 ? paper : i >= 30 ? pale : i === 11 ? theme.color : ink,
          i === 11 || i === 17,
        ),
        i === 11 ? dot(x + cell / 2 - 2, y + 28, 4, theme.color) : [],
      ]
    }),
  )
}
function dateButtons(date, time) {
  const w = date && time ? 222 : date ? 128 : 86
  return layout(
    w,
    38,
    date ? [rect(0, 0, 128, 38, 9, cloud), middle('Nov 18, 2026', 0, 10, 128, 14, blue)] : [],
    time ? [rect(w - 86, 0, 86, 38, 9, cloud), middle('9:30 AM', w - 86, 10, 86, 14, blue)] : [],
  )
}
function picker(mode) {
  const columns = []
  if (mode !== 'time')
    columns.push([
      14,
      mode === 'date' ? 146 : 142,
      mode === 'date'
        ? ['September', 'October', 'November', 'December', 'January']
        : ['Mon Nov 16', 'Tue Nov 17', 'Wed Nov 18', 'Thu Nov 19', 'Fri Nov 20'],
    ])
  if (mode === 'date')
    columns.push(
      [160, 64, ['16', '17', '18', '19', '20']],
      [224, 112, ['2024', '2025', '2026', '2027', '2028']],
    )
  else {
    const x = mode === 'time' ? 70 : 157
    columns.push(
      [x, 55, ['7', '8', '9', '10', '11']],
      [x + 54, 55, ['20', '25', '30', '35', '40']],
      [x + 114, 63, ['', '', 'AM', 'PM', '']],
    )
  }
  return layout(
    358,
    192,
    panel(0, 0, 358, 192),
    rect(8, 77, 342, 38, 8, cloud),
    columns.map(([x, w, values]) =>
      values.map((s, i) =>
        s
          ? middle(
              s,
              x,
              14 + i * 35,
              w,
              i === 2 ? 17 : 15,
              i === 2 ? ink : i === 0 || i === 4 ? pale : gray,
              i === 2,
            )
          : [],
      ),
    ),
  )
}

// Dialogs, sheets and system input
function alertBox(theme, mode) {
  const prompt = mode === 'prompt',
    stacked = mode === 'stacked',
    single = mode === 'single'
  const triple = mode === 'triple',
    rows = triple ? 3 : stacked ? 2 : 1,
    floating = theme === modern
  const start = prompt ? 139 : 99,
    w = floating ? 318 : 300,
    h = start + rows * 46 + (floating ? 12 : 0)
  const title = prompt ? 'Rename folder' : single ? 'Changes saved' : 'Remove download?'
  const hint = prompt
    ? 'Enter a new name.'
    : single
      ? 'Your library is up to date.'
      : 'The original will stay in your library.'
  const labels = single
    ? ['OK']
    : triple
      ? ['Remove download', 'Delete everywhere', 'Cancel']
      : stacked
        ? ['Remove', 'Cancel']
        : ['Cancel', prompt ? 'Save' : 'Remove']
  return layout(
    w,
    h,
    panel(0, 0, w, h, floating ? 28 : theme.radius + 4),
    middle(title, 12, 19, w - 24, 18, ink, true),
    middle(hint, 10, 52, w - 20, 14, gray),
    prompt ? [panel(16, 82, w - 32, 39, 6, cloud), text('Travel notes', 27, 92, w - 54, 15)] : [],
    labels.map((s, i) => {
      const split = rows === 1 && !single,
        width = split ? w / 2 : w,
        x = split ? width * i : 0,
        y = start + (split ? 0 : i * 46)
      const destructive = s === 'Remove' || s === 'Delete everywhere'
      return [
        floating
          ? rect(
              x + (split && i ? 4 : 12),
              y,
              width - (split ? 16 : 24),
              40,
              20,
              destructive ? '#ffe8ed' : cloud,
            )
          : [rule(x, y, width), split && i ? divider(x, y, 46) : []],
        middle(
          s,
          x,
          y + (floating ? 10 : 13),
          width,
          16,
          destructive ? red : theme.color,
          s === 'Cancel' || s === 'Save',
        ),
      ]
    }),
  )
}
function actionSheet(theme) {
  const floating = theme === modern
  const options = [
    ['Camera', 'Take a photo'],
    ['Images', 'Photo library'],
    ['FolderOpen', 'Choose file'],
  ]
  return layout(
    358,
    270,
    panel(0, 0, 358, 204, theme.radius),
    middle('Add an attachment', 12, 16, 334, 14, gray, true),
    options.map(([glyph, label], i) => {
      const y = 48 + i * 52
      return [
        rule(12, y, 334),
        floating ? icon(glyph, 22, y + 15, 22, theme.color) : [],
        text(
          label,
          floating ? 58 : 0,
          y + 15,
          floating ? 270 : 358,
          17,
          theme.color,
          false,
          floating ? 'left' : 'center',
        ),
      ]
    }),
    panel(0, 214, 358, 56, theme.radius),
    middle('Cancel', 0, 231, 358, 17, theme.color, true),
  )
}
function auth(theme, state) {
  const success = state === 'success',
    finger = state === 'finger',
    c = success ? green : theme.color
  const modernUI = theme === modern
  return layout(
    176,
    166,
    panel(0, 0, 176, 166, theme.radius + 6, modernUI ? cloud : paper),
    modernUI ? dot(52, 18, 72, paper) : [],
    icon(success ? 'CircleCheck' : finger ? 'Fingerprint' : 'ScanFace', 60, 26, 56, c),
    middle(finger ? 'Touch ID' : 'Face ID', 8, 96, 160, 17, ink, true),
    middle(
      success ? 'Verified' : finger ? 'Touch to unlock' : modernUI ? 'Authenticating…' : 'Look at the screen',
      4,
      126,
      168,
      14,
      success ? green : gray,
    ),
  )
}
function sheet(mode) {
  const inspector = mode === 'inspector',
    form = mode === 'form',
    full = mode === 'full',
    wide = mode === 'page'
  const w = full ? 390 : inspector ? 308 : form ? 332 : 358,
    h = full ? 728 : wide ? 456 : inspector ? 372 : form ? 306 : 414
  const c = wide || form ? blue : violet,
    r = wide || form ? 14 : 26
  const title = inspector
    ? 'Inspector'
    : form
      ? 'New folder'
      : wide
        ? 'Documents'
        : full
          ? 'New note'
          : 'Move to folder'
  const body = full
    ? [
        text('Title', 22, 104, w - 44, 28, gray, true),
        text('Start writing…', 22, 155, w - 44, 17, pale),
        rule(16, h - 80, w - 32),
        toolGroup(['Type', 'CheckCheck', 'Paperclip', 'PencilLine'], 16, h - 65),
        roundTool('Mic', w - 60, h - 65),
      ]
    : form
      ? [
          text('Folder name', 20, 102, w - 40, 14, gray, true),
          panel(18, 130, w - 36, 46, 10),
          text('Untitled folder', 32, 144, w - 64, 15),
          text('Location', 20, 204, 160, 15),
          right('On my iPad', w - 160, 204, 114, 15, gray),
          icon('ChevronRight', w - 40, 202, 20, gray),
          rule(20, 240, w - 40),
          text('Add to favorites', 20, 256, w - 100, 15),
          place(toggle(classic, false), w - 72, 250),
        ]
      : inspector
        ? [
            text('Appearance', 18, 98, 248, 16, ink, true),
            ['Fill', 'Stroke', 'Shadow'].map((s, i) => [
              text(s, 18, 148 + i * 50, 130, 15),
              rule(18, 181 + i * 50, w - 36),
              i === 2
                ? place(toggle(modern, true), w - 78, 240)
                : rect(w - 48, 141 + i * 50, 28, 28, 8, i ? ink : lilac),
            ]),
            text('Opacity', 18, 299, 100, 15),
            right('80%', w - 98, 299, 80, 15, gray),
            rect(18, 340, w - 36, 6, 3, dim),
            rect(18, 340, 210, 6, 3, c),
            panel(214, 331, 32, 24, 12),
          ]
        : [
            place(searchBar(wide ? classic : modern, w - 36), 18, 97),
            ['Projects', 'Personal', 'Shared', 'Archive'].map((s, i) => [
              icon(i === 2 ? 'Users' : 'Folder', 22, 171 + i * 56, 22, c),
              text(s, 58, 172 + i * 56, 200, 16),
              icon('ChevronRight', w - 44, 171 + i * 56, 20, gray),
              rule(57, 210 + i * 56, w - 75),
            ]),
            wide ? [icon('FolderPlus', 22, 407, 22, blue), text('New folder', 58, 409, 180, 15, blue)] : [],
          ]
  return layout(
    w,
    h,
    panel(0, 0, w, h, r),
    rect(w / 2 - 22, 9, 44, 5, 2.5, edge),
    wide || form
      ? [text('Cancel', 14, 42, 68, 15, c), right('Done', w - 80, 42, 66, 15, c, true)]
      : [roundTool('X', 12, 29), roundTool('Check', w - 56, 29, true)],
    middle(title, 74, 40, w - 148, 17, ink, true),
    rule(0, 86, w),
    body,
  )
}
function keyboard(theme, numeric = false) {
  const floating = theme === modern
  const key = (s, x, y, w, h, special = false, glyph = false) => [
    rect(x, y, w, h, floating ? 10 : 5, special ? '#c7c8d3' : paper, '#b8bbc7', 0.7),
    glyph
      ? icon(s, x + w / 2 - 11, y + h / 2 - 11, 22)
      : middle(s, x, y + h / 2 - (s.length > 1 ? 9 : 13), w, s.length > 1 ? 14 : 20, ink),
  ]
  if (numeric)
    return layout(
      390,
      250,
      rect(0, 0, 390, 250, 14, dim),
      repeat(9, (i) => {
        const x = 6 + (i % 3) * 128,
          y = 7 + Math.floor(i / 3) * 55
        const letters = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'][i]
        return [
          rect(x, y, 122, 49, 10),
          middle(String(i + 1), x, y + 3, 122, 21),
          letters ? middle(letters, x, y + 29, 122, 10, gray, true) : [],
        ]
      }),
      key('0', 134, 172, 122, 49),
      icon('Delete', 312, 184, 24),
      rect(139, 237, 112, 5, 2.5, ink),
    )
  return layout(
    390,
    282,
    rect(0, 0, 390, 282, floating ? 16 : 0, dim),
    theme === basic
      ? [icon('Clipboard', 54, 10, 20), icon('Smile', 185, 10, 20), icon('Settings', 316, 10, 20)]
      : ['I', 'The', 'We'].map((s, i) => [middle(s, i * 130, 10, 130, 15), i ? divider(i * 130, 8, 22) : []]),
    ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row, r) =>
      [...row].map((s, i) => key(s, 195 - (row.length * 38 - 5) / 2 + 38 * i, 42 + r * 49, 33, 42)),
    ),
    key('ArrowBigUp', 6, 140, 45, 42, false, true),
    key('Delete', 339, 140, 45, 42, true, true),
    key('123', 6, 189, 61, 42, true),
    key('Smile', 73, 189, 43, 42, true, true),
    key('space', 122, 189, 169, 42),
    key('return', 297, 189, 87, 42, true),
    icon('Globe', 20, 246, 23, gray),
    icon('Mic', 347, 246, 23, gray),
    rect(139, 270, 112, 5, 2.5, ink),
  )
}

// General-purpose media and editing palettes
function media(video) {
  return layout(
    358,
    202,
    panel(0, 0, 358, 202, 8, cloud),
    dot(80, 36, 26, edge),
    [
      [18, 73, 102, 103, true],
      [120, 73, 104, 103, false],
      [194, 74, 60, 72, true],
      [254, 74, 86, 102, false],
    ].map(([x, y, w, h, flipY]) => ({ type: 'line', x, y, w, h, flipY, stroke: pale, strokeWidth: 2 })),
    video
      ? [
          dot(149, 61, 60, ink),
          icon('Play', 166, 76, 30, paper),
          rect(0, 164, 358, 38, 6, ink),
          icon('Volume2', 12, 174, 18, paper),
          rect(42, 181, 194, 4, 2, gray),
          rect(42, 181, 66, 4, 2, paper),
          dot(102, 177, 12, paper),
          text('0:34 / 1:40', 247, 175, 71, 12, paper),
          icon('Maximize', 328, 174, 17, paper),
        ]
      : [rect(12, 163, 334, 20, 4, cloud), rect(16, 166, 326, 2, 1, pale)],
  )
}
function contextMenu() {
  return layout(
    240,
    213,
    panel(0, 0, 240, 213, 14),
    ['Copy', 'Duplicate', 'Rename', 'Share', 'Delete'].map((s, i) => [
      i ? rule(12, 42 * i, 216) : [],
      text(s, 16, 12 + 42 * i, 160, 15, i === 4 ? red : ink),
      icon(['Copy', 'Files', 'Pencil', 'Share', 'Trash2'][i], 204, 11 + 42 * i, 19, i === 4 ? red : ink),
    ]),
  )
}
function activity() {
  return layout(
    358,
    340,
    panel(0, 0, 358, 340, 18, cloud),
    rect(18, 17, 46, 46, 10),
    icon('FileText', 29, 28, 24),
    text('Trip notes', 78, 20, 196, 16, ink, true),
    text('Document • 24 KB', 78, 43, 200, 13, gray),
    icon('CircleX', 312, 25, 24, gray),
    rule(0, 80, 358),
    ['Message', 'Mail', 'Save', 'Nearby'].map((s, i) => [
      rect(20 + i * 84, 96, 64, 58, 15),
      icon(['MessageCircle', 'Mail', 'FolderDown', 'Radio'][i], 38 + i * 84, 111, 28),
      middle(s, 14 + 84 * i, 162, 76, 12),
    ]),
    panel(14, 194, 330, 132, 12),
    ['Copy link', 'Add to favorites', 'Print'].map((s, i) => [
      text(s, 28, 207 + 44 * i, 200, 15),
      icon(['Link', 'Star', 'Printer'][i], 307, 206 + 44 * i, 19),
      i ? rule(28, 194 + 44 * i, 306) : [],
    ]),
  )
}
function drawingTools() {
  return layout(
    358,
    90,
    panel(0, 0, 358, 90, 18),
    icon('Undo2', 12, 12, 20),
    icon('Redo2', 47, 12, 20, pale),
    divider(81, 14, 59),
    rect(93, 8, 39, 72, 12, cloud),
    ['PenTool', 'Pencil', 'Highlighter', 'Eraser', 'Lasso', 'Ruler'].map((s, i) => [
      icon(s, 101 + i * 42, 20, 23),
      rect(101 + 42 * i, 58, 22, i === 2 ? 9 : 4, 2, [ink, gray, orange, pale, edge, edge][i]),
    ]),
    dot(13, 46, 26, violet),
    dot(43, 46, 26, ink),
  )
}

// A responsive web kit at its narrow breakpoint
const brand = (x, y, dark = false) => [
  icon('Layers', x, y, 24, dark ? mint : teal),
  text('Forma', x + 31, y, 86, 19, dark ? paper : ink, true),
]
const webAction = (s, x, y, w) => [rect(x, y, w, 40, 8, teal), middle(s, x, y + 11, w, 14, paper, true)]
const webLinks = (y, dark = false) =>
  ['Overview', 'Work', 'Pricing', 'Help'].map((s, i) => [
    middle(s, 8 + i * 93, y, 93, 14, dark ? paper : i ? gray : teal, !i),
    i ? [] : rect(20, y + 26, 70, 3, 1, dark ? mint : teal),
  ])
function webMenu(mode) {
  const h = [64, 108, 108, 278][mode]
  return layout(
    390,
    h,
    rect(0, 0, 390, h, 0, mode === 2 ? ink : paper),
    brand(16, 20, mode === 2),
    rule(0, h - 1, 390),
    mode === 0
      ? [
          text('Sign in', 202, 22, 66, 15, teal, true),
          webAction('Join', 266, 12, 63),
          icon('Menu', 350, 20, 24),
        ]
      : mode === 1
        ? [
            icon('Search', 303, 21, 21),
            icon('ShoppingBag', 346, 21, 21),
            dot(364, 15, 10, teal),
            webLinks(70),
          ]
        : mode === 2
          ? [
              icon('Bell', 302, 20, 22, paper),
              dot(340, 14, 36, mint),
              middle('AM', 340, 24, 36, 12, teal, true),
              webLinks(70, true),
            ]
          : [
              icon('X', 350, 20, 24),
              ['Overview', 'Work', 'Pricing'].map((s, i) => [
                rule(16, 60 + i * 50, 358),
                text(s, 20, 77 + i * 50, 260, 15, ink, true),
                icon('ChevronDown', 344, 75 + i * 50, 20, gray),
              ]),
              webAction('Get started', 16, 220, 358),
            ],
  )
}
function webHeader(dark) {
  return dark
    ? layout(
        390,
        318,
        rect(0, 0, 390, 318, 0, ink),
        icon('Layers', 167, 27, 56, mint),
        middle('A home for your work', 12, 109, 366, 29, paper, true),
        middle('Publish your portfolio in minutes.', 16, 161, 358, 16, mint),
        rect(74, 209, 242, 46, 8, mint),
        middle('Create a portfolio', 74, 222, 242, 15, ink, true),
        middle('Explore examples', 50, 273, 290, 14, paper),
      )
    : layout(
        390,
        282,
        rect(0, 0, 390, 282, 0, mint),
        text('FORMA STUDIO', 22, 24, 250, 12, teal, true),
        text('Design together.', 20, 55, 350, 35, ink, true),
        text('Share with anyone.', 20, 96, 350, 35, ink, true),
        text('Plan, review and publish in one place.', 22, 161, 350, 16, teal),
        webAction('Get started', 22, 213, 145),
        icon('CirclePlay', 190, 223, 20, teal),
        text('Watch demo', 220, 224, 136, 14, teal, true),
      )
}
function featureCard() {
  return layout(
    332,
    226,
    panel(0, 0, 332, 226, 16),
    rect(20, 20, 48, 48, 12, mint),
    icon('MessagesSquare', 31, 31, 26, teal),
    text('Live feedback', 20, 86, 292, 21, ink, true),
    text('Collect comments from your team', 20, 126, 292, 15, gray),
    text('directly on each design.', 20, 148, 292, 15, gray),
    text('See how it works', 20, 186, 138, 14, teal, true),
    icon('ArrowRight', 158, 185, 18, teal),
  )
}
function planCard() {
  return layout(
    332,
    356,
    rect(0, 0, 332, 356, 16, paper, teal, 2),
    text('Studio', 20, 22, 160, 20, ink, true),
    rect(216, 19, 96, 28, 14, mint),
    middle('Popular', 216, 25, 96, 13, teal, true),
    text('$18', 20, 68, 88, 34, ink, true),
    text('per month', 106, 85, 180, 15, gray),
    rule(20, 131, 292),
    ['Unlimited projects', 'Five editors', 'Custom domain'].map((s, i) => [
      icon('Check', 20, 153 + 39 * i, 21, teal),
      text(s, 53, 154 + 39 * i, 250, 15),
    ]),
    webAction('Choose Studio', 20, 291, 292),
  )
}
function webField(label = 'Email', hint = 'you@example.com', password = false) {
  return layout(
    300,
    72,
    text(label, 0, 0, 300, 14, ink, true),
    panel(0, 26, 300, 46, 8),
    text(hint, 14, 39, 245, 15, gray),
    password ? icon('EyeOff', 264, 40, 18, gray) : [],
  )
}
function dropdown(open) {
  return layout(
    300,
    open ? 208 : 46,
    rect(0, 0, 300, 46, 8, paper, open ? teal : edge, open ? 1.5 : 1),
    text('Editor', 15, 14, 225, 15),
    icon(open ? 'ChevronUp' : 'ChevronDown', 264, 13, 20, teal),
    open
      ? [
          panel(0, 54, 300, 154, 8),
          rect(6, 60, 288, 46, 6, mint),
          ['Editor', 'Commenter', 'Viewer'].map((s, i) =>
            text(s, 18, 74 + i * 48, 220, 15, i ? ink : teal, !i),
          ),
          icon('Check', 262, 73, 20, teal),
        ]
      : [],
  )
}
function accountForm(signup) {
  const offset = signup ? 90 : 0
  return layout(
    348,
    426 + offset,
    panel(0, 0, 348, 426 + offset, 16),
    text(signup ? 'Create account' : 'Welcome back', 24, 24, 300, 24, ink, true),
    text(signup ? 'Start a new workspace.' : 'Sign in to your workspace.', 24, 66, 300, 14, gray),
    signup ? place(webField('Full name', 'Alex Morgan'), 24, 104) : [],
    place(webField(), 24, 104 + offset),
    place(webField('Password', '••••••••', true), 24, 194 + offset),
    panel(24, 288 + offset, 16, 16, 4),
    text(signup ? 'I agree to the terms of use' : 'Remember me', 48, 288 + offset, signup ? 260 : 132, 13),
    signup ? [] : right('Forgot password?', 180, 288, 144, 13, teal, true),
    webAction(signup ? 'Sign up' : 'Sign in', 24, 328 + offset, 300),
    middle(
      signup ? 'Already registered? Sign in' : 'New to Forma? Sign up',
      24,
      388 + offset,
      300,
      13,
      teal,
      true,
    ),
  )
}
function footer(dark) {
  return dark
    ? layout(
        390,
        256,
        rect(0, 0, 390, 256, 0, ink),
        brand(20, 23, true),
        ['Product', 'Company', 'Support'].map((title, i) => [
          text(title, 20 + 124 * i, 78, 112, 14, mint, true),
          text(['Features', 'About', 'Contact'][i], 20 + 124 * i, 111, 112, 14, paper),
          text(['Pricing', 'Careers', 'Help center'][i], 20 + 124 * i, 142, 112, 14, paper),
        ]),
        rule(20, 187, 350),
        text('© 2026 Forma', 20, 209, 190, 13, paper),
        icon('Globe', 300, 207, 20, mint),
        icon('Mail', 343, 207, 20, mint),
      )
    : layout(
        390,
        130,
        rect(0, 0, 390, 130),
        rule(0, 0, 390),
        brand(16, 22),
        ['About', 'Terms', 'Privacy'].map((s, i) => middle(s, 151 + 76 * i, 26, 76, 14, gray)),
        text('© 2026 Forma', 16, 87, 190, 13, gray),
        icon('Globe', 265, 85, 18, teal),
        text('English', 291, 86, 77, 14, teal),
      )
}

// Two adjacent tool clusters keep navigation and document actions separate.
function duoTools(n) {
  const groups =
    n === 3
      ? [['ChevronLeft'], ['Share', 'Ellipsis']]
      : n === 4
        ? [
            ['Undo2', 'Redo2'],
            ['Share', 'Plus'],
          ]
        : [
            ['ChevronLeft', 'Undo2', 'Redo2'],
            ['Search', 'Plus', 'Share', 'Ellipsis'],
          ]
  return layout(
    390,
    60,
    rect(0, 0, 390, 60, 0, cloud),
    toolGroup(groups[0], 10, 8),
    divider(195, 11, 38),
    toolGroup(groups[1], 376 - groups[1].length * 44, 8),
  )
}
function duoTabs(n) {
  const left = Math.ceil(n / 2),
    right = n - left
  return layout(
    390,
    64,
    panel(0, 0, 188, 64, 24),
    panel(202, 0, 188, 64, 24),
    rect(5, 5, 178 / left, 54, 20, lilac),
    repeat(n, (i) => {
      const first = i < left,
        cell = 178 / (first ? left : right),
        x = (first ? 5 : 207) + (first ? i : i - left) * cell
      return [
        icon(tabIcons[i], x + cell / 2 - 11, 10, 22, i ? gray : violet),
        middle(tabLabels[i], x, 37, cell, 11, i ? gray : violet, !i),
      ]
    }),
  )
}

// Keep inventory order, capitalization and label spacing for catalog matching.
const phone27 = family('iOS 27', [
  ['Toolbar Top (Default)', topBar('default')],
  ['Toolbar Top (Title 2 lines)', topBar('two')],
  ['Toolbar Top (Title 2 lines left)', topBar('left')],
  ['Toolbar Top (Large title)', topBar('large')],
  ['Toolbar Top (Compact large)', topBar('compact')],
  ['Toolbar Bottom (Buttons)', bottomBar('tools')],
  ['Toolbar Bottom (Search)', bottomBar('search')],
  ['Toolbar Bottom (Search + Trailing)', bottomBar('trailing')],
  ['Toolbar Bottom (Search + Leading)', bottomBar('leading')],
  ['Toolbar Bottom (Buttons + Page dots)', bottomBar('pages')],
  ...counts.map((n) => ['Tab Bar (' + n + ' tabs)', tabBar(n, modern)]),
  ...counts.map((n) => ['Tab Bar (' + n + ' tabs separated)', tabBar(n, modern, true)]),
  ...counts.map((n) => ['Segmented Controls (' + n + ' Buttons)', segments(n, modern)]),
  ...sliders(modern, 'Slider'),
  ...sliders(modern, 'Slider + Symbol', true),
  ...sliders(modern, 'Slider Ticked + Symbol', true, true),
  ['Progress Bar', progress(modern)],
  ['Progress Indicator', spinner(modern)],
  ['Solid Button (Full Width)', button(modern, true, 358)],
  ['Button (Full Width)', button(modern, false, 358)],
  ['Solid Button + Symbol (Full Width)', button(modern, true, 358, true, 'Add to library')],
  ['Solid Button ', button(modern, true)],
  ['Button ', button(modern, false)],
  ['Solid Symbol Button ', button(modern, true, 48, true, '')],
  ['Symbol Button ', button(modern, false, 48, true, '')],
  ['Search Textfield', searchBar(modern, 328)],
  ['Textfield', field(modern)],
  ['Textfield (Stacked)', stackedFields()],
  ['Stepper', stepper(modern)],
  ['Toggle (On)', toggle(modern, true)],
  ['Toggle (Off)', toggle(modern, false)],
  ['Action Sheet', actionSheet(modern)],
  ['Alert Stacked', alertBox(modern, 'stacked')],
  ['Alert (Side-by-Side)', alertBox(modern, 'pair')],
  ['Face ID (Authenticating)', auth(modern, 'face')],
  ['Face ID (Success)', auth(modern, 'success')],
  ['Date Picker', calendar(modern)],
  ['Table ', table(modern, 'regular', 3)],
  ['Table (Large)', table(modern, 'large', 3)],
  ['Table Row', table(modern)],
  ['Table Row (Move)', table(modern, 'regular', 1, true)],
  ...['Regular', 'Tall'].flatMap((style) =>
    ['Left', 'Right'].map((side) => [
      'Table Row (' + style + ', ' + side + ' Actions)',
      table(modern, style === 'Tall' ? 'large' : 'regular', 1, false, 2, side === 'Left'),
    ]),
  ),
  ['Page Control (2 Dots)', pageDots(2, modern)],
  ['Page Controls (5 Dots)', pageDots(5, modern)],
  ['Sheet (Full Screen)', sheet('full')],
  ['Sheet (Inspector)', sheet('inspector')],
  ['Keyboard', keyboard(modern)],
  ['Numeric Keyboard', keyboard(modern, true)],
])

const pad18 = family('iPadOS 18', [
  ['Navigation Bar', navigation(classic, { pad: true })],
  ['Navigation Bar (Large)', navigation(classic, { pad: true, large: true })],
  ['Navigation Bar & Search', navigation(classic, { pad: true, search: true })],
  ['Navigation Bar (Large) & Search', navigation(classic, { pad: true, large: true, search: true })],
  ['Navigation Bar (Document)', navigation(classic, { pad: true, document: true })],
  ...counts.map((n) => ['Tab Bar (' + n + ' Tabs)', padTabs(n)]),
  ['Sidebar (List)', sidebar('list')],
  ['Sidebar (Sections)', sidebar('sections')],
  ['Page Sheet', sheet('page')],
  ['Form Sheet', sheet('form')],
])

const phone18 = family('iOS 18', [
  ['Navigation Bar', navigation(classic)],
  ['Navigation Bar (Large Title)', navigation(classic, { large: true })],
  ['Navigation Bar & Search', navigation(classic, { search: true })],
  ['Navigation Bar (Large Title) & Search', navigation(classic, { large: true, search: true })],
  ...counts.map((n) => ['Tab bar (' + n + ' tabs)', tabBar(n, classic)]),
  ...counts.map((n) => ['Toolbar (' + n + ' Items)', toolStrip(n)]),
  ...counts.map((n) => ['Segmented Control (' + n + ' Buttons)', segments(n, classic)]),
  ...sliders(classic, 'Slider'),
  ...sliders(classic, 'Slider - Glyphs', true),
  ['Progress Bar', progress(classic)],
  ['Progress Spinner', spinner(classic)],
  ['Button', button(classic, false)],
  ['Solid Button', button(classic, true)],
  ['Button (Full Width)', button(classic, false, 358)],
  ['Solid Button (Full Width)', button(classic, true, 358)],
  ['Search Bar', searchBar(classic)],
  ['Text Field (Background)', field(classic, 'filled')],
  ['Password Field (Background)', field(classic, 'filled', true)],
  ['Text Field', field(classic)],
  ['Text Field (Named)', field(classic, 'named')],
  ['Password Field (Named)', field(classic, 'named', true)],
  ['Page Indicator', pageDots(4, classic)],
  ['Stepper', stepper(classic)],
  ['Switch (Off)', toggle(classic, false)],
  ['Switch (On)', toggle(classic, true)],
  ['Date Button', dateButtons(true, false)],
  ['Time Button', dateButtons(false, true)],
  ['Date & Time Buttons', dateButtons(true, true)],
  ['Date Picker', picker('date')],
  ['Time Picker', picker('time')],
  ['Date & Time Pickers', picker('both')],
  ...tableFamily('regular', ''),
  ...tableFamily('large', ' (Large)'),
  ...tableFamily('symbol', ' (Symbols)'),
  ['Alert', alertBox(classic, 'pair')],
  ['Alert (Text Field)', alertBox(classic, 'prompt')],
  ['Alert (3 Buttons)', alertBox(classic, 'triple')],
  ['Action Sheet', actionSheet(classic)],
  ['Face ID', auth(classic, 'face')],
  ['Face ID (Success)', auth(classic, 'success')],
  ['Touch ID', auth(classic, 'finger')],
  ['Keyboard', keyboard(classic)],
])

const basics = family('Basics', [
  ['Button', button(basic, false)],
  ['Solid Button', button(basic, true)],
  ['Slider', slider(basic, 0.6)],
  ['Switch (on)', toggle(basic, true)],
  ['Switch (off)', toggle(basic, false)],
  ['Stepper', stepper(basic)],
  ['Image', media(false)],
  ['Video', media(true)],
  ['Context Menu', contextMenu()],
  ['Search Bar', searchBar(basic)],
  ['Segmented Control (2)', segments(2, basic)],
  ['Segmented Control (3)', segments(3, basic)],
  ['Alert', alertBox(basic, 'single')],
  ['Confirm', alertBox(basic, 'pair')],
  ['Prompt', alertBox(basic, 'prompt')],
  ['Action Sheet', actionSheet(basic)],
  ['Activity View Controller', activity()],
  ['Face ID', auth(basic, 'face')],
  ['Table View', table(basic, 'regular', 3)],
  ['Table Cell', table(basic)],
  ['Pencil Kit', drawingTools()],
  ['Text Input', field(basic)],
  ['Password', field(basic, 'plain', true)],
  ['Rounded Button', button({ ...basic, radius: 24 }, false, 164)],
  ['Navigation Bar', navigation(basic)],
  ['Navigation Bar (large)', navigation(basic, { large: true })],
  ['Tab Bar', tabBar(4, basic)],
  ['Keyboard', keyboard(basic)],
])

const webKit = family('Web kit', [
  ...repeat(4, (i) => ['Navigation Menu ' + (i + 1), webMenu(i)]),
  ['Header 1', webHeader(false)],
  ['Header 2', webHeader(true)],
  ['Feature Card', featureCard()],
  ['Plan Card', planCard()],
  ['Button', button(web, false, 148, false, 'Learn more')],
  ['Solid Button', button(web, true, 148, false, 'Get started')],
  ['Text Field', webField()],
  ['Date Picker', calendar(web)],
  ['Dropdown Picker', dropdown(false)],
  ['Dropdown Picker - Expanded', dropdown(true)],
  ['Sign In Form', accountForm(false)],
  ['Sign Up Form', accountForm(true)],
  ['Footer 1', footer(false)],
  ['Footer 2', footer(true)],
])

const pad27 = family('iPadOS 27', [
  ['Toolbar (2 lines)', topBar('two', true)],
  ['Toolbar (2 lines left)', topBar('left', true)],
  ['Toolbar (Large Title)', topBar('large', true)],
  ['Toolbar (Compact Large)', topBar('compact', true)],
  ['Tab Bar (Title 2 Lines)', topBar('two', true, true)],
  ['Tab Bar (Title 2 Lines Left)', topBar('left', true, true)],
  ['Tab Bar (Large Title)', topBar('large', true, true)],
  ['Tab Bar (Compact Large)', topBar('compact', true, true)],
  ['Sidebar', sidebar('modern')],
  ['Sidebar (Multilevel Hierarchy)', sidebar('nested')],
  ['Sheet', sheet('pad')],
])

const duo = family('iPhone Duo', [
  [
    'Status Bar',
    layout(
      390,
      42,
      text('9:41', 20, 11, 72, 16, ink, true),
      icon('Navigation', 71, 13, 15),
      rect(165, 10, 60, 22, 11, ink),
      icon('Signal', 290, 11, 20),
      icon('Wifi', 318, 11, 20),
      icon('BatteryFull', 346, 9, 24),
    ),
  ],
  ...[3, 4, 7].map((n) => ['Toolbar (' + n + ' items)', duoTools(n)]),
  ...[3, 4, 5].map((n) => ['Tab Bar (' + n + ' tabs)', duoTabs(n)]),
])

export const sets = [...phone27, ...pad18, ...phone18, ...basics, ...webKit, ...pad27, ...duo]
