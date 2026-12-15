# Status

_Last updated: 2026-12-15_

## Current stage

**Stage 7 (Hardening): Tasks 1 to 4b done and live in 0.8.1; Task 5 (audits) in progress.** Design and plan approved
2026-12-13 and merged in #269 (0edb6b89, closed #262): [`plans/stage-7-design.md`](plans/stage-7-design.md),
[`plans/stage-7.md`](plans/stage-7.md), run natively. Task 1 shipped in two PRs: #270 (9f4bf8af, closed
#257 to #259): scale-down one replica at a time, `delete badges --all` and the badges link at every
percent, pod errors that keep you in the pod, and kubectl formats for `get secret`, `cm`, and `svc`;
#272 (1e7d11f1, closed #260 and #261): `get ns`, `describe namespace`, `get deploy`, `describe deploy`,
the corner's `namespace: projects`, and ADR 0012. Task 2: #273 (b23325f6, closed #256): Self-heal runs
`delete po --field-selector=status.phase=Failed` and heals crashed pods in crash order; `delete pod a b c`.
Task 2b: #278 (d21a98ee, closed #274 to #277, #279, and #281): a FailedScheduling line per replica on a
full node, Tab for configmaps, secrets, services, and `--replicas`, and `get secrets` no longer an egg.
Task 2c: #283 (d801ea9e, closed #280): replicas a full node can't hold queue as Pending pods, oldest
first, and move in when room frees. Task 3: #284 (526d84b7, closed #235): the 3D scene falls back to the
2D map at 1 fps or slower. Task 4: #285 (d52e4d2b, closed #263): `/privacy/`, linked from
every footer and both contact forms; the weekly check passed by hand (run 49473758220) and closed #134.
Then #287 (80ebc15a, closed #286; #285 had turned main's CI red):
`/privacy/` shifted by 0.178 (budget 0.1) when the web fonts loaded, so `src/styles/fonts.css` sizes local
fallback fonts to match ours. Task 4b: #288 (a57a3fb8, closed #282): the site moved to
https://sohanpatil.dev/ (ADR 0013), and `www` and the old address redirect with their paths kept. Release
0.8.0 (#271, 62874867) followed on 2026-12-15; its smoke test, all 31 sitemap pages, a GoatCounter view, and a
real contact message were checked on production. Only the social image is left of 4b (plan Step 6).
Task 5 Step 1: #289 (a9ecd55b, closed #264), the accessibility audit: eight WCAG failures fixed and a Pause
motion button, with the report in [`audits/accessibility.md`](audits/accessibility.md). NVDA passed in
Chrome; NVDA in Firefox and VoiceOver haven't been run. Release 0.8.1 (#290, a6099f36) followed on
2026-12-15: smoke passed, and the button was checked on production at 320, 768, and 1280. Step 2 (#265, the
performance audit) is in progress. Then #266, the content review (#267), and the sign-off (#268); fixes ship
as 0.8.x.

**Stage 6 (Game layer): done and in production as v0.7.0** (#255 merged as 30eb3c3c, release PR #240
merged as 6c75d995 on 2026-12-13). The sign-off (#255, #231) removed the `chaosMode` and `analytics`
flags, so the game and GoatCounter ship in production. Milestone closed 2026-12-13. Plan: [`plans/stage-6.md`](plans/stage-6.md); design:
[`plans/stage-6-design.md`](plans/stage-6-design.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/7). Flags: `fixtures` only (off).

- **Shipped (16 merged PRs, #232 to #254 except release PR #240, and this sign-off):** #232 design and
  plan. Test and runner fixes outside the tasks: #234 (WebKit settle flake, #233), #237 (empty
  `ubuntu.sources`, #236). 6a: #239 overlay, sequencer, ADR 0011 (#227); #242 game state in the scene
  and 2D map (#238); #243 health pill, `__game`, `game.spec.ts` (#241); #245 and #246 `delete pod`
  (#152, #244). 6b: #247 `chaos start` (#154); #248 `rollout restart` (#155). 6c: #250 and #251
  `scale` (#153, #249). 6d: #252 badges and cluster explored (#228). 6e: #253 easter eggs (#229). 6f:
  #254 GoatCounter (#230). 6g: this PR (#231): flags removed, `plain/index.html` budget re-baselined,
  axe on `/` mid-sequence and after (320, 768, 1280; motion off and on), README and this file.
- **Sign-off:** links: [milestone](https://github.com/roarceus/roarceus.github.io/milestone/7), release
  PR #240, #255's preview (screenshots in its description). After the release (2026-12-13): the
  Release workflow's deploy and production smoke (10 of 10) passed, and I saw the first real page view
  and command at https://roarceus.goatcounter.com and checked `?count=off` in my browsers. Not verified: real iOS Safari, a slow GPU, 3D speed on a real phone.
- **Retrospective:** the overlay (ADR 0011) paid off: one `$liveSnapshot` fed the terminal, panel,
  both maps, and the scene, so every command after `delete pod` was mostly steps and lines. Splitting a
  task in two PRs whenever it passed 500 lines (Tasks 1, 2, and 5) kept reviews small. The costs were
  budgets (the island grew twice; one stray import of `layout.ts` cost 3.3 KB) and timing: sequences
  under reduced motion, a hover caching pick targets, and pod sizes read from shrunk meshes each hid a
  bug that only a test caught. Keeping the whole stage behind `chaosMode` let every PR merge without a
  release, but it doubled each gate test (on and off); next stage, flag only what can sit half done. The
  dashboard WebKit flakes are still open and go to Stage 7. Stage 5's sign-off and retrospective moved
  to [`plans/stage-5.md`](plans/stage-5.md).

## Next steps

1. Stage 7 (hardening), per `plans/stage-7.md`: the audits (#265, then #266, one PR each), the content
   review (#267), and the sign-off (#268), all 0.8.x. Dependabot triage comes later.
2. Stage 8: UI refresh (concept first, no feature changes), then Missions (9) and Incidents (10).
3. Carried over: sitemap, uptime monitor (M10), TypeScript 7 (#123).

## Decisions (2026-12-14)

Stage 7 releases 0.8.0 (release PR #271 as it is), not 1.0.0; the launch items stay in Stage 7. A new
Stage 8 refreshes the main UI (a concept first, no feature changes), so Missions is Stage 9 (milestone 10) and Incidents Stage 10 (milestone 11). SPEC §11, the README, and the Stage 7 plan and design follow.
Self-heal's chip shows `po` (one chip row at 1920). Full-node scale: kubectl's accepted scale plus a
FailedScheduling line per replica that doesn't fit (#274, option A). Then those replicas stay as
Pending pods (#280): they queue per node, oldest first, and are placed when room frees; the scene
shows at most 8 behind the scheduler (4 per row) plus a `+N pending` label. Only northeastern can
overflow today (5 projects x 4 = 20 asked, 12 fit, so 8 wait). The design is in the issue.
Two changes when I approved the plan: waiting pods stand on the open ground behind the control plane
(beside it on upright screens), not at the concept's spot, where eight cubes hid mastercontrol's pods and
ran off a phone's edge. The switch to `sohanpatil.dev` (bought 2026-12-14, DNS untouched) is Task 4b,
before the audits, so they check the final address. The repo keeps its name, `roarceus.github.io`:
GitHub serves https://roarceus.github.io/ only from a repo with that name, so renaming it would break the
old address's redirect.

## Decisions (2026-12-12; the stage numbers here are superseded by 2026-12-14's)

Design §7's egg lines approved as drafted. The GoatCounter account exists, so 6f stays in Stage 6 (a
per-browser opt-out is weighed in Task 8). #235 is for Stage 7; the dashboard WebKit flakes stay a
known issue, not worked on. Milestones: Stages 4 and 5 closed, all named "Stage N: Name"; the "3D
cluster view" stage is gone, so Missions is Stage 8 (v1.1.0, milestone 10) and Incidents Stage 9
(v1.2.0, milestone 11). SPEC §11 and the README follow; ADRs and old plans stay as written.

## Open questions

Whether pods that don't match a skill filter may stay dimmed below 3:1 (`audits/accessibility.md`, #264).

Which stage ships 1.0.0 (SPEC §11 `TODO(sohan)`): the UI refresh (Stage 8), or later.

#258's acceptance criteria say every badge is locked after a reset, but design §6.1 re-earns
`first command` on the next command; I kept §6.1 (2026-12-13), to confirm.
Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Tools:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Git drops commit body lines that start with `#` (a comment): write "PR #243", not "#243".
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash. Body
  lines max 100; a body line like `milestone: #204` reads as a footer to commitlint (warning), so reword it.
  A rejected commit sweeps into the next one (check `git show --stat` after). Python writes CRLF and
  can't see Git Bash's `/tmp`: put commit messages and temp files in the session scratchpad. Python on
  Windows writes CRLF unless `open(..., newline='\n')`. happy-dom's `innerText` includes hidden
  elements, so unit tests filter them by hand (#272).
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
  Privacy (#263): the copy must match what we send, so `privacy.yaml` changes with `lib/analytics/` and the
  contact code. `/` has no footer at any width: its contact form is what links `/privacy/` there. The
  `plain/index.html` budget counts JavaScript only, so markup never moves it. `lychee.toml` skips Web3Forms'
  endpoint (405) and my LeetCode profile (403): both work, but the weekly check no longer watches them.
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
  Pods (#259): only a result with `leave` (`exit`, so Esc) or a run with `{ leave: true }` (the
  crumbs' and the top bar Contact's `data-leave`, the ConfigMap's skill chips) leaves a pod; `nextPod` keeps it for anything
  else. Scale-down (#257) takes each clone down for 600 ms. Phones have no command input, so typed
  game and pod e2e cases run at 1280 only.
  Self-heal (#256): `chaos start` notes each crash in `lib/game/crashes.ts` (game state keeps phases,
  not when they changed), and the field selector heals in that order; one failing pod heals exactly as
  `delete pod` does. The chip deletes nothing on a healthy cluster, so `delete pod` e2e types it.
  Pending pods (#280): `GameState.waiting` is the queue, oldest first; `withGame` moves those clones to
  `unscheduled` with no `node`, so check `node`, not `cloneOf`, before treating a replica as running. In
  `steps.ts` the `queue` step comes before `replicas`, or the clone flashes on the full node. The queue is
  only ever non-empty while its node is full. `withClones` hands back the layout's own positions, and
  Scene3D compares them by reference to know what moved. `WAITING` in `layout.ts` places the grid.
  Tab (#275 to #277): a flag already on the line is never offered again (`run.ts` `candidates`);
  a pod's configmaps, secrets, and services live in `commands/pod-objects.ts`, and outside a pod `run.ts`
  routes them to the interior chunk, which answers NotFound with an exec hint. `get secrets` is no
  longer an egg (#281), so eggs can't be reached by a `?run=` link (only typed).
  Low fps (#235): the loop draws nothing while the tab is hidden, so in a draw `document.hidden` is always
  false; use the draw's second argument (hidden since the last frame) instead.
  Easter eggs (#229): only their verb names sit in `run.ts`; the game chunk's `egg(cmd)` decides,
  and `?run=get secrets` runs one (`get` is read-only). An egg sets `result.egg`, sends no packet.
  GoatCounter (#230): `BaseLayout` renders `PageView.astro` on every page but `/`, whose island sends
  its page view (#231): any `<script type="module">` on `/`, even one with no imports, made phone WebKit
  reveal it without its view transition (8 in 30 runs). Keep `/` free of module scripts.
  Page views load `goatcounter.ts` only; `eventPath` lives in `events.ts`, which `run.ts` loads per run.
  `count` also sends nothing off `site.url`'s origin, so local production builds never count.
  `PodPhase` has three game phases; content produces `ContentPhase` only. Sequencer tests stub `matchMedia`
  for reduced motion, and `actAsync` takes a void function, so wrap `play` as `void play(...)`.
- **Domain switch (#282):** merging doesn't deploy: only a release puts `public/CNAME` and the new URLs on
  `gh-pages`. A rollback to a tag without `public/CNAME` keeps the domain: the pinned deploy action (v4.9.0,
  `src/git.ts`) leaves `CNAME` alone when the build has none. GoatCounter counts only on `site.url`'s origin,
  so v0.7.0 on the new domain counts nothing. `.dev` is HTTPS only in browsers, so the site can't be
  opened there until GitHub issues the certificate. The preview action names the `github.io` address unless
  `pages-base-url` is set, and the preview smoke test fails if that address redirects.
  Setup, checks, and what to do if it breaks: `docs/runbooks/custom-domain.md`. `site-address.test.ts`
  checks `CNAME`, the workflows, and the link checker against `site.url`, and looks for the old address in
  every file git tracks, so `git add` first. ESLint's `--fix` can turn a regex test into `includes()`, so
  rerun `pnpm check` after it.
- **Accessibility (#264):** `$reducedMotion` is the system setting or the scene's Pause motion button
  (`$motionPaused`). `expectNoSeriousA11yViolations` fails on any WCAG A or AA rule; pass `targetSize` for
  2.5.8, which axe leaves off. `RunLink` moves focus to its box only after a keyboard press
  (`:focus-visible`; `event.detail` 0 works for buttons, but not for links in Firefox). At 400% zoom a 320px wide page counts as landscape. One tab that loads `/` about 25
  times crashes headless Chromium, so an audit script needs a page per target.
- **GoatCounter:** it shows a path of a slash, three dots, and a backtick that our pages never send (checked
  live on 2026-12-15: such a page counts as `/404`). Likely a bot; ignore it.
- **Fonts (#286):** Lighthouse keeps the best of three runs for layout shift, so one lucky run hides a real one.
  The e2e fixtures' fixed clock fakes `performance.getEntries` (always empty): use a `PerformanceObserver`.
  Chromium also counts inline text sliding sideways, so a shift doesn't always mean a line was added.
  Use `max-w-reading` (41em) for text columns, not Tailwind's `max-w-prose`: that is 65ch, and `ch` changes
  with the font, so the column resized at the swap (CI's Linux fonts caught it).
- **Prettier:** it loops on a markdown list item whose inline code span breaks across two lines (each
  `--write` changes the indent back). Keep code spans on one line.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Release smoke checks out the deployed tag (ADR 0009). Delete any extra dist
  folder before `pnpm check` (Prettier scans it).
- **E2e:** conventions and flaky-test fixes live in `tests/e2e/CLAUDE.md`. Force 2D with the `webgl: false`
  fixture; deleting `WebGL2RenderingContext` alone still loads the scene.
- **Budget:** with the accessibility fixes (#264): island 35813, startup 105690, scene 159545. At the sign-off (#231): island 33466, startup 103331, plain/index.html 3553 (re-baselined
  to 3908 for the page view). Island 36120 (re-baselined in #228 for the badges); startup 110628 (measured 101195,
  startup was re-baselined: calling `play` brought in the sequencer; game code still goes in the lazy
  chunk, nothing in `run.ts` or `terminal.ts` beyond the loader and `play`); game chunk 4022 (measured 3656 with
  the queue, re-baselined in #280; 3290 with Self-heal, #256; before that 2578 with the easter eggs, #229; island measured 33028 with their verb names;
  GoatCounter, #230: island 33416 with its loader); 3D scene 160046 (measured
  159374 with the low-fps rule, #235; 159337 with the waiting grid, #280; 159022 with the clones, raised in #249 to measured plus 1 KB; design decision 2 allows about 3 KB in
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

- https://roarceus.github.io/portfolio/ answers 404 (seen 2026-12-14) though its repo's Pages says built. The
  launch update links that repo instead (#288); redirecting the old site is Task 7.

- On CI's WebKit (no GPU), animation frames can stop arriving while the scene moves (#233, #235), so a
  Playwright `click()` there can time out waiting for "stable": transitions' `leave()` presses Enter
  instead (mid-glide flaked in 3 of 30 runs, two on #278). The pod room test (`scene3d.spec.ts:1150`,
  leaves by a crumb) flaked in 3 of the same 30 runs, none on #278; not fixed yet.
- A desk-size machine with no GPU could show new terminal and panel content at opacity 0 for many
  seconds (#233's cause, seen on CI's WebKit at 2560). The low-fps fallback counts a slow frame as at
  most 100 ms unless the two before it were slow too, so a steady 1 fps moves to the 2D map within 5 s of
  motion and slower scenes do too (#235). Unit tested with fed frame times; no real slow GPU was tried.

- The dashboard's page view waits for the terminal island (`client:idle`), so a visit that leaves `/`
  before it hydrates isn't counted (#231, accepted).
- "closes with the browser Back button" (`phone.spec.ts`, webkit-iphone-se-375) failed once on #289's first
  run and passed on retry: the details window hadn't opened 5 s after Enter on a node. 40 local runs passed;
  cause unknown.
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
  If CI fails at "Install firefox" with a 403 from Microsoft's apt repo, re-run the failed job (#289).
- CI's WebKit rarely reveals a page without its transition ("comes back" at 320 and "mid-boot" at
  1280 retried once on #222). Locally under load: 2 of 360 here, 0 of 330 on main, same reveal timing;
  none of #222's fades run then. Left as is (2026-12-09); relaxing the WebKit check is the fallback.
  "comes back to /" was flaky once at webkit-1920 on #255's CI (passed 40 of 40 locally with
  `--retries=0`), and again on #284's: 2 of the last 25 CI runs.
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
