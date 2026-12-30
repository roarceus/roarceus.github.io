# Stage 7: Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** Release 0.8.0 (changed from 1.0.0 on 2026-12-14; SPEC §11): the game's rough edges fixed (#256 to #261), a low-fps fallback that catches
1 fps and slower (#235), a privacy page and every launch item, and full accessibility, performance,
cross-browser, content, and docs passes.

**Architecture:** No new architecture. Game fixes extend the overlay and sequencer (ADR 0011):
commands in `lib/commands/game/`, pure step lists in `lib/game/steps.ts`, state in `lib/state/`. New
read-only resources go in `lib/commands/get.ts` and `describe.ts` beside the existing ones. The privacy
page is a content-backed Astro page in the plain shell.

**Execution:** native (chosen 2026-12-13): implemented in-session task by task, then one fresh
reviewer checks each PR's branch before it is marked ready. Plan approved 2026-12-13.

**Tech Stack:** Astro 7, React 19 islands, nanostores, TypeScript 6, Tailwind 4 tokens, three `0.187.0`,
Vitest 5, Playwright 1.65 + axe.

**Spec:** [`stage-7-design.md`](stage-7-design.md) (approved 2026-12-13); issue bodies #235, #256 to
#261 are the design for Tasks 1 to 3; SPEC §10b "Launch", §11 Stage 7.
[Milestone: Stage 7](https://github.com/roarceus/roarceus.github.io/milestone/8): one issue per task
(below); this plan is #262.

## Global Constraints

- No new runtime or dev dependencies.
- Budgets: never raised to pass an audit. A feature PR that crosses one re-baselines it to measured plus
  10% (scene: measured plus 1 KB), with the reason in `budgets.json`'s `$comment`.
- Output looks like real kubectl output (design §9 pins `get secret`, `get namespaces`,
  `describe namespace`, `get deployments`, the `delete badges` errors).
- Reduced motion: every wait 0, no packets, shrink, or grow; same lines, same final state.
- `/` stays free of module scripts (a module script broke phone WebKit's reveal, #231).
- `localStorage` only through `lib/state/progress.ts`, every access in try/catch.
- Copy: no em or en dashes, middle dots, or curly quotes; first person in docs; privacy copy exactly as
  design §5 Task 4, unless a service's privacy page proves a sentence wrong (then flagged in the PR).
- Every internal URL through `url()`; tokens only; dark only; WCAG AA; 320 to 2560 with no horizontal
  scroll.
- E2e conventions in `tests/e2e/CLAUDE.md`; game e2e tests are `@dashboard`; axe only after fades end.
- No feature flags: every PR merges complete. 0.8.0 releases right after Task 4b, later fixes as 0.8.x.

## Review Focus

1. **A command typed inside a pod during a game sequence** (`delete pod` mid-heal, then a typo): the
   visitor stays in the pod and the sequence finishes. Test: Task 1 Step 3.
2. **Scaling down while the new replicas are still ContainerCreating** (scale 1 to 3, then at once 3 to
   1): the newest replicas end removed, none stuck Terminating, the count matches `get deploy`. Test:
   Task 1 Step 1.
3. **Self-heal while a crashed pod is mid-`rollout restart`** (or `chaos start` twice, then heal): every
   failing pod heals once, no pod is deleted twice, the pill ends `All pods healthy`. Test: Task 2 Step 1.
4. **`delete badges --all` while storage throws** (private mode, quota): the in-memory progress clears,
   the about view says 0%, no console error. Test: Task 1 Step 2.
5. **A tab hidden and shown again during slow frames:** the hidden gap never counts, and a steady 1 fps
   after showing still falls back within about 5 s. Test: Task 3 Step 1.

---

### Task 1: Game and command fixes, batched (#257, #258, #259, #260, #261)

One PR closes all five; split past about 500 changed lines (lockfiles aside) into #257 to #259, then
#260 and #261. PR title: `fix(game): fix scale-down, badges, and pod errors, add ns and deploy`.

**Split (2026-12-13):** #257 to #259 passed 500 lines, so they ship as the first PR
(`fix(game): fix scale-down, badges, and pod errors`), and #260, #261, and ADR 0012 as the second.
Phones have no command input, so the typed e2e cases run at 1280 only; 320 covers the badges link.

**Files:**

- Modify `src/lib/game/steps.ts` (`scaleSteps`), `src/lib/state/progress.ts`,
  `src/lib/commands/game/badges.ts`, `src/lib/state/run.ts`, `src/lib/commands/interior.ts`,
  `src/lib/commands/get.ts`, `src/lib/commands/describe.ts`, `src/lib/commands/kube-system.ts` (or a new
  `namespaces.ts` beside it), the about view's explored line, `src/components/cluster/ClusterStage.astro`
  and `crumbs.ts` (corner text), `src/lib/analytics/events.ts` (`namespaces` resource words), the
  completion list, README commands list.
- Create `docs/adr/0012-self-heal-and-namespace-corner.md`.
- Tests beside each file; `tests/e2e/game.spec.ts`, the interior e2e, the corner's e2e.

**Interfaces:**

- Produces `resetProgress(): string[]` (`progress.ts`): clears badges and the explored list in memory,
  then in storage (try/catch); returns the cleared badge names in catalog order.
- Produces `nextPod(current: string | undefined, result: CommandResult): string | undefined`
  (`run.ts`): `undefined` only when the result leaves the pod (`exit`, Esc, breadcrumb mark it, as
  `leave: true` on `CommandResult`); a result's `pod` when it enters one; otherwise `current`.
- Produces `get` resources `namespaces` (aliases `ns`, `namespace`) and `deployments` (`deploy`,
  `deployment`); `describe namespace <name>`, `describe deploy/<slug>`.

- [x] **Step 1 (#257): failing tests in `steps.test.ts`:** scaling 3 to 1 gives, for `-r3` then
      `-r2`: a Terminating phase, a shrink, a wait, a removal, and a `pod "<slug>-rN" deleted` print;
      the final replica count is 1; under reduced motion all waits are 0 and the lines and final state
      match. Scaling 1 to 3, then at once 3 to 1 (Review Focus 2) ends with count 1 and no clone
      Terminating. Run (fail), implement, run (pass).
- [x] **Step 2 (#258): failing tests:** `resetProgress` returns held names in catalog order and empties
      `$progress`; with `localStorage.setItem` throwing it still clears memory and logs nothing (Review
      Focus 4). `delete badges --all` prints one `badge "<name>" deleted` per badge, or
      `No resources found` when none; `delete badges` prints
      `error: resource(s) were provided, but no name was specified`; `delete badge <name>` prints the
      same error with the `--all` hint. The about view shows the `get badges` link at 0% and 100%.
      Run, implement, run.
- [x] **Step 3 (#259): failing tests for `nextPod`:** inside a pod, a parse error, an unknown verb,
      `get hello`, `describe anything hello`, the pipe error, an egg, and a game command keep the pod;
      `exit` leaves; a game command typed mid-sequence keeps it (Review Focus 1). `get secret <name>`
      and `get secret/<name>` print `NAME TYPE DATA AGE`; `-o yaml` prints design §9's fields in
      kubectl's order; the pipe error names `kubectl get secret <pod>-story -o jsonpath='{.data.story}' | base64 -d`;
      the panel eyebrow names the command that opened it. Check the ConfigMap and Service views; fix
      them the same way if they mismatch. Run, implement, run.
- [x] **Step 4 (#260): failing tests:** `get ns` lists `default`, `kube-node-lease`, `kube-public`,
      `kube-system`, `projects` with `NAME STATUS AGE`, all `Active`; only `projects` and `kube-system`
      rows link (`get pods -n <name>`); the other three print `No resources found in <name> namespace.`;
      `describe namespace <name>` per design §9; aliases and Tab completion; `events.ts` counts
      `get namespaces`. The corner says `namespace: projects` on pod views and no namespace on node views.
      Run, implement, run.
- [x] **Step 5 (#261): failing tests:** `get deploy` lists each project with
      `NAME READY UP-TO-DATE AVAILABLE AGE` from the live snapshot: `1/1` healthy, `3/3` after scale to
      3, `0/1` while failing or restarting, and mid-scale counts per design §9; `describe deploy/<slug>`
      shows replicas, the selector, and the image. Rows and completion run `describe`. Run, implement, run.
- [x] **Step 6: E2e** (desktop and 320, motion on and off): scale 3 to 1 shows `-r3` then `-r2`
      Terminating in 3D and on the 2D map; the badges link at 100% and the reset (reload keeps it); a typo
      inside a pod keeps the breadcrumb and panel; the corner text at 1280 and 320; `get deploy` after
      `scale`. (#270 covered the first three; this PR the corner, `get ns`, and `get deploy`.)
- [x] **Step 7: ADR 0012** (what the concept shows, what we show, why, for #256 and #260), README
      commands list, `pnpm check`, commit per issue (`fix(game): ...`, `feat(commands): ...`), draft PR.

### Task 2: Self-heal heals what Break something broke (#256)

PR title: `feat(game): make self-heal heal what break something broke`.

**Done (2026-12-14):** the chip shows `delete po`, kubectl's short name: with `pods` the ten chips
wrapped to two rows at 1920 (my call). Crash order lives in `lib/game/crashes.ts`.

**Files:** modify `src/lib/commands/game/delete.ts` (several names, the field selector),
`src/lib/game/steps.ts`, the Self-heal chip's command, completion, README game section; tests beside
them and `tests/e2e/game.spec.ts`, `a11y.spec.ts`.

**Interfaces:** Consumes Task 1's ADR 0012 (already records this departure). Produces
`healSteps(snapshot: ClusterSnapshot, slugs: readonly string[]): Step[]`: today's `deleteSteps` per
pod, in crash order, then one summary line per pod and
`the controller recreated them: self-healing`.

- [x] **Step 1: Failing tests:** the field selector matches only pods the game marks failing
      (`CrashLoopBackOff`, `Error`), replicas included; none failing prints
      `No resources found in projects namespace.` then `self-heal: all <N> pods healthy, nothing to heal`
      (N from the live snapshot) and a hint linking `kubectl chaos start`, with no state change; two
      crashed pods heal in crash order; a pod mid-`rollout restart` or crashed twice is deleted once
      (Review Focus 3); `delete pod a b c` prints `pod "<name>" deleted` for each. Run, implement, run.
- [x] **Step 2: E2e** chaos then Self-heal on desktop and 320, motion on and off; the pill ends
      `All pods healthy`; axe mid-heal and after at 320, 768, 1280.
- [x] **Step 3:** README game section, `pnpm check`, commit, draft PR (#273, merged as b23325f6).

### Task 2b: Bugs I found after Task 2 (#274, #275, #276, #277)

One batched PR: `fix(commands): warn on a full node and fix tab completion`. Designs and acceptance
criteria are in the issues (approved in chat on 2026-12-14).

- [x] **Step 1 (#277, #276):** failing tests: Tab never offers a flag already on the line (`--all`,
      `--replicas`, `--field-selector`); after a deployment, `scale` offers `--replicas=1` to `--replicas=4`.
      Run, implement, run.
- [x] **Step 2 (#275):** failing tests: `get` completes `configmaps`, `secrets`, `services` and their
      names (`cm` and `svc` too); outside a pod they answer NotFound with an exec hint. Run, implement, run.
- [x] **Step 3 (#274):** failing tests: `scaleSteps` prints one FailedScheduling line per replica that
      doesn't fit, under the command's output; none within the room; a cordoned node counts as
      unschedulable. Run, implement, run. E2e at 1280 with reduced motion (the config's default; the
      waits are 0 and `join` still lands each line under the command).
- [x] **Step 3b (#279):** Tab inside a pod completes as if outside one: the input built its context
      without `$insidePod`. Component test (fails first) and an e2e in the #106 test.
- [x] **Step 3c (#281):** `get secrets` is no longer an egg: outside a pod it answers like configmaps and
      services, and Tab completes it (stage-6 design §7). Eggs can no longer be reached by `?run=` link.
- [x] **Step 4:** README, `pnpm check`, commit per issue, draft PR.

### Task 2c: Pending pods when a node is full (#280)

Approved in chat on 2026-12-14; the design and acceptance criteria are in #280. Starts on a new branch
from `main` once #278 (Task 2b) merges, since it builds on the FailedScheduling line.

**Placement (2026-12-14, changed from the issue):** the grid stands on the open ground behind the control
plane, or beside it on upright screens. At the concept's spot eight cubes hid mastercontrol's pods and ran
off a phone's right edge. The 2D map shows the same grid.

- [x] **Step 1:** Overlay state: the count asked for, and a per-node queue of waiting replicas. TDD.
- [x] **Step 2:** Steps: queue on a full node, place the oldest when room frees (with the Scheduled
      line), drop waiting pods first on scale down. TDD in `steps.test.ts`.
- [x] **Step 3:** Commands: `get pods`, `get deploy`, `describe pod`, `exec`; Break something and
      Self-heal skip waiting pods. TDD.
- [x] **Step 4:** Scene: the 4-per-row grid (placement above), a cap of 8, the `+N pending` label.
      `layout.test.ts`; check 320 to 2560.
- [x] **Step 5:** E2e at 1280 and axe, README, budgets (game chunk re-baselined to 4022) (#283, merged as d801ea9e).

### Task 3: Low-fps fallback catches 1 fps and slower (#235)

PR title: `perf(cluster): fall back from 3d at 1 fps or slower`. The issue's acceptance criteria and
test approach stand; option 1 only (design §2).

**Files:** modify `src/components/cluster/scene3d/fps.ts`, `loop.ts`, and `Scene3D.tsx`; test
`fps.test.ts` and `loop.test.ts`; a dated line in `docs/plans/stage-4-design.md` §10.

**Interfaces:** `watchFps(onLow, { below, forMs })` keeps its signature; `countsFrame` gains the
document's hidden state as an input instead of relying on `MAX_GAP`. As approved 2026-12-14, the loop
passes "hidden since the last frame" to its draw: by the first frame after the tab shows,
`document.hidden` is already false.

- [x] **Step 1: Failing tests** feeding frame times: steady 1 fps falls back within about 5 s of
      motion; gaps of 1 to 3 s fall back; one 1 to 2 s stall among 60 fps frames does not; 30 fps holds;
      a hidden gap never counts, and 1 fps after showing again still falls back (Review Focus 5);
      reduced motion and idle frames never count. Run, implement, run.
- [x] **Step 2:** `scene3d.spec.ts` passes unchanged; scene budget holds or is re-baselined with a
      reason; `pnpm check`, commit, draft PR (#284, merged as 526d84b7).

### Task 4: Privacy page and launch code (#263, #134)

PR title: `feat(plain): add a privacy page`. Design §5 Task 4 and §9.

**Files:** create `src/pages/privacy/index.astro`, a privacy entry in `src/content/` with its schema
in the content config, Google's verification file in `public/` (if I have it); modify
`src/components/layout/SiteFooter.astro`, `src/components/plain/ContactForm.astro`,
`src/components/cluster/ContactManifest.tsx`, the dead link's content file (#134), README. Tests: the
schema test, `ContactManifest.test.tsx`, a new `tests/e2e/privacy.spec.ts`, `a11y.spec.ts`.

- [x] **Step 1:** Check the copy's GoatCounter and Web3Forms sentences against both privacy pages;
      note any difference for the PR. Found 2026-12-14: our beacon sends only the path, so GoatCounter never
      gets the screen size or the linking site; it keeps the address in memory for up to 8 hours and may
      store a state or region. Web3Forms stores messages for up to three years and may pass the sender's
      IP and email address to its spam filters. I approved new wording that day, plus a Hosting part (GitHub logs IP addresses).
- [x] **Step 2: Failing tests:** the schema accepts the entry and rejects one without sections; the
      contact forms show the privacy line with a link to `url('privacy/')`. Run, implement, run.
- [x] **Step 3: E2e:** the footer link from `/plain/`, a project page, an update, and `/contact/thanks/`
      opens `/privacy/`; no horizontal scroll at 320, 768, 1280, 2560; axe in `a11y.spec.ts`; the page is
      in the built sitemap.
- [x] **Step 4 (#134):** No link is dead (read 2026-12-14): Web3Forms' endpoint only takes POST (405) and
      LeetCode refuses automated requests (403). I approved excluding both in `lychee.toml`. As first planned: read the failing lychee output; use an archived copy, else keep the text and
      drop the link; say which in the PR; run `scheduled.yml` by hand after merge.
- [x] **Step 5:** README, `pnpm check`, commit, draft PR (body lists any copy differences).

### Task 4b: Switch to sohanpatil.dev (#282)

Scope, my manual steps (DNS, domain verification, HTTPS), and acceptance criteria are in the issue. Before
Task 5, so the audits, Search Console, and uptime checks run on the final address (decided 2026-12-14).

Plan approved 2026-12-14, after #286 (the layout shift on `/privacy/`). PR title: `feat(config): move the
site to sohanpatil.dev`, no `!`, since old links redirect. Branch `feat/stage-7-custom-domain`.

- [x] **Step 1: Failing tests** for the new address: `seo.spec`, `meta`, `url`, `info`, `panel`, and
      `snapshot` tests where they name the site, plus a static test that `public/CNAME` matches `site.url` and no
      live file names the old address. `github.com/roarceus/roarceus.github.io` links and package names stay.
- [x] **Step 2: Config:** `site.ts` (`astro.config.mjs` reads `site.url` from it), `public/CNAME`,
      `release.yml`, `scheduled.yml`, `preview.yml` (set `pages-base-url`, or the preview smoke test fails once
      the old address redirects), the release-please footer, `lychee.toml`, the project's demo link, and the 28
      share cards, which print the host (`pnpm og`). The launch update links the `roarceus/portfolio` repo,
      since `/portfolio/` answers 404; redirecting it stays in Task 7.
- [x] **Step 3: Docs:** ADR 0013 (with the repo name decision), README, CONTRIBUTING, SECURITY, CLAUDE.md,
      SPEC, runbooks. Old plans stay as written.
- [x] **Step 4: Domain, with me, before the merge:** verify the domain on GitHub; Namecheap A, AAAA, and `www`
      records (keep the MX ones); the Pages custom domain once DNS works; Enforce HTTPS once the certificate
      exists; then rerun the preview smoke test. Both addresses are down until the certificate exists, so
      pick a quiet time. Check whether Web3Forms or GoatCounter lists allowed domains.
- [x] **Step 5: Release 0.8.0** right after the merge (later Stage 7 fixes ship as 0.8.x), then check HTTPS,
      redirects with deep links, smoke, a GoatCounter page view, and a real contact
      form message. Then open `?count=off` again in my browsers.
- [x] **Step 6: GitHub page** (description, topics, and website set 2026-12-15, the social image 2026-12-16), after I confirm the texts: description "My portfolio as a Kubernetes cluster
      you can explore with kubectl commands or a click."; topics portfolio, kubernetes, kubectl, astro, react,
      typescript, threejs, tailwindcss, github-pages; website https://sohanpatil.dev once it works; and a
      1280x640 social image of the 3D cluster that I upload.

### Task 5: Audits (#264 accessibility, #265 performance, #266 cross-browser)

One report in `docs/audits/` per audit (what was checked, widths, browsers, findings, fixes,
untested), and one PR per audit with its batched fixes. Bar (design §9): every WCAG AA failure, every
budget or Lighthouse category under threshold, and every browser-only break of a flow or layout is
fixed; cosmetic items are listed.

- [x] **Step 1 (#264):** axe matrix covers `/privacy/` and the new views; keyboard-only pass of every
      flow; NVDA with Chrome and Firefox; 200% zoom at 1280, reflow at 320; motion on and off; contrast
      of every token pair. Report, fixes with tests, PR `fix(a11y): ...`. NVDA in Chrome
      passed; NVDA in Firefox and VoiceOver: not run, by choice (2026-12-15).
- [x] **Step 2 (#265):** Lighthouse mobile on production for `/`, `/plain/`, one project, one update,
      `/privacy/`; bundle report against STATUS Budget. Report, fixes, PR `perf(perf): ...` (or report
      only, as `docs(docs): ...`, if nothing fails). Report in `docs/audits/performance.md`: no site code
      changed; `/` falls under 90 in some runs on a computer with a GPU, which I accepted as a known limit (2026-12-15). #291 (a400e1de, closed #265).
- [x] **Found after Step 2 (#293):** About inside a pod moved the camera, and leaving with nothing selected
      could leave it stuck above the pod. #294 (7e04a6c2, closed #293), in release PR #295 (0.8.2, on hold).
- [x] **Flaky test traces (#292):** CI keeps and uploads the trace of a failed first try, flaky tests included.
      The phone Back button flake was a site bug: under reduced motion every element had a 0.01ms
      transition, so when the 3D hold ended, the map's links stayed hidden for some frames after the map
      showed, and took no focus. The earlier note that the link lost its focus was wrong: it never got it.
      #297 (6f79edff, closed #292), in release PR #295 (0.8.2, on hold).
- [x] **Step 3 (#266):** Chrome, Edge, Firefox, Playwright WebKit at 320, 768, 1280, 2560 with the
      flow checklist; I run the same checklist on my iPhone. Report, fixes with e2e, PR `fix(ui): ...`.
      #296: four breaks fixed, report in `docs/audits/cross-browser.md`; my iPhone run
      (2026-12-15) found one more, the Leave button sideways, fixed too. Merged as 47407c5b (closed #266),
      in release PR #295 (0.8.2, on hold).

### Task 6: Content review together (#267)

- [x] **Step 1:** Walk me through the three open items in `docs/content-review.md` in one
      message (`src/` has no `TODO(sohan)` left, checked 2026-12-16); apply my answers; leave and list what I can't answer.
- [x] **Step 2:** `pnpm og` if a project or the profile changed; `pnpm check`; PR `fix(content): ...`.
      #298 (22857871, closed #267), in release PR #295 (0.8.2, on hold).

### Task 7: Docs pass, launch checks, sign-off, 0.8.x (#268)

- [x] **Step 1a (my request, 2026-12-16):** Shorten the README from 447 lines to about 120, Mermaid included:
      just enough for a visitor, titled `sohan-cluster`. What only the README held moves to a runbook or
      `docs/architecture.md`, and the rules in `CLAUDE.md` and SPEC keep it short.
- [x] **Step 1b:** The rest of the docs pass: CONTRIBUTING, SECURITY, the runbooks, SPEC accuracy,
      `content-guide.md`.
- [x] **Step 2:** Launch checks with me: favicon and OG images on production; Search Console verified
      (a Domain property with a TXT record, not the HTML file the design planned) and sitemap submitted; UptimeRobot emailing me. Mine are done (2026-12-16): Google read the sitemap, and the monitor checks every 5 minutes. The favicon and share cards were checked on production after 0.8.2.
- [x] **Step 3:** STATUS sign-off and retrospective (below); PR `docs(docs): sign off stage 7`.
- [x] **Step 4:** Merge the open 0.8.x release PR (0.8.0, #271, went out after Task 4b;
      `docs/runbooks/releasing.md`) on my approval; Release, deploy, and production smoke pass.
      #299 (649c85b8), then 0.8.2 (#295, 417052b2), merged 2026-12-16; #268 and the milestone are closed.

## PR order

Task 1 (one PR, or two past 500 lines), Task 2, Task 2b, Task 2c, Task 3, Task 4, Task 4b, Task 5 (three PRs), Task 6, Task 7.
Task 6 can run any time I'm available; it only touches content.

## Shipped so far

Moved from `docs/STATUS.md` in #265, as of 2026-12-15.

**Stage 7 (Hardening): Tasks 1 to 4b done and live in 0.8.1; Task 5 (audits) in progress.** Design and plan approved
2026-12-13 and merged in #269 (0edb6b89, closed #262): [`stage-7-design.md`](stage-7-design.md),
[`stage-7.md`](stage-7.md), run natively. Task 1 shipped in two PRs: #270 (9f4bf8af, closed
#257 to #259): scale-down one replica at a time, `delete badges --all` and the badges link at every
percent, pod errors that keep you in the pod, and kubectl formats for `get secret`, `cm`, and `svc`;
#272 (1e7d11f1, closed #260 and #261): `get ns`, `describe namespace`, `get deploy`, `describe deploy`,
the corner's `namespace: projects`, and ADR 0012. Task 2: #273 (b23325f6, closed #256): Self-heal runs
`delete po --field-selector=status.phase=Failed` and heals crashed pods in crash order; `delete pod a b c`.
Task 2b: #278 (d21a98ee, closed #274 to #277, #279, and #281): a FailedScheduling line per replica on a
full node, Tab for configmaps, secrets, services, and `--replicas`, and `get secrets` no longer an egg.
Task 2c: #283 (d801ea9e, closed #280): replicas a full node can't hold queue as Pending pods, oldest
first, and move in when room frees. Task 3: #284 (526d84b7, closed #235): the 3D scene falls back to the
2D map at 1 fps or slower. Task 4: #285 (d52e4d2b, closed #263): `/privacy/`, linked from
every footer and both contact forms; the weekly check passed by hand (run 49473758220) and closed #134.
Then #287 (80ebc15a, closed #286; #285 had turned main's CI red):
`/privacy/` shifted by 0.178 (budget 0.1) when the web fonts loaded, so `src/styles/fonts.css` sizes local
fallback fonts to match ours. Task 4b: #288 (a57a3fb8, closed #282): the site moved to
https://sohanpatil.dev/ (ADR 0013), and `www` and the old address redirect with their paths kept. Release
0.8.0 (#271, 62874867) followed on 2026-12-15; its smoke test, all 31 sitemap pages, a GoatCounter view, and a
real contact message were checked on production. Only the social image is left of 4b (plan Step 6).
Task 5 Step 1: #289 (a9ecd55b, closed #264), the accessibility audit: eight WCAG failures fixed and a Pause
motion button, with the report in [`audits/accessibility.md`](../audits/accessibility.md). NVDA passed in
Chrome; NVDA in Firefox and VoiceOver weren't run, by choice. Release 0.8.1 (#290, a6099f36) followed on
2026-12-15: smoke passed, and the button was checked on production at 320, 768, and 1280. Step 2: #291
(a400e1de, closed #265), the performance audit: report only. #294 (7e04a6c2, closed #293): About keeps the pod
room, and leaving a pod always ends at what the command shows or the whole cluster. Next: #266, the content review (#267), and the sign-off (#268); fixes ship
as 0.8.x.

## Decisions (2026-12-14)

Moved from `docs/STATUS.md` in #265.

Stage 7 releases 0.8.0 (release PR #271 as it is), not 1.0.0; the launch items stay in Stage 7. A new
Stage 8 refreshes the main UI (a concept first, no feature changes), so Missions is Stage 9 (milestone 10) and Incidents Stage 10 (milestone 11). SPEC §11, the README, and the Stage 7 plan and design follow.
Self-heal's chip shows `po` (one chip row at 1920). Full-node scale: kubectl's accepted scale plus a
FailedScheduling line per replica that doesn't fit (#274, option A). Then those replicas stay as
Pending pods (#280): they queue per node, oldest first, and are placed when room frees; the scene
shows at most 8 behind the scheduler (4 per row) plus a `+N pending` label. Only northeastern can
overflow today (5 projects x 4 = 20 asked, 12 fit, so 8 wait). The design is in the issue.
Two changes when I approved the plan: waiting pods stand on the open ground behind the control plane
(beside it on upright screens), not at the concept's spot, where eight cubes hid mastercontrol's pods and
ran off a phone's edge. The switch to `sohanpatil.dev` (bought 2026-12-14, DNS untouched) is Task 4b,
before the audits, so they check the final address. The repo keeps its name, `roarceus.github.io`:
GitHub serves https://roarceus.github.io/ only from a repo with that name, so renaming it would break the
old address's redirect.

## Decisions (2026-12-16)

- Stage 8, the UI refresh, ships 1.0.0. Missions (1.1.0) and Incidents (1.2.0) follow in order.
- Pods that don't match a skill filter stay dimmed below 3:1, since the dimming is the filter's message (#264).
- After `delete badges --all`, the next command earns `first command` again, as design §6.1 of Stage 6 says (#258).
- No visual regression tests for now: the UI refresh would replace every baseline, so we decide after Stage 8.
- No redirect from the old `/portfolio/` address: I took that site down, so its launch item is dropped.
- The README's title is `sohan-cluster`. The repo keeps its name, or the old address stops redirecting (ADR 0013).

## Sign-off (2026-12-16)

**What shipped:** the game's fixes, namespaces and deployments, Self-heal, and Pending pods (Tasks 1 to 2c); a
fallback for very slow machines (3); the privacy page (4); https://sohanpatil.dev/ (4b); the
[accessibility](../audits/accessibility.md), [performance](../audits/performance.md), and
[cross-browser](../audits/cross-browser.md) audits (5); the content review (6); and a short README with its details
moved to the docs (7). Releases 0.8.0 and 0.8.1 are out, and 0.8.2 (#295) is the stage's last. Screenshot:
[the dashboard](../assets/screenshot-dashboard.png). Still open: that release and its production checks.

**Retrospective:**

- **Went well:** the audits found real problems, not only paperwork: eight WCAG failures, four cross-browser
  breaks, and one more on my iPhone. Moving the domain before the audits meant they checked the final
  address. Chasing the phone Back button flake (#292) instead of retrying it found a bug visitors had.
- **Didn't go well:** the scope grew from 7 tasks to 10, as bugs I found turned into Tasks 2b, 2c, and 4b. One
  merge turned main's CI red (#285, a layout shift that a lucky Lighthouse run hid, fixed in #287). The docs
  drifted: the README reached 447 lines, and SPEC still named libraries, folders, and namespaces we never shipped.
- **Next stage:** correct SPEC in the PR that departs from it. Keep the README to what a visitor needs. Raise the
  WebKit job's time limit or split it before the UI refresh adds tests.

**Left for later** (Stage 9, #399): config still names two folders that are gone, `src/types/` and `src/components/game/`.
`.github/labeler.yml`'s `area: game` never matches (the game is in `src/lib/game/` and `src/lib/commands/game/`),
`tsconfig.json` keeps the `@/types` alias, and comments or patterns in `.dependency-cruiser.cjs`,
`src/styles/tokens.css`, and `tests/static/scene-scope.test.ts` mention them.
