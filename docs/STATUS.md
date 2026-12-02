# Status

_Last updated: 2026-12-01_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4c.** v0.4.0 is live (Stage 3, release #79). Design:
[`plans/stage-4-design.md`](plans/stage-4-design.md); plan: [`plans/stage-4.md`](plans/stage-4.md) (native
execution); [milestone](https://github.com/roarceus/roarceus.github.io/milestone/5) (#97 to #109, plus #81).
The dashboard stays behind `clusterDashboard`, and the scene behind `cluster3d` (both on in previews).

- **Done in 4a (#97 to #101):** the content model (cordoned eras, the `personal` node, snapshot v2), the
  control plane and skill-filter commands, the shared layout model, the 2D map from 768px, and the docs.
- **Done in 4b (approved 2026-11-29, six PRs; as-built notes in the plan):** shipped 4b-1 (#116, one-screen
  proportions), 4b-2 (#117, ADR 0006, three.js, the lazy loader), 4b-3 (#121, the static scene), 4b-4
  (#126, the adapter, live switching across 1024x700, the fallback notice), and 4b-5 (#129, closed #104:
  click picking, camera clamps and Home, the keyboard object list). 4b-6 shipped (#130, closed #128):
  labels with a declutter pass and breadcrumbs; scene chunk 148370 bytes gzipped of 158720.
  Retrospective: splitting by size kept every PR reviewable; the preview checks caught real issues
  (faint selection tint, notice placement, label spots) that tests alone missed.
- **4c (approved 2026-11-30, three PRs; proposal in the plan):** 4c-1 shipped (#133, closed #131): motion
  clock, camera glide, floating label, skill filter light. 4c-2 shipped (#135, closed #132): packets
  and heartbeats, with fixes #137 (one terminal height on desk, closed #136) and #140 (panel views for
  components, certificates, and achievements, closed #139). The seamless desk layout shipped
  (#142, closed #141: one grid split by lines, the name in the top bar). The about panel as the default
  view shipped (#144, closed #143, like the concept); next 4c-3 (#105, the boot), which keeps it.

Stage 3 lessons we keep: check forms and long content at 1024x700 before a UI PR; update the plan when
an ADR changes direction; measure bundle changes before proposing size fixes.

## Gotchas (from 4b)

- Rolldown writes dynamic imports with backticks (import(`./x.js`)); the budget script reads both forms.
- WebGL2 works in local headless Chromium and WebKit, so the 3D e2e tests run there, not skip.
- `scene3d.spec.ts`'s production test fails against a dashboard build by design (the chunk loads there);
  run it with the production matrix.
- `startScene3d`'s stop unmounts after a microtask: React can't unmount one root while another commits.
- Python edit scripts on Windows: plain strings turn `\b` into a backspace; use raw strings.
- three.js keeps one shared lookup texture (`DFG_LUT`) for standard materials, so `renderer.info.memory`
  shows one texture after our cleanup; the memory e2e allows exactly that one.
- `dashboard.spec.ts` runs with `test.use({ webgl: false })`, so it tests the 2D map; 3D lives in
  `scene3d.spec.ts`. Local WebKit (D3D11) can run out of GPU memory with 8 workers; use `--workers=4`.
- A lost WebGL context hands out no extensions: an e2e restore must keep the `WEBGL_lose_context` object
  from the loss. `getExtension` after the loss returns null.
- Local Firefox fails to launch (`spawn UNKNOWN`) on this machine; CI runs Firefox.
- Commit messages from PowerShell: write them to a file and use `git commit -F <file>`.
- Scene labels move a frame after an overlay changes size; e2e checks of label boxes retry with
  `toPass`. A Playwright `screenshot()` in WebKit trips the CSP (its caret style), failing the
  runtime-error check: don't leave one in a spec.
- Since #136 the desk terminal output keeps one height and the echo line never wraps, so commands no
  longer resize the scene; e2e that needs a resize changes the viewport instead.
- The browser pane pauses the scene while hidden (`document.hidden`); check the 3D preview with headless
  Playwright (a script with `chromium.launch`) when the pane is hidden.
- `playwright.config.ts` emulates reduced motion for every test; a test of motion must call
  `page.emulateMedia({ reducedMotion: 'no-preference' })`. Wait for `__scene3d.moving()` to be false
  before reading the camera after a glide.
- Packet e2e reads `__scene3d.packets()` (sent, flying, heartbeats, pulses); counts are per mount.
  A heartbeat check waits up to 7 s (one 5 s round).
- Since #141 the desk dashboard runs edge to edge (main at x 0, full width) and its h1 sits in the
  top bar (BaseLayout's `top-bar` slot); `data-panel-column` and `data-top-role` are e2e hooks.
- Production-only specs (`home.spec`, `top-bar` on plain/, `seo`, "never loads the 3D chunk") fail
  against a dashboard build by design; locally run `--grep @dashboard` on it and `--grep-invert
@dashboard` on `pnpm build`, as CI does.
- Since #143 nothing is selected at first: the panel shows the about view, the terminal's first command
  is `kubectl cluster-info` (its echo counts once in the log), and the snapshot is version 3. E2e that
  needs a node's details describes it first. On webkit-1920 a click on the 2D map's node can time out;
  type the describe instead when the click isn't the point of the test.
- A full local `@dashboard` run (about 900 tests, 4 workers) can stall on its last test; run it in the
  background and stop it if the log stops moving. The test passes on its own.
- The terminal log keeps a hidden copy of each `$ command` echo at desk sizes (a visible copy sits
  above it); e2e should count the log's copy.

## Next steps

1. 4c-3 (#105, the boot), which keeps the about panel (#143 shipped in #144).
2. Carried over: submit the sitemap in Google Search Console; check the share card in a link inspector
   (runbook: `docs/runbooks/share-image.md`); set up the uptime monitor (M10); decide on Renovate's
   queued TypeScript 7 PR.

## Open questions

- Older project dates and eras are still open in `docs/content-review.md`.
- Global `~/.npmrc` uses `registry=http://`; switching it to `https://` is my call (the repo is pinned).

## Known issues

- At 1024x700 the terminal shows 3 paged lines, so wide tables take many pages (`get pods -o wide`: 23),
  and the chips wrap to two rows below about 1110px wide. The panel shows the same results in full.
- Map pods are under the 24px target size at 1024x700 (bigger since #115); the panel, terminal, and plain
  view give each pod a full-size control (WCAG 2.5.8's equivalent-control exception).
- WebKit e2e `follows the top bar Contact link to the plain view on phones` fails about 1 run in 6 on main
  too: WebKit reports the cancelled `cluster.*.json` fetch as a page error when the click navigates away.
- The no-JS contact form post flaked once on WebKit at 320px (not seen in 25 runs before). Watching it.
- The object list strip shows a thin horizontal scrollbar at 1024x700 (34 objects); restyle if it bothers us.
- Multi-touch picking is unit-tested only; no real iPad.
- WebKit e2e `follows the selection in the breadcrumbs` missed a canvas click pick once (4 workers);
  8 of 8 passed on repeat. Watching it.
- GitHub Pages serves only the root `404.html`, so a missing page under a PR preview shows production's
  404 page.
- Scorecard shows 8 findings (repo age, solo reviews, fuzzing, best-practices badge, early commits without
  CI/SAST, security policy before #28). Several clear over time; the rest are expected for a solo static site.
- Claude Code sessions must source `~/.ssh/agent.env` before git network commands (passphrase-protected
  `id_roarceus` key) and refresh PATH for fnm's Node 26.
- Git Bash rewrites `BASE_PATH=/...`; use `MSYS2_ENV_CONV_EXCL=BASE_PATH` (runbook: local setup).
