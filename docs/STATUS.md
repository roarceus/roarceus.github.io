# Status

_Last updated: 2026-12-01_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4c+.** v0.4.0 is live; release PR #112 (0.5.0) stays open
until Stage 4 ends. Plan: [`plans/stage-4.md`](plans/stage-4.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/5). The dashboard stays behind
`clusterDashboard`, the scene behind `cluster3d` (both on in previews).

- **Done:** 4a (#97 to #101), 4b (#116, #117, #121, #126, #129, #130), 4c-1 (#133), 4c-2 (#135, fixes #137,
  #140), the seamless desk (#142), the about panel default (#144, closed #143).
- **Direction change (my call, 2026-12-01, [ADR 0007](adr/0007-concept-is-the-design.md)):** the site must
  match `docs/concepts/cluster-3d-concept.html` exactly, with a few exceptions (personal node, AA and 44px,
  phones get the concept's stack with the 2D map, fake things stay real). What the concept does:
  [`plans/concept-behavior-inventory.md`](plans/concept-behavior-inventory.md). What differs and which PR
  fixes it: [`plans/concept-gap-audit.md`](plans/concept-gap-audit.md). SPEC §4, §5, §7, §8, §9, §11 rewritten.
- **Shipped:** the alignment docs (#156, closed #145).
- **In review:** P1 tokens (#146): concept palette under our names, AA fix tokens `--primary` and
  `--border-input`, pill and kind tokens (`--cfg`, `--sec`, `--gold`), scene selection colors.

## Next steps

1. P1 tokens (#146), P2 terminal and proportions (#147), P3 panel content and output (#148), P4 chips,
   legend, crumbs (#149), P5 scene motion (#150), P6 phone stack (#151); then the boot (#105), interior
   commands (#106), interior scene (#107), then #108 and #109.
2. Stage 6: delete (#152), scale (#153), chaos (#154), rollout (#155), behind `chaosMode`.
3. Carried over: sitemap in Search Console, share card check, uptime monitor (M10), TypeScript 7 (#123),
   link-check false alarms (#134).

## Open questions

All seven from the gap audit are decided (§8, ADR 0007 exceptions 6 to 8): Resume stays; Home, the stage
header, the top-bar Open to work pill, Copy link, and the panel footer go; extra commands stay; real
per-command packet routes; a control-plane kubelet. Still open: older project dates in
`docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- Every UI PR now posts concept-vs-site screenshots at 1280x800 and 1024x700. Headless Playwright with
  `--use-angle=swiftshader` renders both; the concept fetches three.js r128 (cdnjs, jsdelivr, SRI) and
  Google Fonts (approved 2026-12-01). Our three 0.187 can't stand in: it has no `examples/js` globals.
- Commit from Git Bash with a heredoc and `git commit -F`; run `eval "$(fnm env --shell bash)"` in the same
  call or husky can't find pnpm. Write Python edit scripts with the Write tool (bash heredocs with quotes
  broke twice), and use raw strings for regexes.
- Production-only specs fail against a dashboard build by design: run `--grep @dashboard` on it and
  `--grep-invert @dashboard` on `pnpm build`, as CI does. A full local `@dashboard` run can stall on its
  last test; run it in the background. Local Firefox doesn't launch; CI runs it.
- `playwright.config.ts` emulates reduced motion; motion tests call `emulateMedia`. Wait for
  `__scene3d.moving()` to be false before reading the camera; `__scene3d.packets()` counts per mount.
- `dashboard.spec.ts` tests the 2D map (`webgl: false`); 3D lives in `scene3d.spec.ts`. Local WebKit can run
  out of GPU memory with 8 workers: use `--workers=4`. A WebKit `screenshot()` in a spec trips the CSP.
- The browser pane pauses the scene while hidden; check 3D with headless Playwright instead.
- Since #143 nothing is selected at first; e2e that needs a node describes it first. The terminal log keeps a
  hidden copy of each echo at desk sizes; count the log's copy.
- A lost WebGL context hands out no extensions: keep the `WEBGL_lose_context` object from the loss.
- Rolldown writes dynamic imports with backticks; the budget script reads both forms. Island budget 26232.

## Known issues

- WebKit flakes: the phone Contact link (cancelled `cluster.*.json` fetch, about 1 in 6), a canvas pick in
  the breadcrumbs test, the no-JS contact post at 320px. Watching all three.
- Map pods are under 24px at 1024x700 (WCAG 2.5.8's equivalent-control exception covers them).
- The object list strip shows a thin scrollbar at 1024x700; multi-touch picking is unit-tested only.
- GitHub Pages serves only the root `404.html` under PR previews.
- Scorecard shows 8 expected findings for a solo static site. README screenshot is from Stage 3.
- Sessions must source `~/.ssh/agent.env` before git network commands. Git Bash rewrites `BASE_PATH=/...`;
  use `MSYS2_ENV_CONV_EXCL=BASE_PATH`.
