# Status

_Last updated: 2026-12-09_

## Current stage

**Stage 4 (3D cluster): done and released. v0.5.0 is live** with the dashboard on `/`: #201 turned the
cluster on in production (ADR 0009) and release PR #112 shipped it. Plan:
[`plans/stage-4.md`](plans/stage-4.md) (what each PR shipped);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/5). Flags: `fixtures` and
`chaosMode`, both off; the dashboard has no flag (#214).
#202 (WebKit SEO flake) was fixed by #203. **Stage 5 (Polish, v0.6.0) is in progress:** the plan
[`plans/stage-5.md`](plans/stage-5.md) merged in #213 (approved 2026-12-08, native execution). 5a is
done: #214 removed the four cluster flags and `HomeHero` (a refactor, so no release). 5b is done:
#215 fixed the paging flake (#196), #217 the contact form flake (#197), and #218 closed #189 as not a bug
(a hidden tab runs no frames, Known issues) with tests for a screen change during load. 5c is done:
#219 added the loading and error states (#205) and #220 the kubectl-style empty states (#206). 5d is
done: #221 added page-to-page view transitions (#207, ADR 0010) and #222 the panel, phone window, and
terminal fades (#208). 5e is done: #223 added the share cards (#209, Task 9) and #224 pointed each
page's share metadata at its own card (#210, Task 10). 5f (Task 11, sign-off #211) is next. Release PR
#216 is now 0.6.0 and stays open on purpose: it ships Stage 5 at #211.

- **Shipped (about 40 PRs, #110 to #201):** the content model and 2D map (4a), the lazy 3D scene,
  picking, labels, packets, and glides (4b, 4c), the concept as the design (ADR 0007: P1 to P7, the
  phone scene from ADR 0008, the boot), the pod interior in the terminal, panel, 2D map, and 3D (4d),
  and the low-fps fallback (4e). Last: axe on 3D and 2D at four desk sizes and 200% zoom, which found and
  fixed the 2D map's link names (2.5.3), and the side-by-side in [gap audit §9](plans/concept-gap-audit.md).
- **Retrospective:** the concept came after 4a and 4b, so ADR 0007 redid colors, layout, and output in
  P1 to P7; next stage, settle the visual reference before building. The scene budget ended with 505
  bytes, so small fixes went outside the chunk. CI's software WebGL and WebKit's resize quirk cost the
  most e2e time; polling frame state and one resize per page fixed most of it. A forced fallback needs
  proof that it took the fallback path: the 2D axe test first ran on 3D. Small PRs with previews kept
  reviews quick.

## Next steps

1. Sign-off #211 (5f): axe on every page at six widths, 200% zoom, motion on and off; README and
   this file's retrospective; then I merge release PR #216 and production smoke must pass.
2. Stage 6: #152 to #155, behind `chaosMode`.
3. Carried over: sitemap, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Open questions

Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Tools:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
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
  Share cards (#209): `pnpm og` builds `dist-og`, screenshots each card, and deletes it; output is
  byte-stable, so a rerun with no source change leaves no diff. Rerun it after editing a project, an
  update, or the profile; bump `TEMPLATE_VERSION` in `lib/seo/og.ts` when the template changes. Inter's
  glyphs overshoot a 1.1 line height by about 3px, so the e2e allows under half a line of slack.
  Pages pass their card to `BaseLayout` as `card={ogCardPath(kind, slug)}` (#210); `og:image:alt` is
  the page title, plus the site name when the title lacks it.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Release smoke checks out the deployed tag (ADR 0009). Delete any extra dist
  folder before `pnpm check` (Prettier scans it).
- **E2e:** conventions and flaky-test fixes live in `tests/e2e/CLAUDE.md`. Force 2D with the `webgl: false`
  fixture; deleting `WebGL2RenderingContext` alone still loads the scene.
- **Budget:** island 28907 (measured 28042 after #220); 3D scene 158720 (measured 158215, 505 bytes left); 3D room
  1180 (measured 1073). Three.js classes the room uses count in the scene chunk, so it avoids new ones.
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

- Locally, WebKit's process rarely dies in no-JS tests (#176). Real iOS Safari is untested.
- Dependabot reports 4 alerts on main (2026-12-09). Alert 2 (critical, dev only) is cross-spawn;
  Renovate's #138 fixes it. The other 3 are not triaged yet.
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
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. Eight chips make two rows
  at 1280 and 1024, as the concept's ten do. Firefox doesn't launch locally (`spawn UNKNOWN`); CI runs it.
