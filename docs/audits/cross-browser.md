# Cross-browser audit

Two audits, the newest first, and a list of what came after them. The bar in both: every break of a flow or layout is fixed with a test, and cosmetic
differences are only listed.

- [Stage 9](#stage-9-what-came-after), 2027-01-01: no new audit, only what is untested.
- [Stage 8](#stage-8-the-harbor), 2026-12-29: the finished harbor.
- [Stage 7](#stage-7-the-site-before-the-harbor), 2026-12-15: the site before it, with the checklist for my iPhone then.

## Stage 9: what came after

Stage 9 had no audit of its own. CI ran every change in Chromium, Firefox, and WebKit at all sizes, and its machines have no GPU.

Not tested, besides what Stage 8 lists:

- The blank first paint (#418) and `Self-heal` staying in place (#420) in Safari itself. Both were fixed and tested in Playwright's WebKit.
- Anything since 0.9.0 on a real phone or tablet, or in a screen reader: the experience list in two groups, the arrival card's `Close`, and the
  buttons that fade with the picture.
- The share cards in LinkedIn and Slack (#403).

## Stage 8: the harbor

Stage 8, Task 13 step 3 ([#315](https://github.com/roarceus/roarceus.github.io/issues/315)), 2026-12-29, on `main` after
PR #384 plus the fixes below.

**Result:** every flow works in Chrome, Edge, Firefox, and WebKit at seven sizes. Six things were broken, and all are fixed.
Three of them only show with a real GPU or in Firefox's 3D, which CI doesn't have.

### What was checked in Stage 8

| Browser                              | How it ran                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| Chrome 159 and Edge 159              | The installed browsers on Windows, 3D on the NVIDIA GPU                               |
| Firefox 159                          | Playwright's build on Windows, 3D on the NVIDIA GPU (the regular one isn't installed) |
| WebKit (Safari's engine, not Safari) | Playwright's build on Windows, 3D on                                                  |

1. **A scripted pass** with real clicks and keys, motion on, at 320x568, 375x812, 844x390, 768x1024, 1280x800, 1920x1080, and
   2560x1440, 25 steps each. 693 of the 700 steps passed. The other 7 are `Sound` in WebKit: Playwright's build on Windows has no Web Audio.
   Contact messages were mocked. The small sizes had touch, but no browser posed as a phone (CI's e2e does that).
2. **The 3D e2e tests in Firefox with the GPU**, which CI's Firefox skips: 303 at 1280x800. 291 passed, 4 were skipped, and 8 failed: two were
   a break (#393), and the rest are below. CI runs all the others in every engine on each PR.
3. **Pictures of the same moments** side by side in Chrome, Firefox, and WebKit, at 375x812, 844x390, and 1280x800.

The steps: the arrival and its card, the turn of the light, home, a click on a container, stepping inside and out, the booth, the bottle, the
plunger, `Self-heal`, the helm, the lost connection and the way back, sound, four sections, the terminal with Tab, contact (empty and sent), turning
the window, the flat map, the plain view, a project, updates, privacy, the 404 page, and printing. None had an uncaught error, a CSP
error, or sideways scroll.

### Safari on my iPhone, in Stage 8

I went through this on my iPhone 15 Pro, on the preview of PR #395 (2026-12-29), and all of it was fine:

1. The home view stays in 3D for 30 seconds and looks sharp.
2. Dragging, pinching, and tapping an island and a container feel smooth.
3. Sideways, `Step inside` is at the top left, clear of the details, and works.
4. Sound turns on and off.
5. The helm: taking it, sailing, and leaving.
6. After a minute in another app the harbor is still there.

### Fixed in Stage 8

| Issue | Where                          | What was wrong                                                                                                          | Fix                                                                       |
| ----- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| #389  | Every browser, seen in WebKit  | The slow 3D check judged the harbor while its last parts still loaded                                                   | It waits for them, 10 s from the first frame at most                      |
| #390  | Firefox and WebKit             | Loading made the scene draw fewer pixels, and it stayed blurred: Firefox at 75% in 5 of 8 visits, WebKit at half in all | It draws at full sharpness again once the harbor is whole                 |
| #391  | Chrome, Edge, WebKit           | After a lost graphics context the flat map lay on white, or on the last 3D picture in WebKit                            | The canvas hides while the flat map shows                                 |
| #392  | Every browser, 844x390         | The open details covered `Step inside`                                                                                  | Sideways the button is at the left                                        |
| #393  | Firefox                        | An uncaught error when the sound's code fails to load                                                                   | It's caught; the message stays                                            |
| #394  | Every browser, 320 and 844x390 | The names made room for the plunger's raft, and `CKA` had no place left: gone in 87% and 23% of the looks               | One more place, lower down: none hidden in six minutes, or from 60 starts |

### WebKit here is at the limit of the slow 3D check

Playwright's WebKit on Windows still goes to the flat map with #389 fixed, about 10 s into a first visit and 6 s into the next. That is no longer the
loading: the settled harbor runs at 22 to 25 frames a second there, and the limit is 25. Our own code takes 4 ms of each
frame. The rest grows with the window (35 ms a frame at 1280x800, 15 at 640x480), so it is most likely how that build puts a
canvas on the screen. It says little about Safari: on my iPhone 15 Pro
the harbor stays in 3D.

### Listed, not fixed, in Stage 8

I went through this list for 1.0.0 (#404) and accept what is left, each for its reason.

- A request's light can pass close to the camera at the helm, and is a large pale disc for a moment. Hiding it near the
  camera would make lights blink out.
- Firefox shows no focus ring after Enter on a button that was just clicked, only from the first Tab on. That's the browser's own rule.
- Firefox keeps the harbor's cursors if the system's contrast setting changes during a visit, until the next load. That's rare, and the
  cursors work all the same.

### Not site bugs, in Stage 8

- axe crashes Playwright's Firefox on the bottle's note (its rules for ARIA attributes). Moving the mouse over it, selecting, scrolling, and reading
  every style don't, and axe passes there in Chromium and WebKit.
- Restarting the scene five times takes Firefox about 27 s, so its memory test runs out of its 30 s. With more time it passes.
- Firefox rounds two buttons that touch 0.00002 px over each other: the test allows for it now.

### Not tested in Stage 8

- Safari on macOS, any iPad, and iPhones other than mine.
- The regular Firefox release, Firefox on Android, and Chrome on a real Android phone.
- Sound in WebKit, and 3D speed on any real phone.

## Stage 7: the site before the harbor

Stage 7, Task 5 Step 3 ([#266](https://github.com/roarceus/roarceus.github.io/issues/266)), 2026-12-15, on `main` after
0.8.1 (with #294) plus the fixes below. The bar: every browser-only break of a flow or layout is fixed with a test in
that browser, and cosmetic differences are only listed.

**Result:** four breaks found, all fixed. Every flow now works in Chrome, Edge, Firefox, and WebKit at all four sizes.
I also ran the [checklist](#safari-on-my-iphone) in Safari on my iPhone (2026-12-15) and found one more problem, also
fixed: sideways inside a pod, the Leave button covered the room's objects in every browser (`scene3d.spec.ts`).

### What was checked

| Browser                                   | How it ran                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| Chrome 159 and Edge 159                   | The installed browsers on Windows, 3D on the GPU                               |
| Firefox 159                               | Playwright's build on Windows, 3D on the GPU (the regular one isn't installed) |
| WebKit 27.2 (Safari's engine, not Safari) | Playwright's build on Windows, 3D on                                           |

Sizes: 320x568 and 768x1024 with touch, 1280x800 and 2560x1440 with a mouse. Three passes:

1. The checklist below, scripted with real taps, clicks, and keys, motion on. Contact messages were mocked.
2. The production e2e tests in all 16 combinations (about 555 passed per browser, none failed), and the dashboard
   ones in Chrome, Edge, and Firefox with the GPU, which CI doesn't have. WebKit's dashboard tests run on CI.
3. Screenshots of the same moments side by side: Chrome, Firefox, and WebKit.

### Results

"Fixed" means it broke there, and passes now.

| Flow                                                                 | Size | Chrome | Edge  | Firefox | WebKit |
| -------------------------------------------------------------------- | ---- | ------ | ----- | ------- | ------ |
| Boot and Skip boot, 3D, fonts, no console or CSP errors              | All  | Pass   | Pass  | Pass    | Pass   |
| Drag, zoom, and hover (mouse sizes), object list, Pause motion       | All  | Pass   | Pass  | Pass    | Pass   |
| Open an object; page its details; close by button, Esc, and Back     | All  | Pass   | Pass  | Pass    | Pass   |
| Pod room: step in, every object, About, leave every way              | 320  | Fixed  | Fixed | Pass    | Fixed  |
|                                                                      | 768  | Fixed  | Fixed | Pass    | Fixed  |
|                                                                      | 1280 | Pass   | Pass  | Pass    | Pass   |
|                                                                      | 2560 | Pass   | Pass  | Pass    | Pass   |
| Terminal: typing, Tab, history, paging, links, `clear` (desk sizes)  | 1280 | Pass   | Pass  | Pass    | Pass   |
|                                                                      | 2560 | Pass   | Pass  | Pass    | Pass   |
| Every button; Break something, Self-heal, scale; badges after reload | All  | Pass   | Pass  | Pass    | Pass   |
| Contact on `/`: errors, sent, server error                           | 320  | Pass   | Pass  | Fixed   | Pass   |
|                                                                      | 768+ | Pass   | Pass  | Pass    | Pass   |
| Contact on `/plain/`: errors, sent, server error                     | 320  | Pass   | Pass  | Pass    | Fixed  |
|                                                                      | 768+ | Pass   | Pass  | Pass    | Pass   |
| Plain view, projects, updates, privacy, 404, resume                  | All  | Pass   | Pass  | Pass    | Pass   |
| `?run=` links, page transitions, Back to `/`                         | All  | Pass   | Pass  | Pass    | Pass   |
| Printing the plain view                                              | Page | Pass   | Pass  | Pass    | Fixed  |
| Turning the phone, resizing the window, no sideways scroll           | All  | Pass   | Pass  | Pass    | Pass   |

### Breaks, all fixed

| #   | Where                       | What was wrong                                                                                                                                                       | Fix                                       | Test                              |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------- |
| 1   | Chrome, Edge, WebKit, touch | A tap in the 3D scene opened the details under the finger, and the tap's own click landed on them: at 320 the Secret could close at once, the Service's link pressed | The scene cancels the click after a touch | `pick.test.ts`, `scene3d.spec.ts` |
| 2   | Firefox at 320              | Pressing `kubectl apply` turned the contact window back to page 1, so "created" or the error was never seen                                                          | The pager allows a pixel of rounding      | `contact-manifest.spec.ts`        |
| 3   | WebKit at 320               | After a failed send on the plain form, the field with the error sat under the sticky section links                                                                   | The form scrolls the field clear of them  | `contact.spec.ts`                 |
| 4   | WebKit, printing            | The addresses after links didn't wrap: 848px of content on a 700px page                                                                                              | Links print inline                        | `plain.spec.ts`                   |

### Listed, not fixed

I went through this list for 1.0.0 (#404) and accept what is left, each for its reason.

- Page heights differ by at most 1px in Firefox (rounding), which nobody can see.
- Firefox scrolls the plain view's section links a little less far, so the current one can be cut at the edge. The
  heading it leads to is in view.

### Not site bugs

- Firefox fails three dashboard tests with the GPU, which CI skips (no WebGL2 there): a resize during the page load
  hangs Playwright (#221), a phone-only skip doesn't apply because Playwright can't emulate phones in Firefox, and a
  drag released above the window never ends (inside the window, the same drag and zoom work).
- Playwright's WebKit screenshots add a style that our CSP blocks, which logs an error. Without screenshots there is none.

### Not tested

- Safari on macOS, and on iPhones and iPads other than mine.
- The regular Firefox release, Firefox on Android, and Chrome on a real Android phone.
- Printing on paper (the print layout was checked at 320, 480, 600, 640, 700, and 740px wide).

### Safari on my iPhone

On the PR's preview, upright unless it says otherwise. Run on 2026-12-15: everything passed except the Leave button
sideways (fixed, see the top; I didn't note the model or iOS version).

1. **Load:** the cluster appears in 3D and the boot plays. Reload and press Skip boot. Nothing sits under the notch or
   the home indicator.
2. **Scene:** tap a pod: its details open and stay open. Drag turns the scene, a pinch zooms it. It feels smooth, and
   the phone doesn't get hot within a minute. Press Pause motion, then Resume motion.
3. **Details:** press Next, Previous, and Close. Open a pod again and swipe back: the details close.
4. **Pod room:** open askTRACE, press Next until Step inside shows, and press it. Close the details. Tap ConfigMap,
   Secret, Service, and Events, closing each: each one stays open until I press Close. Press About: the room stays. Press
   Leave.
5. **Buttons:** swipe the bottom row and press each one. Press Break something, then Self-heal: the pod turns red, then
   recovers.
6. **Contact on `/`:** press Contact, then `kubectl apply` while empty: the error shows. Tap a field: the page doesn't
   zoom in, and the keyboard doesn't cover the field. Don't send it, since the preview sends a real message.
7. **Turn the phone** on its side with a pod open, then back: nothing is cut off.
8. **Safari's toolbar:** let it shrink and grow: the bottom row of buttons stays fully visible.
9. **Plain view:** press Plain, then a section link: the heading isn't covered. At the bottom, send the form empty: the
   first field and its error are visible.
10. **Other pages:** a project, an update, Privacy, and Resume open, and Back returns to each page before it. Nothing
    scrolls sideways.
