# Status

_Last updated: 2026-12-03_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4c+.** v0.4.0 is live; release PR #112 (0.5.0) stays open
until Stage 4 ends. Plan: [`plans/stage-4.md`](plans/stage-4.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/5). The dashboard stays behind
`clusterDashboard`, the scene behind `cluster3d` (both on in previews).

- **Done:** 4a, 4b, 4c-1 (#133), 4c-2 (#135), the seamless desk (#142), the about panel default (#144).
- **Direction ([ADR 0007](adr/0007-concept-is-the-design.md)):** match `docs/concepts/cluster-3d-concept.html`
  exactly, with a few exceptions. What it does: [inventory](plans/concept-behavior-inventory.md); what
  differs and which PR fixes it: [gap audit](plans/concept-gap-audit.md).
- **Shipped:** alignment docs (#156), P1 tokens (#157), P2 terminal, grid, top bar (#158), P3a-1 (#161),
  P3a-2 (#162: tables, describe one-liners), P3b-1 (#164: `$panel`, `panelEffect`, list views, pager),
  P3b-2 (#166: object views, home links), #168 (terminal scroll race, hidden 2D map clicks, two flaky
  tests), P3b-2b (#169: the contact form, `printToTerminal`). P4 (#170: chips, legend,
  labels, Esc), #172 (CKA issued, new resume, outside links in a new tab). **In review:** P5 (#150: scene
  motion, the concept's node spots, the top bar's view symbols).

## Next steps

1. P6 phone stack (#151); then #105, #106, #107, #108, #109. Stage 6: #152 to #155, behind `chaosMode`.
2. Carried over: sitemap, share card, uptime monitor (M10), TypeScript 7 (#123), link check (#134).

## Open questions

Gap audit §8 is all decided (ADR 0007 exceptions 6 to 8). Still open: older project dates in
`docs/content-review.md`; global `~/.npmrc` uses `http://`.

## Gotchas

- Every UI PR posts concept-vs-site screenshots at 1280x800 and 1024x700 (headless Playwright,
  `--use-angle=swiftshader`; the concept fetches three.js r128 and Google Fonts, approved 2026-12-01).
- Commit from Git Bash with `git commit -F` and `eval "$(fnm env --shell bash)"` in the same call. A
  commitlint rejection (body lines max 100) leaves the next commit sweeping both changes in: check `git log`.
  `Path.write_text` writes CRLF on Windows (pass `newline='\n'` or run prettier after).
- Run `--grep @dashboard` on a dashboard build and `--grep-invert @dashboard` on `pnpm build`, as CI does;
  full local `@dashboard` runs go in the background
  (`--workers=2`; a run orphaned by a closed session eats the memory, and knip then fails to allocate). Local Firefox doesn't launch; CI runs it.
- `playwright.config.ts` emulates reduced motion; motion tests call `emulateMedia`. Wait for
  `__scene3d.gliding()` to be false before reading the camera (heartbeats keep `moving()` true half the time); `__scene3d.packets()` counts per mount.
  To catch something mid-flight, freeze time (`page.clock.install()`, then `pauseAt`) instead of polling.
- `dashboard.spec.ts` tests the 2D map (`webgl: false`); 3D lives in `scene3d.spec.ts`. Local WebKit can run
  out of GPU memory with 8 workers: use `--workers=4`. A WebKit `screenshot()` in a spec trips the CSP.
- OrbitControls reports a press as over only after our click handler: `onPick` in `Scene3D.tsx` ends the
  drag itself, or the camera never glides. A pod with no node bobs, so the loop draws nonstop while one
  exists (none today).
- The browser pane pauses the scene while hidden (check 3D headless) and a typed `\n` doesn't submit.
  Nothing is selected at first (#143). The log keeps a hidden copy of each echo at desk sizes.
- `expectTappable` probes `elementFromPoint` 21px from centre; an `::after` inset counts the 1px border.
- Playwright `getByRole` names match substrings: pass `exact: true`. Testing Library's are exact already
  (no `exact` option). Trial clicks scroll the paged panel box: page by bounding box. Rows past page 1
  click unreliably in e2e: use the first. Phones show a list command's view in the sheet (`expectListed`).
  Resize tests leave the page first (`about:blank`). Lost WebGL contexts hand out no extensions.
- Table captions are echoed, so e2e table names read `kubectl ...` even when typed with `k`. Concept
  screenshot scripts import `@playwright/test` and live under `test-results/`; serve with
  `astro preview --port 4329` after a `PUBLIC_ENABLED_FLAGS=clusterDashboard,cluster3d,fixtures` build, and
  run them after e2e (Playwright wipes `test-results/`, so e2e logs go to the scratchpad). A stale preview
  on 4329 blocks the e2e webServer: `pnpm exec astro preview stop`. Projects carry sizes: pass
  `--project="chromium-*" --project="webkit-*"`. The input is `getByRole('textbox', { name: 'Command' })`.
- Phones open the dashboard at `#cluster`, where a describe shows the panel in the Details sheet. The
  concept's `cmd` tone is `--muted`. Tailwind `--text-*` keys can't reference same-named tokens: `--fs-*`.
  `pnpm check` rebuilds dist without flags: rebuild with `PUBLIC_ENABLED_FLAGS` before e2e or screenshots.
- WebKit can add a panel page just after a view opens: e2e tests re-read the `n / m` count on each step.
- What the contact form prints has source `form`: it must not change the URL or replace the phone form.
- Astro caches rendered Markdown: after a Markdown plugin change, run `pnpm exec astro build --force`.
- After a rejected commit, `git switch` can refuse too: check the branch before trusting a comparison.

## Known issues

- WebKit flake: the no-JS contact post at 320px. Watching it. CI retries hide first-try failures: read the
  job's annotations even when it's green.
- Dependabot alert 2 (critical): cross-spawn 7.0.6, a dev dependency, fixed in 7.1.0. Renovate's #138
  moves it to 7.1.2.
- At 320x640 the contact error under the button needs a scroll (P6 replaces the sheet).
- Map pods are under 24px at 1024x700 (WCAG 2.5.8's equivalent-control exception covers them).
- Seven chips make one row at 1280 until #106 and Stage 6 add the last three (two rows, as the concept).
  `exec` waits on #106.
- The object list strip shows a thin scrollbar at 1024x700; multi-touch picking is unit-tested only.
  Component `Name:` prints the static pod name (#162); experience follows map order (#164). Both deliberate.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. README screenshot: Stage 3.
  Source `~/.ssh/agent.env` before git network commands; use `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash.
