import {
  kit,
  panel,
  rect,
  dot,
  text,
  center,
  right,
  button,
  icon,
  paper,
  ink,
  muted,
  soft,
  edge,
} from './layers.js'

const space = kit(
  'ShadcnSpace',
  (slug) => 'https://shadcnspace.com/r/' + slug + '.json',
  'shadcn space shadcnspace block',
)
const blue = '#385cec',
  sky = '#e6eeff',
  lime = '#d5f582',
  green = '#126747',
  mint = '#d8f8e9',
  coral = '#ff9366'
const rule = (y) => rect(20, y, 304, 1, edge)
const bars = [
  [46, 14, 16],
  [28, 27, 14],
  [64, 20, 29],
  [37, 21, 10],
  [43, 17, 20],
  [58, 31, 12],
  [71, 34, 20],
]

export const shadcnSpace = [
  space(
    'Studio pricing plan',
    'pricing-01',
    'subscription tier monthly pricing check list',
    panel(328, 325, 18, ink, ink),
    text('Studio', 22, 34, 152, 20, paper, true),
    button('Popular', 224, 20, 82, 27, lime, ink, 13, 12),
    text('$29', 22, 92, 95, 40, paper, true),
    text('per month', 119, 99, 160, 15, '#cdcdd6'),
    rect(22, 132, 284, 1, '#424247'),
    ['Five editor seats', 'Unlimited guest reviews', 'Version history for 90 days'].map((s, i) => [
      icon('Check', 22, 161 + 32 * i, 18, lime),
      text(s, 52, 161 + 32 * i, 254, 14, paper),
    ]),
    button('Start a free trial', 22, 260, 284, 43, lime, ink, 21),
  ),
  space(
    'Customer story and metric',
    'testimonial-01',
    'testimonial quote profile social proof statistic',
    panel(344, 249, 17, '#eff3ff', '#d9e1ff'),
    text('3×', 21, 39, 77, 38, blue, true),
    text('faster approvals', 99, 44, 220, 16, blue, true),
    ['“We used to wait all week for', 'feedback. Now we sign off on', 'a draft before lunch.”'].map((s, i) =>
      text(s, 21, 94 + i * 25, 302, 18, ink, true),
    ),
    dot(42, 207, 42, blue),
    center('AR', 21, 207, 42, 14, paper, true),
    text('Ana Reed', 76, 197, 240, 14, ink, true),
    text('Producer at Half Moon', 76, 218, 245, 13, muted),
  ),
  space(
    'Earnings and expenses',
    'widget-01',
    'analytics dashboard profit finance kpi',
    panel(344, 173, 16),
    text('Cash flow', 20, 29, 187, 18, ink, true),
    right('This month', 214, 29, 109, 13, muted),
    [
      ['Earnings', '$8,640', '+12%', mint, green],
      ['Expenses', '$3,125', '0%', sky, blue],
    ].map(([s, value, change, bg, fg], i) => {
      const x = 14 + 163 * i
      return [
        rect(x, 57, 153, 102, bg, 12),
        text(s, x + 13, 80, 126, 14, fg),
        text(value, x + 13, 109, 128, 23, ink, true),
        icon(i ? 'ArrowRight' : 'TrendingUp', x + 13, 139, 15, fg),
        text(change, x + 34, 139, 98, 13, fg, true),
      ]
    }),
  ),
  space(
    'Stacked sales chart',
    'chart-01',
    'monthly bar chart revenue sales analytics dashboard',
    panel(344, 252, 16),
    text('Sales by channel', 20, 29, 248, 18, ink, true),
    icon('Ellipsis', 304, 29, 20, muted),
    ['Store', 'Online', 'Wholesale'].map((s, i) => [
      dot(25 + 92 * i, 60, 10, [blue, lime, coral][i]),
      text(s, 36 + i * 92, 60, 78, 13, muted),
    ]),
    [85, 127, 169, 211].map(rule),
    bars.map(([a, b, c], i) => {
      const x = 29 + 44 * i
      return [
        rect(x, 211 - a, 22, a, blue, 3),
        rect(x, 210 - a - b, 22, b, lime, 3),
        rect(x, 209 - a - b - c, 22, c, coral, 3),
        center(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'][i], x - 8, 231, 38, 12, muted),
      ]
    }),
  ),
  space(
    'Shipping FAQ accordion',
    'faq-01',
    'questions answers delivery expand collapse',
    panel(344, 261, 16),
    text('Shipping & returns', 20, 34, 308, 22, ink, true),
    [
      ['Where do you ship?', 85],
      ['Can I track my order?', 173],
      ['How do returns work?', 227],
    ].map(([s, y], i) => [
      rule(y - 27),
      text(s, 20, y, 268, 15, ink, true),
      icon(i ? 'Plus' : 'Minus', 304, y, 19),
    ]),
    text('We ship to the US and Canada. Orders', 20, 111, 304, 14, muted),
    text('usually arrive in 3–5 business days.', 20, 130, 304, 14, muted),
  ),
  space(
    'Field notes newsletter',
    'newsletter-01',
    'signup cta email form subscribe',
    panel(354, 205, 17, lime, lime),
    icon('MailOpen', 21, 32, 24),
    text('Field notes', 20, 78, 314, 29, ink, true),
    text('Join 2,800 readers every Friday.', 20, 111, 314, 15),
    rect(18, 140, 318, 47, paper, 23),
    text('you@example.com', 34, 164, 172, 14, muted),
    button('Subscribe', 220, 145, 111, 37, ink, paper, 18, 13),
  ),
  space(
    'Order receipt summary',
    'receipt-01',
    'commerce confirmation subtotal shipping total checkout',
    panel(344, 302, 16),
    icon('CircleCheck', 20, 32, 23, green),
    text('Order confirmed', 52, 32, 191, 17, ink, true),
    right('#4582', 245, 32, 78, 13, muted),
    rule(62),
    rect(20, 80, 54, 54, soft, 12),
    icon('ShoppingBag', 33, 107, 28),
    text('Canvas tote', 88, 96, 159, 15, ink, true),
    text('Natural  ·  Qty 2', 88, 119, 168, 13, muted),
    right('$48.00', 251, 96, 73, 14, ink, true),
    rule(152),
    [
      ['Subtotal', '$48.00'],
      ['Shipping', '$5.00'],
      ['Total', '$53.00'],
    ].map(([s, v], i) => {
      const cy = [179, 206, 268][i]
      return [
        text(s, 20, cy, 161, i === 2 ? 17 : 14, i === 2 ? ink : muted, i === 2),
        right(v, 196, cy, 128, i === 2 ? 19 : 14, ink, i === 2),
      ]
    }),
    rule(235),
  ),
  space(
    'Studio milestone timeline',
    'timeline-01',
    'timeline history growth agency journey',
    panel(344, 253, 16),
    text('Studio milestones', 20, 30, 302, 19, ink, true),
    rect(82, 79, 2, 123, edge),
    [
      ['2022', 'Opened our studio', 'Two desks in a print shop'],
      ['2024', 'First exhibition', '14 artists from six cities'],
      ['2026', 'Moved to the pier', 'A new home for workshops'],
    ].map(([year, s, note], i) => {
      const cy = 78 + i * 62
      return [
        text(year, 20, cy, 49, 14, muted),
        dot(83, cy, 17, sky),
        dot(83, cy, 9, blue),
        text(s, 105, cy, 219, 15, ink, true),
        text(note, 105, cy + 21, 219, 13, muted),
      ]
    }),
  ),
  space(
    'New project empty state',
    'empty-state-01',
    'folder create project dashboard onboarding',
    panel(320, 222, 16),
    rect(137, 24, 46, 46, soft, 12, edge),
    icon('FolderPlus', 148, 47, 24),
    center('No projects yet', 15, 100, 290, 19, ink, true),
    center('Start a project to organize your files.', 12, 129, 296, 14, muted),
    button('Create project', 86, 161, 148, 38),
  ),
  space(
    'Kanban work column',
    'kanban-application-01',
    'task board in progress project deadline',
    panel(302, 299, 17, soft),
    dot(22, 27, 10, blue),
    text('In progress', 37, 27, 106, 15, ink, true),
    center('2', 144, 27, 21, 13, muted, true),
    icon('Plus', 265, 27, 20),
    [
      ['Design', 'Update the icon set', 'Jun 14', 'MR', sky, blue],
      ['Content', 'Review release notes', 'Jun 17', 'KW', mint, green],
    ].map(([tag, s, date, person, bg, fg], i) => {
      const y = 52 + 122 * i
      return [
        rect(10, y, 282, 112, paper, 12, edge),
        button(tag, 24, y + 12, 73, 23, bg, fg, 7, 12),
        icon('Ellipsis', 258, y + 23, 18, muted),
        text(s, 24, y + 55, 249, 16, ink, true),
        icon('Calendar', 24, y + 87, 15, muted),
        text(date, 46, y + 87, 103, 13, muted),
        dot(263, y + 87, 28, bg),
        center(person, 249, y + 87, 28, 11, fg, true),
      ]
    }),
  ),
]
