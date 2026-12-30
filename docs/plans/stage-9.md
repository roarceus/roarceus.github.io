# Stage 9: 1.0.0 readiness

**Goal:** Release 1.0.0. No new features: I use the site, fix or accept what is left, and catch up on maintenance.

**Spec:** SPEC §11, Stage 9. [Milestone](https://github.com/roarceus/roarceus.github.io/milestone/13). Approved 2026-12-30.
The issues have the scope, the acceptance criteria, and the test approach.

## Rules for this stage

- Budgets aren't raised to make an update fit. The 3D scene has 20 bytes left: anything more is my decision.
- No approved look changes without pictures and my yes.
- Related issues share a PR: four PRs in all (regrouped on 2026-12-30). Each keeps separate commits, so it's easy to review.
- No waiting period: 1.0.0 ships when Tasks 1 to 4 are done. What I find while using the site goes into the next open PR.
- Rollback target: `v0.8.2` until a later 0.9.x is out, then `v0.9.0`.

## Tasks

| Task | Issues                   | What                                                                      | After   |
| ---- | ------------------------ | ------------------------------------------------------------------------- | ------- |
| 1    | #399, #400, part of #402 | Security alerts, routine updates, config leftovers, a flake, TypeScript 7 |         |
| 2    | #401, #404, #405         | Experience and education, fix or accept what is left, visual tests        | 1       |
| 3    | #402                     | three.js 0.188, alone so it's easy to undo                                | 1       |
| 4    | #406                     | Final read, sign-off, and 1.0.0                                           | 1, 2, 3 |

I use the site and try real devices meanwhile (#403). It has no PR and doesn't hold up 1.0.0.

### Task 1: Security and updates (#399, #400, part of #402)

- [ ] **The flake first:** find what holds the page up for 5 s (#400) before any version changes, so the updates can't hide it.
- [ ] cross-spawn: refresh the lock file as PR #138 does, with a license exception for the sharp packages by name.
- [ ] css-what 8.1.0 and minimatch 11.0.25. Our override in `pnpm-workspace.yaml` is `minimatch@>=7.0.0 <11.0.1` and pins 11.0.10,
      so a bump by Renovate alone doesn't move every copy. PR #397 changes only that pin.
- [ ] Actions (PR #119), Node (PR #375), and the non-major updates (PR #122) without three.js and its types.
      PR #122 failed only because three packages were less than a day old (`minimumReleaseAge`).
- [ ] TypeScript 7 (PR #123), with the updated lint tools. If ESLint still can't load, it's left out and waits until after 1.0.0,
      with the reason in #402. It never holds up the security fixes.
- [ ] Config leftovers, listed in the [Stage 7 plan](stage-7.md).
- [ ] The whole suite, budgets, and the preview.

Renovate owns its branches: I make the changes on ours, and it closes its PRs once `main` has the versions.

### Task 2: Site changes and visual tests (#401, #404, #405)

**Experience and education (#401)**

- [x] The look, picked from pictures on 2026-12-30: a heading and a thin line per group, no icons. The full dates stand on the
      right of the company line, so the title has the full width.
- [ ] An `order` in `src/content/experience/*.yaml`, checked by the schema: MasterControl, Capgemini, teaching assistant,
      Sparks. The plain view, the snapshot, and `experienceRows` use it. The islands keep their own order, by date.
- [ ] `listView` in `lib/commands/panel.ts` returns the two groups with a full range (`formatRange`).
- [ ] `listRows` in `DetailPanel.tsx` draws a heading per group. On phones, a heading stays with its first row.
- [ ] Unit, component, and e2e tests, and the island budget (81 bytes left in our notes).

**Fix or accept (#404)**

- [ ] Pictures for the arrival card's `Close`, which covers part of an island's name.
- [ ] A decision on each known issue in STATUS and each "Listed, not fixed" item in the [audits](../audits/).
- [ ] The fixes, each with a failing test first.
- [ ] Whatever I've written in #403 by then.

**Visual regression tests (#405),** last, so the pictures are taken once, after the looks have changed

- [ ] The plain view, a project page, the 404 page, and the flat map, at a phone and a desk size.
- [ ] Repeated runs without a flake before the check becomes required, and the runbook.

### Task 3: three.js (#402)

- [ ] Before and after pictures, sizes, and frame times. Then my decision if it crosses a budget.

### Task 4: Final read and 1.0.0 (#406)

- [ ] I read all the text; docs and README are correct.
- [ ] Sign-off and retrospective here.
- [ ] The release, with `Release-As: 1.0.0` ([runbook](../runbooks/releasing.md)), and a check of the live site.

### Using the site (#403)

- [ ] My findings are comments in the issue.
- [ ] The share card in LinkedIn and Slack.
- [ ] What I couldn't try is listed as untested in the cross-browser audit.

After 1.0.0: times of day (#370), Missions (Stage 10), Incidents (Stage 11).
