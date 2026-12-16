# Status

_Last updated: 2026-12-16_

## Current stage

**Stage 7 (Hardening): Tasks 1 to 6 done; Task 7 (docs pass and sign-off, #268) in progress.** Design:
[`plans/stage-7-design.md`](plans/stage-7-design.md); plan, what shipped, and decisions:
[`plans/stage-7.md`](plans/stage-7.md). Only the social image is left of 4b (plan Step 6). Task 5 Step 1
(#264, accessibility) shipped in 0.8.1; Step 2 (#265, performance) merged in #291:
[`audits/performance.md`](audits/performance.md). Step 3 (#266, cross-browser) merged in #296:
[`audits/cross-browser.md`](audits/cross-browser.md). The phone Back button flake (#292), a reduced-motion bug on the
site, merged in #297 with the flaky test traces. The content review (#267) merged in #298.
#294 (About inside a pod moved the camera, #293), #296, #297, and #298 wait in release PR #295 (0.8.2), which I'm holding. Live: 0.8.1. Flags: `fixtures` only (off).

## Next steps

1. Stage 7 (hardening), per `plans/stage-7.md`: the sign-off (#268), 0.8.x. Dependabot triage comes later.
2. Stage 8: UI refresh (concept first, no feature changes), then Missions (9) and Incidents (10).
3. Carried over: sitemap, uptime monitor (M10), TypeScript 7 (#123).

## Open questions

Whether pods that don't match a skill filter may stay dimmed below 3:1 (`audits/accessibility.md`, #264).

Which stage ships 1.0.0 (SPEC §11 `TODO(sohan)`): the UI refresh (Stage 8), or later.

#258's acceptance criteria say every badge is locked after a reset, but design §6.1 re-earns
`first command` on the next command; I kept §6.1 (2026-12-13), to confirm.
Global `~/.npmrc` uses `http://`.

An old key in one of my other repos: I check whether it was real and revoke it (from #267's review).

## Where things live

Claude Code loads a folder's `CLAUDE.md` when it reads a file there. A new gotcha goes in its folder's file;
only what applies everywhere goes below.

- History, decisions, and retrospectives: each stage's plan in [`plans/`](plans/) (Stage 6:
  [`stage-6.md`](plans/stage-6.md)). Why: [`adr/`](adr/). Audits: [`audits/`](audits/). How-to:
  [`runbooks/`](runbooks/).
- E2e conventions, browser quirks, and known flakes: `tests/e2e/CLAUDE.md`.
- Game: `src/lib/game/CLAUDE.md`. Commands: `src/lib/commands/CLAUDE.md`. Map and 3D scene:
  `src/components/cluster/CLAUDE.md`. Other components: `src/components/CLAUDE.md`. Fonts, fades, and
  transitions: `src/styles/CLAUDE.md`. Share cards: `src/lib/seo/CLAUDE.md`. Analytics and privacy copy:
  `src/lib/analytics/CLAUDE.md`.
- Budgets, Lighthouse, deploys, the domain, and dependencies: `.github/CLAUDE.md`.

## Gotchas

- **Shell:** pnpm may be missing from PATH: `eval "$(fnm env --shell bash)"` (same call as `git commit -F`).
  Source `~/.ssh/agent.env` before git network commands; `MSYS2_ENV_CONV_EXCL=BASE_PATH` in Git Bash.
  Python writes CRLF and
  can't see Git Bash's `/tmp`: put commit messages and temp files in the session scratchpad. Python on
  Windows writes CRLF unless `open(..., newline='\n')`.
- **Commits:** Git drops commit body lines that start with `#` (a comment): write "PR #243", not "#243". Body
  lines max 100; a body line like `milestone: #204` reads as a footer to commitlint (warning), so reword it.
  A rejected commit sweeps into the next one (check `git show --stat` after).
- **Browser pane:** The browser pane runs no animation frames while hidden: show it before judging 3D there (#189).
  The app's browser pane logs "Page already revealed" on page changes; real Chrome and Playwright don't.
- **Unit tests:** happy-dom's `innerText` includes hidden
  elements, so unit tests filter them by hand (#272). Page tests: a `.test.ts` under `src/pages` needs a `_` prefix (else it's a route); the layout reads
  `getProfile`, so stub it (#220). Type-aware lint sees `.astro` imports as error types: cast to unknown.
- **CI:** Before calling CI green, read the "flaky" lines in every e2e job log.
- **Static tests:** `site-address.test.ts`
  checks `CNAME`, the workflows, and the link checker against `site.url`, and looks for the old address in
  every file git tracks, so `git add` first. ESLint's `--fix` can turn a regex test into `includes()`, so
  rerun `pnpm check` after it.
- **Static safety:** `tests/static/no-raw-html.test.ts` allowlists `set:html` and `new Function`. Inline
  scripts need hashes in `astro.config.mjs`. The contact form's output (source `form`) never swaps the form.
- **Prettier:** it loops on a markdown list item whose inline code span breaks across two lines (each
  `--write` changes the indent back). Keep code spans on one line.
- **Builds:** `dist` is production, dashboard included; `@dashboard` e2e needs `PUBLIC_ENABLED_FLAGS=fixtures`
  (`tests/e2e/CLAUDE.md`). Delete any extra dist
  folder before `pnpm check` (Prettier scans it).

## Known issues

- `/` scores under 90 in some Lighthouse runs on a computer with a GPU: Chrome's own pipeline compile holds up
  the 3D scene's start. Accepted on 2026-12-15 (`audits/performance.md`, #265).
- Test flakes: `tests/e2e/CLAUDE.md`.
- Tight budgets (as of #265): island 35823 of 36120, 3D scene 159555 of 160046, startup 105688 of 110628.
- https://roarceus.github.io/portfolio/ answers 404 (seen 2026-12-14) though its repo's Pages says built. The
  launch update links that repo instead (#288); redirecting the old site is Task 7.
- A desk-size machine with no GPU could show new terminal and panel content at opacity 0 for many
  seconds (#233's cause, seen on CI's WebKit at 2560). The low-fps fallback counts a slow frame as at
  most 100 ms unless the two before it were slow too, so a steady 1 fps moves to the 2D map within 5 s of
  motion and slower scenes do too (#235). Unit tested with fed frame times; no real slow GPU was tried.
- The dashboard's page view waits for the terminal island (`client:idle`), so a visit that leaves `/`
  before it hydrates isn't counted (#231, accepted).
- Dependabot reports 7 alerts on main (2026-12-10), not triaged yet. Alert 2 (critical, dev only) is
  cross-spawn; Renovate's #138 fixes it.
- In one earlier check, a `?run=describe node` deep link on a preview didn't open the view (typing
  worked). Not investigated yet.
- Pods under 24px on the 2D map at 1024x700 and on phones (WCAG 2.5.8 exception). The 3D ground matches
  the concept by eye at 1280x800 and 1024x700 (not measured).
- Software-WebGL phones keep the 2D map, and CI has no GPU: 3D speed on a real phone is unmeasured.
- Mumbai's two award markers sit on its node's back edge; on the 2D maps their triangles cross the outline.
- Badges (#228): two open tabs keep the last tab's write (each reads storage once); a streamed `logs -f`
  shows the unlock line before its lines finish. Both accepted for now.
- Concept gap (#244): once `delete pod`'s final lines print, the terminal shows them without the
  `$ kubectl delete pod` line above, which the concept keeps.
- PR previews serve only the root `404.html`. Scorecard: 8 expected findings. Eight chips make two rows
  at 1280 and 1024, as the concept's ten do. Local Firefox: `tests/e2e/CLAUDE.md`.
