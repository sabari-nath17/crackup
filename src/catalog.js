// Dimensions are full layout bounds. Radii are editable design approximations.
export function viewports(category, kind, unit, sizes, defaultNote) {
  return sizes.map(([name, w, h, radius = 0, note = defaultNote]) => ({
    name,
    category,
    w,
    h,
    radius,
    kind,
    unit,
    note,
  }))
}

export const frames = [
  ...viewports('Phones', 'phone', 'pt', [
    ['iPhone 13 / 14', 390, 844, 47, 'iPhone 13, iPhone 13 Pro and iPhone 14'],
    ['iPhone 15 Pro', 393, 852, 55, '6.1″ display · 3×'],
    ['iPhone 16 Pro', 402, 874, 62, '6.3″ display · 3×'],
    ['iPhone 16 Pro Max', 440, 956, 62, '6.9″ display · 3×'],
    ['iPhone 15 Plus', 430, 932, 55, 'Also iPhone 14 Pro Max'],
    ['iPhone 13 mini', 375, 812, 44, '5.4″ display · scaled from 3×'],
    ['iPhone 11', 414, 896, 41, '6.1″ display · 2×'],
    ['iPhone SE', 375, 667, 0, 'iPhone SE 2nd and 3rd generations'],
    ['Compact phone', 320, 568, 0, 'iPhone SE 1st generation'],
  ]),
  ...viewports(
    'Phones',
    'phone',
    'px',
    [
      ['Android small', 360, 640, 16],
      ['Android standard', 360, 800, 32],
      ['Android large', 412, 915, 36],
      ['Android wide', 432, 960, 36],
      ['Foldable cover', 344, 882, 24, 'Generic folded viewport'],
      ['Phone landscape', 844, 390, 47],
    ],
    'Generic phone viewport',
  ),
  ...viewports('Tablets', 'tablet', 'pt', [
    ['iPad mini', 744, 1133, 22, 'iPad mini A17 Pro · 8.3″'],
    ['iPad classic', 768, 1024, 10, '9.7″ iPad or iPad mini 1–5'],
    ['iPad 10.2″', 810, 1080, 10, '7th–9th generations'],
    ['iPad Air 11″', 820, 1180, 24, 'M2, M3 and M4'],
    ['iPad Pro 11″', 834, 1194, 24, '1st–4th generations · 2018–2022'],
    ['iPad Pro 12.9″', 1024, 1366, 24, '1st–6th generations'],
    ['iPad landscape', 1194, 834, 24, 'iPad Pro 11″ · 2018–2022'],
  ]),
  ...viewports(
    'Tablets',
    'tablet',
    'px',
    [
      ['Android tablet', 800, 1280, 16],
      ['Tablet landscape', 1280, 800, 16],
      ['Foldable open', 768, 884, 20, 'Generic unfolded viewport'],
    ],
    'Generic tablet viewport',
  ),
  ...viewports(
    'Desktop',
    'desktop',
    'px',
    [
      ['Laptop 13″', 1280, 800, 10],
      ['Laptop 14″', 1512, 982, 12],
      ['Laptop 16″', 1728, 1117, 12],
      ['Notebook', 1366, 768, 8],
      ['Desktop HD+', 1600, 900, 0, 'Generic HD+ display'],
      ['Desktop Full HD', 1920, 1080],
      ['Desktop QHD', 2560, 1440],
      ['Ultrawide', 3440, 1440],
    ],
    'Generic desktop viewport',
  ),
  ...viewports(
    'Web',
    'web',
    'px',
    [
      ['Mobile web', 390, 844],
      ['Small browser', 640, 720],
      ['Tablet browser', 768, 1024],
      ['Narrow browser', 1024, 768],
      ['Laptop browser', 1280, 720],
      ['Desktop browser', 1440, 900],
      ['Wide browser', 1920, 1080],
      ['Landing page', 1440, 2400, 0, 'Generic CSS page'],
    ],
    'Generic CSS viewport',
  ),
  ...viewports('Watch', 'watch', 'pt', [
    ['Watch 38 mm', 136, 170, 24, 'Apple Watch Series 1–3'],
    ['Watch 40 mm', 162, 197, 32, 'Apple Watch Series 4–6 and SE'],
    ['Watch 41 mm', 176, 215, 36, 'Apple Watch Series 7–9'],
    ['Watch 44 mm', 184, 224, 38, 'Apple Watch Series 4–6 and SE'],
    ['Watch 45 mm', 198, 242, 42, 'Apple Watch Series 7–9'],
    ['Watch 49 mm', 205, 251, 44, 'Apple Watch Ultra 2'],
  ]),
  ...viewports('Watch', 'watch', 'px', [['Round watch', 192, 192, 96, 'Generic circular display']]),
  ...viewports(
    'TV',
    'tv',
    'px',
    [
      ['TV HD', 1280, 720],
      ['TV Full HD', 1920, 1080],
      ['TV 4K', 3840, 2160],
    ],
    'Generic TV raster',
  ),
  ...viewports(
    'Widgets',
    'plain',
    'pt',
    [
      ['Small widget', 158, 158, 22],
      ['Medium widget', 338, 158, 22],
      ['Large widget', 338, 354, 22],
      ['Extra large widget', 748, 356, 24, 'iPad 1024 × 1366 pt · on device'],
      ['Lock screen circle', 72, 72, 36],
      ['Lock screen banner', 160, 72, 16],
    ],
    'iPhone 390 × 844 or 393 × 852 pt',
  ),
  ...viewports(
    'Icons',
    'plain',
    'px',
    [
      ['Favicon', 16, 16],
      ['Toolbar icon', 24, 24],
      ['Menu icon', 32, 32],
      ['Launcher icon', 48, 48, 10],
      ['Home screen icon', 60, 60, 13],
      ['App icon', 1024, 1024, 224],
    ],
    'Generic icon canvas',
  ),
]

const ink = '#242429'
const muted = '#686870'
const mid = '#a2a2ab'
const edge = '#dcdce2'
const soft = '#f2f2f5'
const white = '#ffffff'
const accent = '#8555ee'
const tint = '#f1ebff'

