# Crackup

[Open the live editor](https://crackup-studio.netlify.app/) · [Product study](study/README.md) · [Rendering and input](study/architecture.md) · [Template inventory](study/evidence/inventory.json) · [Expansion plan](study/expansion.md)

Follow an edit from the canvas to storage in the [interactive backend diagrams](study/backend.html) or [read the 12-page PDF](study/backend.pdf). Download the HTML file and open it locally to explore the diagrams.

Crackup is a browser-based wireframing and prototyping studio. It opens an editable three-screen hiking app called Trail Finder. All screenshots, projects and library controls are independent web designs. The supplied iOS archive is neither bundled nor needed at runtime.

## Use an iPad as the drawing pad for a Mac

1. Join the same Wi-Fi network on both devices. Open the sketch in Chrome on the Mac.
2. Click **Pair iPad** next to Layers, then **Create pairing code**. From Projects, click **Pair iPad** and choose a sketch. You can also [open the pairing panel directly](https://crackup-studio.netlify.app/pair).
3. Scan the QR code with the iPad camera, open the link in Safari and tap **Connect to Mac**. Alternatively, copy the link and open it on the iPad. The invitation works once and expires in three minutes. Keep it private. It shares the whole open sketch, including hidden layers, and permits editing.
4. Use the iPad toolbar to choose the pen, ink, color, width, eraser or pan tool. Tap **Finger on** to reserve drawing for the Pencil. Fingers can still pan or pinch. Undo and redo affect the Mac's sketch history. The Mac saves the sketch.
5. Tap **Library** for frames, elements and symbols, or **Layers** to arrange the Mac sketch. **Studio** opens the full editor for text, images, shapes, prototyping and export. Tap **Quick Draw** to return to the drawing toolbar without reconnecting.
6. Tap **Full screen** in the pad toolbar to hide Safari's bars. For a Home Screen app, open the pad, tap Share, then **Add to Home Screen**. It installs as Crackup Pad and opens full screen. In that app, click **Copy pairing link** on the Mac and paste it into the pad. The Mac's sketch menu also offers **Full screen**.
7. Let edits finish before closing either tab. Tap **Disconnect** on the iPad, click **Disconnect iPad** in the Mac's pairing panel, or close the sketch. Make a fresh code to reconnect.

If either device stops answering for 5 seconds, both show **Reconnecting…**. The session continues as soon as messages arrive again. It ends after 15 seconds of silence, 30 seconds if that device's own tab is in the background, or 2 minutes after the iPad reported that it is going to sleep. Waking the page or a network change restarts that period. A long pause between timers is not a wake-up. Without any message for 135 seconds the session ends regardless. A Wi-Fi drop that the browser reports as failed ends it at once.

If both devices change the sketch at the same time, nothing is lost. An eraser sweep is checked again when the pen lifts. Layers that moved out of its path or were locked meanwhile are kept. A layer moved under the path is erased where the path now crosses it. Ink that the other device already cut away no longer counts. Studio edits made while the Mac is typing, exporting or dragging show **Waiting for the Mac…**. Each then applies as its own undo step. If the Mac also changed or removed one of those layers, that layer keeps the Mac's version and the iPad says so. An edit that would push the sketch past 20,000 layers is refused with a message.

If one device runs an older copy of Crackup, pairing stops with **Update both devices: reload this page** and a **Reload this page** button. The current protocol is version 3, so builds from before this release are refused even if they called themselves version 2. A 14a3eaa iPad shows its own "different versions" advice. A v1 iPad shows the instruction as its sketch title. A v1 Mac only says that the iPad disconnected. Reload Crackup once on each device while online, then make a new code. The service worker loads the new release on that first reload (`OLD_DIST=… npm run test:update` checks this). The pad route never registers the worker, so it always loads from the network.

The public site is on Netlify's Free plan, which shows a "Powered by Netlify" badge in the bottom right corner. The clean fix is the project's badge setting: **Project configuration → General → Powered by Netlify badge**. It unlocks on a Personal or Pro plan, where the badge is off by default ([Netlify docs](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/)). Until then, the badge stays visible and usable. Only while a pen or touch stroke is in progress on the canvas or pad does it ignore input, so a resting palm cannot open it mid-stroke. **Full screen** leaves it out entirely. Touches that start within 12 px of the pad's left or right edge are ignored, while the Pencil draws edge to edge.

For link diagnostics, add `?paddiag` to the address on both devices, or set `localStorage['crackup.paddiag'] = '1'`. The counters stay in memory as `crackupPadStats` and never include content or the pairing link. They stop when the session ends.

Keep both tabs open and awake. Pairing needs internet and the direct WebRTC connection needs local network access. Guest networks with device isolation can block it. If pairing fails, allow local network access, use Chrome on the Mac, and make a new link. Two WebKit sessions on a single test computer timed out. No camera, microphone or screen sharing permission is required by the app. See [connection details](study/architecture.md#ipad-drawing-pad).

## Try it

1. Press **Preview** and tap the first trail card. Use the back arrow or heart to navigate. Tap empty space to reveal hotspots. Return to **Design** to edit the artwork.
2. Open **Projects** with the top-left arrow. Choose **New sketch** for a blank canvas or **New example sketch** for a fresh demo.
3. Use **+** to insert frames, editable elements and symbols. Double-click to drill into a group or use **Style → Ungroup**. In **Prototype**, connect objects or draw a hotspot, choose a destination and test it in Preview.
4. Select the pen, then tap it again to choose the ink profile, width and recognition behavior. On a phone, scroll the tool strip sideways and use the numbered frame navigator. Scroll to pan, or pinch or hold Ctrl/⌘ while scrolling to zoom. The project title opens **Canvas & input**.
5. For a resting palm, turn on **Ignore all touch on canvas** before drawing. This also disables touch pan and pinch, so use the zoom controls. With it off, pen input suppresses competing touches during a stroke and for 250 ms after lift. Try **Draw with Pencil in Select** to switch automatically between pen input and mouse selection.
6. Use **Export** to download editable `.crackup` files, raster PNGs or a multipage raster PDF. Multiple PNGs are zipped. Back up important sketches independently. Keep each editable backup within the import limits of 20,000 layers and 100 MiB. Split larger projects before relying on a file backup.

## Arrange a batch of screenshots

Select several files with **Insert image**, drop them onto the canvas or paste multiple image files. **Arrange images** shows the thumbnails in placement order. Pick a shared frame, columns, spacing and inset. Select a thumbnail and use the arrows to change its position. **Place** creates a separate frame and editable image layer for each file. Images retain their proportions. The grid moves clear of existing work if needed. A single undo removes the whole batch.

Open the sketch title and choose **Image thumbnails** to jump to a photo. Unlock the canvas to let the view move. Individual photos still insert immediately. The same workflow is available on a paired iPad in **Studio**.

## Find a layer

In the editor, tap the stacked sheets beside the sketch title. Search by name, text, icon or object type. Tap an eye to hide or show one layer, or tap a row for the full name and Style controls. Reopening Layers scrolls to the selected object. The adjacent **Pair iPad** button opens pairing in Design and Prototype.

Drag the six dots at the left of a row, tap its up or down arrow, or focus the row and press **Option/Alt + ↑ or ↓**. The top row draws in front. Search narrows the destinations to matching rows. Locked items must be unlocked to move. Device backgrounds stay behind the artwork and can be reordered among themselves. Undo and Redo keep Layers open.

The [layer test report](study/layers.md) documents the development fixtures and the edge cases.

## Draw on a phone or tablet

Choose Pen, Pencil or Marker, then drag one finger. Two fingers move the canvas or pinch to zoom. With Select, drag empty space with one finger to pan, or drag an object to move it. Choose Pan to navigate from anywhere, including over artwork. If an older device preference blocks touch, tap **Enable touch** or **Enable finger drawing** on the canvas. Tap the active pen again to change this setting. Touch preferences follow the device when you open a synced project.

## Erase and edit

Select **Eraser** and drag a Pencil, mouse or finger across a mark. The default removes the entire stroke or drawn shape, including recognized shapes. Tap the size label or tap the tool again to change the width. Turn on **Partial eraser** to cut through only part of a stroke. Two fingers move the canvas unless strict touch exclusion is enabled.

**Include objects** also affects unlocked template parts, converted ink, text, icons and images under the eraser. A sweep can affect several overlapping layers. Text, icons and images use rectangular bounds. Frames, locked layers and prototype hotspots are protected. One Undo restores the whole gesture.

After **Lasso**, drag the selection with a Pencil to move it. With automatic Pencil drawing enabled, drawing outside the selection starts a new stroke. In **Prototype**, choose **Draw hotspot** and drag inside a frame, then select a destination. Hotspots stay invisible in the artwork.

## Find and insert components

Press **/** or **⌘/Ctrl + K** to open Elements with the search field focused. Try `wallet whop`, `meta slider`, `vercel prompt` or `shadcn pricing`. Press Enter to place the first match. On a touch screen, use **+ → Elements**, choose one of the four kit filters and tap a card. Select **Style → Ungroup** to edit the parts. Style includes a reference link on kit designs.

The [48 kit designs](study/kits.md) bring the total to 375 editable elements. They are wireframes. Prototype links supply interactivity. The [97 frame presets](study/dimensions.md) show logical points or pixels. Search Frames by model generation or dimensions such as `951x669`. Rotate before inserting.

## Check a Pencil

Open the sketch title, then **Canvas & input → Test Pencil input**. Try a light stroke, a hard stroke and the side of the nib. The scratchpad shows the last reading and never adds marks to the sketch. Sensor support varies by device and browser. A zero roll reading can mean the browser omitted it. Keep **Palm rejection** enabled to filter elongated or expanding contacts, pen proximity and recent lift. If a “Touch filtered” message appears while using your finger, open the sketch menu, choose **Canvas & input**, then turn off **Palm rejection** to check whether the browser is misreporting contact size. Use **Ignore all touch on canvas** for a stricter mode.

## Use two devices

The app saves locally by default. The public URL opens a separate workspace for each browser. To sync drawings, folders and trash, open **Projects → Cloud sync → Create cloud library**. Store the 43-character key privately. On the second device open the same site, paste the key into **Cloud sync**, and select **Connect and merge**. Local projects join the library. The untouched initial sample is skipped on a fresh browser.

The key grants read, edit and removal access. There is no email account, key recovery or read-only sharing. The browser saves the key with the local workspace. Disconnect before giving anyone access to that browser, and remember that disconnecting leaves local drawings intact. Do not put keys in tickets, screenshots, URLs or Git. Clearing site data removes the local copy and key.

Changes upload after an idle period. Reopen Projects or choose **Sync now** to check for remote updates. After working offline, reconnect and confirm **Up to date** before leaving the device. If two copies diverge, **Keep both versions** preserves the remote project and adds the local version with a new ID. Resolve differences manually. **Remove cloud data** clears the remote snapshot after confirmation. It leaves device copies intact.

Each encrypted snapshot can hold up to **4,000,000 bytes after compression**, with a 100 MiB uncompressed ceiling. Image-heavy libraries may exceed that limit. Local editing and file export still work. Personal element sets and device preferences stay local. The backend stores a current snapshot without revision history or live collaboration.

## Develop and verify

Use a recent supported Node.js with npm. Development and static preview support all local tools. The storage endpoint runs on Netlify Functions. For local backend work use `netlify dev` with a development site and test data.

```sh
npm ci
npm run dev
npm run build
npm run preview -- --host 0.0.0.0 --port 4173 --strictPort
```

Use HTTPS for iPad testing. A plain LAN address may lack Web Crypto, service workers or additional input samples. To work offline, first open the production site while online and let the application cache finish. The hosted and localhost origins have separate storage. Use file export and import to transfer existing local projects.

```sh
npm test
npx playwright install webkit
npm run test:browser
# With a production preview running on port 4173
npm run test:offline
npm run test:stress
ENGINE=webkit npm run test:stress
node tests/eraser-stress.mjs
npm run test:zoom
npm run test:soak
ENGINE=chromium npm run test:zoom
ENGINE=chromium npm run test:soak
CLOUD_STRESS=1 npx playwright test tests/cloud.spec.js
```

For a manual stress test, [download Solar network](study/examples/solar-network.crackup) and use **Projects → Import sketch**. Its 120 linked screens contain 19,200 editable layers. Each automated stress run starts with an isolated browser profile, generates this layout, adds 800 strokes, checks navigation and history, and verifies the project after autosave, reload, download and reimport. Set `STRESS_URL` to change the target origin. The test uses local storage on that origin and leaves cloud sync off. See the [performance results](study/verification.md#large-project-stress-test).

Browser tests use installed Google Chrome and Playwright WebKit. Set `PORT` to run them beside another checkout's dev server. Every spec inherits that base URL. `reuseExistingServer` accepts whatever already listens on the port, so check that it serves this checkout. Set `STRESS_URL` only to test a deployment, which skips development fixtures. `PAD_ERASE_SECONDS` shortens the paired erase stress test. The default cloud test runs the real function handler against a temporary in-memory store. For an end-to-end test against a deployed site, set `CLOUD_TEST_URL` to its HTTPS origin and run `npx playwright test tests/cloud.spec.js`. It creates a random test library and removes its contents on success.

## Release workflow

Commit each major change separately after checking the relevant tests. Push the reviewed branch to GitHub. Production deploys are explicit. A push alone does not release changes. From a checkout linked to the correct Netlify project, run `npm run build`, then `netlify deploy --no-build` for a draft. Verify it before running `netlify deploy --prod --no-build` with the same output. The site uses the function and headers in [netlify.toml](netlify.toml). No storage credentials belong in the browser bundle.

See [verification and known limits](study/verification.md) before claiming Apple hardware or native file parity.
