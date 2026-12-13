# Frame dimensions

Audited 13 December 2026. The 97 picker presets in `src/devices.js` include the base frames from `src/catalog.js`. Width comes first. One canvas unit represents one logical point (`pt`) on Apple layouts or one pixel (`px`) in the chosen generic layout. Export resolution is a separate setting.

These are full rectangular bounds. Insets, display zoom, split windows, browser controls, fold position and system bars can all change the area available to an app. Corner radii are editable approximations. One radius cannot model asymmetric corners on a foldable. We checked published measurements and specifications, without measuring physical devices ourselves.

## iPhone

[Apple’s UIKit display table](https://developer.apple.com/library/archive/documentation/DeviceInformation/Reference/iOSDeviceCompatibility/Displays/Displays.html) distinguishes logical points, native pixels and rendering scale. For example, the 8 Plus lays out at 414 × 736 pt even though the panel is 1080 × 1920 px. The first SE is the 320 × 568 pt **Compact phone**. The **iPhone SE** entry covers generations 2 and 3 at 375 × 667 pt.

[Use Your Loaf’s model table](https://useyourloaf.com/blog/iphone-17-screen-sizes/) covers the other conventional phones through the 17 family. It reports 375 × 812 pt for the 12 and 13 mini, which downsample the rendered image. The 11 and 11 Pro Max share 414 × 896 pt at 2× and 3× respectively. Slash names group equal layout sizes. Separate entries can also be aliases, such as the 15 Pro and 16 / 15 Pro.

[Apple’s 18 Pro specifications](https://www.apple.com/iphone-18-pro/specs/) and [simulator measurements](https://screens.guide/) agree on 402 × 874 pt for Pro and 440 × 956 pt for Pro Max at 3×. The Air has its own 420 × 912 pt display.

### Duo

| Position | Logical frame (pt) | Render at 3× (px) |
| --- | ---: | ---: |
| Outer, upright | 466 × 678 | 1398 × 2034 |
| Inner, open landscape | 951 × 669 | 2853 × 2007 |

[App Store Connect screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) match [Xcode 27.1 window measurements](https://randyventures.com/blog/iphone-duo-screen-sizes-and-layout-notes-for-developers/). The [inner panel](https://support.apple.com/en-us/148588) is physically 2670 × 1878 px in landscape. Dividing that by three gives the wrong layout size. Rotating the inner frame gives 669 × 951 pt. [Apple’s guidance](https://developer.apple.com/iphone-duo/prepare/) covers smaller windows and changing poses. The old 344 × 882 and 768 × 884 sizes remain available as generic foldable sketches only.

## iPad

[Use Your Loaf’s iPad table](https://useyourloaf.com/blog/ipad-2024-screen-sizes) and [Apple’s screenshot groups](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) distinguish these full-screen layouts.

| Family | Logical size (pt) |
| --- | ---: |
| 9.7″ and mini 1–5 | 768 × 1024 |
| 10.2″, generations 7–9 | 810 × 1080 |
| mini 6 and [A17 Pro](https://support.apple.com/en-ie/121456) | 744 × 1133 |
| mini [A20 Pro](https://support.apple.com/en-us/149482) at [2×](https://screens.guide/devices/ipad-mini-a20-pro) | 756 × 1158 |
| Air 11″ M2–M4 | 820 × 1180 |
| Pro 11″ generations 1–4, also offered rotated | 834 × 1194 |
| Pro 11″ M4/M5 | 834 × 1210 |
| Air 13″ M2–M4 and Pro 12.9″ | 1024 × 1366 |
| Pro 13″ M4/M5 | 1032 × 1376 |

## Apple Watch

Use [Apple’s case families](https://developer.apple.com/documentation/watchos-apps/supporting-multiple-watch-sizes) and [2× screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). The same nominal case size can cover different displays.

| Family | Case (mm) | Corresponding layouts (pt) |
| --- | --- | --- |
| [Series 1–3](https://support.apple.com/en-ie/111891) | 38 / 42 | 136 × 170 / 156 × 195 |
| Series 4–6 and [SE](https://support.apple.com/en-ie/111862) | 40 / 44 | 162 × 197 / 184 × 224 |
| [Series 7–9](https://support.apple.com/en-us/111833) | 41 / 45 | 176 × 215 / 198 × 242 |
| [Series 10](https://support.apple.com/en-asia/121202) through [12](https://support.apple.com/en-mide/148589) | 42 / 46 | 187 × 223 / 208 × 248 |
| Ultra 1 / 2 | 49 | 205 × 251 |
| Ultra 3 / 4 | 49 | 211 × 257 |

## Mac, widgets and generic layouts

- The [24″ iMac](https://support.apple.com/en-ie/121556) at 2× gives 2240 × 1260 pt. The Air entries use [reported scaled modes](https://simlord.eu/en/viewport-sizes/) of 1470 × 956 and 1710 × 1107 pt for 13″ and 15″ respectively. [Apple gives native pixel dimensions](https://www.apple.com/macbook-air/specs/). Scaling is configurable, so these are examples.
- [Apple’s widget tables](https://developer.apple.com/design/human-interface-guidelines/widgets) give 158 × 158, 338 × 158 and 338 × 354 pt on 390 × 844 and 393 × 852 pt phones. The corresponding circular and rectangular accessories are 72 × 72 and 160 × 72 pt. Extra large uses the **device** row for a 1024 × 1366 pt iPad, 748 × 356 pt. WidgetKit’s larger design canvas is a separate size.
- Generic Android, foldable, desktop, round watch and web presets are illustrative viewport sizes. Web dimensions use CSS pixels. Web 16:9 uses an exact 1536 × 864 ratio, while Notebook preserves 1366 × 768. The 1600 × 900 desktop is labeled HD+. TV and icon presets are pixel canvases. Mac App is an arbitrary window in points. None of these generic sizes claims device verification or platform submission compliance.

Run `node --test tests/dimensions.test.mjs tests/catalog.test.mjs` to check every entry against the fixed expectations, including names, units, notes and valid radii. These offline tests cover preset data. Rendered bounds and picker interaction require the browser tests.
