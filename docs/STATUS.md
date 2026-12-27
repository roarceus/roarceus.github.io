# Status

_Last updated: 2026-12-27_

## Current stage

**Stage 8 (UI refresh): turning the site into the harbor.** The concept (PR #301) and the plan (PR #317) are
approved and merged. Stages 0 to 7 are done. Live: 0.8.2 (#295), checked on production. Flags: `fixtures` only (off).

- The look to match: [`harbor-concept.html`](concepts/harbor-concept.html),
  [ADR 0014](adr/0014-the-harbor-is-the-design.md). Tasks: [`plans/stage-8.md`](plans/stage-8.md), one per session.
- **No release until Task 14:** leave the release-please PR open. If production breaks, roll back to `v0.8.2`.

## Next steps

1. Tasks 1 to 12d are merged; the last was 12c, the suggestions in the terminal (PR #364). In progress: the booth in the phone's
   view of `personal` (Task 12a, #354; show me the view before building it), with the fix for the skipped island (#368) in the same PR.
   Then Task 13 (#315) and Task 14 (#316).
   To discuss later: the plunger that breaks something (#367, pictures first), a night harbor (dusk and night only, no day), a
   longer tour, and extras.
2. Stage 8 ships 0.9.0. Stage 9, readiness with no new features, ships 1.0.0 (SPEC §11). It also takes Dependabot
   triage, TypeScript 7 (#123), and the config leftovers in the [Stage 7 plan](plans/stage-7.md).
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
- **Static tests:** `site-address.test.ts` looks for the old address in every file git tracks, so `git add` first. Rerun
  `pnpm check` after ESLint's `--fix`: it can turn a regex test into `includes()`. `no-raw-html.test.ts` allowlists `set:html`
  and `new Function`. Inline scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Prettier:** it loops on a markdown list item whose inline code span breaks across two lines: keep it on one.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Delete any extra dist folder before `pnpm check` (Prettier scans it).

## Known issues

- `/` scores under 90 in some Lighthouse runs on a computer with a GPU: Chrome's own pipeline compile holds up
  the 3D scene's start (`audits/performance.md`, #265, accepted).
- Tight budgets, so anything more needs a decision first (CI can measure about 14 bytes more than here): 3D scene 192,981 of 193,000,
  room 2,448 of 2,462, sound 6,713 of 7,500, helm 11,838 of 12,000, startup 112,603 of 112,800, island 42,286 of 42,472, suggestions 6,149 of 6,490, animals 11,372
  of 11,965, booth card 5,943 of 5,959; at home up to 84,300 triangles of 85,000 and 130 calls of 140 with the whale up; from above, 97,635 of 98,000 and 165 of 175.
- A page from before a release does without the helm until a refresh. Accepted on 2026-12-23: a self-updating page isn't worth it.
- A desk-size machine with no GPU could show new terminal and panel content at opacity 0 for many seconds
  (#233). The low-fps fallback (2D map within 5 s of 1 fps motion, #235) is unit tested only, on no slow GPU.
- Not tested: the harbor's sound in Safari on a computer (I heard it on my phone and computer), Safari on macOS, the regular Firefox release, real Android phones (`audits/cross-browser.md`),
  the 2D map on a phone without WebGL2, Task 12 on a real phone, the suggestions (PR #364) on a real phone or tablet and in a
  screen reader, and the share cards in LinkedIn and Slack (check after 0.9.0).
- WebKit lost its WebGL context in two local runs on 2026-12-25: once in `home.spec.ts`, and once in two tests at the same
  time (`top-bar`, `transitions`), after 10 minutes. Never in CI or in 200 repeats. No crash or driver reset in Windows' log,
  but it had warned of too little memory that day (a game had 12 GB), so that may be it, but it isn't proven.
- Ubuntu's package mirror can be so slow that a browser install uses up a CI job (main's run for PR #327, two WebKit jobs): no fix yet.
  CI's `e2e (webkit)` job takes 15 to 17 minutes of its 20 (2026-12-26). Phones and tablets are two jobs since PR #363.
- A visit that leaves `/` before the terminal island hydrates isn't counted as a page view (#231, accepted).
- Dependabot has 6 open alerts, for Stage 9: cross-spawn (one critical, two high, dev only; Renovate's PR #138 may fix it), css-what (three medium).
- On phones the ship's `you` label lies over its white bow, so parts of it have almost no contrast (seen 2026-12-22, older).
- Pods under 24px on the 2D map at 320x568, 360x640, 844x390, and up to 1024x700 with the details open; the island's details list them too (WCAG 2.5.8 exception).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- Badges (#228): two open tabs keep the last tab's write (each reads storage once); a streamed `logs -f`
  shows the unlock line before its lines finish. Both accepted for now.
- Concept gap (#244): `delete pod`'s final lines print without the `$ kubectl delete pod` line above them.
- `Take the helm` once showed square corners. Fixed in PR #363, though I only saw it when forcing it: reopen it if it comes back.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. Once, a `?run=describe node` link
  on a preview didn't open the view (typing worked); not investigated.
