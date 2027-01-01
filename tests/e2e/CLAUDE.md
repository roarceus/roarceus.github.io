# E2e conventions

- One Playwright run at a time, and never rebuild `dist` during one.
- Local runs: `--workers=2` (3 at most) in the background: a full run in two browsers with more ran this computer out
  of memory, and 39 tests failed (#308). Run Chromium and WebKit (Firefox runs in CI). Read CI
  annotations for retries before calling a PR green.
- `@dashboard` needs the fixtures build, `PUBLIC_ENABLED_FLAGS=fixtures` (`pnpm check` rebuilds
  without it). The game ships in production since the Stage 6 sign-off, so both builds show the
  concept's ten buttons. Untagged specs run on the production build, which has the dashboard on `/` too. Only one `astro preview` at a time (`pnpm exec astro preview stop`).
- Game state (#241): `window.__game.set({ pods, replicas, waiting })` replaces the game's state (what it leaves
  out is empty) and `__game.state()` reads it, in the fixtures build only. Wait for the hook first: it
  comes with the island. Read phases from `data-phase`, the pill's `data-health`, and the terminal.
- What loads late also makes a page without a GPU answer slowly: a 3D test that asks many questions or reads the pointer calls `allHere(page)`
  first, with `LONG_MS`. One that needs motion only for a button turns it on last: the ship's coast took 29 s at 2560x1440 on CI (#411).
- **Never press one of the harbor's buttons by name alone (#359):** most aren't on the page until something calls for them.
  `await chip(page, 'Break something')` shows the button first, wherever it is at this size, and `explore(page)` opens the sections.
  In the terminal, `Next` depends on the last result (#361), so `chip` runs `help` first when the button isn't in it.
- What loads after the harbor (bay, landmarks, booth, plunger) comes one by one, and `__scene3d.bay()` is undefined while one fades in: a
  test that reads the bay, or counts frames, calls `allHere(page)` first. The harbor also adds its buttons to the row at the bottom, which
  moves `Explore`: hover only once `Take the helm` shows (#383).
- `[data-fold]` is on the details card too: the terminal's box is `[data-group][data-fold]`.
- The desk's cards start folded (#304): `unfold(page, 'details', 'terminal')`, which opens the about view. A typed command opens the terminal
  and any view's details; a chip or a click opens the details only. `getByRole` skips what's folded, so read a
  folded log with a CSS locator (`echo` in `scene3d.spec.ts`). Camera distances depend on the open cards.
- Scope terminal text to `getByRole('log', { name: 'Terminal output' })`: the sr-only live region
  matches too. Playwright's `getByRole` matches substrings, so pass `exact: true`.
- Call `finishLoading(page)` before leaving or reloading the dashboard. There are two 2D maps (wide and upright), so
  locators need `:visible`.
- Run axe only after `fadesDone(page)` (`game.spec.ts`) whenever new output just printed: CI's WebKit
  once read the final lines mid-fade (contrast 1.24, #246). It waits at most 10 s.
- axe waits on timers, so it hangs on a paused `page.clock`: check axe mid-sequence on a real clock
  (delete pod's Terminating lasts about 3.4 s), and pause only for state checks (#152).
- WebKit's Tab skips links (on Windows Alt+Tab too): check a link's `tabIndex` there, Tab elsewhere.
- Firefox doesn't scroll to a focused control that's already partly in view, by Tab or by `focus()` (#315).
- Firefox's Tab leaves the page after its last control and doesn't come round, as Chromium's does: walk back with Shift+Tab (#359).
- Motion tests call `emulateMedia`, wait for `__scene3d.gliding()` to be false, and freeze time with
  `page.clock`. Phone 3D needs `window.__software3d = true` (`addInitScript`).
- An installed clock keeps running, page load included. Tests that time something from the start
  (the 3D hold, the arrival's limits) use `install({ time: 0 })` with `pauseAt(1000)` before `goto`. Pausing later uses `pauseSoon(page, ms)` (a plain `pauseAt` can land in
  the past). React renders in a real-time MessageChannel task: flush one before reading the DOM on a paused
  clock.
- Scene state that changes in a frame (the camera mid-glide, packets in flight) is polled, never
  read once after a DOM wait: on CI's software WebGL, the DOM can update a frame or more before the scene.
- Most islands are out of the home view, and containers stand in front of each other (#343). `spotOf(page, key)`
  (`tests/support/scene.ts`) finds where a thing shows and picks; the middle from `screen(key)` may be behind another one.
  `upClose` goes to its island first. A `?run=` link opens there too.
- Taking the helm recompiles about 40 shaders for the searchlight, on the page's own thread without a GPU: 1.5 s alone,
  over 5 s beside two other pages. Wait for `Leave the helm` with `FRAMED`.
- One `setViewportSize` per page after it loads. On CI, WebKit has taken a second one (back from a tall
  box) without laying the page out: `innerWidth` changed, but no resize event or ResizeObserver fired. To
  test both directions, use two tests, each starting at its own size (`drawn(page, viewport)`).
- Panel rows past page 1 (Step inside, pod chips on phones and at 1024x700) click unreliably in WebKit:
  press Enter on them instead.
- The pod room's tile targets are their `.hit` rects: click and measure those, not the link's box.
- With motion on, the first load of `/` starts with the arrival (#312), which hides the buttons and the prompt:
  `drawn` waits for its end, others call `landed(page)` (`tests/support/scene.ts`). `arrival.spec.ts` keeps the 3D
  chunk waiting (`holdScene`) to look inside the container, and leaves the clock alone. The config reduces motion for every test
  (`contextOptions`), so a test that needs motion calls `emulateMedia({ reducedMotion: 'no-preference' })`.
- The low-fps check starts once the plunger is there (#389), and is off in the `fixtures` build unless an init script sets `window.__fpsWatch`
  (`{ below, forMs }`); `{ below: 1000, forMs: 200 }` makes any motion after the arrival fall back.
- Screenshots: 1280x800 and 1024x700, scripts under `test-results/` (an e2e run wipes it); `addStyleTag`
  needs `bypassCSP: true`; software WebGL needs `--use-angle=swiftshader`.

## Browser and tool quirks

- The Claude app's browser pane runs no animation frames while hidden (#189), and logs "Page already revealed" on page
  changes.
- Playwright's Firefox failed here with `spawn UNKNOWN` only because the Claude app installed it: the app keeps its own
  copy of `%LOCALAPPDATA%`, which Windows' loader can't see. Copy `ms-playwright/firefox-*/firefox` to
  `node_modules/.cache/` and pass its `firefox.exe` as `executablePath`: it runs, with the GPU and WebGL2 (#266).
- With WebGL2 (a local run with the GPU), Firefox fails some dashboard tests CI skips, none a site bug: see
  `docs/audits/cross-browser.md` (axe crashes it on the bottle's note, #315). WebKit logs a CSP error for each Playwright screenshot.
- Firefox's `getBoundingClientRect` counts an SVG shape's stroke, so a map name's box includes its outline (#306):
  to see what touches, measure `getBBox()` through `getScreenCTM()`.
- WebKit settles `document.fonts.ready` only once the page has loaded: a test that holds a file back polls
  `document.fonts.status` (#314).
- WebKit doesn't focus a button on a mouse click: test focus moves with the keyboard (#205).
- CI's headless Firefox has no WebGL2: a 3D e2e test skips when `getContext('webgl2')` is null (#219).
  Check WebGL2 before resizing a loading page (CI Firefox hung in `setViewportSize`, #221).
- `__scene3d` exists only in the fixtures build (#207):
  scene checks are `@dashboard` tests.
- Navigation timing entries came back empty under our fixtures: count loads in sessionStorage.
  With `page.clock` installed, `performance.getEntries` is always empty: use a `PerformanceObserver`.
- Chromium also counts inline text sliding sideways, so a shift doesn't always mean a line was added.
- Firefox 162 (Playwright 1.66) hides the leaving page on every page change and rejects its half of the transition: every page
  catches that on `pageswap` (`view-transition.ts`), or each navigation with motion on would log an error.
- Reading `pagereveal`'s `viewTransition` makes its promises observable: catch `ready` and `finished`.
- The global reduced-motion rule sets transitions to 0s and clamps animations to 0.01ms. Never give transitions
  a token length again: every inherited change then lands frames late, and `focus()` on a link that
  still counts as hidden does nothing (#292).
- Force 2D with the `webgl: false`
  fixture; deleting `WebGL2RenderingContext` alone still loads the scene.
- The page axe matrix (#211, `a11y.spec.ts`) runs only in the `*-1280` projects and sets its own
  viewports. A reload runs no page transition, so its motion-on pass checks pages as they load; on
  `/` it skips the arrival and runs a command so the fades run, then waits for every animation that ends
  (endless ones excluded) before axe, so contrast is never read mid-fade. It reads project and update slugs from `dist/`.
- `expectNoSeriousA11yViolations` fails on any WCAG A or AA rule; pass `targetSize` for
  2.5.8, which axe leaves off. One tab that loads `/` about 25
  times crashes headless Chromium, so an audit script needs a page per target.

## Flakes

Every flake and job timeout gets a fix at its root (#322): no "runner load", no skips, no extra retries.

- **Never freeze time for every test with `page.clock`.** Any `page.clock` call, `setFixedTime` too, swaps
  `requestAnimationFrame` for a 16 ms timer. The 3D scene then draws 60 frames a second however few the browser can
  show; on CI's WebKit (software WebGL) they piled up until the page froze for 1 to 3 s at a time. That was behind
  most of the WebKit flakes of Stages 5 to 8. The fixture now fixes `Date` only (`fixDate`). Install the clock in a
  test that has to stop time, keep its scene small, and call `arrivedBefore` first: a whole arrival drawn that way left
  the page deaf for seconds, so it missed a changed `prefers-reduced-motion` (#312).
- `steadyTime` stretches a glide: at most 0.1 s of it a frame, so at one frame a second 900 ms took 9 s, past the 5 s that `arrived`
  waited (PR #349's run on main). Whatever waits for a glide takes `FRAMED`. Blocking each frame for 1 s shows it.
- After turning motion back on with `emulateMedia`, wait for `Pause motion` to show before anything has to move: WebKit told the
  page late, and the ship was at its dock at once.
- Desktop WebKit runs at 1 pixel per CSS pixel (`playwright.config.ts`), as the other desktop projects do: at
  Playwright's own 2, a frame on CI took 200 to 600 ms, against 45 to 60 ms.
- `ResizeObserver loop completed with undelivered notifications` means a size really jumps: find what jumps. In
  #322 and #309 it was the 2D map (`src/components/cluster/CLAUDE.md`), and no error in most runs: log every box's
  height up from the observed element on each frame, and one jump shows in every run.
- **WebKit paints nothing and runs no frames** until a page has 200 characters or a 32x32 image, expects no more styles or fonts, or has loaded (#418).
  Timers go on, so a click waits at "visible, enabled and stable" while the page looks fine to every question. `/` has little text, so with its
  scripts held back 1 load in 200 stayed like that, and 1 in 6 or more with the whole HTML at once (`route.fulfill`) and no question about the layout, which hides it. `BaseLayout` says what to wait
  for (`rel="expect"`), which ends it. Don't ask for `first-contentful-paint` instead: now and then it's missing on a drawn page. To tell a page without frames from a stuck one, count `requestAnimationFrame` and `setInterval` together.
- Something that took 6 s waited for the 3D hold's end: log what the page waits for (`requestIdleCallback`, #309).
- A glide takes 900 ms, so catch it from inside the page, not by polling (`transitions.spec.ts`, mid-glide). The same goes
  for anything short-lived you count. `steadyTime` (`tests/support/scene.ts`) gives a glide its frames on a slow runner.
- Idle motion moves at most 0.1 s a frame, so on a slow runner what the animals do takes many times as long.
- Mobile WebKit has no mouse wheel.
- The ship sails longer than the camera glides (up to 3.6 s, then its wake fades), so `gliding()` false doesn't mean still:
  wait for `moving()` (#310). To catch it on the way, click and read where it left from in one `evaluate`, or it may
  have landed by the second one. On phones the berth and mastercontrol's dock are only 4 apart: sail further.
- The booth's card takes the focus as it opens: wait for that (`visit` does) before typing, or `fill`'s text goes to the card
  and Enter runs an empty line (#354).
- The low frame rate check judges nothing while frames come over 500 ms late (`loop.ts` takes that for a covered window), as on CI while the
  last parts of the harbor get their first frames: give the fallback `patient`, never 5 s. Blocking frames doesn't show it, holding them back does.
- The canvas goes back to full sharpness once, when the plunger comes or 10 s after the first frame (#390). On CI one question to the page took 3 s, so a
  test that began to watch after the drop missed it. To run a 3D test as slowly as CI here, use `--use-angle=swiftshader`.
- What lasts seconds (the countdown, the error, #341) is over before a slow page has answered a few questions: write it down
  in the page (`watch` in `signal.spec.ts`), and hold the scene's time while axe looks (`stopped`).
  `__scene3d.signal().put(5)` puts the ship 5 past the buoys, and `.next('ride')` picks the ending.
- A pager's page count comes a moment after its view: no count yet isn't "one page" (`toLastPage`).
- A selection cuts or glides the camera, then the opening card slides the picture: read `screen()` again each try.
- A step that takes a number of frames isn't timed in seconds: a slow runner draws three a second (#308, #335). Wait
  with `inRoom` (13 to 22 frames) and `still` (`tests/support/scene.ts`; a trip up to 30, a drag's end
  100), which count them, and poll the scene with `FRAMED`. Don't
  skip the arrival to save time there: its frames are what makes a slow scene draw fewer pixels, and without them
  stepping inside took up to 11 s.
- Every call to a page this slow waits for a frame of its own, each `steps` of a mouse move and each key press too: do
  it in one `evaluate`, one move, or one held key. Long motion tests have `LONG_MS` for the same
  reason (#335).
- Asking for a WebGL context blocks the page until the graphics process answers, for seconds when another page keeps it busy (#400).
  In a trace it's a gap with no requests right after hydration. A second page that draws a heavy shader in the same browser shows it.
  WebKit waits 15 s, then logs `WebGL: context lost.` and gives none: seen once here with two workers, at a test's own `getContext` (#414).
- To measure a wait as CI has it, launch Chromium with no flags of your own, on 4 cores with two pages (#411): with `--use-angle=swiftshader`
  the page waits at WebGL's questions instead of at the end of a frame, so it shows other stalls than CI's.
- To see which tests a slow runner would fail, add an init script to `fixtures.ts` that blocks the first
  `requestAnimationFrame` callback of each frame for 250 ms, and run the file: it failed at the lines CI had (#335).
- Reproduce a CI-only flake on CI: a temporary workflow that repeats the test with `--retries=0 --repeat-each=N` (#234).
- Before a second local run, start one `astro preview` for all of them: a run that begins while the last one's server shuts down
  reuses it and then finds nothing there (`ERR_CONNECTION_REFUSED` in every test).
- CI keeps a trace of every failed first try, flaky tests included: download `playwright-report-<engine>` (or
  `playwright-report-dashboard-<part>`) from the run and open its `trace.zip` with
  `pnpm exec playwright show-trace`. Traces have page snapshots but no screenshots, which slowed WebKit's 3D
  tests too much, so the 3D canvas isn't in them (#292).
- CI's runners differ: on some, the warm-up and every test take half as long again (#329). A test needs room for that:
  poll for what it's about (`offBow`), not for full rest, which a drag's damping puts off by a hundred frames.
- `data-scene3d="ready"` comes a moment before React draws the object list: `el?.click()` on a missing row does nothing
  and says nothing. Use a locator, which waits for it (`choose`, #329).
- To measure how far the ship goes, read where it starts before the key goes down: with slow frames it had reached the
  shore by the first read after it (#329). A `requestAnimationFrame` that blocks for 250 ms shows such a test failing.
- At rest a slow scene draws only every second or two (`SLOW` in `loop.ts`), so a look of half a second can miss every
  frame, or call a moving harbor still. Count frames from a start to show it moves, and look for 2.5 s to show it doesn't.
  Read its draw calls after `allHere` and a few idle frames: the last parts to load redraw the shadows (#315).
- At the helm, let go of a press in the page (`letGoOnceSailing`): on a slow runner one frame sails up to six units
  and the ship coasts six more. Never expect it to stop near one island, or an island to be in view: ask `anyIsland`.
- To stop in a dock's reach, call `steadyTime` first (#381): letting go two frames of 300 ms late, the ship coasted out the
  other side in 17 of 40 simulated trips, and in all of them at 400 ms. With it, none.
- A press ended with `pointercancel` never counts as a click, so it can't show that letting go picks nothing: send
  `pointerup`.
- What React shows beside the scene waits for frames too: at 2 s a frame a card came after more than 5 s. Specs that open
  cards over the scene take `patient` (`tests/support/scene.ts`) as their `expect` (#344).
- CI's first 3D page once took 8 s, when two WebKit tests opened it together; alone it takes 1.2 to 2.1 s. Shader
  compiling may be why, which is a guess. So the dashboard job draws the scene once before its first test
  (`WARM_UP`, `tests/support/warm-up.ts`, #307).
- The Chromium dashboard specs run in nine CI jobs, WebKit's in six, and Firefox's in two (#322, #329, #341, #361, #315, #414); `tests/static/ci-e2e.test.ts` checks that none is left out. `--shard` cuts by number of tests, not time:
  after adding 3D tests, compare the jobs' times, and move files between parts before one nears its 15 minutes (#339).
- CI's WebKit draws 3D in software: don't step fake time far at once (each fake frame is a real draw), and click
  "nothing" at a spot clear of every object right then (`emptySpot`), since the scene moves under a fixed spot.
- Locally, `Page crashed` in WebKit's 3D tests means Windows ran out of virtual memory (event 2004 in its System log): one
  WebKit GPU process takes up to 4.9 GB over a run. Use two workers for WebKit, not three (#311), and one while another program holds
  many GB: claude-mem's `bun.exe` had 8, and five tests crashed or timed out that passed alone (#383).
- Locally, WebKit's process rarely dies in no-JS tests (#176), and with 12 workers before a page opens (2 of 300, #292).
