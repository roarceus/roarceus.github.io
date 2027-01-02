# Stage 9: 1.0.0 readiness

**Goal:** Release 1.0.0. No new features: I use the site, fix or accept what is left, and catch up on maintenance.

**Spec:** SPEC §11, Stage 9. [Milestone](https://github.com/roarceus/roarceus.github.io/milestone/13). Approved 2026-12-30.
The issues have the scope, the acceptance criteria, and the test approach.

## Rules for this stage

- Budgets aren't raised to make an update fit. The 3D scene has about 1,300 bytes left since Task 1: anything more is my decision.
- No approved look changes without pictures and my yes.
- Related issues share a PR: four PRs in all (regrouped on 2026-12-30), and one more each for #418 and for the three flakes after it. Each keeps separate commits, so it's easy to review.
- No waiting period: 1.0.0 ships when Tasks 1 to 4 are done. What I find while using the site goes into the next open PR.
- Rollback target: `v0.9.0` since 0.10.0 is out (2027-01-01), then `v0.10.0` once 1.0.0 is live.

## Tasks

| Task | Issues                             | What                                                                           | After   |
| ---- | ---------------------------------- | ------------------------------------------------------------------------------ | ------- |
| 1    | #399, #400, part of #402           | Security alerts, routine updates, config leftovers, a flake, TypeScript 7      |         |
| 2    | #401, #404, #405, #409, #410, #411 | Experience and education, three bugs, fix or accept what is left, visual tests | 1       |
| 3    | #402, #413, #414, #416             | Two CI fixes that `main` needs to go green; three.js 0.188 tried and left out  | 1       |
| 4    | #406                               | Final read, sign-off, and 1.0.0                                                | 1, 2, 3 |

I use the site and try real devices meanwhile (#403). It has no PR and doesn't hold up 1.0.0.

### Task 1: Security and updates (#399, #400, part of #402)

- [x] **The flake first** (#400): on desk sizes the terminal asked for a WebGL context while it hydrated, and the page stands still
      until the browser answers. With a second page keeping software graphics busy, that took 3.6 to 7.3 s here, and the command
      line came after it. Now it's painted first (0.4 to 2.1 s, from 8.2 to 8.7 s). What kept CI's graphics busy isn't known.
- [x] **A second flake** (#400), found in this PR's first run: the landmarks, the bottle, and a clone took the clicks of the
      lighthouse island from the moment they joined the scene until the next frame. They are placed at once now, as the booth is.
- [x] cross-spawn 7.1.2, and the lock file refreshed as PR #138 does, with a license exception for sharp's 14 binary packages by name.
      Sentry's exception is gone: Lighthouse CI 0.18 no longer brings it in.
- [x] css-what 8.1.0 and minimatch 11.0.25, both by overrides in `pnpm-workspace.yaml`. The built site was the same, byte for byte.
- [x] Actions (PR #119), Node (PR #375), and the non-major updates (PR #122) without three.js and its types. `@lucide/astro` is at
      1.96.0, since 1.97.0 was less than a day old. The 3D scene chunk lost about 1,300 bytes, which gives Task 3 some room.
- [x] TypeScript 7 (PR #123): tried and left out until after 1.0.0. ESLint still can't load its config (`ts-api-utils` 2.5.1), and
      `astro check` refuses to run with it. `typescript-eslint` 8.79 supports only versions under 6.1.
- [x] Config leftovers, listed in the [Stage 7 plan](stage-7.md).
- [x] The whole suite, budgets, and the preview. Merged on 2026-12-30 as PR #407, and all seven Dependabot alerts are closed.

Renovate owns its branches: I make the changes on ours, and it closes its PRs once `main` has the versions.

### Task 2: Site changes and visual tests (#401, #404, #405, #409, #410, #411)

**The page stands still after the arrival (#411),** first

- [x] What holds it up: without a GPU a shader program is made when it's first drawn with, about 0.1 s each here and twice that on
      CI, and the page waits at the end of that frame. The bay brought 11 or 12 new ones in one frame. With a GPU no call took
      over 150 ms.
- [x] The page fixed for visitors without a GPU: one frame at a time, and at most four new programs in each. The longest wait went
      from about 1.1 s to 0.5 s with two pages, and the last parts come about 2 s later. The test passed 12 of 12 there. The first
      version let in two and drew a frame too many per part, so they came 4 s later.

**The scene's own Step inside button (#409)**

- [x] A phone can enter a container by touch alone, through the details (390x844, 844x390, 320x568).
- [x] The button is gone at every size, with what only it used.

**The buttons fade with the picture (#410)**

- [x] The header and the buttons go with the picture once the connection is lost, and none changes its words.

**Experience and education (#401)**

- [x] The look, picked from pictures on 2026-12-30: a heading and a thin line per group, no icons. The full dates stand on the
      right of the company line, so the title has the full width.
- [x] An `order` in `src/content/experience/*.yaml`, checked by the schema and unique: MasterControl, Capgemini, teaching
      assistant, Sparks. The plain view, the snapshot, and `kubectl get experience` use it. The islands keep their order, by date.
- [x] `listView` in `lib/commands/panel.ts` returns the two groups with a full range (`formatRange`).
- [x] `listRows` in `DetailPanel.tsx` draws a heading per group, in one block with its first row, so no page ends with it.
- [x] Unit, component, and e2e tests, and the budgets.

**Fix or accept (#404)**

- [x] The arrival card's `Close`, which covered part of an island's name: it's on the paper now, beside "PORT OF SOHAN PATIL" and
      "ARRIVAL CARD" on two lines, which I picked from pictures on 2026-12-30. The names keep clear of the card by themselves.
- [x] A decision on each known issue in STATUS and each "Listed, not fixed" item in the [audits](../audits/): each has its reason there.
- [x] `1 pods` and `1 projects` say `1 pod` and `1 project`.
- [x] Whatever I've written in #403 by then: nothing yet, so what comes goes into the next open PR.

**Visual regression tests (#405),** last, so the pictures are taken once, after the looks have changed

- [x] The plain view, a project page, the 404 page, and the flat map, at a phone and a desk size. 80 of 80 repeats matched on my
      computer, and a changed border color failed 6 of 8 (the flat map doesn't use it).
- [x] Repeated runs without a flake before the check becomes required (80 of 80 on CI, without retries), and the runbook.

### Task 3: Two CI fixes, and three.js tried (#402, #413, #414, #416)

Task 2 merged on 2026-12-31 as PR #412, and `main`'s CI failed after it on #413 alone.

- [x] Lighthouse (#413): `/` is loaded three times before it's measured, and those are thrown away. The same in the weekly check.
      The limit of 90, the three measured runs, and the median stay. It measured 100, 100, and 100 on the PR and on `main`.
- [x] The kubelet test (#414) has `LONG_MS` and `FRAMED`. With 1.1 s blocked per drawn frame the old one ran out of its 30 s and the
      new one took 37. Four neighbors had the same problem and got the same: clicks as 3D takes over, the interrupted glide, the
      contact form's packet, and the dragged camera. The other twelve I tried passed at 0.9 s a frame.
- [x] `scene3d.spec.ts` runs in four parts in Chromium: the middle one of three took 11.9 of its 15 minutes (#414).
- [x] Two unit tests that failed on a busy computer (#416): one waited 1 s for a chunk, and one long simulation had only 5 s.
- [x] three.js 0.188: tried on 2026-12-31 and left out until after 1.0.0 (#415), which I decided from pictures and sizes. The scene
      would be 196,745 bytes of 195,000 with nothing new to see, and right before 1.0.0. Its hemisphere light also reflects in
      standard materials now, which changes the harbor. The look is decided for then: today's, with a one-line fix.

Merged on 2026-12-31 as PR #417, and `main`'s CI is green.

### The Skip button test that hangs in WebKit (#418)

It hung once in the CI run of PR #417, and passed on its second try.

- [x] The cause: frames stopped, and the page wasn't stuck. WebKit paints nothing and runs no frames until a page has 200 characters,
      expects no more styles or fonts, or has loaded (its source, and adding text brought the frames back in 19 of 19 hangs). `/` has little
      text, so with its scripts held back about 1 load in 200 stayed blank. None did in 1,800 loads of a page with more text.
- [x] The page is fixed, since a visitor whose scripts are slow could get it: `<link rel="expect" blocking="render">` in `BaseLayout` says
      what the first paint waits for. Not seen in Safari itself: this is Playwright's WebKit on Linux.
- [x] A test that loads the page 12 times with its scripts held back, and wants a frame each time. On CI it passed 200 of 200 with the fix
      and 5 of 200 without it.
- [x] The Skip test passed 600 of 600 in WebKit on CI without retries. Without the fix it hung in 2 of 600.

### Three flakes after PR #419 (#420, #421, #422)

PR #419 is merged. The next CI runs, on main and on the release PR, had three flakes, which I found only by reading the logs.

- [x] #420, a bug on the site: when the harbor came in while a pod failed, `Take the helm` pushed `Self-heal` about 60 px to the right and
      took its place, so a click could take the helm. The trace has the click there. On desk the helm now waits until the pod is healed.
      It can't happen after a whole arrival, only where the buttons come first: a reload, Skip, reduced motion, or a `?run=` link.
      I chose this over a dimmed `Take the helm` from the start, which every visitor would have seen.
- [x] #421: the reduced motion test now has the room the other 3D tests have. With the processor slowed down 20 times the old one ran out of
      time (at a later step than on CI) and the new one passed.
- [x] #422: the scene goes back to sharp once, for its last part or after 10 s. On a slow runner the 10 s were over before it ever drew fewer
      pixels. The test now leaves those 10 s out. With frames that turn slow after 14 s the old test failed 2 of 2 and the new one passed 2 of 2.

Merged on 2027-01-01 as PR #423, and 0.10.0 (#408) went live the same day.

### Task 4: Final read and 1.0.0 (#406)

- [x] The docs and README are correct: three runbooks were behind, and the README needed nothing.
- [ ] I read all the text. My notes from 2027-01-01 are in:
  - The post about my first website is gone, and one about this site takes its place. This portfolio's page describes the harbor.
  - Java is out of the profile text. It stays on the projects that used it, and stays out of the skills.
  - A pod's events are in order, with one date format. `kubectl get experience` lists the internship too.
  - The note on certificates says how cert-manager really keeps them.
  - Kept as they were: the year I moved to Boston, and the resume, which has more numbers than the site.
- [x] Sign-off and retrospective [below](#sign-off-2027-01-01).
- [ ] The release, with `Release-As: 1.0.0` ([runbook](../runbooks/releasing.md)), and a check of the live site.

### Using the site (#403)

- [ ] My findings are comments in the issue.
- [ ] The share card in LinkedIn and Slack.
- [ ] What I couldn't try is listed as untested in the cross-browser audit.

After 1.0.0: three.js 0.188 and TypeScript 7 (#415), times of day (#370), Missions (Stage 10), Incidents (Stage 11).

## Sign-off (2027-01-01)

**What shipped:** no new features, as planned. Updates and seven security alerts (Task 1, PR #407). Experience and education in two groups in the order I
want, three harbor bugs, and visual tests of four pages (Task 2, PR #412). Two CI fixes (Task 3, PR #417). A page WebKit could leave blank (#418,
PR #419), and a `Self-heal` that moved away under the pointer (#420, PR #423). Then my notes on the text (Task 4). All but Task 4 is live with 0.10.0.

| 375x812                                                    | 768x1024                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| ![The arrival card on a phone](../assets/stage-9/375.webp) | ![The harbor on an upright tablet](../assets/stage-9/768.webp) |

![Experience and education at 1280x800](../assets/stage-9/1280.webp)

**No feature is lost:** on 2027-01-01 I ran 94 commands on the live 0.10.0 and on this build, on the flat map's page at 1600x1000. 74 print the same.
The other 20 differ by the version, by Task 4's changes, by the random pod that chaos picks, or by details still open from the command before.
Four pages at 375, 768, and 1280 don't scroll sideways, in Chromium.

**Not tested:** what [the audit lists](../audits/cross-browser.md#stage-9-what-came-after). I've written nothing in #403 yet, so real devices are still the biggest gap.

**Retrospective:**

- **Went well:** every flake got a cause, and two of them were bugs a visitor could meet (#418, #420). three.js 0.188 and TypeScript 7 were tried and then left
  out with reasons, not squeezed in before 1.0.0. Reading all the text in one place found mistakes no test looks for.
- **Didn't go well:** real devices were meant to come first and didn't happen. Three flakes passed on a second try, so CI was green and only the logs showed
  them. The docs fell behind within a few weeks: a runbook named versions the repo had moved on from.
- **Next stage:** Missions. The 3D scene still has little room, so #415 comes first, with its decision on the harbor's light.
