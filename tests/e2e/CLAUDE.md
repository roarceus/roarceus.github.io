# E2e conventions

- Local runs: `--workers=2` in the background, Chromium and WebKit (Firefox runs in CI). Read CI
  annotations for retries before calling a PR green.
- `@dashboard` needs the fixtures build, `PUBLIC_ENABLED_FLAGS=fixtures` (`pnpm check` rebuilds
  without it). The game ships in production since the Stage 6 sign-off, so both builds show the
  concept's ten chips. Untagged specs run on the production build, which has the dashboard on `/` too. Only one `astro preview` at a time (`pnpm exec astro preview stop`).
- Game state (#241): `window.__game.set({ pods, replicas, waiting })` replaces the game's state (what it leaves
  out is empty) and `__game.state()` reads it, in the fixtures build only. Wait for the hook first: it
  comes with the island. Read phases from `data-phase`, the pill's `data-health`, and the terminal.
- The desk's cards start folded (#304): `unfold(page, 'details', 'terminal')`. A typed command opens the terminal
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
- Motion tests call `emulateMedia`, wait for `__scene3d.gliding()` to be false, and freeze time with
  `page.clock`. Phone 3D needs `window.__software3d = true` (`addInitScript`).
- An installed clock keeps running, page load included. Tests that time something from the start
  (the boot's watch, the 3D hold) use `drawnOnPausedClock(page)` or `install({ time: 0 })` with
  `pauseAt(1000)` before `goto`. Pausing later uses `pauseSoon(page, ms)` (a plain `pauseAt` can land in
  the past). React renders in a real-time MessageChannel task: flush one before reading the DOM on a paused
  clock.
- Scene state that changes in a frame (`boot()`, the camera mid-glide, packets in flight) is polled, never
  read once after a DOM wait: on CI's software WebGL, the DOM can update a frame or more before the scene.
- One `setViewportSize` per page after it loads. On CI, WebKit has taken a second one (back from a tall
  box) without laying the page out: `innerWidth` changed, but no resize event or ResizeObserver fired. To
  test both directions, use two tests, each starting at its own size (`drawn(page, viewport)`).
- Panel rows past page 1 (Step inside, pod chips on phones and at 1024x700) click unreliably in WebKit:
  press Enter on them instead.
- The pod room's tile targets are their `.hit` rects: click and measure those, not the link's box.
- Motion-on `@dashboard` tests boot on first load. The config reduces motion for every test
  (`contextOptions`), so a test that needs motion calls `emulateMedia({ reducedMotion: 'no-preference' })`.
- The low-fps check is off in the `fixtures` build unless an init script sets `window.__fpsWatch`
  (`{ below, forMs }`); `{ below: 1000, forMs: 200 }` makes any motion after the boot fall back.
- Screenshots: 1280x800 and 1024x700, scripts under `test-results/` (an e2e run wipes it); `addStyleTag`
  needs `bypassCSP: true`; software WebGL needs `--use-angle=swiftshader`.

## Browser and tool quirks

- Playwright's Firefox failed here with `spawn UNKNOWN` only because the Claude app installed it: the app keeps its own
  copy of `%LOCALAPPDATA%`, which Windows' loader can't see. Copy `ms-playwright/firefox-*/firefox` to
  `node_modules/.cache/` and pass its `firefox.exe` as `executablePath`: it runs, with the GPU and WebGL2 (#266).
- With WebGL2 (a local run with the GPU), Firefox fails three dashboard tests CI skips, none a site bug: see
  `docs/audits/cross-browser.md`. WebKit logs a CSP error for each Playwright screenshot.
- WebKit doesn't focus a button on a mouse click: test focus moves with the keyboard (#205).
- CI's headless Firefox has no WebGL2: a 3D e2e test skips when `getContext('webgl2')` is null (#219).
  Check WebGL2 before resizing a loading page (CI Firefox hung in `setViewportSize`, #221).
- `__scene3d` exists only in the fixtures build (#207):
  scene checks are `@dashboard` tests.
- Navigation timing entries came back empty under our fixtures: count loads in sessionStorage.
  The e2e fixtures' fixed clock fakes `performance.getEntries` (always empty): use a `PerformanceObserver`.
- Chromium also counts inline text sliding sideways, so a shift doesn't always mean a line was added.
- Reading `pagereveal`'s `viewTransition` makes its promises observable: catch `ready` and `finished`.
- The global reduced-motion rule sets transitions to 0s and clamps animations to 0.01ms. Never give transitions
  a token length again: every inherited change then lands frames late, and `focus()` on a link that
  still counts as hidden does nothing (#292).
- Force 2D with the `webgl: false`
  fixture; deleting `WebGL2RenderingContext` alone still loads the scene.
- The page axe matrix (#211, `a11y.spec.ts`) runs only in the `*-1280` projects and sets its own
  viewports. A reload runs no page transition, so its motion-on pass checks pages as they load; on
  `/` it skips the boot and runs a command so the fades run, then waits for every animation that ends
  (endless ones excluded) before axe, so contrast is never read mid-fade. It reads project and update slugs from `dist/`.
- `expectNoSeriousA11yViolations` fails on any WCAG A or AA rule; pass `targetSize` for
  2.5.8, which axe leaves off. One tab that loads `/` about 25
  times crashes headless Chromium, so an audit script needs a page per target.

## Known flakes

- A flake
  that CI shows rarely reproduces here with `--repeat-each=40 --workers=8 --retries=0`: compare main the
  same way before blaming a change. A CI-only flake can
  be caught with a temporary CI step that repeats the test with `--retries=0` (#234).
- On CI's WebKit, software 3D at 2560 holds the page so long that new CSS transitions stay pending
  for 17 to 30 s (2D map: under 500 ms), so `settle()` waits up to 60 s (#233).
- On CI's WebKit (no GPU), animation frames can stop arriving while the scene moves (#233, #235), so a
  Playwright `click()` there can time out waiting for "stable": transitions' `leave()` presses Enter
  instead (mid-glide flaked in 3 of 30 runs, two on #278). The pod room test (`scene3d.spec.ts:1150`,
  leaves by a crumb) flaked in 3 of the same 30 runs, none on #278; not fixed yet.
- CI keeps a trace of every failed first try, flaky tests included: download `playwright-report-<engine>` (or
  `playwright-report-dashboard-<engine>`) from the run and open its `trace.zip` with
  `pnpm exec playwright show-trace`. Traces have page snapshots but no screenshots, which slowed WebKit's 3D
  tests too much, so the 3D canvas isn't in them (#292).
- On #253's CI, scene3d's "skips with the Skip boot button, and keyboard focus moves to the object
  list" was flaky at webkit-1280 (passed on retry). Another dashboard WebKit flake: a known issue, not
  worked on.
- Transitions "mid-glide" failed all 3 tries once on CI webkit-1920 (#225; passed on rerun, never on
  main). On #234's run, dashboard WebKit had 4 flaky (passed on retry): "mid-boot" at 1280 and 1920,
  "mid-glide" at 1920, and scene3d's "adds one watch line every 400ms" at 1280. They may share #233's
  cause (software 3D holding WebKit up); not investigated, and left as a known issue (2026-12-12).
- CI's WebKit rarely reveals a page without its transition ("comes back" at 320 and "mid-boot" at
  1280 retried once on #222). Locally under load: 2 of 360 here, 0 of 330 on main, same reveal timing;
  none of #222's fades run then. Left as is (2026-12-09); relaxing the WebKit check is the fallback.
  "comes back to /" was flaky once at webkit-1920 on #255's CI (passed 40 of 40 locally with
  `--retries=0`), and again on #284's: 2 of the last 25 CI runs.
- CI's WebKit can skip laying out a second `setViewportSize`, so e2e resizes once per page and polls
  frame state (tests/e2e/CLAUDE.md).
- Locally, WebKit's process rarely dies in no-JS tests (#176), and with 12 workers before a page opens (2 of 300, #292).
- CI's WebKit draws 3D in software, and a full-window scene makes it slow (#304). There, don't step fake time
  far at once (each fake frame is a real draw: let the rest run in real time), press links with Enter rather
  than clicking (a click waits for frames), and click "nothing" at a spot clear of every object right then
  (`emptySpot`), since the scene moves under a fixed spot. A WebKit dashboard job very rarely runs on a runner
  so loaded that even axe times out; we leave that, and don't split the job for it (2026-12-17).
