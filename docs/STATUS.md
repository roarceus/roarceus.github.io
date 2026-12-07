# Status

_Last updated: 2026-12-06_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4d.** v0.4.0 is live; release PR #112 (0.5.0) stays open
until Stage 4 ends. Plan: [`plans/stage-4.md`](plans/stage-4.md) (what each PR shipped);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/5). Flags: `clusterDashboard`,
`cluster3d`, `bootSequence`, `podInterior` (all on in previews).

- **Direction ([ADR 0007](adr/0007-concept-is-the-design.md)):** match `docs/concepts/cluster-3d-concept.html`
  exactly, with a few exceptions: [inventory](plans/concept-behavior-inventory.md),
  [gap audit](plans/concept-gap-audit.md).
- **Done:** 4a, 4b, 4c, 4c+ (P1 to P7), and 4d's P8: the interior commands (#106) and the award markers'
  spot (#187), in #188.
- **In progress:** 4d's P9. P9a (#107: panel views, Step inside, crumbs, Esc, Leave) shipped in #192.
  Now P9b, the 2D room (#190), with the minimatch lockfile refresh; then P9c, the 3D room (#191).

## Next steps

1. #190 (P9b), then #191, #108, #109. Stage 6: #152 to #155, behind `chaosMode`.
2. Carried over: sitemap, share card, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Open questions

Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Tools:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash. Body
  lines max 100; a rejected commit sweeps into the next one. Python writes CRLF here.
- **Builds:** `pnpm check` rebuilds dist without flags; rebuild with
  `PUBLIC_ENABLED_FLAGS=clusterDashboard,cluster3d,bootSequence,podInterior,fixtures` before `--grep
@dashboard` or screenshots. Only one `astro preview` at a time (`pnpm exec astro preview stop`), and
  delete any extra dist folder before `pnpm check` (Prettier scans it).
- **E2e:** local runs `--workers=2` in the background, Chromium and WebKit (Firefox in CI). Read CI
  annotations for retries. Scope terminal text to `getByRole('log', { name: 'Terminal output' })` (the
  sr-only live region matches too). Call `finishLoading(page)` before leaving the dashboard. Motion tests
  call `emulateMedia`, wait for `__scene3d.gliding()` false, and freeze time with `page.clock`. Phone 3D
  needs `window.__software3d = true` (`addInitScript`). Two 2D maps: locators need `:visible`.
- **Screenshots:** concept-vs-site at 1280x800 and 1024x700 (headless, `--use-angle=swiftshader`), scripts
  under `test-results/`, run after e2e (it wipes that folder); `addStyleTag` needs `bypassCSP: true`.
- **Panel:** paging re-reads `n / m` each step; rows past page 1 click unreliably.
- **Budget:** island 28907 (measured 27024). One interior loader only (`registry.ts` `interior`): Vite adds
  preload bytes per call site. Interior code stays in `lib/commands/interior.ts`; scene-only code stays out
  of `run.ts` and `terminal.ts`.
- **Interior:** in-pod results carry `pod` and an `InteriorView` built in the lazy chunk; view-building code
  stays in the chunk, not the island. 768 wide uses the phone layout (no crumbs, the Leave button).
  `button[data-run]` runs through `page-run-links.ts` as `a[data-run]` does. Panel rows past page 1 (Step
  inside, pod chips on phones and at 1024x700) click unreliably in WebKit: e2e presses Enter on them.
- **Clock tests:** pause with `pauseSoon(page, ms)` in `scene3d.spec.ts` (a plain `pauseAt` can land in the
  past). React renders in a real-time MessageChannel task: flush one before reading the DOM on a paused clock.
- **Deps:** the minimatch override only matches `<11.0.1`, so Renovate's security PRs don't move copies
  locked at 11.x. Budgets locally: build with the flags into `--outDir dist-dashboard`, then
  `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
- **Static safety:** `tests/static/no-raw-html.test.ts` allowlists `set:html` and `new Function`. Inline
  scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Scene:** OrbitControls ends a press after our click handler, so `onPick` ends the drag itself. Playwright's
  `getByRole` matches substrings (`exact: true`). lhci software graphics: `--settings.chromeFlags="--use-angle=swiftshader --enable-unsafe-swiftshader"`.
- **Boot:** motion-on @dashboard tests boot on first load. Positioned buttons write their classes out.

## Known issues

- Locally, WebKit's process rarely dies in no-JS tests (#176). Real iOS Safari is untested.
- Dependabot alert 2 (critical, dev only): cross-spawn; Renovate's #138 fixes it.
- minimatch 11.0.9 (GHSA-3924-r96c-gp9w, dev only) is still locked by eslint, @eslint/config-array,
  @typescript-eslint/typescript-estree and glob; this PR's lockfile refresh (P9b) moves them to 11.0.10.
- The container view says "Click them in the scene", only true once the rooms land (#190, #191).
- Pods under 24px on the 2D map at 1024x700 and on phones (WCAG 2.5.8 exception). 3D ground greyer (#109).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- Eight chips make two rows at 1280 and 1024, as the concept's ten do.
- Mumbai's two award markers sit on its node's back edge; on the 2D maps their triangles cross the outline.
- #189: on phones the 2D map once stayed over the 3D scene after a screen change during load. Not reproduced
  locally or on #192's preview; open, with what to capture next time on the issue.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. README screenshot: Stage 3.