// Each helper returns fresh, serializable layers in local, top-left coordinates.
const rect = (x, y, w, h, radius, fill = white, stroke = fill, strokeWidth = 0) => ({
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
const dot = (x, y, d, fill, stroke = fill, strokeWidth = 0) => ({
  type: 'ellipse',
  x,
  y,
  w: d,
  h: d,
  fill,
  stroke,
  strokeWidth,
})
const icon = (icon, x, y, size = 20, stroke = ink) => ({ type: 'icon', x, y, w: size, h: size, icon, stroke })
const line = (x, y, w, h, flipY = false, stroke = edge, strokeWidth = 2) => ({
  type: 'line',
  x,
  y,
  w,
  h,
  stroke,
  strokeWidth,
  flipY,
})
const label = (text, x, y, w, fontSize = 14, fill = ink, bold = false, align = 'left') => ({
  type: 'text',
  x,
  y,
  w,
  h: Math.ceil(fontSize * 1.3),
  text,
  fontSize,
  fill,
  bold,
  align,
})
const center = (text, x, y, w, size, fill, bold) => label(text, x, y, w, size, fill, bold, 'center')
const right = (text, x, y, w, size, fill, bold) => label(text, x, y, w, size, fill, bold, 'right')
const panel = (h, w = 358, radius = 16) => rect(0, 0, w, h, radius, white, edge, 1)
const rule = (x, y, w) => rect(x, y, w, 1, 0, edge)
const avatar = (x, y, d = 40) => [dot(x, y, d, soft), icon('User', x + d / 4, y + d / 4, d / 2, muted)]
const photo = (x, y, w, h, radius = 10) => [
  rect(x, y, w, h, radius, soft),
  icon('Image', x + w / 2 - 12, y + h / 2 - 12, 24, mid),
]
const action = (text, x, y, w, fill = accent, color = white) => [
  rect(x, y, w, 44, 12, fill),
  center(text, x, y + 12, w, 15, color, true),
]
const toggle = (x, y, on) => [
  rect(x, y, 48, 28, 14, on ? accent : edge),
  dot(x + (on ? 23 : 3), y + 3, 22, white),
]
const track = (x, y, w, value, h = 6) => [rect(x, y, w, h, h / 2, soft), rect(x, y, value, h, h / 2, accent)]

function category(category) {
  return (name, w, h, items, swift) => ({
    name,
    category,
    w,
    h,
    items,
    ...(swift ? { swift } : {}),
  })
}

const nav = category('Navigation')
const button = category('Buttons')
const input = category('Inputs')
const control = category('Controls')
const list = category('Lists')
const card = category('Cards')
const media = category('Media')
const message = category('Messaging')
const feedback = category('Feedback')
const data = category('Data')
const date = category('Date & time')
const content = category('Text & layout')

export const elements = [
  nav(
    'Navigation bar',
    390,
    52,
    [
      rect(0, 0, 390, 52, 0),
      icon('ChevronLeft', 12, 14, 24, accent),
      label('Back', 36, 16, 70, 16, accent),
      center('Details', 112, 15, 166, 17, ink, true),
      right('Edit', 304, 16, 66, 16, accent),
      rule(0, 51, 390),
    ],
    'NavigationStack { Text("Content").navigationTitle("Details").navigationBarTitleDisplayMode(.inline) }',
  ),
  nav('Tab bar', 390, 68, [
    rect(0, 0, 390, 68, 0),
    rule(0, 0, 390),
    ...['House', 'Compass', 'Bookmark', 'User'].flatMap((name, i) => [
      icon(name, 39 + 97 * i, 10, 23, i ? muted : accent),
      center(['Home', 'Explore', 'Saved', 'Profile'][i], i * 97 + 1, 39, 97, 12, i ? muted : accent, !i),
    ]),
  ]),
  nav('Status bar', 390, 44, [
    label('9:41', 32, 13, 60, 15, ink, true),
    icon('Signal', 288, 12, 18),
    icon('Wifi', 312, 13, 18),
    icon('BatteryFull', 336, 10, 24),
  ]),
  nav('Home indicator', 390, 34, [rect(128, 21, 134, 5, 2.5, ink)]),
  nav(
    'Large title bar',
    358,
    48,
    [
      label('Library', 0, 2, 240, 32, ink, true),
      icon('Search', 280, 12, 24),
      dot(318, 4, 40, tint),
      icon('Plus', 326, 12, 24, accent),
    ],
    'NavigationStack { List { Text("Favorites") }.navigationTitle("Library") }',
  ),
  nav('Top app bar', 390, 56, [
    rect(0, 0, 390, 56, 0),
    icon('Menu', 16, 16, 24),
    label('Workspace', 58, 15, 210, 20, ink, true),
    icon('Bell', 296, 17, 22),
    dot(311, 15, 8, accent),
    ...avatar(338, 10, 36),
  ]),
  nav('Underline tabs', 358, 44, [
    ...['Overview', 'Activity', 'Members'].map((t, i) =>
      center(t, i * 119, 10, 119, 14, i ? muted : accent, !i),
    ),
    rule(0, 43, 358),
    rect(0, 41, 119, 3, 1, accent),
  ]),
  nav('Breadcrumbs', 270, 24, [
    icon('Folder', 0, 2, 20, muted),
    label('Files', 28, 3, 38, 14, muted),
    icon('ChevronRight', 69, 4, 16, mid),
    label('Projects', 94, 3, 64, 14, muted),
    icon('ChevronRight', 163, 4, 16, mid),
    label('Mobile', 188, 3, 82, 14, ink, true),
  ]),
  nav('Browser address bar', 358, 44, [
    rect(0, 0, 358, 44, 14, soft),
    icon('Lock', 14, 13, 18, muted),
    center('example.com', 50, 12, 258, 15),
    icon('RotateCw', 324, 13, 18),
  ]),
  nav('Bottom toolbar', 358, 54, [
    panel(54),
    ...['ChevronLeft', 'ChevronRight', 'Share', 'BookOpen', 'Copy'].map((n, i) =>
      icon(n, 24 + 72 * i, 16, 22, i === 1 ? mid : accent),
    ),
  ]),
  nav('Page indicator', 76, 12, [...[0, 1, 2, 3, 4].map((i) => dot(i * 16, 1, 10, i === 1 ? accent : edge))]),
  nav('Step navigation', 358, 64, [
    rect(52, 15, 120, 2, 1, accent),
    rect(182, 15, 120, 2, 1, edge),
    ...['Account', 'Profile', 'Review'].flatMap((t, i) => [
      dot(30 + i * 133, 0, 32, [accent, tint, soft][i]),
      i
        ? center(String(i + 1), 30 + i * 133, 7, 32, 14, i === 1 ? accent : muted, true)
        : icon('Check', 37, 7, 18, white),
      center(t, i * 133, 40, 92, 13, i === 2 ? muted : ink, i === 1),
    ]),
  ]),

  button(
    'Primary button',
    358,
    44,
    action('Continue', 0, 0, 358),
    'Button("Continue") { }.buttonStyle(.borderedProminent)',
  ),
  button(
    'Secondary button',
    164,
    44,
    action('Save draft', 0, 0, 164, tint, accent),
    'Button("Save draft") { }.buttonStyle(.bordered)',
  ),
  button(
    'Outline button',
    164,
    44,
    [panel(44, 164, 12), center('Cancel', 0, 12, 164, 15, ink, true)],
    'Button("Cancel", role: .cancel) { }',
  ),
  button(
    'Text button',
    104,
    32,
    [center('Learn more', 0, 6, 104, 15, accent, true)],
    'Button("Learn more") { }.buttonStyle(.plain).foregroundStyle(.tint)',
  ),
  button(
    'Pill button',
    132,
    38,
    [
      rect(0, 0, 132, 38, 19, ink),
      icon('Plus', 15, 10, 18, white),
      label('Add item', 42, 10, 84, 14, white, true),
    ],
    'Button("Add item", systemImage: "plus") { }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)',
  ),
  button(
    'Floating action',
    56,
    56,
    [dot(0, 0, 56, accent), icon('Plus', 14, 14, 28, white)],
    'Button { } label: { Image(systemName: "plus").padding() }.buttonStyle(.borderedProminent).buttonBorderShape(.circle)',
  ),
  button(
    'Icon button',
    44,
    44,
    [panel(44, 44, 12), icon('Heart', 11, 11, 22)],
    'Button("Favorite", systemImage: "heart") { }.labelStyle(.iconOnly)',
  ),
  button('Split button', 180, 44, [
    rect(0, 0, 180, 44, 12, accent),
    center('Publish', 0, 12, 134, 15, white, true),
    rect(134, 10, 1, 24, 0, tint),
    icon('ChevronDown', 147, 12, 20, white),
  ]),
  button(
    'Loading button',
    164,
    44,
    [
      rect(0, 0, 164, 44, 12, soft),
      icon('Loader', 28, 12, 20, muted),
      label('Saving…', 60, 12, 98, 15, muted, true),
    ],
    'Button { } label: { HStack { ProgressView(); Text("Saving…") } }.disabled(true)',
  ),
  button('Button pair', 358, 44, [...action('Skip', 0, 0, 112, soft, ink), ...action('Next', 124, 0, 234)]),
  button(
    'Sign in button',
    358,
    48,
    [
      rect(0, 0, 358, 48, 12, ink),
      icon('Mail', 76, 14, 20, white),
      label('Continue with email', 108, 14, 204, 15, white, true),
    ],
    'Button("Continue with email", systemImage: "envelope") { }.buttonStyle(.borderedProminent).tint(.black)',
  ),

  input(
    'Search bar',
    358,
    44,
    [
      rect(0, 0, 358, 44, 12, soft),
      icon('Search', 12, 12, 20, muted),
      label('Search', 42, 12, 264, 16, muted),
      icon('Mic', 324, 12, 20, muted),
    ],
    'HStack { Image(systemName: "magnifyingglass"); TextField("Search", text: .constant("")); Image(systemName: "mic") }.padding(12).background(.quaternary, in: RoundedRectangle(cornerRadius: 12))',
  ),
  input(
    'Text field',
    358,
    70,
    [
      label('Full name', 0, 0, 340, 14, ink, true),
      rect(0, 24, 358, 46, 10, white, edge, 1),
      label('Enter your name', 14, 37, 330, 16, muted),
    ],
    'VStack(alignment: .leading) { Text("Full name").bold(); TextField("Enter your name", text: .constant("")).textFieldStyle(.roundedBorder) }',
  ),
  input(
    'Email field',
    358,
    48,
    [
      panel(48, 358, 12),
      icon('Mail', 14, 14, 20, muted),
      label('name@example.com', 46, 14, 272, 15),
      icon('CircleCheck', 324, 14, 20, accent),
    ],
    'TextField("Email", text: .constant("name@example.com")).keyboardType(.emailAddress).textFieldStyle(.roundedBorder)',
  ),
  input(
    'Password field',
    358,
    48,
    [
      panel(48, 358, 12),
      icon('Lock', 14, 14, 20, muted),
      ...Array.from({ length: 8 }, (_, i) => dot(48 + 12 * i, 21, 6, ink)),
      icon('EyeOff', 324, 14, 20, muted),
    ],
    'SecureField("Password", text: .constant("password")).textFieldStyle(.roundedBorder)',
  ),
  input('Phone field', 358, 48, [
    panel(48, 358, 12),
    label('+1', 16, 14, 30, 16),
    icon('ChevronDown', 48, 15, 18),
    rect(80, 10, 1, 28, 0, edge),
    label('(555) 012-3456', 96, 14, 245, 16, muted),
  ]),
  input('Verification code', 358, 60, [
    ...['2', '7', '4', '', '', ''].flatMap((n, i) => [
      rect(i * 61, 0, 53, 60, 12, white, i === 3 ? accent : edge, i === 3 ? 2 : 1),
      ...(n ? [center(n, i * 61, 14, 53, 24, ink, true)] : []),
    ]),
    rect(209, 18, 2, 24, 1, accent),
  ]),
  input(
    'Multiline field',
    358,
    112,
    [
      panel(112, 358, 12),
      label('Add a note…', 14, 14, 320, 16, muted),
      right('0 / 250', 234, 84, 108, 12, muted),
    ],
    'TextEditor(text: .constant("Add a note…")).frame(height: 112)',
  ),
  input(
    'Dropdown',
    358,
    48,
    [panel(48, 358, 12), label('Select a country', 16, 14, 288, 16, muted), icon('ChevronsUpDown', 322, 14)],
    'Menu("Select a country") { Button("Canada") { }; Button("Japan") { } }',
  ),
  input('Currency field', 358, 64, [
    panel(64),
    label('$', 16, 14, 22, 26, muted),
    label('125.00', 42, 14, 194, 26, ink, true),
    rect(258, 14, 84, 36, 10, soft),
    label('USD', 270, 23, 40, 14, ink, true),
    icon('ChevronDown', 314, 23, 18),
  ]),
  input('File upload', 358, 130, [
    panel(130),
    dot(157, 14, 44, tint),
    icon('Upload', 168, 25, 22, accent),
    center('Choose a file', 16, 68, 326, 16, accent, true),
    center('PNG or JPG up to 10 MB', 16, 94, 326, 13, muted),
  ]),
  input('Tag input', 358, 52, [
    panel(52, 358, 12),
    ...['Mobile', 'Web'].flatMap((t, i) => [
      rect(10 + 100 * i, 10, 92, 32, 8, tint),
      label(t, 20 + 100 * i, 17, 55, 14, accent),
      icon('X', 76 + 100 * i, 18, 16, accent),
    ]),
    label('Add tag', 218, 17, 120, 14, muted),
  ]),
  input('Field with hint', 358, 74, [
    rect(0, 0, 358, 46, 10, white, ink, 1),
    icon('AtSign', 14, 13, 20),
    label('sam', 44, 13, 290, 16),
    icon('Info', 0, 55, 16, muted),
    label('Use at least 4 characters', 24, 54, 330, 13, muted),
  ]),

  control('Switch on', 48, 28, toggle(0, 0, true), 'Toggle("Enabled", isOn: .constant(true)).labelsHidden()'),
  control(
    'Switch off',
    48,
    28,
    toggle(0, 0, false),
    'Toggle("Enabled", isOn: .constant(false)).labelsHidden()',
  ),
  control(
    'Checkbox',
    162,
    24,
    [rect(0, 1, 22, 22, 6, accent), icon('Check', 3, 4, 16, white), label('Remember me', 32, 2, 130, 15)],
    'Label("Remember me", systemImage: "checkmark.square.fill")',
  ),
  control('Radio group', 200, 64, [
    dot(0, 2, 20, white, accent, 2),
    dot(5, 7, 10, accent),
    label('Personal', 32, 2, 164, 15),
    dot(0, 42, 20, white, mid, 1),
    label('Business', 32, 42, 164, 15),
  ]),
  control(
    'Segmented control',
    358,
    40,
    [
      rect(0, 0, 358, 40, 12, soft),
      rect(3, 3, 116, 34, 9),
      rect(238, 11, 1, 18, 0, edge),
      ...['Day', 'Week', 'Month'].map((t, i) => center(t, 2 + i * 118, 11, 118, 14, i ? muted : ink, !i)),
    ],
    'Picker("Period", selection: .constant(0)) { Text("Day").tag(0); Text("Week").tag(1); Text("Month").tag(2) }.pickerStyle(.segmented)',
  ),
  control(
    'Slider',
    320,
    28,
    [...track(0, 11, 320, 192), dot(180, 2, 24, white, accent, 2)],
    'Slider(value: .constant(0.6))',
  ),
  control('Range slider', 358, 56, [
    label('$25', 0, 0, 100, 14, ink, true),
    right('$80', 248, 0, 110, 14, ink, true),
    rect(0, 38, 358, 6, 3, soft),
    rect(88, 38, 198, 6, 3, accent),
    dot(76, 29, 24, white, accent, 2),
    dot(274, 29, 24, white, accent, 2),
  ]),
  control(
    'Quantity stepper',
    136,
    40,
    [
      rect(0, 0, 136, 40, 12, soft),
      icon('Minus', 12, 10),
      center('2', 44, 10, 48, 16, ink, true),
      icon('Plus', 104, 10),
    ],
    'Stepper("2", value: .constant(2), in: 1...10)',
  ),
  control('Star rating', 152, 24, [
    ...[0, 1, 2, 3, 4].map((i) => icon('Star', i * 32, 0, 24, i < 4 ? accent : edge)),
  ]),
  control('Filter chips', 336, 36, [
    ...['All', 'Recent', 'Shared', 'Offline'].flatMap((t, i) => [
      rect(86 * i, 0, 78, 36, 18, i ? soft : ink),
      center(t, 86 * i, 9, 78, 14, i ? ink : white, !i),
    ]),
  ]),
  control('Swatch picker', 228, 36, [
    ...[ink, mid, edge, white, accent].map((c, i) => dot(i * 48 + 1, 1, 34, c, i === 3 ? edge : c, 1)),
    icon('Check', 200, 8, 20, white),
  ]),
  control('View picker', 92, 40, [
    rect(0, 0, 92, 40, 12, soft),
    rect(3, 3, 42, 34, 9),
    icon('LayoutGrid', 14, 10, 20, accent),
    icon('List', 59, 10, 20, muted),
  ]),

  list(
    'List row',
    358,
    52,
    [
      icon('Folder', 8, 14, 24, accent),
      label('Projects', 48, 15, 210, 16),
      right('12', 260, 16, 56, 15, muted),
      icon('ChevronRight', 330, 16, 20, mid),
      rule(48, 51, 310),
    ],
    'NavigationLink { Text("Projects") } label: { Label("Projects", systemImage: "folder") }',
  ),
  list('Contact row', 358, 68, [
    ...avatar(4, 10, 48),
    dot(40, 46, 12, accent, white, 2),
    label('Maya Chen', 68, 11, 214, 16, ink, true),
    label('Available', 68, 36, 214, 14, muted),
    dot(314, 14, 40, tint),
    icon('Phone', 325, 25, 18, accent),
    rule(68, 67, 290),
  ]),
  list(
    'Settings row',
    358,
    64,
    [
      rect(6, 15, 34, 34, 9, tint),
      icon('Bell', 13, 22, 20, accent),
      label('Notifications', 54, 22, 232, 16),
      ...toggle(302, 18, true),
      rule(54, 63, 304),
    ],
    'Toggle(isOn: .constant(true)) { Label("Notifications", systemImage: "bell") }',
  ),
  list('Grouped settings', 358, 156, [
    panel(156),
    ...['Account', 'Privacy', 'Display'].flatMap((t, i) => [
      icon(['User', 'Lock', 'Sun'][i], 16, 16 + i * 52, 20, muted),
      label(t, 52, 16 + i * 52, 246, 16),
      icon('ChevronRight', 322, 16 + i * 52, 20, mid),
    ]),
    rule(52, 52, 306),
    rule(52, 104, 306),
  ]),
  list('Task row', 358, 60, [
    dot(6, 18, 24, white, mid, 1.5),
    label('Review wireframes', 44, 8, 258, 16, ink, true),
    icon('Calendar', 44, 34, 15, muted),
    label('Tomorrow', 66, 33, 202, 13, muted),
    icon('Flag', 326, 20, 20, accent),
  ]),
  list('File row', 358, 64, [
    rect(4, 10, 44, 44, 10, soft),
    icon('FileText', 15, 21, 22, muted),
    label('Project brief.pdf', 62, 10, 252, 15, ink, true),
    label('PDF   ·   1.2 MB', 62, 35, 252, 13, muted),
    icon('Ellipsis', 324, 20, 24),
  ]),
  list(
    'Accordion',
    358,
    106,
    [
      panel(106),
      label('How do I share a file?', 16, 16, 278, 16, ink, true),
      icon('ChevronUp', 322, 16),
      label('Open the file and choose Share.', 16, 49, 326, 14, muted),
      label('Copy the link or invite a teammate.', 16, 71, 326, 14, muted),
    ],
    'DisclosureGroup("How do I share a file?", isExpanded: .constant(true)) { Text("Open the file and choose Share. Copy the link or invite a teammate.") }',
  ),
  list('Ranked list', 358, 144, [
    ...['Jordan', 'Riley', 'Nico'].flatMap((t, i) => [
      center(String(i + 1), 0, 14 + i * 48, 30, 15, muted),
      ...avatar(42, 8 + i * 48, 32),
      label(t, 88, 14 + i * 48, 150, 15, ink, true),
      right(['248 pts', '210 pts', '182 pts'][i], 244, 14 + i * 48, 110, 15, i ? muted : accent),
    ]),
  ]),
  list('Swipe actions', 358, 60, [
    label('Meeting notes', 4, 9, 184, 15, ink, true),
    label('Yesterday', 4, 34, 184, 13, muted),
    rect(204, 0, 74, 60, 10, soft),
    icon('Archive', 230, 19, 22),
    rect(284, 0, 74, 60, 10, ink),
    icon('Trash2', 310, 19, 22, white),
  ]),
  list('Order item', 358, 80, [
    ...photo(4, 6, 68, 68),
    label('Canvas tote', 86, 12, 178, 16, ink, true),
    label('Natural   ·   Qty 1', 86, 41, 178, 14, muted),
    right('$24.00', 264, 12, 90, 16, ink, true),
  ]),

  card('Profile card', 358, 158, [
    panel(158),
    ...avatar(18, 18, 60),
    label('Alex Morgan', 94, 24, 200, 18, ink, true),
    label('@alexm', 94, 51, 200, 14, muted),
    icon('Ellipsis', 316, 34, 24),
    ...action('Follow', 18, 96, 154),
    ...action('Message', 186, 96, 154, soft, ink),
  ]),
  card('Article card', 358, 238, [
    panel(238),
    ...photo(12, 12, 334, 128),
    label('DESIGN', 16, 155, 228, 11, accent, true),
    label('A guide to typography', 16, 175, 282, 19, ink, true),
    icon('Bookmark', 318, 176, 22),
    label('Jordan Lee   ·   5 min read', 16, 207, 326, 13, muted),
  ]),
  card('Product card', 172, 234, [
    panel(234, 172),
    ...photo(10, 10, 152, 140),
    dot(122, 18, 32, white),
    icon('Heart', 129, 25, 18),
    label('Desk lamp', 12, 162, 148, 16, ink, true),
    label('$48', 12, 195, 88, 16),
    dot(126, 190, 32, accent),
    icon('Plus', 133, 197, 18, white),
  ]),
  card('Event card', 358, 106, [
    panel(106),
    rect(16, 16, 66, 74, 12, tint),
    center('JUL', 16, 27, 66, 12, accent, true),
    center('16', 16, 45, 66, 26, accent, true),
    label('Design workshop', 98, 17, 218, 16, ink, true),
    label('10:00 – 11:30 AM', 98, 44, 226, 14, muted),
    icon('MapPin', 98, 70, 15, muted),
    label('Studio B', 120, 68, 204, 13, muted),
    icon('ChevronRight', 324, 43, 20, mid),
  ]),
  card('Payment card', 358, 198, [
    rect(0, 0, 358, 198, 18, ink),
    label('Debit', 22, 20, 150, 16, white, true),
    icon('CreditCard', 302, 16, 32, white),
    label('••••   ••••   ••••   4286', 22, 84, 314, 22, white),
    label('ALEX MORGAN', 22, 154, 212, 14, white, true),
    right('08/30', 248, 154, 88, 14, white),
  ]),
  card('Order summary', 358, 208, [
    panel(208),
    label('Order summary', 18, 16, 322, 18, ink, true),
    ...['Subtotal', 'Delivery', 'Total'].flatMap((t, i) => [
      label(t, 18, 52 + i * 32, 160, 15, i < 2 ? muted : ink, i === 2),
      right(['$48.00', '$5.00', '$53.00'][i], 198, 52 + i * 32, 142, 15, ink, i === 2),
    ]),
    rule(18, 110, 322),
    ...action('Checkout', 18, 148, 322),
  ]),
  card('Address card', 358, 116, [
    panel(116),
    icon('MapPin', 16, 18, 22, accent),
    label('Home', 54, 18, 194, 16, ink, true),
    right('Edit', 258, 18, 82, 15, accent),
    label('128 Oak Street, Apt 4', 54, 51, 286, 15, muted),
    label('Portland, OR 97205', 54, 76, 286, 15, muted),
  ]),
  card('Team invitation', 358, 136, [
    panel(136),
    rect(16, 16, 42, 42, 12, tint),
    icon('Users', 26, 26, 22, accent),
    label('Join North Studio', 72, 16, 260, 16, ink, true),
    label('Invited by Sam Lee', 72, 42, 260, 14, muted),
    ...action('Decline', 16, 76, 157, soft, ink),
    ...action('Accept', 185, 76, 157),
  ]),
  card('Weather widget', 158, 158, [
    panel(158, 158, 22),
    label('Lisbon', 16, 16, 96, 16, ink, true),
    icon('Sun', 118, 14, 24, accent),
    label('24°', 14, 40, 130, 40),
    label('Sunny', 16, 98, 126, 15, ink, true),
    label('H 27°    L 15°', 16, 122, 126, 13, muted),
  ]),
  card('Plan comparison', 358, 126, [
    rect(0, 0, 358, 126, 16, white, accent, 2),
    dot(18, 18, 22, accent),
    icon('Check', 21, 21, 16, white),
    label('Annual plan', 54, 18, 166, 16, ink, true),
    right('$96 / year', 222, 18, 116, 16, ink, true),
    label('Unlimited projects and storage', 54, 50, 284, 14, muted),
    rect(54, 80, 92, 28, 14, tint),
    center('Save 20%', 54, 86, 92, 12, accent, true),
  ]),

  media(
    'Image placeholder',
    358,
    202,
    [
      rect(0, 0, 358, 202, 12, soft),
      line(8, 8, 342, 186),
      line(8, 8, 342, 186, true),
      dot(151, 73, 56, soft),
      icon('Image', 163, 85, 32, mid),
    ],
    'Image(systemName: "photo").font(.largeTitle).frame(maxWidth: .infinity, minHeight: 202).background(.quaternary)',
  ),
  media('Photo grid', 358, 236, [
    ...Array.from({ length: 5 }, (_, i) => photo((i % 3) * 122, Math.floor(i / 3) * 122, 114, 114)).flat(),
    rect(244, 122, 114, 114, 10, ink),
    center('+8', 244, 164, 114, 22, white, true),
  ]),
  media('Carousel', 358, 186, [
    ...photo(0, 0, 300, 160, 14),
    rect(312, 0, 46, 160, 12, soft),
    dot(259, 12, 28, white),
    icon('Bookmark', 265, 18, 16),
    ...[0, 1, 2, 3].map((i) => dot(154 + i * 14, 176, 8, i ? edge : accent)),
  ]),
  media('Video player', 358, 202, [
    rect(0, 0, 358, 202, 14, ink),
    dot(151, 62, 56, white),
    icon('Play', 168, 77, 26),
    icon('Volume2', 14, 148, 20, white),
    label('0:42 / 2:30', 46, 150, 164, 13, white),
    icon('Maximize', 324, 148, 20, white),
    ...track(16, 181, 326, 92, 4),
    dot(103, 178, 10, accent),
  ]),
  media('Audio player', 358, 186, [
    panel(186),
    ...photo(16, 16, 64, 64),
    label('Morning light', 96, 26, 196, 17, ink, true),
    label('Studio Sessions', 96, 52, 196, 14, muted),
    icon('Heart', 318, 37, 22),
    ...track(16, 98, 326, 135, 4),
    dot(145, 94, 12, accent),
    label('1:35', 16, 112, 62, 12, muted),
    right('3:48', 280, 112, 62, 12, muted),
    icon('SkipBack', 98, 131, 22),
    dot(155, 118, 48, accent),
    icon('Pause', 168, 131, 22, white),
    icon('SkipForward', 238, 131, 22),
  ]),
  media('Camera preview', 270, 320, [
    rect(0, 0, 270, 320, 16, ink),
    icon('Zap', 18, 18, 22, white),
    icon('Settings', 230, 18, 22, white),
    rect(90, 54, 1, 176, 0, muted),
    rect(180, 54, 1, 176, 0, muted),
    rect(0, 110, 270, 1, 0, muted),
    rect(0, 172, 270, 1, 0, muted),
    icon('Scan', 110, 116, 50, white),
    icon('Image', 26, 262, 24, white),
    dot(105, 244, 60, ink, white, 2),
    dot(111, 250, 48, white),
    icon('RefreshCw', 220, 262, 24, white),
  ]),
  media('Map preview', 358, 180, [
    rect(0, 0, 358, 180, 14, soft),
    line(12, 20, 332, 130, false, white, 12),
    line(68, 8, 82, 164, true, white, 10),
    line(180, 10, 136, 158, false, white, 10),
    line(14, 48, 332, 90, true, white, 8),
    dot(171, 82, 16, accent, white, 3),
    rect(120, 40, 118, 34, 12, ink),
    center('Studio B', 120, 48, 118, 14, white, true),
    dot(302, 124, 42, white),
    icon('LocateFixed', 312, 134, 22, accent),
  ]),
  media('Volume control', 320, 30, [
    icon('Volume1', 0, 4, 22, muted),
    ...track(36, 12, 248, 152),
    dot(176, 3, 24, white, edge, 1),
    icon('Volume2', 298, 4, 22, muted),
  ]),

  message('Conversation row', 358, 76, [
    ...avatar(4, 12, 52),
    label('Jamie Park', 72, 14, 188, 16, ink, true),
    right('9:41 AM', 264, 16, 86, 12, muted),
    label('See you at the studio!', 72, 42, 240, 14, muted),
    dot(328, 38, 22, accent),
    center('2', 328, 41, 22, 12, white, true),
    rule(72, 75, 286),
  ]),
  message('Received message', 260, 64, [
    ...avatar(0, 10, 36),
    rect(46, 0, 214, 44, 16, soft),
    label('Are you free at 3 PM?', 60, 12, 188, 15),
    label('9:40 AM', 50, 49, 150, 11, muted),
  ]),
  message('Sent message', 218, 64, [
    rect(0, 0, 218, 44, 16, accent),
    center('Yes, see you then!', 10, 12, 198, 15, white),
    right('9:41 AM', 70, 49, 122, 11, muted),
    icon('CheckCheck', 198, 48, 16, accent),
  ]),
  message('Message composer', 358, 46, [
    dot(0, 4, 38, soft),
    icon('Plus', 8, 12, 22),
    rect(48, 0, 310, 46, 23, white, edge, 1),
    label('Message', 66, 13, 202, 15, muted),
    icon('Smile', 278, 13, 20, muted),
    dot(316, 5, 36, accent),
    icon('ArrowUp', 324, 13, 20, white),
  ]),
  message('Typing indicator', 112, 36, [
    ...avatar(0, 4, 32),
    rect(42, 0, 70, 36, 18, soft),
    ...[mid, muted, mid].map((c, i) => dot(59 + i * 14, i === 1 ? 10 : 14, 8, c)),
  ]),
  message('Voice message', 276, 60, [
    rect(0, 0, 276, 60, 20, soft),
    dot(10, 10, 40, accent),
    icon('Play', 22, 21, 18, white),
    ...[6, 12, 18, 10, 24, 34, 16, 8, 18, 24, 12, 14, 30, 16, 8, 14, 18, 10, 26, 30, 16, 8].map((h, i) =>
      rect(64 + i * 7, 30 - h / 2, 4, h, 2, i < 8 ? accent : mid),
    ),
    right('0:18', 222, 22, 40, 12, muted),
  ]),
  message('Comment', 358, 94, [
    ...avatar(0, 0, 40),
    label('Robin', 54, 2, 72, 15, ink, true),
    label('2h ago', 130, 4, 90, 13, muted),
    icon('Ellipsis', 330, 0, 22),
    label('Can we try a smaller title?', 54, 32, 304, 15),
    icon('Heart', 54, 65, 18, muted),
    label('4', 80, 65, 28, 13, muted),
    label('Reply', 118, 65, 100, 13, accent, true),
  ]),

  feedback('Toast', 358, 54, [
    rect(0, 0, 358, 54, 14, ink),
    icon('CircleCheck', 16, 16, 22, white),
    label('Changes saved', 52, 17, 208, 15, white),
    right('Undo', 268, 17, 72, 15, white, true),
  ]),
  feedback('Info banner', 358, 78, [
    rect(0, 0, 358, 78, 12, tint),
    icon('Info', 14, 16, 20, accent),
    label('Update available', 46, 14, 256, 16, ink, true),
    label('Restart to install the latest version.', 46, 42, 296, 14, muted),
    icon('X', 322, 16, 18, muted),
  ]),
  feedback('Offline notice', 358, 48, [
    rect(0, 0, 358, 48, 10, soft),
    icon('WifiOff', 14, 14, 20, muted),
    label('You’re offline', 48, 14, 210, 15),
    right('Retry', 266, 14, 76, 15, accent, true),
  ]),
  feedback('Confirmation alert', 292, 160, [
    panel(160, 292, 18),
    center('Discard changes?', 16, 20, 260, 18, ink, true),
    center('Your edits will be lost.', 16, 59, 260, 14, muted),
    rule(0, 106, 292),
    rect(146, 106, 1, 54, 0, edge),
    center('Cancel', 0, 123, 146, 16, accent, true),
    center('Discard', 146, 123, 146, 16),
  ]),
  feedback('Action sheet', 358, 220, [
    panel(156),
    ...['Share', 'Duplicate', 'Remove'].flatMap((t, i) => [
      icon(['Share', 'Copy', 'Trash2'][i], 18, 16 + 52 * i, 20, muted),
      label(t, 54, 16 + 52 * i, 288, 16),
    ]),
    rule(54, 52, 304),
    rule(54, 104, 304),
    rect(0, 168, 358, 52, 16, soft),
    center('Cancel', 0, 183, 358, 16, accent, true),
  ]),
  feedback('Bottom sheet', 390, 186, [
    panel(186, 390, 24),
    rect(173, 10, 44, 5, 2.5, edge),
    label('Share with', 18, 28, 284, 20, ink, true),
    icon('X', 350, 30, 20, muted),
    ...['Mail', 'MessageCircle', 'Link', 'Download'].flatMap((t, i) => [
      dot(30 + 92 * i, 72, 54, soft),
      icon(t, 45 + 92 * i, 87, 24),
      center(['Email', 'Message', 'Copy link', 'Save'][i], 11 + 92 * i, 136, 92, 12),
    ]),
  ]),
  feedback('Tooltip', 192, 44, [
    dot(88, 28, 16, ink),
    rect(0, 0, 192, 38, 10, ink),
    center('Drag to reorder', 10, 10, 172, 14, white),
  ]),
  feedback('Empty state', 358, 202, [
    dot(147, 0, 64, tint),
    icon('FolderOpen', 163, 16, 32, accent),
    center('No projects yet', 0, 78, 358, 20, ink, true),
    center('Create a project to get started.', 0, 114, 358, 15, muted),
    ...action('Create project', 87, 158, 184),
  ]),
  feedback('Notification', 358, 92, [
    panel(92),
    rect(14, 14, 24, 24, 7, accent),
    icon('Mail', 18, 18, 16, white),
    label('INBOX', 48, 18, 146, 12, muted, true),
    right('now', 244, 18, 98, 12, muted),
    label('New comment', 16, 44, 326, 15, ink, true),
    label('Jamie mentioned you in Design.', 16, 65, 326, 14, muted),
  ]),
  feedback('Skeleton loader', 358, 68, [
    dot(0, 6, 56, soft),
    rect(72, 6, 162, 14, 7, edge),
    rect(72, 30, 286, 10, 5, soft),
    rect(72, 50, 228, 10, 5, soft),
  ]),
  feedback(
    'Progress bar',
    358,
    42,
    [
      label('Uploading', 0, 0, 230, 15, ink, true),
      right('65%', 268, 0, 90, 15, accent, true),
      ...track(0, 32, 358, 233, 8),
    ],
    'ProgressView("Uploading", value: 0.65)',
  ),
  feedback(
    'Loading spinner',
    122,
    30,
    [icon('Loader', 0, 3, 24, accent), label('Loading…', 36, 5, 86, 15, muted)],
    'ProgressView("Loading…")',
  ),

  data('Metric card', 172, 124, [
    panel(124, 172),
    label('Visitors', 16, 14, 106, 14, muted),
    icon('Users', 136, 14, 18, muted),
    label('8,241', 16, 40, 140, 28, ink, true),
    icon('TrendingUp', 16, 86, 20, accent),
    label('12.6%', 44, 87, 104, 14, accent, true),
  ]),
  data('Bar chart', 358, 202, [
    panel(202),
    label('Activity', 18, 16, 180, 17, ink, true),
    right('Last 7 days', 204, 18, 136, 14, muted),
    ...[62, 96, 130, 164].map((y) => rule(18, y, 322)),
    ...[42, 80, 64, 96, 52, 106, 74].flatMap((h, i) => [
      rect(30 + i * 45, 164 - h, 28, h, 5, i === 5 ? accent : edge),
      center('MTWTFSS'[i], 30 + i * 45, 173, 28, 12, muted),
    ]),
  ]),
  data('Line chart', 358, 178, [
    panel(178),
    label('Revenue', 18, 16, 170, 16, muted),
    right('$1,284', 190, 12, 150, 22, ink, true),
    ...[62, 104, 146].map((y) => rule(20, y, 318)),
    ...[128, 90, 108, 72, 86, 64].map((y, i, points) => {
      const from = i ? points[i - 1] : 146
      return line(20 + 53 * i, Math.min(from, y), 53, Math.abs(from - y), y < from, accent, 3)
    }),
    dot(333, 59, 10, white, accent, 3),
  ]),
  data('Storage usage', 358, 116, [
    panel(116),
    label('Storage', 16, 16, 128, 16, ink, true),
    right('72 of 100 GB', 158, 18, 184, 14, muted),
    rect(16, 52, 326, 10, 5, soft),
    rect(16, 52, 146, 10, 5, accent),
    rect(166, 52, 86, 10, 5, mid),
    dot(16, 84, 10, accent),
    label('Photos', 34, 80, 94, 13),
    dot(132, 84, 10, mid),
    label('Files', 150, 80, 84, 13),
    dot(242, 84, 10, soft),
    label('Free', 260, 80, 80, 13),
  ]),
  data('Data table', 358, 166, [
    panel(166),
    ...[
      ['Channel', 'Visits', 'Share'],
      ['Direct', '530', '53%'],
      ['Search', '320', '32%'],
      ['Social', '150', '15%'],
    ].flatMap(([source, visits, share], i) => [
      label(source, 16, 12 + 41 * i, 132, 14, i ? ink : muted, !i),
      right(visits, 148, 12 + 41 * i, 86, 14, i ? ink : muted, !i),
      right(share, 242, 12 + 41 * i, 100, 14, i ? ink : muted, !i),
    ]),
    rule(0, 41, 358),
    rule(16, 82, 326),
    rule(16, 123, 326),
  ]),
  data('Timeline', 358, 158, [
    rect(10, 12, 2, 118, 1, edge),
    ...['Order placed', 'Shipped', 'Delivered'].flatMap((t, i) => [
      dot(1, 2 + i * 58, 20, i ? white : accent, i === 2 ? edge : accent, 2),
      label(t, 38, i * 58, 300, 16, i === 2 ? muted : ink, true),
      label(['Mon, 9:22 AM', 'Tue, 4:15 PM', 'Expected Thursday'][i], 38, 24 + i * 58, 300, 13, muted),
    ]),
    icon('Check', 4, 5, 14, white),
    dot(7, 66, 8, accent),
  ]),

  date(
    'Calendar',
    358,
    306,
    [
      panel(306),
      label('July 2026', 18, 16, 200, 18, ink, true),
      icon('ChevronLeft', 268, 17, 20, accent),
      icon('ChevronRight', 318, 17, 20, accent),
      ...['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d, i) => center(d, 18 + 46 * i, 57, 46, 12, muted)),
      rule(18, 84, 322),
      ...Array.from({ length: 31 }, (_, i) => {
        const slot = i + 2 // July starts on Wednesday.
        const x = 18 + 46 * (slot % 7)
        const y = 92 + 40 * Math.floor(slot / 7)
        return [
          ...(i === 15 ? [dot(x + 5, y, 36, accent)] : []),
          center(String(i + 1), x, y + 8, 46, 15, i === 15 ? white : ink, i === 15),
        ]
      }).flat(),
    ],
    'DatePicker("Date", selection: .constant(Date()), displayedComponents: .date).datePickerStyle(.graphical)',
  ),
  date('Week strip', 358, 68, [
    rect(156, 0, 46, 68, 14, accent),
    ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].flatMap((d, i) => [
      center(d, 6 + i * 50, 10, 46, 12, i === 3 ? white : muted),
      center(String(13 + i), 6 + i * 50, 32, 46, 17, i === 3 ? white : ink, true),
    ]),
  ]),
  date(
    'Date field',
    358,
    48,
    [
      panel(48, 358, 12),
      icon('Calendar', 14, 14, 20, muted),
      label('Jul 16, 2026', 48, 14, 260, 16),
      icon('ChevronDown', 324, 14),
    ],
    'DatePicker("Date", selection: .constant(Date()), displayedComponents: .date)',
  ),
  date(
    'Time picker',
    280,
    122,
    [
      rect(0, 40, 280, 42, 10, soft),
      center(':', 84, 46, 18, 22, ink, true),
      ...[
        ['09', '20'],
        ['10', '25', 'AM'],
        ['11', '30', 'PM'],
      ].flatMap((row, i) =>
        row.map((t, j) => center(t, 10 + j * 90, 6 + i * 41, 80, 21, i === 1 ? ink : mid, i === 1)),
      ),
    ],
    'DatePicker("Time", selection: .constant(Date()), displayedComponents: .hourAndMinute).datePickerStyle(.wheel)',
  ),
  date('Countdown', 260, 78, [
    ...['Hours', 'Minutes', 'Seconds'].flatMap((t, i) => [
      rect(90 * i, 0, 80, 52, 12, soft),
      center(['01', '09', '34'][i], 90 * i, 7, 80, 28, ink, true),
      center(t, 90 * i, 61, 80, 12, muted),
    ]),
  ]),
  date('Time slots', 358, 96, [
    ...['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '1:00 PM', '2:00 PM'].flatMap((t, i) => {
      const x = (i % 3) * 122
      const y = i < 3 ? 0 : 52
      return [
        rect(x, y, 114, 44, 10, i === 2 ? tint : white, i === 2 ? accent : edge, 1),
        center(t, x, y + 13, 114, 14, i === 2 ? accent : ink, i === 2),
      ]
    }),
  ]),

  content(
    'Page title',
    358,
    66,
    [
      label('Your projects', 0, 0, 358, 30, ink, true),
      label('Manage your drafts and shared work.', 0, 44, 358, 15, muted),
    ],
    'VStack(alignment: .leading) { Text("Your projects").font(.largeTitle.bold()); Text("Manage your drafts and shared work.").foregroundStyle(.secondary) }',
  ),
  content(
    'Section header',
    358,
    30,
    [label('Recently viewed', 0, 1, 242, 20, ink, true), right('See all', 252, 5, 106, 15, accent, true)],
    'HStack { Text("Recently viewed").font(.headline); Spacer(); Button("See all") { } }',
  ),
  content(
    'Body text',
    358,
    72,
    [
      label('Start with a rough idea. Arrange the main', 0, 0, 358, 16),
      label('sections on the page, then add details', 0, 24, 358, 16),
      label('and refine the spacing.', 0, 48, 358, 16),
    ],
    'Text("Start with a rough idea. Arrange the main sections on the page, then add details and refine the spacing.").font(.body)',
  ),
  content('Text placeholder', 320, 62, [
    ...[320, 286, 306, 182].map((w, i) => rect(0, i * 18, w, 8, 4, edge)),
  ]),
  content(
    'Divider with label',
    358,
    20,
    [rule(0, 9, 154), center('or', 154, 0, 50, 14, muted), rule(204, 9, 154)],
    'HStack { Rectangle().frame(height: 1); Text("or"); Rectangle().frame(height: 1) }.foregroundStyle(.secondary)',
  ),
  content('Avatar stack', 148, 44, [
    ...[0, 1, 2, 3].flatMap((i) => [
      dot(34 * i + 1, 1, 42, i === 3 ? tint : soft, white, 2),
      center(['AC', 'JL', 'RK', '+5'][i], 34 * i + 1, 14, 42, 12, i === 3 ? accent : muted, true),
    ]),
  ]),
  content(
    'Status badge',
    112,
    28,
    [rect(0, 0, 112, 28, 14, tint), dot(12, 10, 8, accent), label('In review', 28, 6, 78, 12, accent, true)],
    'Text("In review").font(.caption.bold()).padding(8).background(.quaternary, in: Capsule())',
  ),
  content('Quote', 358, 88, [
    rect(0, 0, 4, 88, 2, accent),
    label('“Sketch the first version', 20, 0, 338, 20, ink, true),
    label('before you polish it.”', 20, 26, 338, 20, ink, true),
    label('Alex Morgan, designer', 20, 64, 338, 14, muted),
  ]),
]
