# Stage 5: Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** Remove the Stage 4 flags, fix the three open Stage 4 bugs, and add states, transitions, and share
cards, released as v0.6.0.

**Architecture:** Mostly deletion and CSS. States reuse the existing stores (`$snapshot`, the scene's
fallback reasons) and kubectl-style lines; transitions are CSS only, inside the reduced-motion query;
share cards are PNGs rendered once by a Playwright script from a fixtures-only template page and committed.

**Execution:** native (chosen 2026-12-08): implemented in-session task by task, then one fresh reviewer
checks each PR's branch before it is marked ready. Plan approved 2026-12-08.

**Tech Stack:** Astro 7, React 19 islands, nanostores, TypeScript 6, Tailwind 4 tokens, three `0.187.0`,
Vitest 5, Playwright 1.65 + axe.

**Spec:** [`stage-5-design.md`](stage-5-design.md); SPEC §4, §5, §10b, §11; ADR 0009.
[Milestone: Stage 5: Polish](https://github.com/roarceus/roarceus.github.io/milestone/6): #204 to #211,
#189, #196, #197 (one per task); this plan is #212.

## Global Constraints

- No new runtime or dev dependencies. Playwright is already a dev dependency.
- Island budget 28907 (measured 27617); scene 158720 (measured 158215). Transitions add 0 bytes to either.
- Every transition and animation sits inside `@media (prefers-reduced-motion: no-preference)`.
- No glow or gradients in the chrome; colors only from tokens (`--scene-*` only inside the scene and the
  cards' hex strip).
- CSP unchanged: no new inline scripts or external endpoints.
- Copy: kubectl wording from design §3 exactly; no em or en dashes, no middle dots, no curly quotes; first person
  in docs.
- Every internal URL through `url()`; `fixtures` stays off in previews and releases.
- E2e conventions in `tests/e2e/CLAUDE.md` (`finishLoading`, one resize per page, `:visible` maps).

## Review Focus

- **Leaving `/` mid-boot or mid-glide with a page transition:** the next page works, focus is on it, and
  no canvas or loop is left running (Task 7 e2e).
- **Back and Forward through `?run=` history:** swaps in place, never a page transition (Task 7 e2e).
- **The phone with a failed data file and no terminal:** the error and Retry show, and Retry recovers
  (Task 5 e2e).
- **The longest real title on a share card:** wraps and clamps inside the card, never overflows (Task 9).
- **Rotating or resizing while the scene loads:** one renderer shows (Task 4, #189).

---

## Sub-stage 5a: remove the flags

### Task 1: Remove the four cluster flags and HomeHero (#204)

**Files:**

- Modify: `src/config/features.ts`, `features.test.ts`, `src/pages/index.astro`,
  `src/components/layout/TopBar.astro`, `src/components/terminal/Terminal.tsx`,
  `src/components/cluster/scene3d/load.ts`, `Scene3D.tsx`, `src/config/chips.ts` (+ test),
  `src/lib/commands/{describe,panel,registry,run}.ts`, `src/lib/scene/boot.ts`,
  `src/pages/cluster.[hash].json.ts`, tests that set the flags
- Delete: `src/components/plain/HomeHero.astro`
- Docs: SPEC §4 (No-JS line, `?run=` flag line), §10b (flag examples), ADR 0009 Consequences
  (follow-up done), `tests/e2e/CLAUDE.md`, README

**Interfaces:**

- Produces: `defaultFeatures = { fixtures: false, chaosMode: false }`; `FeatureFlag = 'fixtures' |
'chaosMode'`. Code that read the four flags now takes the on branch unconditionally.

- [x] **Step 1: Failing test:** `features.test.ts` expects `Object.keys(defaultFeatures)` to equal
      `['fixtures', 'chaosMode']`.
- [x] **Step 2: Run** `pnpm exec vitest run src/config` and see it fail.
- [x] **Step 3: Delete** the four keys; follow every type error, keep the on branch, delete the off
      branch and `HomeHero.astro`. Tests that only covered an off branch go with it.
- [x] **Step 4: Run** `pnpm check`, then the e2e suite on the production build and `@dashboard` on the
      fixtures build. The no-JS home test passes unchanged; knip reports nothing.
- [x] **Step 5: Commit** `refactor(config): remove the cluster flags and the pre-dashboard hero`. Not
      breaking: no workflow sets the four names (`ci.yml` uses `""` and `fixtures`, previews none), and
      the site's URLs and content don't change.

## Sub-stage 5b: Stage 4 bugs

Each follows its issue's acceptance criteria and the reproduce-first rule.

### Task 2: Paging at 1024x700 loops until timeout (#196)

**Files:** `tests/e2e/dashboard.spec.ts`; the pager in `src/components/cluster/DetailPanel.tsx` if the cause
is there.

- [x] **Step 1:** Give the paging `toPass` a 10 s timeout and a message with the view, the count text,
      and Next's `disabled` state.
- [x] **Step 2:** Run it 20 times locally (`--repeat-each=20 --workers=4`, Chromium and WebKit) and
      in CI; record which case fails in the issue.
- [x] **Step 3:** Write a test that reproduces that case (unit for the pager's page count if it changes
      after layout, e2e otherwise), see it fail, fix the cause.
- [x] **Step 4:** 20 of 20 locally on both engines, no CI retry annotations. Commit
      `fix(ui): ...` or `test(ui): ...` naming the cause.
- Found: 40 of 40 passed locally, so a MutationObserver logged the count per view. A view opened
  from the terminal painted with the last view's count for 40 to 200 ms (`usePager` measured in a
  passive effect); a stale count that then unmounted left `innerText` waiting. Fixed with a layout
  effect; `usePager.render.test.tsx` reproduces it.

### Task 3: The contact form sometimes doesn't open (#197)

**Files:** `tests/e2e/contact-manifest.spec.ts`; the cause's file.

- [x] **Step 1:** In `open()`, on failure print the terminal's last entries, `$panel`'s target, the boot
      state, and `astro-island[ssr]` count.
- [x] **Step 2:** 20 runs locally (WebKit first) and CI; record what the page showed.
- [x] **Step 3:** A test that reproduces it, see it fail, fix the cause (app or test).
- [x] **Step 4:** 20 of 20 locally on both engines, no CI retries. Commit naming the cause.
- Found: 240 of 240 passed locally, so a trace logged mutations, requests, timers, and React commits.
  The form was `React.lazy` in `Suspense`: after its chunk loaded, React showed it on a timer (the
  fallback throttle, about 300 ms). A steady 20 ms timer in WebKit held that timer back 2.5 s, so a
  busy page (CI's software WebGL) can miss the 5 s. The form now renders from a store once its chunk
  loads; `DetailPanel.contact.render.test.tsx` reproduces it.

### Task 4: 2D map stays over 3D on phones (#189)

**Files:** `src/components/cluster/scene3d/load.ts`, `Scene3D.tsx`, `load.test.ts`,
`tests/e2e/scene3d.spec.ts`.

- [x] **Step 1: Failing test:** `load.test.ts` `'restarting before onReady still ends on webgl'`: start,
      restart (screen change) before the first `onReady`, then `onReady` from the second start; expect
      `data-renderer="webgl"`. Plus e2e: load at 1280x800, resize once to 375x812 during load (software
      3D init script), expect `webgl` and a hidden map.
- [x] **Step 2: Run** both and see at least one fail. If neither does, add the arrangement switch or a
      DPR change to the test before touching the code.
- [x] **Step 3 (dropped, see Found): Fix** the stale `ready`/`toMap` ordering in `mountScene` so a
      superseded start can't set `svg` after a newer one set `webgl`.
- [x] **Step 4:** Both pass; preview checked at 320, 375, 768, 1280 and a portrait-to-landscape rotation;
      phone screenshot shows only 3D. Commit `test(cluster): ...` (no code change, see Found).
- Found: neither test failed: 30 of 30 e2e runs (switch at 0, 300, 800 ms, Chromium and WebKit), and
  20 Chromium runs that also switched to a phone pixel ratio of 3 with touch at 0 to 1500 ms. It came
  back only in a hidden browser pane: that tab ran no animation frames, so the scene never drew its
  first frame, the 6 s hold ended, and the map showed on `svg`. With the pane showing, the same load
  was `webgl` at 782 ms, and a hidden one turns `webgl` as soon as frames run. A background tab acts
  the same way and recovers when shown. So `mountScene`'s ordering is fine and stays; the tests guard
  it. Closed as not a bug, approved 2026-12-09.

## Sub-stage 5c: states

### Task 5: Loading and error states (#205)

**Files:** `src/components/cluster/ClusterStage.astro` (phone row), a small phone error island or the
existing chip row island, `src/components/cluster/scene3d/load.ts` (failed-chunk reason),
design §3 (corrected table), e2e `tests/e2e/states.spec.ts`.

**Interfaces:**

- Consumes: `$snapshot` (`status: 'error'`), `loadSnapshot(href)` (calling again is the retry).
- Produces: fallback reason `'failed'` with copy `Showing the 2D map. The 3D view failed to load.`

- [x] **Step 1: Check** each "Exists" row of design §3 against the code; fix the table first.
- [x] **Step 2: Failing tests:** component test: with `$snapshot` `error`, the phone row shows the exact
      line and a `Retry` button that calls `loadSnapshot`; unit: a rejected chunk import sets reason
      `'failed'`. E2e: route `cluster.*.json` to 500 at 375x812 and 1280x800, expect the error; unroute,
      click Retry, expect a command to work.
- [x] **Step 3: Run** and see them fail.
- [x] **Step 4: Implement**; the error line uses `text-status-failed`, the region is `role="status"`.
- [x] **Step 5:** Tests pass; budgets hold; preview at 320, 375, 768, 1280. Commit
      `feat(ui): show the data file error on phones and a failed 3d load`.
- Found: the phone already showed the error over the buttons, unannounced; nothing announced it at any
  size; the hold left the desk stage blank for 6 s when the data failed; a failed chunk said `couldn't
start`. Design §3 now records this. The row sits in an always-present `role="status"` (`contents`, so
  no gap), takes the buttons' place on phones, stays with Retry `aria-disabled` while it retries, and
  hands focus to the input (desk) or the first button (phone). A data error releases the hold. Island
  27897 of 28907; scene untouched. Approved design 2026-12-09.

### Task 6: Empty states (#206)

**Files:** `src/pages/updates/index.astro`, `src/components/plain/UpdatesSection.astro`, panel views in
`src/lib/commands/panel.ts` (`<none>` fields), project links row, tests beside each.

- [x] **Step 1: Failing tests:** panel view for a node with no pods has field value `<none>`; the updates
      section with an empty list renders `No resources found in default namespace.`; a project with no
      repo or demo renders no links row.
- [x] **Step 2: Run** and see them fail.
- [x] **Step 3: Implement** with existing muted text classes; no hardcoded content.
- [x] **Step 4:** Tests pass. Commit `feat(ui): add kubectl-style empty states`.

## Sub-stage 5d: transitions

### Task 7: Page-to-page view transitions (#207)

**Files:** `src/styles/global.css`, `src/components/layout/TopBar.astro`, `tests/static/motion.test.ts`
(new or existing static CSS test), `tests/e2e/transitions.spec.ts`.

- [x] **Step 1: Failing tests:** static: `@view-transition` appears only inside
      `prefers-reduced-motion: no-preference`. E2e (motion on): from `/` mid-boot, click Plain view;
      `/plain/` has focus reachable via the skip link and no console errors. `?run=` Back and Forward
      still swap in place (`performance.getEntriesByType('navigation').length` stays 1).
- [x] **Step 2: Run** and see the static test fail.
- [x] **Step 3: Implement** design §4 "Between pages".
- [x] **Step 4:** Pass on Chromium and WebKit; Firefox in CI. Commit
      `feat(design): add page-to-page view transitions`.
- Found: with the opt-in only in `global.css`, Chromium skipped every transition into `/plain/`
  ("ViewTransition opt-in disabled") while WebKit ran it. The same rule inline in the head works, so
  it ships as a hashed inline style (ADR 0010, approved 2026-12-09); the timings stay in `global.css`.
  The scene hook exists only in the fixtures build, so mid-boot and mid-glide are `@dashboard` tests;
  `?run=` counts page loads in session storage, as navigation timing entries came back empty.

### Task 8: Panel, phone window, and terminal transitions (#208)

**Files:** `src/styles/global.css` (or the components' existing style blocks), the static motion test,
`tests/e2e/transitions.spec.ts`.

- [x] **Step 1: Failing tests:** static: each new `transition` or `@starting-style` rule is inside the
      reduced-motion query. E2e: with reduced motion, the window's computed `transition-duration` is `0s`;
      with motion on, the window reaches `opacity: 1` and focus moves into it at once.
- [x] **Step 2: Run** and see them fail.
- [x] **Step 3: Implement** design §4's three in-page transitions with CSS only.
- [x] **Step 4:** Pass; island and scene budgets unchanged. Commit
      `feat(design): fade the panel, window, and terminal changes`.
- Found: nothing in the panel changed per view, so its paged content box is keyed per view (approved
  2026-12-09) and `usePager` watches the new box. The global reduced-motion rule clamps transitions to
  0.01ms, so the e2e reads "none" as under 1ms, not `0s`. CI's WebKit 1920 then retried three Task 7
  tests: a first-paint fade still running as a page transition captured `/` stalled it (locally, 9 of
  210 failed under 8 workers; main 0 of 210). Only what changes after hydration (`data-motion`) fades
  now, so the first paint is still (0 of 120, then 1 of 120). Island +26 bytes in all.

## Sub-stage 5e: share cards

### Task 9: Card template and generator (#209)

**Files:**

- Create: `src/pages/fixtures/og/[...card].astro`, `.github/scripts/og-cards.mjs`,
  `src/lib/seo/og.ts` (+ test), `public/og/**` (generated), `public/og/manifest.json`,
  `tests/static/og-cards.test.ts`, `tests/e2e/og-template.spec.ts` (`@dashboard`, fixtures build)
- Modify: `package.json` (`"og"` script), `knip` config if it flags the script

**Interfaces:**

- Produces: `ogCardPath(kind: 'home' | 'projects' | 'updates', slug?: string): string` returning
  `og/home.png` or `og/<kind>/<slug>.png`; `ogSourceHash(source: string): string` (sha256 hex of the
  source file text plus `TEMPLATE_VERSION`); `TEMPLATE_VERSION = 1`.

- [x] **Step 1: Failing tests:** `og.test.ts` for both paths and a stable hash; static test: every file in
      `src/content/projects` and `src/content/updates` has a PNG at `ogCardPath` and a matching manifest
      hash, else fails with `run pnpm og`; each PNG under 204800 bytes and 1200x630 (PNG header).
      E2e: the template for the longest project and update title has a title box whose `scrollHeight`
      fits its `clientHeight`.
- [x] **Step 2: Run** and see them fail.
- [x] **Step 3: Implement** the template (design §5 layout), the helpers, and the script (build into
      `dist-og`, serve, wait for `document.fonts.ready`, screenshot, write the manifest, delete `dist-og`).
- [x] **Step 4: Run** `pnpm og`, then the tests; they pass. Attach three cards to the PR.
- [x] **Step 5: Commit** `feat(seo): generate a share card for each project and update`.

### Task 10: Per-page share metadata (#210)

**Files:** `src/components/layout/SeoHead.astro`, `src/layouts/BaseLayout.astro`,
`src/pages/projects/[slug].astro`, `src/pages/updates/[slug].astro`, `tests/e2e/seo.spec.ts`;
delete `public/og-image.png`.

**Interfaces:** Consumes `ogCardPath` (Task 9). `SeoHead` gains `card?: string` (default `og/home.png`).

- [x] **Step 1: Failing test:** `seo.spec.ts` expects a project page's `og:image` to end in
      `og/projects/<slug>.png` and return 200 on the built site, same for an update and `og/home.png` on `/`.
- [x] **Step 2: Run** and see it fail.
- [x] **Step 3: Implement**; `og:image:alt` is the page title plus the site name.
- [x] **Step 4:** Pass; `grep` finds no `og-image.png` outside old plans and the e2e check that it
      is gone (it returns 404). Commit
      `feat(seo): point each page's share metadata at its own card`.

## Sub-stage 5f: sign-off

### Task 11: Stage 5 sign-off and v0.6.0 (#211)

- [x] **Step 1:** axe on every page at 320, 375, 768, 1024, 1280, 2560 and 200% zoom, motion on and off.
- [x] **Step 2:** README (features, architecture diagram, status), STATUS retrospective, this plan ticked.
- [x] **Step 3:** Merge release-please's PR when I approve; production smoke passes.

## PR order

5a (Task 1), then 5b (Tasks 2 to 4, one PR each), 5c (Tasks 5 and 6, one PR each), 5d (Tasks 7 and 8,
one PR or two if over about 500 lines), 5e (Tasks 9 and 10, one PR each; Task 9's PNGs don't count toward
the size), 5f.

## Sign-off and retrospective

Moved from `docs/STATUS.md` at the Stage 6 sign-off.

**Stage 5 (Polish, v0.6.0): done and in production.** #225 (sign-off, closed #211) merged, then
release PR #216 released v0.6.0 on 2026-12-10; release, deploy, and production smoke all passed.
Plan: [`plans/stage-5.md`](plans/stage-5.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/6). Stage 4 (3D cluster) is live
as v0.5.0 (#201, ADR 0009, release PR #112). Flags: `fixtures` and `chaosMode`, both off.

- **Shipped (11 merged PRs, #213 to #224 except release PR #216, and the sign-off):** 5a: #214 removed the four cluster flags and
  `HomeHero`. 5b: #215 (paging flake, #196), #217 (contact form flake, #197), #218 (#189, not a bug,
  with tests for a screen change during load). 5c: #219 loading and error states (#205), #220
  kubectl-style empty states (#206). 5d: #221 page-to-page view transitions (#207, ADR 0010), #222
  panel, phone window, and terminal fades (#208). 5e: #223 share cards (#209), #224 per-page share
  metadata (#210). 5f: axe on every page at 320, 375, 768, 1024, 1280, 2560 and 200% zoom, motion off
  and on, plus every project and update page (102 tests passed locally in Chromium and WebKit; Firefox
  in CI), and this README and status pass.
- **Sign-off:** links: [milestone](https://github.com/roarceus/roarceus.github.io/milestone/6), release
  PR #216, the sign-off PR #225 (screenshots from its preview at 375, 768, and 1280). Not verified: real iOS
  Safari, a slow GPU, 3D speed on a real phone.
- **Retrospective:** writing the plan first (design doc, then one issue per task) kept every PR small
  and on scope, and no task grew past one PR. The flakes cost the most: two PRs fixed flakes, a third
  ruled one out, and the WebKit transition reveal is still open. Reproducing with `--repeat-each=40`
  against main before blaming a change saved time. View transitions held surprises (Chromium ignoring
  an external opt-in, a fade on `/` stalling WebKit), so next time prototype browser features on a
  preview before writing the tests. axe had only ever run with reduced motion until 5f; new UI work
  should test motion on from the start. Stage 4's retrospective moved to
  [`plans/stage-4.md`](plans/stage-4.md).
