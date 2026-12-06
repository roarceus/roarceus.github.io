# Status

_Last updated: 2026-12-05_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4d.** v0.4.0 is live; release PR #112 (0.5.0) stays open
until Stage 4 ends. Plan: [`plans/stage-4.md`](plans/stage-4.md), which lists what each PR shipped;
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/5). The dashboard stays behind
`clusterDashboard`, the scene behind `cluster3d` (both on in previews).

- **Direction ([ADR 0007](adr/0007-concept-is-the-design.md)):** match `docs/concepts/cluster-3d-concept.html`
  exactly, with a few exceptions. What it does: [inventory](plans/concept-behavior-inventory.md); what
  differs and which PR fixes it: [gap audit](plans/concept-gap-audit.md).
- **Done:** 4a, 4b, 4c, and 4c+ (P1 to P7). P6b was the phone view ([ADR 0008](adr/0008-3d-at-every-size.md),
  #178, #180, #182, #183); P7 the boot behind `bootSequence` and no 2D flash before 3D (#184).
  **In progress:** 4d. P8, the interior commands (#106) behind `podInterior`, and the achievement markers'
  spot (#187), in one PR. The approved 4d proposal is in the plan.

## Next steps

1. #106 (with #187), then #107, #108, #109. Stage 6: #152 to #155, behind `chaosMode`.
2. Carried over: sitemap, share card, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Open questions

Older project dates in `docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- **Screenshots:** every UI PR posts concept-vs-site at 1280x800 and 1024x700 (headless Playwright,
  `--use-angle=swiftshader`; the concept fetches three.js and Google Fonts, approved). Scripts live under
  `test-results/` and run after e2e, which wipes it. `addStyleTag` needs `bypassCSP: true`.
- **pnpm:** may be missing from PATH. `eval "$(fnm env --shell bash)"` puts it there; else
  `corepack enable pnpm --install-directory <scratchpad>/bin`, that folder first in PATH (husky needs it too).
- **Static safety:** `tests/static/no-raw-html.test.ts` allows `set:html` in `index.astro` and `new Function`
  in `scene3d/hold.test.ts` only; anything new needs a reason there.
- **Commits:** from Git Bash, `git commit -F` with `eval "$(fnm env --shell bash)"` in the same call; body
  lines max 100. A rejected commit sweeps into the next one: check `git log`. Python writes CRLF here.
- **Builds:** `pnpm check` rebuilds dist without flags; rebuild with
  `PUBLIC_ENABLED_FLAGS=clusterDashboard,cluster3d,bootSequence,podInterior,fixtures` before `--grep @dashboard` or screenshots
  (`--grep-invert @dashboard` runs on `pnpm build`). A stale preview on 4329 blocks e2e: `pnpm exec astro
preview stop`. After a Markdown plugin change: `pnpm exec astro build --force`.
- **Local e2e:** `--workers=2` in the background, `--project="chromium-*" --project="webkit-*"`; Firefox runs
  in CI only. A green CI job can hide retries: read its annotations, reproduce with `--retries=0`.
- **Leaving the dashboard in a test:** call `finishLoading(page)` first. WebKit reports the data file, cut off
  mid-load, as a page error.
- **Motion tests:** the config emulates reduced motion, so call `emulateMedia`. Wait for
  `__scene3d.gliding()` to be false, not `moving()`; freeze time (`page.clock`) to catch things mid-flight.
  2D tests are in `dashboard.spec.ts` (`webgl: false`), 3D in `scene3d.spec.ts`. The browser pane pauses 3D.
- **Software WebGL:** Playwright's headless Chromium always draws WebGL in SwiftShader, so e2e tests that need
  phone 3D set `window.__software3d = true` with `addInitScript` (the fixtures build reads it). lhci uses the
  installed Chrome, which has a GPU here but not in CI: measure software graphics with
  `--settings.chromeFlags="--use-angle=swiftshader --enable-unsafe-swiftshader"`.
- **Logs:** write logs and scripts to the session scratchpad; e2e wipes `test-results/`.
- **Scene:** two 2D maps (wide, upright; CSS shows one), so e2e locators need `:visible`, or `="wide"` under
  3D. OrbitControls reports a press as over after our click handler, so `onPick` ends the drag itself. A pod
  with no node bobs, so the loop never rests while one exists (none today).
- **Selectors:** Playwright `getByRole` matches substrings (`exact: true`); Testing Library's don't. The input
  is `getByRole('textbox', { name: 'Command' })`. Table names read `kubectl ...` even when typed with `k`.
- **Pages of the panel:** trial clicks scroll its box (page by bounding box), rows past page 1 click
  unreliably, and WebKit can add a page late: re-read `n / m` each step. Resize tests leave the page first.
- **Boot:** any @dashboard e2e test that turns motion on boots on its first load (the watch replaces the first
  entry, heartbeats wait about 3s). With `page.clock` paused, the terminal draws on the fake clock a little
  after each tick, so measure average gaps. The `button()` recipe's `relative` and `font-sans` win over
  `absolute` and `font-mono`: write a positioned button's classes out (`SKIP_BUTTON` in Scene3D).
- **Island budget:** re-baselined in #106 to 28907 (measured 26279 plus 10%). Interior code goes in
  the lazy chunk (`lib/commands/interior.ts`, loaded by `registry.ts`'s `interior()`). Keep scene-only
  code out of modules the terminal imports (`run.ts`, `terminal.ts`): the boot watches `$terminal`.
- **Inline scripts:** Astro doesn't hash `is:inline` scripts; list them in `astro.config.mjs`
  (`scriptDirective.hashes`, `scriptHash()`), or `check-csp.mjs` fails. A frame sampler that checks what
  shows must wait for the head stylesheets (`link.sheet`): Chromium reports no paint entries headless.
- **Contact form:** its output has source `form`, and must not change the URL or replace the form.

## Known issues

- Locally, WebKit's process rarely dies in no-JS tests (#176).
- Dependabot alert 2 (critical, dev only): cross-spawn; Renovate's #138 fixes it.
- Pods are under 24px on the 2D map at 1024x700 and on phones, and in the phones' 3D home view (WCAG 2.5.8's
  equivalent-control exception). The 3D ground is greyer than the concept's (#109).
- Phones that draw WebGL in software keep the 2D map, and CI has no GPU, so CI's Lighthouse measures the phone's
  2D map, not 3D. 3D speed on a real phone is unmeasured.
- Eight chips make two rows at 1280 and 1024, as the concept's ten do. Real iOS Safari is untested.
- Mumbai's two award markers sit on its deck's back edge (its six pods fill the front); on the 2D maps
  their triangles cross the outline.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. README screenshot: Stage 3.
- Source `~/.ssh/agent.env` before git network commands; use `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash.
