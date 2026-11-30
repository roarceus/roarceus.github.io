# Status

_Last updated: 2026-11-30_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4b.** v0.4.0 is live (Stage 3, release #79). Design:
[`plans/stage-4-design.md`](plans/stage-4-design.md); plan: [`plans/stage-4.md`](plans/stage-4.md) (native
execution); [milestone](https://github.com/roarceus/roarceus.github.io/milestone/5) (#97 to #109, plus #81).
The dashboard stays behind `clusterDashboard`, and the scene behind `cluster3d` (both on in previews).

- **Done in 4a (#97 to #101):** the content model (cordoned eras, the `personal` node, snapshot v2), the
  control plane and skill-filter commands, the shared layout model, the 2D map from 768px, and the docs.
- **4b (approved 2026-11-29, six PRs):** 4b-1 shipped (#116): the panel takes the right column's full
  height, the terminal sits under the scene; at 1024x700 the map grows from 107 to 240px and a pod fits on
  one page (was 6). 4b-2 shipped (#117): ADR 0006 (plain three.js), three `0.187.0`, the `cluster3d` flag,
  and the lazy loader; the scene chunk is 128538 bytes gzipped (budget 158720) and only clears a canvas
  under the map. 4b-3 shipped (#121): the static scene from the layout (build, camera fit, render on
  demand, cleanup), the map fading out once it draws, context loss back to the map; the scene chunk is
  137481 bytes gzipped. 4b-4 shipped (#126, closed #124): the adapter (selection and filter as on the
  map; a selected pod glows, rises, and grows), live switching across 1024x700 keeping the selection,
  rebuild on context restore, and the fallback notice with "Try 3D again" (top left, clear of the
  legend); the scene chunk is 138438 bytes gzipped. Next: 4b-5 (#104), then 4b-6 (#128).

## Stage 3 in short

Shipped #77 to #94; sign-off and retrospective in the v0.4.0 release (#79). Lessons we keep: check forms
and long content at 1024x700 before a UI PR; update the plan when an ADR changes direction; measure
bundle changes before proposing size fixes.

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
- Commit messages from PowerShell: write them to a file and use `git commit -F <file>`; a here-string
  after `-F -` becomes pathspecs.
- The PR preview check is where look problems show up.

## Next steps

1. 4b-5 (Task 8a, #104): picking, camera clamps, Home, the object list; then 4b-6 (Task 8b, #128): labels
   and breadcrumbs.
2. Carried over: submit the sitemap in Google Search Console; check the share card in a link inspector
   (runbook: `docs/runbooks/share-image.md`); set up the uptime monitor (M10); decide on Renovate's
   queued TypeScript 7 PR.

## Open questions

- Older project dates and eras are still open in `docs/content-review.md`.
- Global `~/.npmrc` uses `registry=http://`; switching it to `https://` is my call (the repo is pinned).

## Known issues

- At 1024x700 the terminal shows 3 paged lines, so wide tables take many pages (`get pods -o wide`: 23),
  and the chips wrap to two rows below about 1110px wide. The panel shows the same results in full.
- In previews at 1024x700 and up, the 3D scene replaces the map, so the map's click and keyboard targets
  are gone until 4b-5 adds picking and the object list (the panel, chips, terminal, and plain view still
  reach everything). Production is unchanged (flag off).
- Map pods are under the 24px target size at 1024x700 (bigger since #115); the panel, terminal, and plain
  view give each pod a full-size control (WCAG 2.5.8's equivalent-control exception).
- WebKit e2e `follows the top bar Contact link to the plain view on phones` fails about 1 run in 6 on main
  too: WebKit reports the cancelled `cluster.*.json` fetch as a page error when the click navigates away.
- The no-JS contact form post flaked once on WebKit at 320px (not seen in 25 runs before). Watching it.
- GitHub Pages serves only the root `404.html`, so a missing page under a PR preview shows production's
  404 page.
- Scorecard shows 8 findings (repo age, solo reviews, fuzzing, best-practices badge, early commits without
  CI/SAST, security policy before #28). Several clear over time; the rest are expected for a solo static site.
- Claude Code sessions must source `~/.ssh/agent.env` before git network commands (passphrase-protected
  `id_roarceus` key) and refresh PATH for fnm's Node 26.
- Git Bash rewrites `BASE_PATH=/...`; use `MSYS2_ENV_CONV_EXCL=BASE_PATH` (runbook: local setup).
