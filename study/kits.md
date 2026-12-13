# Editable design kits

Crackup includes 48 original compositions based on the component patterns below. Each captures a single visual state. For example, the movement dialog shows a selected radio option and the agent plan shows two finished steps. Inserting a design creates a group of editable layers. Ungroup it to change individual labels, colors, icons, chart segments and controls.

The examples use Crackup’s existing SVG shapes, bundled Inter, generic monospace and local Lucide icons. They use fictional content and adapt the source layouts to phone widths. They do not load vendor components, fonts or images, run an AI model, submit forms or simulate headset input. The `source` field links to the reference for each design.

## Frosted UI · 10

Whop’s [Frosted UI repository](https://github.com/whopio/frosted-ui) and [component stories](https://storybook.whop.dev/) informed these examples. The [credit card](https://github.com/whopio/frosted-ui/blob/main/packages/frosted-ui/src/components/credit-card/credit-card.stories.tsx) uses a custom front face made from editable gradients. The [stacked horizontal bar](https://github.com/whopio/frosted-ui/tree/main/packages/frosted-ui/src/components/stacked-horizontal-bar-chart) places the percentages in a visible legend. The other designs use the avatar stack, callout, filter chips, switches, dropdown menu, progress, drawer and segmented control patterns. Warm accents and soft surfaces tie these examples together.

## ShadcnSpace · 10

Checked the free Base UI blocks with the ShadcnSpace MCP registry, confirmed each with its install metadata and inspected the public [registry](https://shadcnspace.com/docs) files. Crackup uses the following portions of those blocks.

| Source                                                                        | Adaptation                                            |
| ----------------------------------------------------------------------------- | ----------------------------------------------------- |
| [pricing-01](https://shadcnspace.com/r/pricing-01.json)                       | One featured tier with benefits and trial action      |
| [testimonial-01](https://shadcnspace.com/r/testimonial-01.json)               | Quote, performance figure and author initials         |
| [widget-01](https://shadcnspace.com/r/widget-01.json)                         | Cash flow split into earnings and expenses            |
| [chart-01](https://shadcnspace.com/r/chart-01.json)                           | Seven months of sales by channel with editable stacks |
| [faq-01](https://shadcnspace.com/r/faq-01.json)                               | Shipping questions with one expanded answer           |
| [newsletter-01](https://shadcnspace.com/r/newsletter-01.json)                 | Reader count and inline email form                    |
| [receipt-01](https://shadcnspace.com/r/receipt-01.json)                       | Order confirmation, item and totals                   |
| [timeline-01](https://shadcnspace.com/r/timeline-01.json)                     | Single vertical timeline for a narrow viewport        |
| [empty-state-01](https://shadcnspace.com/r/empty-state-01.json)               | Empty project list with a creation action             |
| [kanban-application-01](https://shadcnspace.com/r/kanban-application-01.json) | One column with two task cards                        |

## Meta Horizon OS · 10

The [Meta Horizon OS UI Set overview](https://developers.meta.com/vr/documentation/android-apps/ui-overview/) defines the button shelf, icon dialog, large slider, text tile buttons, side navigation items, switches, search bar, icon dropdown, choice list dialog and primary card. The [Interaction SDK guide](https://developers.meta.com/vr/documentation/unity/unity-isdk-uiset/) describes rounded backplates behind controls. The examples translate those spatial controls to flat panels with dark backgrounds and blue selection states.

## Vercel · 18

- Ten [AI Elements](https://elements.ai-sdk.dev/components) examples cover the prompt input, branched message, model selector, plan, confirmation, sources, tool, code block, terminal and microphone selector.
- Three [Geist](https://vercel.com/geist/introduction) examples use [status dots](https://vercel.com/geist/status-dot), a [fieldset](https://vercel.com/geist/fieldset) and [choiceboxes](https://vercel.com/geist/choicebox).
- The installed [Vercel Labs UI SDK](https://github.com/vercel-labs/ui) supplies unstyled behaviors. The visual treatments here are original. The [React documentation](https://ui-sdk.dev/docs/react) and the Markdown shipped with `@ui-sdk/react` informed the OTP input, file input, token input, tree and rating examples.

## Verification

Run `node --test tests/kits.test.mjs` to check distinct designs, layer bounds, names, local icons, label and icon separation, independent insertions, project validation and JSON import. All 666 layers fit within 390 × 844. During authoring, the designs were rendered with Crackup’s SVG renderer in Chrome. Chrome and WebKit measured all 259 text layers after loading the fonts and checked the renderer’s line wrapping. Every initial label fit its box on one line.
