# Status

_Last updated: 2026-12-12_

## Current stage

**Stage 6 (Game layer, v0.7.0): 6a to 6f done; 6g in progress, Task 9 (#231, sign-off).** #232 merged
the design ([`plans/stage-6-design.md`](plans/stage-6-design.md)) and the plan
([`plans/stage-6.md`](plans/stage-6.md)) and closed #226. First the WebKit settle flake (#233, a test
PR outside the plan's tasks) merged as #234, and #237 worked around an empty `ubuntu.sources` on some
runners (#236). Task 1 is done in three PRs: #239 (overlay, sequencer, ADR 0011) closed #227; #242
(game state in the scene and on the 2D map) closed #238; #243 (health pill, `__game`, CI's
`fixtures,chaosMode` build, `game.spec.ts`) closed #241. Task 2 (`delete pod` and self-healing)
is split in two: #245 (the command, its steps, the run path, the game chunk) closed #152; #246 (scene
packets, the pod panel's button, e2e) closed #244. Task 3 (`chaos start`) merged as #247 and
closed #154. Task 4 (`rollout restart`) merged as #248 and closed #155, which ended 6b. Task 5 (`scale`) is split in
two: #250 (the command, clones on the 2D map, the node panel after scaling) closed #153; #251 (3D
clones, the panel's `scale to 3`, phone e2e) closed #249 and ended 6c. Task 6 (badges and cluster
explored) merged as #252 and closed #228, which ended 6d. Task 7 (easter eggs)
merged as #253 and closed #229, which ended 6e. Task 8 (GoatCounter) merged as #254 and closed #230,
which ended 6f. This PR (the sign-off) closes #231.
Release-please opened #240 (0.7.0): it stays unmerged until the 6g sign-off.
Everything ships behind `chaosMode` (off) until then.

