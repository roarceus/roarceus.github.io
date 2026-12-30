# Status

_Last updated: 2026-12-30_

## Current stage

**Stage 8 (UI refresh) is signed off: the site is the harbor.** The [sign-off and retrospective](plans/stage-8.md#sign-off-2026-12-30)
are in its plan. Stages 0 to 7 are done. Live: 0.8.2 (#295) until I merge the 0.9.0 release PR (#319). Flags: `fixtures` only (off).

- The look to match: [`harbor-concept.html`](concepts/harbor-concept.html),
  [ADR 0014](adr/0014-the-harbor-is-the-design.md). Tasks: [`plans/stage-8.md`](plans/stage-8.md), one per session.
- If production breaks after 0.9.0, roll back to `v0.8.2`.

## Next steps

1. Release 0.9.0 (#316): I merge PR #319, then we check the live site and its smoke test, tick #316, and close it and the milestone.
   I also upload the repo's new social image, `docs/assets/social-preview.jpg` ([how](runbooks/share-image.md)).
   After 1.0.0: night and a clear sunny day (#370). To discuss later: a longer tour, and extras.
2. Stage 9, readiness with no new features, ships 1.0.0 (SPEC §11). Its plan and issues come first. It also takes Dependabot
   triage (PR #397, minimatch, too), TypeScript 7 (#123), and the config leftovers in the [Stage 7 plan](plans/stage-7.md).
   Then Missions (Stage 10, 1.1.0) and Incidents (Stage 11, 1.2.0).

## Open questions

None. A chore of mine: global `~/.npmrc` uses `http://`.

## Where things live

Claude Code loads a folder's `CLAUDE.md` when it reads a file there. A new gotcha goes in its folder's file;
only what applies everywhere goes below.

- History, decisions, and retrospectives: each stage's plan in [`plans/`](plans/). Why: [`adr/`](adr/).
  Audits: [`audits/`](audits/). How-to: [`runbooks/`](runbooks/).
- E2e conventions, browser quirks, and flakes: `tests/e2e/CLAUDE.md`.
- Game: `src/lib/game/CLAUDE.md`. Commands: `src/lib/commands/CLAUDE.md`. Map and 3D scene:
  `src/components/cluster/CLAUDE.md`. Other components: `src/components/CLAUDE.md`. Fonts, fades, and
  transitions: `src/styles/CLAUDE.md`. Share cards: `src/lib/seo/CLAUDE.md`. Analytics and privacy copy:
  `src/lib/analytics/CLAUDE.md`.
- Budgets, Lighthouse, deploys, the domain, and dependencies: `.github/CLAUDE.md`.

## Gotchas

- **Shell:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash.
  Python can't see Git Bash's `/tmp` (use the session scratchpad) and writes CRLF unless
  `open(..., newline='\n')`.
- **Commits:** header max 72 characters. Check that the commit exists before starting long tests. Git drops commit body lines that start with `#` (a comment): write "PR #243", not "#243". Body
  lines max 100; a body line like `milestone: #204` reads as a footer to commitlint (warning), so reword it.
  A rejected commit sweeps into the next one (check `git show --stat` after).
- **Unit tests:** happy-dom's `innerText` includes hidden elements, so filter them by hand (#272). A
  `.test.ts` under `src/pages` needs a `_` prefix (else it's a route); the layout reads `getProfile`, so stub it
  (#220). Type-aware lint sees `.astro` imports as error types: cast to unknown.
- **CI:** Before calling CI green, read the "flaky" lines in every e2e job log. Every flake and job timeout gets a
  fix at its root, with evidence: never put it down to runner load, skip it, or add retries (2026-12-18).
- **Design:** ask me before changing how anything approved is drawn (material, color, shape, motion), even for speed
  or a flake, and even if it looks the same. Show before and after, with numbers (2026-12-19).
- **PRs:** in Stage 8, one PR per task whatever its size: no part PRs to stay under 500 lines (2026-12-17).
- **CodeQL** scans `docs/concepts/*.html` too, and reports XSS when an escape uses a lookup table or one argument
  takes both text and markup: escape with plain `replace` calls.
- **Knip** needs several GB of free memory: `Array buffer allocation failed` is this computer, not the code. Run it again with less running.
- **Static tests:** `site-address.test.ts` looks for the old address in every file git tracks, so `git add` first. Rerun
  `pnpm check` after ESLint's `--fix`: it can turn a regex test into `includes()`. `no-raw-html.test.ts` allowlists `set:html`
  and `new Function`. Inline scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Prettier:** it loops on a markdown list item whose inline code span breaks across two lines: keep it on one.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Delete any extra dist folder before `pnpm check` (Prettier scans it).

## Known issues

- `/` with a GPU has a Lighthouse median of 84.5 on this laptop: making the WebGL context and the first paint hold it up, both
  Chrome's own, and about 20 short tasks of ours. Accepted on 2026-12-29 (`audits/performance.md`, #265, #383). CI has no GPU and measures the flat map.
- Tight budgets, so anything more needs a decision first (CI can measure about 14 bytes more than here): 3D scene 194,980 of 195,000 (CI measures up to 14 more), plunger 5,677 of 6,000,
  room 2,429 of 2,462, sound 6,983 of 7,500, clouds and breeze 3,641 of 3,850, bay 9,728 of 9,877, helm 11,930 of 12,000, startup 113,504 of 113,600, island 43,219 of 43,300, suggestions 6,149 of 6,490, animals 11,331
  of 11,965, booth card 5,942 of 5,959; at home up to about 84,300 triangles of 85,700 and 139 calls of 140 with the whale up and a breeze, 140 with a pod failing (a phone held sideways has its own limit, 155 and 87,000: it draws 151 and 86,346); from above, 97,635 of 98,000 and 165 of 175.
- A desk-size machine with no GPU could show new terminal and panel content at opacity 0 for many seconds
  (#233). The low-fps fallback was tried on a slowed GPU at 143 Hz (#382); at 60 Hz it's only simulated.
- Not tested: the harbor's sound in Safari on a computer (I heard it on my phone and computer), Safari on macOS, the regular Firefox release, real Android phones (`audits/cross-browser.md`),
  the 2D map on a phone without WebGL2, Task 12 on a real phone, the suggestions (PR #364) on a real phone or tablet and in a
  screen reader, and the share cards in LinkedIn and Slack (check after 0.9.0).
- WebKit lost its WebGL context in two local runs on 2026-12-25 (`home`, `top-bar`, `transitions`). Never in CI or in 200
  repeats. Windows had warned of too little memory that day, so that may be it, but it isn't proven.
- Ubuntu's package mirror can be so slow that a browser install uses up a CI job (main's run for PR #327, two WebKit jobs): no fix yet.
  CI's `e2e (webkit)` job takes about 13 minutes of its 20, and the longest dashboard job 11 of its 15 (2026-12-30).
- A visit that leaves `/` before the terminal island hydrates isn't counted as a page view (#231, accepted).
- Dependabot has 7 open alerts, for Stage 9: cross-spawn (one critical, two high, dev only; Renovate's PR #138 may fix it), css-what (three medium), minimatch (one medium, PR #397).
- Pods under 24px on the 2D map at 320x568, 360x640, 844x390, and up to 1024x700 with the details open; the details list them too (WCAG 2.5.8 exception).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings, and `License` makes nine
  (ADR 0015).
