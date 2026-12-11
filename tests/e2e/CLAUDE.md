# E2e conventions

- Local runs: `--workers=2` in the background, Chromium and WebKit (Firefox runs in CI). Read CI
  annotations for retries before calling a PR green.
- `@dashboard` needs the fixtures build, `PUBLIC_ENABLED_FLAGS=fixtures,chaosMode` (`pnpm check`
  rebuilds without them). `chaosMode` turns the game on there, so the dashboard shows the concept's ten
  chips; production shows eight. Untagged specs run on the production build, which has the dashboard on
  `/` too. Only one `astro preview` at a time (`pnpm exec astro preview stop`).
- Game state (#241): `window.__game.set({ pods, replicas })` replaces the game's state (what it leaves
  out is empty) and `__game.state()` reads it, in the fixtures build only. Wait for the hook first: it
  comes with the island. Read phases from `data-phase`, the pill's `data-health`, and the terminal.
- Scope terminal text to `getByRole('log', { name: 'Terminal output' })`: the sr-only live region
  matches too. Playwright's `getByRole` matches substrings, so pass `exact: true`.
- Call `finishLoading(page)` before leaving the dashboard. There are two 2D maps (wide and upright), so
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
