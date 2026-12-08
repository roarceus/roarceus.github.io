# Status

_Last updated: 2026-12-07_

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
- **In progress:** 4d's P9. P9a (#107: panel views, Step inside, crumbs, Esc, Leave) shipped in #192, and
  P9b (#190: the 2D room, plus the minimatch lockfile refresh) in #193. P9c, the 3D room (#191), is in
  review on `feat/stage-4-pod-interior-3d-room`.

## Next steps

1. #191 (P9c), then #108, #109. Stage 6: #152 to #155, behind `chaosMode`.
2. Carried over: sitemap, share card, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Open questions

Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Tools:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash. Body
  lines max 100; a rejected commit sweeps into the next one. Python writes CRLF here.
- **Builds:** `pnpm check` rebuilds dist without flags (see `tests/e2e/CLAUDE.md` for the flagged build);
  delete any extra dist folder before `pnpm check` (Prettier scans it).
- **E2e:** conventions and flaky-test fixes live in `tests/e2e/CLAUDE.md`.
- **Budget:** island 28907 (measured 27566); 3D scene 158720 (measured 157752, about 1 KB left); 3D room
  1180 (measured 1073). Three.js classes the room uses count in the scene chunk, so it avoids new ones.
  One interior loader only (`registry.ts` `interior`): Vite adds preload bytes per call site. Scene-only
  code stays out of `run.ts` and `terminal.ts`.
- **Interior:** in-pod results carry `pod` and an `InteriorView` built in the lazy chunk; view-building code
  stays in the chunk, not the island. 768 wide uses the phone layout (no crumbs, the Leave button).
  `button[data-run]` runs through `page-run-links.ts` as `a[data-run]` does.
- **Deps:** the minimatch override only matches `<11.0.1`, so Renovate's security PRs don't move copies
  locked at 11.x. Budgets locally: build with the flags into `--outDir dist-dashboard`, then
  `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
- **Room:** `lib/scene/room.ts` holds spots, commands, and tags for both maps. 3D follows `$insidePod`;
  leaving lets the selection glide (`exit` lands at 19); `__scene3d.room()` says when it shows; keys are
  `room:<part>`. 2D: map-sync swaps the map's viewBox for the room's (`data-view`); outlines sized via `--u`.
- **Static safety:** `tests/static/no-raw-html.test.ts` allowlists `set:html` and `new Function`. Inline
  scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Scene:** OrbitControls ends a press after our click handler, so `onPick` ends the drag itself. Playwright's
  lhci software graphics: `--settings.chromeFlags="--use-angle=swiftshader --enable-unsafe-swiftshader"`.
- **Boot:** positioned buttons write their classes out.

## Known issues

- Locally, WebKit's process rarely dies in no-JS tests (#176). Real iOS Safari is untested.
- Dependabot alert 2 (critical, dev only): cross-spawn; Renovate's #138 fixes it.
- Pods under 24px on the 2D map at 1024x700 and on phones (WCAG 2.5.8 exception). 3D ground greyer (#109).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- Mumbai's two award markers sit on its node's back edge; on the 2D maps their triangles cross the outline.
- #189: on phones the 2D map once stayed over the 3D scene after a screen change during load. Not reproduced
  locally or on #192's preview; open, with what to capture next time on the issue.
- CI's WebKit can take a second `setViewportSize` in one page without laying it out (no resize event, no
  ResizeObserver), so e2e tests resize once per page, and poll scene state that changes in a frame (tests/e2e/CLAUDE.md). The room's refit tests print
  `__scene3d.fits` on failure. Flaky e2e: #196 (paging at 1024x700), #197 (contact form).
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. README screenshot: Stage 3.
  Eight chips make two rows at 1280 and 1024, as the concept's ten do.
