# Cross-browser audit

Stage 7, Task 5 Step 3 ([#266](https://github.com/roarceus/roarceus.github.io/issues/266)), 2026-12-15, on `main` after
0.8.1 (with #294) plus the fixes below. The bar: every browser-only break of a flow or layout is fixed with a test in
that browser, and cosmetic differences are only listed.

**Result:** four breaks found, all fixed. Every flow now works in Chrome, Edge, Firefox, and WebKit at all four sizes.
I also ran the [checklist](#safari-on-my-iphone) in Safari on my iPhone (2026-12-15) and found one more problem, also
fixed: sideways inside a pod, the Leave button covered the room's objects in every browser (`scene3d.spec.ts`).

## What was checked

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

## Results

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

## Breaks, all fixed

| #   | Where                       | What was wrong                                                                                                                                                       | Fix                                       | Test                              |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------- |
| 1   | Chrome, Edge, WebKit, touch | A tap in the 3D scene opened the details under the finger, and the tap's own click landed on them: at 320 the Secret could close at once, the Service's link pressed | The scene cancels the click after a touch | `pick.test.ts`, `scene3d.spec.ts` |
| 2   | Firefox at 320              | Pressing `kubectl apply` turned the contact window back to page 1, so "created" or the error was never seen                                                          | The pager allows a pixel of rounding      | `contact-manifest.spec.ts`        |
| 3   | WebKit at 320               | After a failed send on the plain form, the field with the error sat under the sticky section links                                                                   | The form scrolls the field clear of them  | `contact.spec.ts`                 |
| 4   | WebKit, printing            | The addresses after links didn't wrap: 848px of content on a 700px page                                                                                              | Links print inline                        | `plain.spec.ts`                   |

## Listed, not fixed

- Page heights differ by at most 1px in Firefox (rounding).
- Firefox scrolls the plain view's section links a little less far, so the current one can be cut at the edge.

## Not site bugs

- Firefox fails three dashboard tests with the GPU, which CI skips (no WebGL2 there): a resize during the page load
  hangs Playwright (#221), a phone-only skip doesn't apply because Playwright can't emulate phones in Firefox, and a
  drag released above the window never ends (inside the window, the same drag and zoom work).
- Playwright's WebKit screenshots add a style that our CSP blocks, which logs an error. Without screenshots there is none.

## Not tested

- Safari on macOS, and on iPhones and iPads other than mine.
- The regular Firefox release, Firefox on Android, and Chrome on a real Android phone.
- Printing on paper (the print layout was checked at 320, 480, 600, 640, 700, and 740px wide).

## Safari on my iPhone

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