**Stage 5 (Polish, v0.6.0): done and in production.** #225 (sign-off, closed #211) merged, then
release PR #216 released v0.6.0 on 2026-12-10; release, deploy, and production smoke all passed.
Plan: [`plans/stage-5.md`](plans/stage-5.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/6). Stage 4 (3D cluster) is live
as v0.5.0 (#201, ADR 0009, release PR #112). Flags: `fixtures` and `chaosMode`, both off.

- **Shipped (11 merged PRs, #213 to #224 except release PR #216, and the sign-off):** 5a: #214 removed the four cluster flags and
  `HomeHero`. 5b: #215 (paging flake, #196), #217 (contact form flake, #197), #218 (#189, not a bug,
  with tests for a screen change during load). 5c: #219 loading and error states (#205), #220
  kubectl-style empty states (#206). 5d: #221 page-to-page view transitions (#207, ADR 0010), #222
  panel, phone window, and terminal fades (#208). 5e: #223 share cards (#209), #224 per-page share
  metadata (#210). 5f: axe on every page at 320, 375, 768, 1024, 1280, 2560 and 200% zoom, motion off
  and on, plus every project and update page (102 tests passed locally in Chromium and WebKit; Firefox
  in CI), and this README and status pass.
- **Sign-off:** links: [milestone](https://github.com/roarceus/roarceus.github.io/milestone/6), release
  PR #216, the sign-off PR #225 (screenshots from its preview at 375, 768, and 1280). Not verified: real iOS
  Safari, a slow GPU, 3D speed on a real phone.
- **Retrospective:** writing the plan first (design doc, then one issue per task) kept every PR small
  and on scope, and no task grew past one PR. The flakes cost the most: two PRs fixed flakes, a third
  ruled one out, and the WebKit transition reveal is still open. Reproducing with `--repeat-each=40`
  against main before blaming a change saved time. View transitions held surprises (Chromium ignoring
  an external opt-in, a fade on `/` stalling WebKit), so next time prototype browser features on a
  preview before writing the tests. axe had only ever run with reduced motion until 5f; new UI work
  should test motion on from the start. Stage 4's retrospective moved to
  [`plans/stage-4.md`](plans/stage-4.md).

## Next steps

1. 6g: Task 9 (#231, sign-off) in this PR: remove `chaosMode` and `analytics`, budgets, axe, docs.
2. Manual: release PR #240 (0.7.0) merges on my approval after this PR. Dependabot triage comes later.
3. Carried over: sitemap, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Decisions (2026-12-12)

Design §7's egg lines approved as drafted. The GoatCounter account exists, so 6f stays in Stage 6 (a
per-browser opt-out is weighed in Task 8). #235 is for Stage 7; the dashboard WebKit flakes stay a
known issue, not worked on. Milestones: Stages 4 and 5 closed, all named "Stage N: Name"; the "3D
cluster view" stage is gone, so Missions is Stage 8 (v1.1.0, milestone 10) and Incidents Stage 9
(v1.2.0, milestone 11). SPEC §11 and the README follow; ADRs and old plans stay as written.

## Open questions

Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Tools:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Git drops commit body lines that start with `#` (a comment): write "PR #243", not "#243".
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash. Body
  lines max 100; a body line like `milestone: #204` reads as a footer to commitlint (warning), so reword it.
  A rejected commit sweeps into the next one (check `git log` after). Python writes CRLF.
  The browser pane runs no animation frames while hidden: show it before judging 3D there (#189).
  WebKit doesn't focus a button on a mouse click: test focus moves with the keyboard (#205).
  CI's headless Firefox has no WebGL2: a 3D e2e test skips when `getContext('webgl2')` is null (#219).
  Page tests: a `.test.ts` under `src/pages` needs a `_` prefix (else it's a route); the layout reads
  `getProfile`, so stub it (#220). Type-aware lint sees `.astro` imports as error types: cast to unknown.
  Chromium skips a page transition whose opt-in is only in an external stylesheet (into `/plain/`), so
  the opt-in is a hashed inline style (ADR 0010). `__scene3d` exists only in the fixtures build (#207):
  scene checks are `@dashboard` tests. `describe node` doesn't move the camera; `describe pod asktrace`
  glides it. Navigation timing entries came back empty under our fixtures: count loads in sessionStorage.
  Reading `pagereveal`'s `viewTransition` makes its promises observable: catch `ready` and `finished`.
  The app's browser pane logs "Page already revealed" on page changes; real Chrome and Playwright don't.
  Check WebGL2 before resizing a loading page (CI Firefox hung in `setViewportSize`, #221).
  An opacity fade running on `/` as a page transition captures it stalled CI's WebKit (#208): in-page
  fades need the islands' `data-motion` (set on hydration), so the first paint never animates. A flake
  that CI shows rarely reproduces here with `--repeat-each=40 --workers=8 --retries=0`: compare main the
  same way before blaming a change. The global reduced-motion rule clamps durations to 0.01ms, so tests
  read "none" as under 1ms. Before calling CI green, read the "flaky" lines in every e2e job log.
  On CI's WebKit, software 3D at 2560 holds the page so long that new CSS transitions stay pending
  for 17 to 30 s (2D map: under 500 ms), so `settle()` waits up to 60 s (#233). A CI-only flake can
  be caught with a temporary CI step that repeats the test with `--retries=0` (#234).
  Share cards (#209): `pnpm og` builds `dist-og`, screenshots each card, and deletes it; output is
  byte-stable, so a rerun with no source change leaves no diff. Rerun it after editing a project, an
  update, or the profile; bump `TEMPLATE_VERSION` in `lib/seo/og.ts` when the template changes. Inter's
  glyphs overshoot a 1.1 line height by about 3px, so the e2e allows under half a line of slack.
  Pages pass their card to `BaseLayout` as `card={ogCardPath(kind, slug)}` (#210); `og:image:alt` is
  the page title, plus the site name when the title lacks it.
  The page axe matrix (#211, `a11y.spec.ts`) runs only in the `*-1280` projects and sets its own
  viewports. A reload runs no page transition, so its motion-on pass checks pages as they load; on
  `/` it skips the boot and runs a command so the fades run, then waits for every animation that ends
  (endless ones excluded) before axe, so contrast is never read mid-fade. It reads project and update slugs from `dist/`.
- **Game (ADR 0011):** read pods through `$liveSnapshot` (snapshot plus game overlay), never `$snapshot`.
  Startup code must not import `lib/scene/layout.ts` (the scene and the build's): one import put it in
  a shared startup chunk, +3.3 KB on the island (#238). Clone slots live in `lib/scene/clones.ts`.
  3D clones (#249): Scene3D follows `$liveSnapshot`, places clones with `cloneSlots` (kept in a
  module-level map, so a rebuild keeps their slots) and `withClones` (`layout.ts`), and adds or removes
  their meshes (`addPod`, `removePod`), pick targets, labels, and object list rows; the adapter's `add`
  gives a clone its pod's node, skills, and size and grows it from 0. `__scene3d.screen('pod:<clone>')`
  is null until it's drawn. The phone window pages the pod row, so its hit areas are checked at 1280.
  Picking caches its targets until `targets()` returns a new map: replace `clusterKeys`, never change it
  in place (a hover before `scale` left clones unclickable). The object list's Tab stop is kept by key.
  ContainerCreating lasts 700 ms after `scale`: poll it
  with `expect.poll` and `intervals: [50]`, not `toHaveAttribute`. Commands read the live snapshot
  (`cloneOf`). Line tones: the design's "bad" is `'error'`, "cmd" is `'muted'`. A sequence's `select` step opens its panel too
  (`play(steps, entryId)`), unless the run already opened it; `scale` relies on it for the node panel. `__game.seed(n)` seeds `chaos start`'s pick: seed 1 picks
  `neu-grade-calculator` in the fixtures build (#154). `__scene3d.state().rocking` lists pods the
  crash shake tilts. `rollout restart` takes `deploy/<slug>` or the bare slug, originals only, and
  restarts the clones too; chaos's hint links it, since phones have no command input (#155). On phones the window shows a game command's lines, not the pod panel it opened. The scene's floating pod
  labels read the game's phase too (#244). Under reduced motion both `delete pod` groups land in one
  tick, so the live region says only the final lines' summary (they repeat the first line).
  The boot shrinks every object to 0 before the adapter connects, so the adapter takes pod sizes from
  the layout (`podSizes`), never from the meshes (#242: pods vanished on a click after the boot).
  Badges (#228): `lib/state/progress.ts` is the only `localStorage` user, read once the cluster loads;
  unlock lines ride in `result.after` and `Entry.unlocked`. Every dashboard e2e test starts with empty
  storage, so its first command prints `badge unlocked: first command` under its output.
  `actAsync` doesn't wait for a run: a component test that needs one done uses `act(() => runCommand())`.
  Easter eggs (#229): only their verb names sit in `run.ts`; the game chunk's `egg(cmd)` decides,
  and `?run=get secrets` runs one (`get` is read-only). An egg sets `result.egg`, sends no packet.
  GoatCounter (#230): `BaseLayout` renders `PageView.astro` only with `analytics`, so with the flag off
  no page carries analytics code (a `<script>` that checked the flag at runtime cost plain 1 KB).
  Page views load `goatcounter.ts` only; `eventPath` lives in `events.ts`, which `run.ts` loads per run.
  `count` also sends nothing off `site.url`'s origin, so local production builds never count.
  `PodPhase` has three game phases; content produces `ContentPhase` only. Sequencer tests stub `matchMedia`
  for reduced motion, and `actAsync` takes a void function, so wrap `play` as `void play(...)`.
- **Prettier:** it loops on a markdown list item whose inline code span breaks across two lines (each
  `--write` changes the indent back). Keep code spans on one line.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Release smoke checks out the deployed tag (ADR 0009). Delete any extra dist
  folder before `pnpm check` (Prettier scans it).
- **E2e:** conventions and flaky-test fixes live in `tests/e2e/CLAUDE.md`. Force 2D with the `webgl: false`
  fixture; deleting `WebGL2RenderingContext` alone still loads the scene.
- **Budget:** island 36120 (measured 32836, re-baselined in #228 for the badges); startup 110628 (measured 101195,
  startup was re-baselined: calling `play` brought in the sequencer; game code still goes in the lazy
  chunk, nothing in `run.ts` or `terminal.ts` beyond the loader and `play`); game chunk 2836 (measured
  2578 with the easter eggs, re-baselined in #229; island measured 33028 with their verb names;
  GoatCounter, #230: island 33416 with its loader, flag off; with `analytics` on, plain/index.html
  measures 3200 against its 2380 (`PageView.astro`, `goatcounter.ts`, and the shared `site` chunk),
  so Task 9 re-baselines it when the flag goes); 3D scene 160046 (measured
  159022 with the clones, raised in #249 to measured plus 1 KB; design decision 2 allows about 3 KB in
  all, 1326 bytes of it used); 3D room 1180
  (measured 1076). Three.js classes the room uses count in the scene chunk, so it avoids new ones.
  One interior loader only (`registry.ts` `interior`): Vite adds preload bytes per call site. Scene-only
  code stays out of `run.ts` and `terminal.ts`.
- **Lazy UI:** no `React.lazy` for what a test or visitor waits on: Suspense shows a loaded chunk on a
  timer that WebKit delays on a busy page (#197). Load into a store, as `DetailPanel`'s contact form does.
- **Pager:** a view opened from the terminal is a store update, so passive effects run after paint;
  anything that sets what the first paint shows (`usePager`'s measure) is a layout effect (#196).
- **Interior:** `InteriorView`s are built in the lazy chunk, not the island; 768 wide is the phone layout.
- **Deps:** the minimatch override only matches `<11.0.1`, so Renovate's security PRs don't move copies
  locked at 11.x. Budgets locally: build with the flags into `--outDir dist-dashboard`, then
  `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
- **Room:** `lib/scene/room.ts` serves both maps; `__scene3d.room()` says when 3D shows it; the 2D map
  sets `data-inside` and swaps its viewBox for the room's.
- **Static safety:** `tests/static/no-raw-html.test.ts` allowlists `set:html` and `new Function`. Inline
  scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Scene:** OrbitControls ends a press after our click handler, so `onPick` ends the drag itself. Playwright's
  lhci software graphics: `--settings.chromeFlags="--use-angle=swiftshader --enable-unsafe-swiftshader"`.

## Known issues

- A desk-size machine with no GPU could show new terminal and panel content at opacity 0 for many
  seconds (#233's cause, seen on CI's WebKit at 2560). The low-fps fallback counts a slow frame as at
  most 100 ms, so at 1 frame a second it takes about 30 s to fire, and below 1 fps never (#235, for Stage 7).

- GoatCounter (#230) has never sent a real count: `analytics` is off, and `count` sends only from the
  production origin. Unit tests cover the URL and every gate; a local build with the flag on loaded the
  page-view script with no CSP or page error. The first real check is Task 9's production smoke
  (a page view and a command in the GoatCounter dashboard).
- Locally, WebKit's process rarely dies in no-JS tests (#176). Real iOS Safari is untested.
- Dependabot reports 7 alerts on main (2026-12-10), not triaged yet. Alert 2 (critical, dev only) is
  cross-spawn; Renovate's #138 fixes it.
- On #253's CI, scene3d's "skips with the Skip boot button, and keyboard focus moves to the object
  list" was flaky at webkit-1280 (passed on retry). Another dashboard WebKit flake: a known issue, not
  worked on.
- Transitions "mid-glide" failed all 3 tries once on CI webkit-1920 (#225; passed on rerun, never on
  main). On #234's run, dashboard WebKit had 4 flaky (passed on retry): "mid-boot" at 1280 and 1920,
  "mid-glide" at 1920, and scene3d's "adds one watch line every 400ms" at 1280. They may share #233's
  cause (software 3D holding WebKit up); not investigated, and left as a known issue (2026-12-12).
- Some runners on image ubuntu26/20261207.23 have an empty `ubuntu.sources`, so browser installs fail
  (actions/runner-images#15501, #236). #237 restores it in every workflow until upstream is fixed.
- CI's WebKit rarely reveals a page without its transition ("comes back" at 320 and "mid-boot" at
  1280 retried once on #222). Locally under load: 2 of 360 here, 0 of 330 on main, same reveal timing;
  none of #222's fades run then. Left as is (2026-12-09); relaxing the WebKit check is the fallback.
- In one earlier check, a `?run=describe node` deep link on a preview didn't open the view (typing
  worked). Not investigated yet.
- Pods under 24px on the 2D map at 1024x700 and on phones (WCAG 2.5.8 exception). The 3D ground matches
  the concept by eye at 1280x800 and 1024x700 (not measured).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- Mumbai's two award markers sit on its node's back edge; on the 2D maps their triangles cross the outline.
- A tab that runs no animation frames (hidden or in the background) never draws 3D, so the map shows
  when the 6 s hold ends; 3D takes over once the tab is shown. This was #189 (not a bug). A background
  tab can flash the map for a moment when shown; a loading-state idea for 5c if wanted.
- CI's WebKit can skip laying out a second `setViewportSize`, so e2e resizes once per page and polls
  frame state (tests/e2e/CLAUDE.md).
- Badges (#228): two open tabs keep the last tab's write (each reads storage once); a streamed `logs -f`
  shows the unlock line before its lines finish. Both accepted for now.
- Concept gap (#244): once `delete pod`'s final lines print, the terminal shows them without the
  `$ kubectl delete pod` line above, which the concept keeps.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. Eight chips make two rows
  at 1280 and 1024, as the concept's ten do. Firefox doesn't launch locally (`spawn UNKNOWN`); CI runs it.
