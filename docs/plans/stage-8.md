# Stage 8: UI refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Release 0.9.0 with the harbor: the cluster fills the screen, the details and the terminal fold away, and
every feature of 0.8.2 still works.

**Architecture:** The scene's parts are replaced in place, one PR at a time. Positions and rules stay pure in
`src/lib/scene/` and serve both the 3D scene and the flat map. Stores, commands, packet routes, picking, labels, and
the keyboard list stay. New 3D code goes in `src/components/cluster/scene3d/`, one file per thing in the harbor.

**Tech Stack:** Astro 7, React 19 islands, nanostores, TypeScript 6, Tailwind 4 tokens, three `0.187.0`, Vitest 5,
Playwright 1.65 + axe.

**Spec:** [`stage-8-design.md`](stage-8-design.md), [`harbor-gap-audit.md`](harbor-gap-audit.md),
[ADR 0014](../adr/0014-the-harbor-is-the-design.md), and the concept, `docs/concepts/harbor-concept.html`. "As the
concept" below means its numbers: positions, sizes, colors, and timings, read from that file.
[Milestone: Stage 8](https://github.com/roarceus/roarceus.github.io/milestone/12), one issue per task.

**Execution:** native (chosen 2026-12-16): one task per session, implemented in-session, then one fresh reviewer
checks each PR's branch before it is marked ready. Plan approved 2026-12-16.

**Skills:** superpowers (test-driven-development, requesting-code-review, verification-before-completion),
frontend-design and ui-ux-pro-max for Tasks 2, 3, 10, and 12.

## Global Constraints

- No feature changes. Every command, its output, every button, and every link of 0.8.2 still works.
- No release until Task 14: the release-please PR stays open. Rollback target meanwhile: `v0.8.2`.
- Every PR leaves a complete, working site at every size. No feature flag (design §3).
- No new runtime or dev dependencies. No new external addresses. CSP stays `'self'`; an inline script that changes
  gets its new hash through `astro.config.mjs`.
- Budgets: measure each PR with `check-budgets.mjs`. A PR that crosses one sets it to measured plus 10% (scene:
  measured plus 1 KB) with the reason in `$comment`. **Past 180,000 scene bytes, stop and ask.**
- `/` stays free of module scripts (#231). No raw hex in components: scene colors are `--scene-*` tokens read by
  `palette.ts`. No `innerHTML`.
- Reduced motion and `Pause motion`: every change lands at once; no arrival, sailing, cranes, sea, beam, or lights.
- Red, yellow, and green only mean pod status. Orange only means the visitor, the selection, or the main button.
- Copy: no em or en dashes, middle dots, or curly quotes; first person in docs.
- WCAG AA, 44px targets, 320 to 2560 with no sideways scroll. Contrast over the scene is checked from screenshots.
- Existing tests change only where the layout or look they check changed; the PR lists each one and why.
- Each UI PR: side by side with the concept at 1280x800 and 375x812, and checked at 320, 768, 1024, 1920, and 2560.

## Review Focus

1. **A chip whose command only prints text, with the terminal folded** (Self-heal, `version`): the answer is visible.
   Test: Task 2 Step 1.
2. **Deleting a ground container that has one on top:** the top one never floats, and the new pod lands on the
   ground. Test: Task 6 Step 2.
3. **A slow computer that the idle sea keeps busy:** it still falls back to the flat map, and a healthy one capped at
   30 frames a second never does. Test: Task 5 Step 2.
4. **Loading fails or stalls during the arrival** (offline, no data file, 15 s): the overlay goes, the map shows, and
   nothing stays hidden or unreachable. Test: Task 10 Step 1 and 4.
5. **Turning a phone or resizing across 900px** with the details open, a ship at sea, or a crane mid-lift: islands,
   ship, and containers land in the new layout, and nothing is stuck or lost. Test: Task 8 Step 2.

## Tasks

| Task | Issue | PR title                                                                | After |
| ---- | ----- | ----------------------------------------------------------------------- | ----- |
| 1    | #303  | `feat(design): switch the palette to the harbor colors`                 |       |
| 2    | #304  | `feat(ui): fill the screen with the cluster and fold the cards`         | 1     |
| 3    | #305  | `feat(ui): float the header and buttons over the scene`                 | 2     |
| 4    | #306  | `feat(cluster): place nodes as islands and stack pods two high`         | 2     |
| 5    | #307  | `feat(cluster): turn the nodes into islands at dusk`                    | 4     |
| 6    | #308  | `feat(cluster): turn the pods into containers moved by cranes`          | 5     |
| 7    | #309  | `feat(cluster): build the control plane as a lighthouse island`         | 5     |
| 8    | #310  | `feat(cluster): send requests from a ship that sails to the selection`  | 7     |
| 9    | #311  | `feat(cluster): step inside a container`                                | 6     |
| 10   | #312  | `feat(boot): start inside a container while the cluster loads`          | 3, 8  |
| 10a  | #339  | `feat(cluster): put the harbor in a bay with a shore all around`        | 10    |
| 10d  | #343  | `feat(cluster): set bigger islands around the lighthouse`               | 10a   |
| 10e  | #344  | `feat(cluster): add a booth where I hand things out`                    | 10d   |
| 10b  | #340  | `feat(cluster): add a whale, seals, and dolphins to the bay`            | 10e   |
| 10c  | #341  | `feat(cluster): lose the connection past the bay and find it again`     | 10b   |
| 10f  | #350  | `feat(cluster): let visitors turn on the harbor's sound`                | 10c   |
| 11   | #313  | `feat(cluster): draw the flat map as the harbor`                        | 8     |
| 12   | #314  | `feat(plain): put the harbor picture on the plain view and share cards` | 9, 10 |
| 12b  | #359  | `feat(ui): make the harbor's header and controls compact`               | 12    |
| 12d  | #362  | `feat(boot): greet visitors with a card and a turn of the light`        | 12b   |
| 12c  | #361  | `feat(terminal): suggest commands and next steps`                       | 12d   |
| 12a  | #354  | `feat(cluster): show the booth in the phone's view of personal`         | 12c   |
| 12e  | #371  | `feat(cluster): add clouds and a breeze to the harbor`                  | 12a   |
| 12f  | #367  | `feat(cluster): break something from a plunger in the harbor`           | 12e   |
| 13   | #315  | `fix(a11y): ...` and others, one PR per audit's findings                | 12f   |
| 14   | #316  | `docs(docs): sign off stage 8`, then the 0.9.0 release                  | 13    |

---

### Task 1: Harbor colors (#303)

**Files:** modify `src/styles/tokens.css`, `tokens.test.ts`, `src/config/site.ts` (`themeColor`), SPEC §5. No component
changes except where a token's meaning moved.

**Interfaces:** produces `--card` (`rgb(7 19 27 / 94%)`), `--chip` (`#12262f`), and the values of gap audit §1.

- [x] **Step 1: failing tests in `tokens.test.ts`:** each token has the gap audit's value; `--text`, `--text-muted`,
      `--accent-soft`, and every status and kind color pass 4.5 on `--bg`, `--surface-1`, `--chip`, and `--surface-2`;
      `--on-accent` passes 4.5 on `--primary` and `--primary-hover`; `--border-input` passes 3 on all four.
- [x] **Step 2: set the values.** Soft fills: running `#10301f`, pending `#2e2610`, failed `#3a1a1a`, completed
      `#182a36`, `--accent-fill` `#3a2012`. Pill text uses the status color, so `--status-running-pill` and
      `--status-failed-pill` go. Scene: `--scene-bg` `#0b212b`, `--scene-packet` `#9fdcff`, selection tokens orange.
      Run: `pnpm vitest run src/styles`, expected: pass.
- [x] **Step 3: look at every page** (`/`, `/plain/`, a project, updates, privacy, contact, 404) at 375 and 1280, and
      run the axe e2e. Fix by token only.
- [x] **Step 4: update SPEC §5's palette**, run `pnpm check`, commit, open the PR.

**Done differently:** orange left some parts whose color means something else, so a few small component changes came
along. Control plane parts are teal with a request blue edge and plain labels, the Service ring and label are request blue, skill bars
use `--cfg`, awards on the flat map use `--gold`, and a selected control plane part or award is filled with orange (an
orange glow on teal turned pink, like a failing pod). The unused `--scene-glow-*` and `--scene-duration-*` tokens are gone.
The share cards and the favicon keep the old colors until Task 12: nothing is released before then.

### Task 2: Full-screen scene and folding cards (#304)

Shipped as one PR, #320 (merged 2026-12-17).

**Files:**

- Modify `src/pages/index.astro`, `ClusterStage.astro`, `DetailPanel.tsx`, `Terminal.tsx`, `scene-keys.ts`,
  `src/lib/state/panel.ts`, `terminal.ts`, `run.ts`, `scene3d/camera.ts`, `Scene3D.tsx`, SPEC §4.
- Create `src/lib/scene/insets.ts` and its test.

**Interfaces:**

- Produces `$terminalOpen: WritableAtom<boolean>` (`terminal.ts`, starts `false`) and `hideDetails(): void`
  (`panel.ts`: sets only `$panelOpen` to false). `$panelOpen` now counts at every size.
- Produces `interface Insets { top: number; right: number; bottom: number; left: number }` and
  `freeArea(box: { width: number; height: number }, insets: Insets): { width: number; height: number; cx: number; cy: number }`
  (never under 120px a side).
- Changes `homeView(extent, aspect)` to `homeView(extent, box, insets)`.

- [x] **Step 1: failing tests in `run.test.ts`** (Review Focus 1):
  - a run with a panel view opens the details and leaves the terminal folded, from a chip, a link, or the scene;
  - a run typed in the prompt opens the terminal, and the details too when it has a view;
  - a run with no view (`version` or Self-heal from a chip) opens the terminal and leaves the details as they were;
  - `clear` opens nothing; a deep link follows the same rules.
- [x] **Step 2: failing component tests:** both cards start folded with `hidden`, not only out of sight;
      `Show details`, `Hide`, `Show terminal`, and `Hide terminal` carry `aria-expanded` and `aria-controls`; focus goes
      to the other button of the pair when its own hides; `Hide` keeps `$selection`; on a phone `Close` clears it; a run
      while folded still reaches the live region; the pager measures again on opening.
- [x] **Step 3: build the layout:** the stage fills the window; the details card is 372px at 92px from the top and
      24px from the right; the bottom card holds the output (124px), the prompt, and the buttons. Under 900px as today,
      with the card's look. Under 560px high at desk sizes the page scrolls.
- [x] **Step 4: failing tests for `freeArea` and `homeView`,** then the camera. The home view, worked out with whatever
      cards are open, puts every point of `extent` inside the free area at 320x568, 375x812, 812x375, 1024x700,
      1280x800, and 2560x1440. Folding or opening a card alone only slides the picture, over 300ms (at once with
      reduced motion); the distance changes on the next glide.
- [x] **Step 5: e2e (`dashboard`, `phone`, `scene3d`):** update for the folded start, and add tests for folding and
      unfolding both cards by keyboard, for Self-heal answering while the terminal is folded, for the cluster staying
      centered beside the details, and for print still showing the about view.
- [x] **Step 6:** measure budgets (island headroom is 307 bytes), update SPEC §4, `pnpm check`, commit, open the PR.

**Done differently:**

- The scene fills everything under the top bar. Task 3 floats the bar over it.
- A game command opens the terminal too (from a chip as well), since its lines show nowhere else. A badge's unlock
  line shows above the details while the terminal is folded.
- A list command at home works the home view out again with the cards it opens (`top skills` still doesn't move the
  camera). A close view and the pod room stand back by the share of the height the cards leave.
- Esc, `clear`, and Back to the start fold the details, as the concept's home does. Esc inside a pod no longer opens
  the terminal.
- The contact form prints its status under its button on the desk too, where the terminal may be folded.
- The boot still prints its watch into the terminal, which is folded, so it shows only once unfolded. Task 10's
  arrival replaces the boot.
- At 1024x700 the ten chips take three rows until Task 3 shows their names only.
- One PR: the layout alone would have left the cluster behind the cards. From here on, each task is one PR
  whatever its size (Sohan, 2026-12-17).

**Retrospective (Task 2):** the code took a session; CI's WebKit, which draws 3D in software, took over a day.
Its flakes were mostly real bugs, fixed in the PR: a glide worked out before the cards' sizes came in, a frame
the browser never delivered (the loop now draws one itself after 500 ms), the scene drawing on during
`pageswap`, a double click timed by when it was handled, and game step errors swallowed. Checking the preview
found one more: the late-frame safeguard's frames counted as slow, so a covered window fell back to 2D.
Lessons: read a flake's trace once and decide whether it's a bug, and open the preview before marking ready.
The rest of the WebKit flakes are runner load, noted and left (`tests/e2e/CLAUDE.md`).

### Task 3: Header, crumbs, buttons, and legend (#305)

**Files:** modify `TopBar.astro`, `BaseLayout.astro`, `SiteFooter.astro` (not on `/`), `ClusterStage.astro`,
`crumbs.ts`, `Terminal.tsx`, `src/config/chips.ts`, `DetailPanel.tsx` (privacy link), `ContactManifest.tsx`,
`tests/static/scene-scope.test.ts` only if a rule needs the one allowed shade, SPEC §4.

**Interfaces:** `CommandChip` gains `acts?: true` (the three outlined buttons). Produces
`crumbsFor(selection: Selection | undefined, pod: string | undefined, filter: string | undefined, snapshot: ClusterSnapshot): { label: string; run?: string }[]`
in `crumbs.ts`; empty at home.

- [x] **Step 1: failing tests for `crumbsFor`:** nothing selected gives `[]`; a node gives `sohan-cluster`,
      `<node>`; a pod adds its node as a link that runs `kubectl describe node <node>`; a control plane part gives
      `sohan-cluster`, `<name>`; inside a pod the last crumb is `pod/<slug>`, then `exit`; a filter gives
      `skill=<skill>`. (Corrected on 2026-12-17 to match the concept: no namespace crumbs, since nodes are
      cluster-scoped, #260.)
- [x] **Step 2: build the header** over the scene: name 26px (32px from 1800px), role, tagline and `Open to work`
      from the content (`openToWork: false` drops the pill), or the crumbs. Health, version, and the three buttons on
      the right, `Contact` in orange. Other pages keep their bar. Exactly one `h1` is shown at every size.
- [x] **Step 3: the buttons show names only,** with `title="kubectl <command>"`; the three that act are outlined. The
      legend, `Pause motion`, and `Show details` sit over the bottom card.
- [x] **Step 4: phones:** name and role, then the three buttons, then the harbor. Contact may cover the header. At
      320x568 nothing overlaps the header but the contact window. (Built as the concept draws it: `Open to work`
      under the role on an upright phone, `Plain view` in full, and on a phone on its side the name and the
      buttons on one row. The contact form covers the header by its height, `--header` from header-size.ts.)
- [x] **Step 5: e2e:** `top-bar`, `home`, and `phone` updated; a new test that the privacy link and `Plain view` are
      reachable by keyboard on `/`. Contrast of header, legend, and crumbs from screenshots at 375 and 1280.
- [x] **Step 6:** SPEC §4, `pnpm check`, commit, open the PR.

Merged as PR #321 (2026-12-18). Its CI on main still flaked and timed out on WebKit, so #322 comes before Task 4.

### Between Tasks 3 and 4: zero-flake CI (#322)

- [x] List every flake of the last 14 CI runs (14 tests, all in `e2e dashboard (webkit)`; table in PR #323).
- [x] Find the cause. It wasn't runner load, as Task 2's retrospective says: our own e2e fixture replaced
      `requestAnimationFrame` with a timer, and desktop WebKit drew four times the pixels of the other engines.
- [x] Fix the fixture, the pixel density, and three tests that waited on the wrong thing.
- [x] Split the WebKit dashboard job in three.
- [x] Fix the one bug on the site behind them: in WebKit the 2D map fell to half the window's height when 3D fell
      back to it, which also raised a `ResizeObserver` page error. Repeating the specs ten times found it.

**Lesson:** when many tests flake together, look at what they share (the fixture) before any one of them.

Merged as PR #323 (2026-12-18), with CI on main green.

### Task 4: Island places, two levels, and barges (#306)

The old platforms move to the new places, so the site works before the islands are drawn.

**The swap (decided 2026-12-18):** mastercontrol stands front right and capgemini back right, in both arrangements, so
the more recent job is in front. The concept has them the other way round (ADR 0014, rule 11). It comes from the order
of the places, which go to nodes by recency, never from a node's name. A place keeps its own pier and barge.

**Also decided with the go (2026-12-18):**

- The layout uses the concept's units (about 2.3 of the old ones), so Tasks 5 to 8 can take its numbers as they are.
  Until then `build.ts` scales the old shapes up.
- A replica on top of a pod follows its size: deleting the lower one lets it sink, and the new one lifts it again.
  Task 6 gives that to the cranes.
- Selecting a pod with one on top doesn't lift it, as in the concept.
- The 2D map keeps the tilt for where the islands are, but draws each one from straight above, so its pods stay far
  enough apart to click.
- A waiting replica keeps the words `Pending, unscheduled`, as `get pods` has no node for it, and stands still.

**Files:** modify `src/lib/scene/layout.ts` (split: `places.ts` for the tables), `clones.ts`, `labels.ts`, their tests
and snapshots, `ClusterMap.astro`, `map-sync.ts`, `scene3d/Scene3D.tsx`, `adapter.ts`, `camera.ts` (limits, lens 42).

**Interfaces:**

- `SceneLayout` nodes gain `ground: number`, `pier: { angle: number; at: Vec3 } | undefined`, and
  `barge: { angle: number; at: Vec3; slots: Vec3[] } | undefined`. `waiting` now only holds projects with no
  node (none today): a raft behind the lighthouse. The layout gains
  `ship: Vec3` and `docks: Record<string, Vec3>`.
- `GROUND_PLACES = 7`, `NODE_PODS = 12`, `WAITING_SHOWN = 8` a barge.
- `ClonePlaces` values become `{ node: string; slot: number; waiting: boolean; cloneOf: string }`.
- Produces `placeUnder(slot: number, ground: number): number | undefined`: the ground slot under a second-level one.

- [x] **Step 1: failing layout tests** (one checks that the second most recent live node is front right) with the
      concept's `LAYOUTS` for `wide` and `upright`: no two islands, piers,
      barges, or docks overlap; every dock is in open water; slots 0 to 6 are on the ground and 7 to 11 rest exactly on
      slots 1, 2, 3, 4, 0; an island whose own pods pass 7 grows so that all of them stand on the ground; too many
      nodes still go to the rings.
- [x] **Step 2: failing `cloneSlots` tests:** clones fill the free ground first, then the second level; when a ground
      clone goes, the second-level clone over it moves down, else the last one; a clone never sits over an empty
      place; nothing else moves; a waiting clone is on its own node's barge, oldest first; the ninth is counted in the
      barge's label, `+1 pending`.
- [x] **Step 3: implement,** then move both maps to it. The 2D map draws a second-level pod shifted up, with its own
      24px target.
- [x] **Step 4: e2e:** scale `asktrace`, `huskyhub`, and `aws-iaas` to 4 each. `northeastern` has 5 projects of its
      own, so 12 stand on the island and 2 wait on its barge: `get pods`, the map, the object list, and the barge
      agree. Scaling back to 1 brings the waiting ones in first and leaves no replica behind.
- [x] **Step 5:** budgets, the cluster `CLAUDE.md`, `pnpm check`, commit, open the PR.

**As built:**

- A bigger island's ship and barge stay as far from its rim as ever (`REACH` in `places.ts`): as a share of its
  radius, as in the concept, nine pods pushed the dock into the lighthouse. A barge whose spot got too tight looks
  for the nearest free angle around its island.
- The 2D map has its own places for the barges and lets the past islands' depth count less on a wide screen
  (`lib/scene/flat.ts`), so it draws as big as before. It starts under the header.
- The home view is centered exactly now: the lower camera made the old shortcut up to 10% off.

### Task 5: Islands, sea, and dusk (#307)

**Status:** merged on 2026-12-19 as PR #325.

**Decided with the go (2026-12-19):**

- The hut's light blinks, and the green dot still flies to the apiserver, where a real kubelet reports. The concept
  only blinks. The dot counts as idle motion, so it draws at the capped rate.
- A selected island gets an orange hex outline on its yard, as in the concept. Its ground keeps its colors.
- Kubelets move to their huts in the shared layout, so requests end there. A past
  island's kubelet is a dim light on a post.
- The pods, the control plane, and the dashed links keep their shapes until Tasks 6, 7, and 8.
- Inside a pod the sea and the sky hide, and a plain dark floor stays until Task 9.

**Files:** create `scene3d/geometry.ts` (the merge helper), `islands.ts`, `sea.ts`; modify `build.ts`, `palette.ts`,
`tokens.css`, `loop.ts`, `fps.ts`, `Scene3D.tsx`, `packets.ts` (heartbeats light the hut).

**Interfaces:**

- `merged(parts: { geometry: BufferGeometry; color: string; at?: Vec3; turn?: Vec3; scale?: number }[]): BufferGeometry`
  (flat faces, colors per vertex; frees its inputs).
- `startLoop`'s `draw` returns `'still' | 'ambient' | 'moving'` instead of a boolean. `ambient` draws at most every
  33ms. The loop calls `onTick(now, wasHidden)` on every animation frame, drawn or not, and `watchFps` reads that.
- `SceneObjects` keeps its shape, so the adapter, picking, and labels don't change. It gains
  `ambient(seconds: number): void` (sea, hut lights).

- [x] **Step 1: failing `geometry` and `islands` tests:** one mesh per island's scenery; picking any part of an
      island gives its node; a cordoned island has buoys and no crane or pier; `dispose` frees everything (the memory
      e2e returns to its baseline).
- [x] **Step 2: failing loop and fps tests** (Review Focus 3): ambient at 60 and 144 ticks a second draws at most 31
      a second; a moving draw draws every tick; ticks at 60 with ambient draws never fire `onLow`; ticks at 10 a
      second for 3 s fire it once; hidden time never counts; `__scene3d.moving()` is false while only ambient runs.
- [x] **Step 3: build the sea, sky, light, haze, islands, cranes (parked), piers, huts, and buoys** as the concept.
      Shadows only on the `high` tier, drawn again only when something that casts one moved.
- [x] **Step 4: check** draw calls (at most 140), triangles (at most 80,000), and frame rate on the GPU here;
      reduced motion and `Pause motion` stop the sea with a picture that still looks right.
- [x] **Step 5:** budgets, SPEC §7's table, the cluster `CLAUDE.md`, `pnpm check`, commit, open the PR.

**As built:**

- Measured here on an RTX 4050 at 1280x800, 1920x1080 (2x), 2560x1440, and a 375x812 phone (3x): 78 draw calls and about
  37,500 triangles. At rest it draws 30 a second, a drag 60, and a paused scene none. A healthy computer keeps 3D.
- `SceneObjects` changed a little after all: `outlines` (the hex around a yard, since an island's ground isn't
  recolored), `beat`, `rest`, and `inside` (the floor of a pod's room in place of the sea).
- The sea makes a frame in software (CI, a computer without a GPU) nearly twice as slow as before. Two boot tests that
  depended on the runner's speed flaked in CI, so the tests changed and the sea stays as approved.
- Then CI's first two WebKit tests missed their 5 s: they opened the runner's first 3D page together, and it took 8 s.
  Alone it takes 1.2 to 2.1 s. Shader compiling may be why, which is a guess, not proven. CI now draws the scene once
  before the tests (`tests/support/warm-up.ts`).
- The heartbeats and the sea run on a second clock, so nothing idle ever counts as motion.
- The loop's `onTick` feeds the slow computer and sharpness checks every browser tick. After a frame over 50 ms, idle
  motion waits four times as long as it took: in software rendering the sea took all the time there was, and an e2e
  test of scaling timed out. A frame at rest there went from 76 ms to 21 (17 with motion off).
- Upright phones keep the bottom 52px free: the bigger islands put a front name under `Pause motion`.
- On the flat map a live kubelet's dot stays on its platform (`flat.kubelet`): the hut stands on the shore, which that
  map only draws from Task 11.
- A click goes through an island's scenery to a pod behind it, so the crane's arm doesn't take its clicks.
- Names start past the shallows, and a past island's past its buoys. Awards also keep clear of the crane.
- Text over the sky and the sea measures 7.5 or more (AA needs 4.5) at 1280, 1024, 1920, 2560, 844, and 375 wide.

### Task 6: Containers and cranes (#308)

**Status:** merged on 2026-12-20 (PR #326).

**Decided with the go (2026-12-19):**

- Deleting a container with one on top: the top one hops aside while the crane works and lands on the ground, then
  hops back up once the new one is down. Straight down and up, the two would pass through each other.
- `rollout restart` takes the pod and its replicas one at a time, since an island has one crane.
- A replica from the barge leaves it and comes up by the pier, as in the concept: the jib can't reach the barge.
  (Changed on the preview, below.)
- The crane stays where its last lift ended, hook up, as in the concept. It doesn't go back to park.
- Failing containers smoke instead of shaking, and matched ones rise without bobbing (the gap audit).
- Asked for on the preview: the barge comes up from under the water and sinks once it's empty, with foam and rings. An
  island keeps its limit of 12 (7 + 5), though its two front containers never have one on top.
- Asked for on the preview: on wide screens the crane lifts waiting replicas from the barge. Cranes and barges stand on
  the outer sides, the right islands mirroring the left. Phones keep the pier handover: beside the cranes their barges
  would stick out past the columns, and everything would be drawn about 15% smaller.

**Files:** create `src/lib/scene/crane.ts` and its test, `scene3d/containers.ts`, `cranes.ts`; modify `adapter.ts`,
`build.ts`, `src/lib/game/steps.ts` (lift times).

**Interfaces:**

- `LIFT_MS = { out: number; in: number }`: the sums of the concept's crane legs. `steps.ts` waits for them in place of
  `SHRINK_MS` and its grow wait.
- `cranePath(dir: 'in' | 'out', from: CraneKey, yard: CranePose, slot: CranePose): CraneKey[]` and
  `craneAt(path: CraneKey[], ms: number): { angle: number; reach: number; height: number; carrying: boolean }`.
- `restHeight(slot: number, occupied: ReadonlySet<number>, ground: number): number`: the second level when the place
  under it is taken, else the ground.

- [x] **Step 1: failing crane tests:** the path starts where the hook is and ends with it up, never swings the long way round, and holds the
      container from the first touch to the place; `craneAt` at the end of each leg matches its key.
- [x] **Step 2: failing tests for stacks** (Review Focus 2): while the ground pod under slot 8 is out, slot 8 rests on
      the ground; as the new pod lands it goes back up; two deletes on one island run one after the other; a scale
      during a delete ends with every container on its place.
- [x] **Step 3: containers:** status colors from the tokens, yellow while creating, gray-blue when completed, red with
      smoke in CrashLoopBackOff; faded on cordoned islands; the filter dims the rest to 14%. Selected: the orange edge,
      and a lift of 1.5 only when nothing is on it. Names on hover, focus, and selection, so color is never alone.
- [x] **Step 4: cranes carry** on `delete`, `rollout restart`, `scale`, Self-heal, and from the barge. An interrupted
      lift lands at once. Cordoned islands have no crane, and their pods can't be changed, as today.
- [x] **Step 5: e2e:** `game` and `scene3d` pass with the new times; the terminal's line and the container's phase
      agree; reduced motion ends in the same state.
- [x] **Step 6:** budgets, SPEC §7 and §8, `pnpm check`, commit, open the PR.

**As built (2026-12-19):**

- `scene3d/pod-motion.ts` (new) says where every container is, frame by frame, from its place in the layout and what
  the game says is there. A lift only plays on top of that, so whatever cuts one short (reduced motion, another lift on
  the island, a removed pod, a rebuilt scene), every container ends on its place.
- No `restHeight`: the hop (`hopAside`) and the layout's stacks say the same.
- `LIFT_MS` has its own file, `lib/scene/lift.ts`: read from `crane.ts`, it put the islands' tables in the game chunk
  (5077 bytes, now 3728 of 4022).
- The furthest places are past the end of the jib (13.6), so a container swings the last bit out as it goes down.
- A focused or hovered container gets an outline and no longer rises, as in the concept.
- `scene3d/barges.ts` (new): the barge takes 1.1 s up or down with what stands on it, and turns around where it is when
  it's needed again. A replica that leaves it shrinks first, and the barge goes down once nothing is on it. The foam and
  the rings are a patch over the sea that follows its waves, drawn only while the water is stirred. Reduced motion and a
  rebuilt scene skip the way; the 2D map has no water, so its barge fades.
- A clone scaled away leaves the game a moment before the scene, so the adapter must not bring it back: the crane
  jumped from the pier to its empty place (found in review).
- A matched container on a past island lights up but stays down: past islands have no crane, so nothing moves there.
- Smoke is idle motion: all of it is one draw, it stops with `Pause motion` and reduced motion, and stays visible then.
- `LIFT_MS.barge` is 2960: the jib turns almost half a circle from the barge, so the swing takes 1.2 s. At the pier
  lift's pace it would move more than twice as fast. The game waits as long on phones and the 2D map, whose steps can't
  know the layout.
- Also asked for on the preview: a replica grows on the deck (0.5 s) once the barge is up, instead of coming up with it or
  popping in. The ones behind it move up only when the one that leaves is clear of the barge; before, the next one slid into
  it. One that changes rows goes over the others.
- `layout.nodes[].crane` says where a mast stands, and `barge.inReach` whether the hook gets to the whole deck: that,
  not the screen, decides how a replica leaves. A barge that a grown island pushed aside, or one on the rings, falls back to
  the pier.
- The home view doesn't count a barge beside its crane: with it, the camera stood 20% further out (99.5 to 119.2 at
  1280x800), for something mostly under water. At home part of a front barge is past the edge; once the island is selected,
  as `scale` does, all of it shows.
- The 2D map has no cranes, so its barges stay where they were.
- The scene grew from 168645 to 174290 bytes (the barge is 1215 of them, and lifting from it and its queue 699). At home it draws 72 calls and about 41,000 triangles (limits 140 and
  80,000); with twelve containers on an island and two on the barge, 82 calls.

### Task 7: The lighthouse island (#309)

**Status:** merged on 2026-12-21 (PR #327).

**Decided with the go (2026-12-20):**

- At the home view on a 375x812 phone the lighthouse island is 94 by 60 pixels, its parts 21 pixels wide, and a flag 13. So a part or flag picks within 24 pixels of what's drawn, on screen, when nothing drawn is under the pointer
  (`pick.ts`). Invisible boxes in the scene would swallow their neighbors once the camera comes close.
- The certificates' flags stand on the lighthouse island's front left and front right corners, not side by side at the
  front right as in the concept: there they were 28 pixels apart at 1280x800, and over the scheduler.
- An award's flag starts at the concept's angle and moves to the nearest clear spot on its island's rim, away from the
  pier, the hut, the crane, the trees, and the ground places. A second one on the same island goes to the other side.
  At the concept's angle the star award stood on Capgemini's pier (ADR 0014, rule 11 swapped the islands).
- A click on the lighthouse island's ground runs `describe node control-plane`, as in the concept.

**Decided while building (2026-12-20):**

- Phones (asked): even with the reach, six 44px squares don't fit on a 94 pixel island. So while the island is drawn
  under 150 pixels wide, a tap on its parts or certificates is a tap on the island, which glides the camera to it. Up
  close every part and flag picks from 60 pixels or more at 375x812 and 320x568.
- Desk (asked, with the phones): the certificates start 0.5 round from the front and stand 9 from the middle, not 0.83
  and 8.4, so they sit clear of etcd and the scheduler. A flag also picks within 12 pixels over a part drawn behind it,
  never over a pod.
- Desk (asked): awards start at 1.2, not the concept's 1.07. At 1.07 Sciencefest's pennant stood so close to Mumbai's
  pods that it picked from 40 pixels, not 44.
- On the PR (asked): an award's flag turns orange while the details show it, as a certificate's does. Its island stays
  selected, as since #164, so the camera still glides there.
- On the PR (asked): the controller manager's name moved from the water, where the island's own name hid it at home,
  to the rock under the deck's front edge, clear of the wheel and of the island's name at every desk size. On phones
  the details window keeps the island's name just over the wheel, so there's no room for it there (as before), and the
  window lists the parts. The apiserver's name, which jumped into the beam or vanished once the camera came close and
  the header covered the lantern, now moves down the front of the tower instead (`fallbacks`).
- On the PR (asked): that name left the roof on the first zoom in, because labels kept off the header's whole strip. They
  now keep off only what the header shows, and the header's fade is part of the scene, under the labels, so it no
  longer dims them. Only when the roof is at the top of the window does the name move down the tower.
- On the PR (asked): the causes of two e2e failures seen once each on our computer. **Slow 3D on a phone:** Chromium can
  stop reporting idle moments when the window changes while the page loads, and the islands and the 3D loader waited for
  one without a limit (4 of 476 loads took over 7 s). Now they wait 200 ms and 1 s at most: 549 loads, the slowest
  3.3 s, and the limit was needed in 7. **`ResizeObserver loop` in WebKit:** mounting 3D, or showing the fallback
  notice, added a child to the scene slot's subgrid, and WebKit then gave the 2D map half the window (#322 fixed only
  hiding and showing the map). The jump happens on every load without a card open; the error itself came once and never
  again in about 300 loads, so that it came from this jump is our best reading. The maps' box now sits beside the slot,
  which is no grid.

**Files:** create `scene3d/control-plane.ts`, `flags.ts`; modify `build.ts`, `layout.ts` (part and flag places),
`labels.ts`, `palette.ts`, `tokens.css`.

**Interfaces:** `SceneObjects.components` keeps its keys (`kube-apiserver` and the rest), `markers` keeps
`certificate:<id>` and `achievement:<id>`. `SceneObjects` gains `spinScheduler(): void`.

- [x] **Step 1: failing tests:** each of the four parts and every certificate and award has a pick target at least
      44px across at 1280x800 and 375x812 home (on phones, once the island is selected, as decided below); no two flags overlap; an `in-progress` certificate's flag sits at 0.56
      of the pole and an `issued` one at the top; an award is on its own island.
- [x] **Step 2: build** the lighthouse with its beam, tanks, mast, ring, and the control plane's kubelet hut as the
      concept; beam and ring move in `ambient`. The stripes are cream and teal.
- [x] **Step 3: the arrow spins** once when a route passes the scheduler.
- [x] **Step 4: labels:** part names show on the desk, and on phones once the control plane or a part is selected.
- [x] **Step 5:** e2e for picking and the keyboard list, budgets, SPEC §7, `pnpm check`, commit, open the PR.

**As built (2026-12-20):**

- `scene3d/control-plane.ts` draws the island's ground and hut as one merged mesh, like the other islands, and each part
  as its own mesh so it can be picked and selected. The arrow and the ring are children of their parts and share their
  material, so they turn orange with them (the adapter's `followers`). The beam, the glass, and its halo are `decor`:
  never picked, and left out of the part's pick box, or the apiserver's box took in a 46 unit beam.
- `flags.ts`: one merged mesh per flag, its pennant at `raised` of the pole (0.56 while in progress). The pennant is a
  triangle built by hand: three.js's `Shape` brought 6.8 KB of curves and triangulation.
- The beam turns, the ring turns, and the flags sway in `ambient`, so they stop with `Pause motion` and reduced motion.
  None of them moves a shadow.
- `packets.ts` says when a route's dot reaches the scheduler (`schedulerAt`); the arrow then turns once in 1.25 s.
- Part names show on the desk, and on phones only once the control plane node or a part is selected (`partsShown`).
- `describe node control-plane` and its panel exist now (`role=control-plane`, its four parts as Running pods). The
  object list and the 2D map gained the island as a node, so it is reachable without the 3D scene.
- Pick squares at 1280x800 home: apiserver 60, etcd 44, scheduler and controller manager 48; CKA and CKAD 52; every
  award 44 or more (`targets.test.ts`). With the reach, the lighthouse ground at home is mostly its rim; its name selects it too.
- The scene grew from 174290 to 176906 bytes. Draw calls and triangles at home went from 71 to 77 and from 40,726 to
  42,976 in the software renderer (limits 140 and 80,000).

### Task 8: The ship and its requests (#310)

**Status:** merged as PR #328 (2026-12-21).

**Decided with the go (2026-12-21):**

- The ship turns side-on to the pier during the last stretch. In the concept it stops the way it came, on many trips
  with its bow over the pier.
- It docks on whichever side it already faces (my feedback on PR #328): it used to pick one before it had finished
  turning, and could spin nearly all the way round at the pier. Only its berth has a fixed heading.
- A request leaves from where the ship was when the command ran, and its reply lands where the ship is by then. In the
  concept the reply lands on the water it just left.
- The ship also keeps off barges and piers: on wide screens some trips to the past islands went through a barge's place, and on
  upright phones the ship clipped a pier. It slides straight off a pier before it turns, and up to one at the end, so
  the path has a corner there, but the bow turns about as fast as the concept's: at most 17 degrees a frame, against 15.
- The ship goes where the selection is, or to the island of the pod you're inside, else to its berth. Since #386 it stays where it is with nothing selected.
- The strings of lights don't move, so `Pause motion` and reduced motion leave them on.

**Files:** create `src/lib/scene/sail.ts` and its test, `scene3d/ship.ts`; modify `packets.ts` (both), `motion.ts`,
`Scene3D.tsx`, `labels.ts`.

**Interfaces:**

- `sailPath(from: Vec3, to: Vec3, islands: { at: Vec3; radius: number }[]): Vec3[]` (26 points) and
  `sailMs(length: number): number` (`min(3600, 900 + 38 * length)`).
- `kubectlPoint(layout)` becomes `kubectlPoint(ship: Vec3): Vec3`: 5 above the ship, wherever it is.

- [x] **Step 1: failing `sail` tests:** for every pair of docks in both arrangements the path stays outside every
      island's radius times 1.62 and the lighthouse's 15, and the bow turns about as smoothly as the concept's.
- [x] **Step 2: failing tests for interruptions** (Review Focus 5): a new selection mid-sail leaves from where the
      ship is; crossing 900px or turning a phone puts ship, containers, and cranes in the new layout at once; leaving a
      pod or going home sends it back to its berth.
- [x] **Step 3: build** the ship, its wake, its `you` label, and the light strings; packets and heartbeats use the
      routes we have with the new end points. A packet that started keeps its start when the ship moves.
- [x] **Step 4:** the route table test (`packets.test.ts`) passes unchanged but for `kubectl`'s place. Budgets, SPEC
      §7, `pnpm check`, commit, open the PR.

**As built (2026-12-21):**

- `sail.ts` pushes a straight line out of every round (island, lighthouse, pier end, barge) and smooths it. A line through
  the middle of something could end up half on each side, so it also tries one bent left and one bent right, and keeps
  the shortest that crosses nothing. The tests sail all 42 trips in both arrangements from every earlier port.
- A trip undone while the ship still slides off its pier goes straight back, and a short trip turns evenly from how the
  ship lay to how it will lie: following such a path swung the bow up to 31 degrees a frame. The ship also keeps off
  the raft, for when a planned project puts one behind the lighthouse.
- `ship.ts` draws the hull by hand (no three.js curves), and its wake as one instanced mesh whose patches fade by
  themselves, as the smoke does (`fading`). `lights.ts` draws all the strings in two draws.
- Scene3D's `steer` sends the ship on a new selection, on stepping in or out of a pod, and when clones move. A rebuilt
  scene (a turned phone, 900px) puts it at the right dock at once; any other resize lets it sail on.
- `viewBottom` is gone: requests no longer leave from the bottom of the view.
- The scene grew from 176906 to 179989 bytes, after one shared `shining` replaced six copies of the glow's material.
  Its budget is 180000, not the measured size plus 1 KB: past 180000 we decide first. Draw calls at home are 79 and
  triangles 44,761 (limits 140 and 80,000).
- At 320px there's no room for the `you` label beside the lighthouse's name, so it stays hidden. At 812x375 the chips
  cover the ship's stern.

### Between Tasks 8 and 9: take the helm (#329)

**Status:** merged 2026-12-22 (PR #330, with the new ship, #331). The design is in issue #329: visitors steer the ship themselves.

**Decided with the go (2026-12-21):**

- Taking the helm brings the camera as close as a selected island (49, or 53 on an upright phone), then it follows.
  From closer in it stays where it is.
- The lighthouse has no `Dock`: it has no pier. Past islands have one, where the ship already stops.
- Commands that select nothing (`get pods`) leave the helm alone. `cluster-info` and stepping inside a pod end steering.
- After leaving the helm the ship stays put. Since #386 going home never moves it, nor does clearing a selection.
- Turning a phone or crossing 900px rebuilds the scene: steering ends, and the ship is at its dock or berth.
- Taking the helm closes the details, which on a phone would cover the buttons.

**Changed after trying the preview (2026-12-21):**

- The camera goes behind the ship from any view and looks along the bow. It kept the angle it had, so from above there
  was no seeing ahead. Steering is from the bow now, not the screen: W ahead, A and D turn, S backs up.
- The right mouse button (two fingers on touch screens) looks around, and letting go returns behind the ship.
- `Dock` stands over its pier with its own look, a key cap on a mooring post, instead of among the buttons.
- Taking the helm at an island also clears its selection, on every screen: the ship is about to leave it.
- `Boost`: Shift or a round hold button, 1.7 times the speed. Hold only: five taps on Shift open Windows' Sticky Keys.
  The turning speed stays, so the view never spins. No fuel or cooldown, which would only get in the way of exploring.
- The ship is a small feeder ship (#331), approved from a mockup: at the helm we look at its stern, which was a blank
  box. It's as long and wide as before, so nothing about steering changed. Two containers, not the mockup's three, which
  hid the view from the bridge. The windows and the name are unlit material, since the stern is always in shade.
- Looking around works while boosting. OrbitControls slides the view instead of turning it while Shift is down.
- By hand the ship sails over a barge that's under water. They counted as solid, so every live island had a stretch of
  open water that stopped the ship. By itself it still keeps off them, since a run can raise one on its way.
- A held pointer turns on the ship's searchlight, so we see where it steers to while the ship still turns. Tried as
  mockups first and dropped: a line to a ball (flat), a buoy at the pointer (it slides over the water, so the ship seems
  to chase it), buoys along the course (in the way), and the course lit on the water. The keys have no spot, so no light.
- `Close` on a phone keeps the selection, the view, and the ship, as `Hide` does on the desk. It cleared them (Task 2),
  so a tour of the islands started over after each one. `About` goes home, and so does a second Esc.
  The selected name goes above the buttons where there's no room under them (320x568).

**Files:** create `src/lib/scene/helm.ts`, `scene3d/helm.ts` (a lazy chunk), `scene3d/searchlight.ts`, `scene3d/HelmButtons.tsx`,
`scene3d/DockPrompt.tsx`, `scene3d/BoostButton.tsx`, and their tests; modify `sail.ts`, `ship.ts`, `Scene3D.tsx`, `pick.ts`, `types.ts`, the budgets, SPEC, and ADR 0014.

- [x] **Step 1: failing tests for the steering math:** speed and heading, sliding, the harbor's edge, the dock in
      reach, and seeded random runs in both arrangements that check the hull on every frame.
- [x] **Step 2: sailing from any spot:** each random run ends with a dock at every island, and the hull touches nothing.
- [x] **Step 3: the lazy chunk, the buttons, and the scene,** with component tests for focus and keys.
- [x] **Step 4: budgets** from measured sizes: `helmBytes`, and `sceneBytes` (ask above 185800).
- [x] **Step 5: e2e** by keyboard, mouse, and touch, then the docs, `pnpm check`, and the PR.

**Done differently, and learned:**

- The ship's own way around (`sailPath`, #310) only works from a dock or the berth: from odd spots it got stuck or
  touched a pier. From the helm it searches over places and headings instead (A*, usually 10 to 50 ms, once per trip).
  Where there's no room to turn it first backs out the way it came in.
- The hull is checked exactly (separating axes). Points sampled along it let a pier's corner slip between two of them.
- Wide random runs found what the first ones didn't: one trip in thousands grazed a pier between two samples. Before
  changing the steering or the harbor, run more seeds than the committed two: `HELM_SEEDS=30`.
- The bow turns at most 1.2 radians a second: the camera turns with it, and faster was dizzying.
- At the helm the camera has no damping: a drag's leftover speed kept pushing the view off the bow after it let go.
- CI's Chromium dashboard job ran into its 15 minutes on two slower runners (their warm-up took 1.65 s, not 1.07): it
  runs in four parts now, and WebKit's in three.
- A browser install ran for 14 minutes on a slow package mirror: after 2 minutes it now tries Ubuntu's own.
- `Dock` has its island as hidden text in the button, not as an `aria-label`: axe wants the visible words in the name.

### Between Tasks 8 and 9: the beam and the cursors (#332, #333)

**Status:** merged 2026-12-22 (PR #334). The acceptance criteria and test approach are in the issues.

- [x] **Step 1: designs:** drawings of the cursor set and mockups of the beam, before and after. Nothing is built
      until both are approved.
- [x] **Step 2: failing tests,** then the beam: its shape, turning, and rest.
- [x] **Step 3: failing tests,** then the cursors: which one shows when, and the searchlight still in its place.
- [x] **Step 4:** 3D e2e, screenshots at all sizes, budgets, SPEC, `pnpm check`, and the PR.

**Decided (2026-12-22):**

- The beam lights the harbor it passes. The other choice was the same beam lighting nothing.
- It turns clockwise from above, as lighthouses usually do. It turned the other way before.
- All five cursors as drawn. The cap has a small arrow, so it's clear which spot a click picks.
- The 3D scene's limit goes up, to the measured size plus 1 KB.
- Custom cursors ignore a visitor's larger system cursor, and a page can't tell. So whoever asks for more contrast or
  forced colors keeps the normal ones, and so does a container's inside, until Task 9 redraws it.

**As built:**

- The light is no three.js light, which would mean other shaders for everything and a check in every pixel: each solid
  material adds the beam in its own shader (`sweep.ts`). Things don't shade each other from it.
- The searchlight and the beam share one haze material (`haze.ts`). The searchlight looks as before.
- Measured on our computer's GPU at 1920x1080 and twice the pixels, while the view turns: about 2.7 ms a frame, 2.45
  before, and no late frame in either. Not measured on a phone.
- Names keep their contrast while the beam turns: 6.8 or more, at 1280x800 and 375x812. The exception is `you` on
  phones, which lies over the ship's white bow, as it did before.

### Task 9: Inside a container (#311)

**Status:** done, merged 2026-12-22 (PR #336). The same PR first fixes the six 3D tests
that main's CI for PR #334 passed only on a retry (#335).

- [x] **Step 0: the flaky tests (#335):** reproduced with frames slowed by 250 ms, at the lines CI had. `still` and
      `inRoom` count frames, the long tests wait for fewer, and those with motion have 90 s instead of 30. Slowing the
      whole file found fourteen more tests near the limit. Loading the scene gets 15 s: beside two other pages it took over 5.
      No check dropped, no retries added.
- [x] **Design:** mockups on the real page at every size. Chosen on 2026-12-22: the plain dark doorway, as in the concept.
      With the harbor's dusk behind it the life ring seemed to float, and a container usually opens on one side only.
- [x] **Step 1: failing `room.test.ts`:** the same objects and commands as today at the concept's places; no two
      labels overlap at 320x568, 375x812, 812x375, and 1280x800.
- [x] **Step 2: build** the container's walls, doors, and floor, the app box in the pod's status color, the board, the
      safe, the life ring, and the barrel with its logbook, with links to the app box. Redraw the 2D room to match.
- [x] **Step 3:** the interior e2e passes, with `exec`, Esc, the crumbs, and `Leave` on phones. The room stays its own
      chunk (budget 1,180: set it to measured plus 10%). `pnpm check`, commit, open the PR.

**As built (2026-12-22):**

- The harbor cursors work inside too (approved with the design). For more contrast the normal ones stay.
- The room has no light of its own: a new light compiles every shader again. The sun moves to over the left shoulder
  inside, and back on leaving. The walls face inward only, so a camera turned outside looks through them.
- The camera may tilt to 1.3 inside, not 1.25: the approved view is at 1.27, so the glide would have ended in a jump.
- The flat room is the 3D one projected (`see` in `ClusterMap.astro`). Its labels drop the pod's name when it's drawn at
  under 30 pixels a unit (`data-tight`): with the terminal open at 1024x700 two of the longest names ran together.
- CI found two more on the flat map: Linux draws the letters about 6% wider, so two names touched at 812x375, and the
  safe's target was 42px on a sideways iPhone 15. The wide view lost its empty margins, which draws everything about 25%
  larger, and the test draws the names as wide as Linux does.
- Fixed from the review: the flat life ring's focus was almost invisible (it gets a circle around it), and the flat app
  box went black in a game phase like CrashLoopBackOff (it shows as pending, as in 3D).
- The board and the safe are under 3:1 against the walls and the floor, as approved. Each has its name over it, and the
  chalk and the dial pass 3:1.
- Asked for on the preview: the opening view stood 1.4 times as far back as the concept's, and now stands a tenth further
  than it. The object whose details show is 15% larger, which we had missed. The container is 22 units long, not 34
  (the concept's is 13, whose end would show in tall windows), with cargo along both walls. The camera backs out at most
  half as far again as the opening view, not to the harbor's distance.
- Also asked for: a heartbeat draws 60 frames a second while it flies, not 30, and a picked object grows up from the
  floor, not through it.
- Asked for, and chosen from a rough version: a small gull carries each heartbeat, in place of the green ball. A gull
  every 6.5 s takes 4.5 s to cross (the ball: 1.8 and 0.9), so it doesn't distract (ADR 0014, rule 6).
- Room chunk 2319 bytes (was 1073), limit 2462. The scene is 187319 of 187500.

### Task 10: The arrival (#312)

**Status:** merged 2026-12-22 (PR #337).

**Design (approved 2026-12-22 on a playable mockup).** The arrival is the loading screen. It starts inside a container
on the ship, whose four door locks open as real loading steps finish, then the doors open and the camera flies out.

- **Locks:** 1 when the page opens (`Scheduled`), 2 when the 3D code is here (`Pulled`), 3 when the harbor is built
  (`Created`), 4 when its first frame is drawn (`Started`). A lock turns in 220ms and waits for the one before it.
  Handles are short enough that no two overlap in any of the 16 combinations.
- **Then** the doors open in 0.6 s and the flight takes 2.2 s. Nothing else is added to the loading time.
- **Limit:** 15 s, since it's a loading screen: a slow network isn't a failed one. After 6 s the event says
  `still pulling image "harbor"`. Past 15 s the map shows, and 3D takes over if it arrives.
- **Ends at any point** on `Skip`, Esc, or a command. A failed download, start, or data file shows the map at once. A tab left
  and come back to ends it. Repeat visits, `?run=`, and reduced motion never get it and keep the 6 s hold.
- **Desk:** the events card bottom left, `Skip` bottom right, only my name and role besides (`Plain view` and `Resume`
  too until #359).
  **Phones and upright tablets:** one line with the latest event and `Skip`; the row of buttons stays usable.
- **First paint:** the container is an SVG in the page, drawn at build time from the same faces as the 3D one
  (`lib/scene/cell.ts`), so 3D takes over from it unseen. Its light is baked in: a new light would compile every shader again.

**Files:**

- Create `src/lib/scene/cell.ts` (the faces), `src/lib/scene/cell-drawing.ts` (the SVG, build time only),
  `src/lib/scene/arrival.ts` (names and times), `src/lib/state/arrival.ts`, `src/components/cluster/Arrival.astro`,
  `scene3d/flight.ts` (its own chunk), and tests.
- Remove `lib/scene/boot.ts`, `lib/state/boot.ts`, `scene3d/boot.ts`, and their tests.
- Modify `hold.ts`, `load.ts`, `Scene3D.tsx`, `ship.ts`, `ClusterStage.astro`, `index.astro`, `tokens.css`, budgets, SPEC §9.

**Interfaces:**

- The head script (`HOLD_SCRIPT`) decides, since it runs before the first paint: `<html data-arrival="loading">`, later
  `"opening"`, and `data-locks` (1 to 4). It owns the end too, so `Skip` and Esc work before any island: it listens for
  `arrival:end` on the document and answers with `arrival:ended`.
- `$arrival: 'off' | 'loading' | 'opening' | 'done'`, `startArrival()`, `arrivalEvent(reason, message)` (each reason once),
  `endArrival({ closing? })` (safe at any point, twice too).
- The session key is `arrived`, written when it starts. Storage that throws counts as not seen.

- [x] **Step 1: failing tests** for the head script (each reason not to arrive, Skip, Esc, 15 s, coming back, focus), the
      state (order, once each, gaps, patience, closing lines, every end), the loader (each failure), and the faces.
- [x] **Step 2: the state, the drawing, and the overlay**, with a polite log.
- [x] **Step 3: the flight** in its own chunk, and the old boot out.
- [x] **Step 4: e2e:** first visit, reload, `?run=`, reduced motion, no WebGL, Skip by mouse and keyboard, a command, offline
      chunk, a failed data file, phone, and axe on the overlay. Lighthouse: LCP and CLS no worse than `main`.
- [x] **Step 5:** budgets, SPEC §9, the old boot out of every doc, `pnpm check`, commit, open the PR.

**As built (2026-12-22):**

- The 3D scene got 0.6 KB smaller without the boot (186667 of 187500), so the limit stays. The flight is a chunk of its
  own, 3710 bytes, limit 4110. The drawing adds about 6 KB gzipped to the page's HTML.
- Timed on a computer with a GPU (one run each): the harbor is there after 4.1 s on 50 Mbps and 6.6 s on slow 4G, of
  which 2.8 s are the doors and the flight.
- Locks wait in line, each counted from when the one before really opened. With a timer each, a page busy building the
  scene ran two late ones together, or the 4th before the 3rd.
- `Skip` takes the visitor to the harbor as a repeat visit gets it. A phone with no usable GPU sees the container for a
  moment, then the flat map: only the loader finds that out.
- The flight's frames count for the sharpness (a slow scene draws fewer pixels from the start), not for the low-fps check.
- The review found that a button tapped on a phone mid-flight took its view from the camera on its way out, and that `Skip`
  waited for the flight's code. Both fixed, with tests that fail without the fix.
- A test that installed the clock before the page drew the whole flight on a timer, and CI's WebKit then answered seconds
  late. Such tests now start after the arrival (`arrivedBefore`).
- Also fixed: on wide screens the header's second line covered `Try 3D again` in the 3D notice, on `main` too.

### With Task 10: a cursor for every control (#338)

**Status:** merged 2026-12-22 in Task 10's PR (#337). The acceptance criteria and test
approach are in the issue.

- [x] **Step 1: designs:** [`harbor-cursors.html`](../concepts/harbor-cursors.html), all 20 as drawn.
- [x] **Step 2: failing tests,** then one list of what each control does and its cursor (`lib/utils/cursor.ts`).
- [x] **Step 3: failing tests,** then every page, with text, disabled, and waiting states.
- [x] **Step 4:** e2e, budgets, SPEC, and `pnpm check`.

**Decided (2026-12-22):** no browser cursors anywhere on the site, each one shows what the control does, and they
replace the rule of #333 that buttons, links, and text keep the normal ones. More contrast and forced colors still do.

### Tasks 10a to 10c: the bay (#339, #340, #341)

**Design:** [`stage-8-bay-design.md`](stage-8-bay-design.md), with the mock, `docs/concepts/bay-mock.patch`. "As the mock"
means its numbers. Added 2026-12-22, after I sailed the mock. **Status:** approved 2026-12-22, with the bottle's text and the limits.

**For all three:** scenery and animals are pure rules in `src/lib/scene/` and drawing in `scene3d/`. Randomness comes in as
a `random: () => number` and time as `dt`, so every test can repeat. Colors are `--scene-*` tokens. Each PR attaches
pictures beside the mock at 1280x800 and 390x844.

#### Task 10a: The bay (#339)

**Files:** create `src/lib/scene/bay.ts`, `scene3d/bay.ts` (a lazy chunk), and tests; modify `lib/scene/helm.ts`,
`scene3d/helm.ts`, `sea.ts`, `build.ts`, `camera.ts`, `ship.ts`, `Scene3D.tsx`, `palette.ts`, `tokens.css`,
`check-budgets.mjs`, the budgets, SPEC.

**Interfaces:**

- `bayOf(layout: SceneLayout): Bay` with `shore(angle)`, `spot(angle, share): Vec3`, `ground(x, z): number`,
  `past(x, z): number` (how far past the last buoys, `-1` inside), `finds`, `rocks`, `solids`, `lanes`.
- `createWaters(layout, risen, { bay?, movers? })`. `movers: () => readonly Circle[]` are the moving solids of 10b,
  `Circle = { x, z, r }`. Without a bay it is today's water.
- `buildBay(...)` returns `{ group, step(dt, ship), dispose() }`; `buoys.push(ship, dt)` moves them.

- [x] **Step 1: failing tests for the shape,** in both arrangements: every island, pier, barge, and trip lies inside the
      shore; no find or rock overlaps another, a lane, or the opening; `ground` is 0 at sea and rises inland.
- [x] **Step 2: failing tests for the water:** seeded random runs along the shores and at every solid, with the exact hull
      on each frame (`HELM_SEEDS=30` before the PR). The bow at full boost straight at each one stops short. Until 10c
      the opening is closed at the last buoys.
- [x] **Step 3: failing tests for the way home:** from 200 random spots in the bay the ship reaches every dock, and no
      step of the search runs past 8 ms of work before it hands back (counted in nodes, not in time, so it can't flake).
- [x] **Step 4: the camera:** tests that it is over `ground` by 2 at every spot along the shore, in every direction.
- [x] **Step 5: draw it** as the mock: land, sky, sun, buoys, finds, brick lighthouse. It loads after the first frame and
      fades in. Tests: a failed chunk leaves today's harbor; a rebuild (turned phone) disposes everything.
- [x] **Step 6:** 3D e2e (sail to a shore, a command from there, reduced motion), contrast from screenshots, frame times
      against `main`, budgets, SPEC §7, `pnpm check`, the PR.

**Done differently:** `createWaters(layout, risen, bay?)` takes the bay as a third argument, and `movers` waits for 10b. The way home from
out in the bay uses a coarse map of it, then the exact search from the harbor's edge; it hands back every 1000 places it tried. The camera
rule became its own file, `land-view.ts`: sailing the real build showed the camera jumping over the lighthouse in one frame. The drawing is
five files (`bay.ts`, `bay-kit.ts`, `bay-land.ts`, `bay-sky.ts`, `bay-finds.ts`) plus `buoys.ts`.

**Measured (Chromium, 1280x800):** a frame at the helm takes 6.7 ms with the bay and 5.2 without on a GPU (7.5 and 6.4 at 2560x1300), and in
software 191 against 144 ms. At home it draws 131 calls and about 75,000 triangles
(limits 140 and 80,000), which took drawing the woods, shore, and sea in pieces, since only the ones in view are drawn. 10b has
little room left there. In software the time between idle frames grows more, since the loop rests in proportion.

**From the review:** the sea and the sky go with the view and not the ship (a ship left far out took them from the harbor), the sky
no longer hides the furthest hills, taking the helm again by a shore keeps the camera's distance, the camera clears the village's
roofs, and the bay is built and a trip planned in smaller parts. Left alone: after leaving the helm a visitor can still turn the view
into a hill, and at the helm the camera can brush a pine.

**From the tests:** steering with 30 seeds found a spot by the wreck from which the trip home backed along its whole way in, far too
fast; it now takes the few moves that get it clear. Without a GPU the bay's shaders hold the page up for about half a second more
once, so a test that must catch a packet in flight waits for `inTheBay`. On Windows, Playwright's WebKit hung for 15 s on a page's
first WebGL call in 2 of 592 tests, before any of our scripts loaded; 20 repeats passed.

**Also fixed:** the arrival's doors lost their shine in a built site, where the build writes `#ffffff` as `#fff`.

### Tasks 10d and 10e: the islands and the booth (#343, #344)

**Design:** [`stage-8-islands-design.md`](stage-8-islands-design.md), with the mock, `docs/concepts/islands-mock.patch`.
"As the mock" means its numbers. Added 2026-12-23 and done before 10b, whose animals need to know where the islands are.
**Status:** approved 2026-12-23, and both merged that day, with PR #345 and PR #347. Each PR attaches pictures beside the mock at
1280x800 and 390x844.

#### Task 10d: The islands (#343)

**Files:** create `scene3d/landmarks.ts` and `scene3d/groups.ts` (one lazy chunk), `lib/scene/groups.ts`, `lib/content/landmarks.ts`, and tests; modify `lib/scene/places.ts`,
`layout.ts`, `sail.ts`, `bay.ts`, `labels.ts`, `scene3d/islands.ts`, `camera.ts`, `control-plane.ts`, `cranes.ts`,
`pod-motion.ts`, `flight.ts`, `pick.ts`, `Labels.tsx`, `Scene3D.tsx`, the content schema and `src/content/`, `tokens.css`,
the budgets and `check-budgets.mjs`, SPEC §7, `docs/content-guide.md`.

**Interfaces:**

- `placesOf(nodes: { name, role, cordoned }[]): Map<string, Place>`, newest first as the snapshot has them. `Place` gains `front` and `side`.
- `landmark` in the content: one of the drawn names, default `office`.
- `onScreen(object, camera, width, height)` is `undefined` for anything behind the camera.

- [x] **Step 1: failing tests for picking:** a small thing behind the camera never picks, and one in front picks only over its
      own island. From each island's view, a grid of points finds that island, its things, or nothing.
- [x] **Step 2: failing tests for the places:** by role and age, no overlaps, also with one more job of each role; barges,
      piers, `personal`'s deck, and the shore stay apart. Tests pinned to today's places are updated, each with its reason.
- [x] **Step 3: failing tests for the ship:** every trip from every earlier port, and `HELM_SEEDS=30` for the helm and its docks.
- [x] **Step 4: the camera and the arrival:** the lighthouse island is all in the free part of the page from 320 to 2560 wide;
      the arrival's camera never turns back.
- [x] **Step 5: names and cranes:** failing tests that certificates always have a label and a part has one only when pointed
      at, focused, or selected (it or the island), at desk and phone sizes. A container has its place's angle at the end of a lift, and its barge's at the start.
- [x] **Step 6: draw it** as the mock: the islands and yards in the scene, the landmarks and group lines after the first picture.
      A failed chunk leaves plain islands. Raw colors become `--scene-*` tokens.
- [x] **Step 7:** 3D e2e, contrast from screenshots, frame times against `main`, budgets, SPEC, `pnpm check`, the PR.

**Learned from the mock:** a crane and its barge must be on the same side of an island. At radius 12 a past island's dock
touched it, and 11 is right. The fog has to thin out with the camera's height, or the view from above is gray. The ship's
berth must point at the sunset, or the arrival swings around. A container's turn on a crane goes the short way, relative to
its place.

**Changed while building:** containers are 1.2 times their size as the design says, where the mock still drew them at
today's. The raft moved with the islands. Trips are longer, so the ship takes longer for them (never over 5.5 units a frame), and at
the helm it turns a little slower. The view from above goes out to 520 and slides, so the past islands and their lines are under the
header no more.

**Changed after the first build (approved 2026-12-23):** the containers went from a yard in front of the landmark to a six-sided
quay beside it, islands grew from 13.3 to 15.5 (past ones from 11 to 12.8), and `scene3d/grounds.ts` fills the rest of each one
([design §3](stage-8-islands-design.md)). `landmark-kit.ts` has the colors both files share. A past island's mooring now follows its
buoys: at the new size the ship lay on one. An island grows when it gets an eighth project of its own, by half for eight to ten.
`northeastern`, the closest to the lighthouse, has no room for that and would then stand further out, so give it a new place first.

**From the review and the tests:** a click went through a landmark to what was behind it, even to the ship, which took the helm.
Now nothing shows through one, and past an island's crane or trees a click finds only what stands on that island. A link to an
island left the camera at home on a desk. With three more jobs at once, trips would brush the lighthouse's rock and a barge, so
check the trips again when that day comes; with one more of any kind they're clear.

**Found on the preview:** a page left open across a deploy got stuck against the container when it stepped
inside a pod, since the deploy removed the room's file. It now reloads once and steps inside (#346, `lib/state/reload.ts`). CI's
Firefox has no WebGL2 and skips every 3D test, so check 3D changes in Firefox by hand (`tests/e2e/CLAUDE.md` says how).

#### Task 10e: The booth (#344)

**The hello (chosen 2026-12-23):** "Hi, I'm Sohan! You made it to my island. Take a postcard or my resume, or just look around."

**The notice board (approved 2026-12-23):**

- Looking for: my next role in DevOps, cloud, or full stack (shown while the profile's `openToWork` is on)
- Studying for: the CKAD. I have my CKA. (from `certifications.yaml`)
- Building: this harbor, one island at a time
- Based in: the San Francisco Bay Area (from the profile)
- Off the clock: watching F1 and playing video games

**Files:** create `scene3d/booth.ts` and `scene3d/BoothCard.tsx` (lazy chunks), `src/content/booth.yaml` with its schema,
`src/lib/content/route.ts` (the short resume's stops), and tests; modify `Scene3D.tsx`, `pick.ts`, `ObjectList.tsx`,
`scene3d/helm.ts`, `lib/contact/`, the service commands in `lib/commands/`, the snapshot, budgets, SPEC,
`docs/content-guide.md`.

**Interfaces:**

- `routeOf(experience, education, profile): Stop[]`, newest first, `Stop = { when, where, what, points }`.
- `$booth: 'hello' | 'postcard' | 'resume' | 'now' | undefined`. **Everything that moves the camera clears it,** in one place.
- `useContact()` holds the sending that `ContactManifest` has now, for both forms.

- [x] **Step 1: failing tests for the content:** the schema, and the stops from fixtures.
- [x] **Step 2: the contact code** moves into `useContact()`. Today's form and its tests pass unchanged.
- [x] **Step 3: failing component tests:** each card, the postcard sent, invalid, offline, and refused, focus in and back.
- [x] **Step 4: failing e2e for the ways in and out:** the stall, the list, the command; `Leave the booth`, the helm (whose
      camera backs out to its own distance), stepping inside, a command, Esc, a turned phone.
- [x] **Step 5: draw it** as the mock, with my words in place of the placeholders. Every plank and button names its harbor
      cursor (`cursors.test.ts`).
- [x] **Step 6:** axe on every card at desk and phone sizes, budgets, SPEC, `pnpm check`, the PR.

**Learned from the mock:** the helm's camera only ever comes closer, so from the booth it must be told to back out. `newTab`
takes the address: spread without a call it does nothing, and TypeScript doesn't say so. The awning's shadow makes a face
far too dark, so I'm lit by a share of my own colors, not by one more light. An open terminal covers a tall card, so it folds.

**Changed while building:** the deck stands about 2.2 further out than in the mock, where it cut into the bigger island's quay. It's
solid for a ship steered by hand. The booth fades by how far the view is zoomed out, not by its height: all the way out at the
usual tilt the camera is only 57 high, and the booth took the scene 25 triangles over its limit. With it gone from there, that
view draws 90,345, and the one from straight above 97,635 as it did before. One frame draws more as the booth comes or goes, since
the shadows are drawn again. In short windows
the signpost's planks move closer, and on a sideways phone they stand in three columns, or they'd hang over the chips.

**Limits:** the scene's file went to 190,000, the most agreed (measured 189,993), and the island's to 40,600 (measured 40,236) for the
command and its state. The booth is 6,671 bytes and its cards 5,746, each a file of its own.

**From the review:** the camera jumped to the counter, since its limit there held it from the first frame; `clear` under reduced motion
left it by the lighthouse; the first visit after a deploy reloaded the page but didn't come back; a postcard could be sent twice by looking
away while it was on its way; the `Say hi!` bubble took no clicks; hidden things on the counter did; with a skill filter on, Esc had to
be pressed twice; and a turned phone lost the focus. All have a test now.

**From my look at the preview:** the booth faded when the view was only turned at home, so it now fades by zoom alone (from 130 out, gone
at 145). My skin is a lot fairer (`#f4b48c`). The life ring hangs on a post: it floated in the mock too. A test finds anything loose.

The menu drew a focus box after a click: the focus moves there by script, so the card now remembers whether a pointer or a key came last.
The deck's posts ended level with its planks and flickered; a test looks for any two surfaces in the same place.

**From the existing tests:** a click just as the booth arrived could open it from anywhere, since it had no place before its first frame,
and the middle of the Service's ring inside a pod took no clicks. Turned around at home the harbor draws up to about 96,600 triangles
without the booth and 105,100 with it: the limits have only ever been measured from the first view.

**Seen on a phone:** with `personal` selected at 390px wide, the stall is just past the left edge, as the pier and the ship are, since the
camera frames the island. The object list and the command go there, and one drag to the right brings the stall into view.

#### Task 10b: The animals (#340)

**Status:** merged 2026-12-24 (PR #348).

**Files:** create `src/lib/scene/whale.ts`, `seals.ts`, `dolphins.ts`, `scene3d/animals.ts`, `scene3d/splash.ts`, and
tests; modify `scene3d/bay.ts`, `build.ts`, `__scene3d`, budgets, SPEC.

**Interfaces:** each animal is `step(dt, ship): Pose[]` plus `solids(): Circle[]` for the `movers` of 10a. `splash.ts` has
`ring`, `foam`, `drop`, `puff`, and `splash`, all from fixed pools, so nothing is created while sailing.

- [x] **Step 1: failing tests for the whale:** only comes up where its whole length is over open water and 24 or more from
      the ship; its body never jumps between frames; it's solid while up.
- [x] **Step 2: failing tests for the seals:** rest, turn, slide, under, look, climb, in that order. In the slide and the
      climb alike the nose leads: the way it moves and the way it faces differ by less than 90 degrees on every frame.
- [x] **Step 3: failing tests for the dolphins:** 1 to 3, gaps of 60 to 180 s of sailing, the same with and without boost,
      never closer to the hull than their own size, none while docked.
- [x] **Step 4: the fishing boat** steers around the ship and never pins it: a random run around it always gets free.
- [x] **Step 5: draw them** and the water effects as the mock. Fixed pools, checked by counting objects after 5 minutes.
- [x] **Step 6:** 3D e2e with `__scene3d.bay.call('whale')`, frame times, budgets, SPEC, `pnpm check`, the PR.

**Done differently:**

- `movers` are the third argument's (`createWaters(layout, risen, bay)`), and each animal keeps its own state instead of
  returning poses: `lib/scene/animals.ts` steps them all, and `scene3d/animals.ts` draws them in a lazy chunk of its own.
  Tests reach them with `__scene3d.bay().animals.whale.call()`.
- **The whale comes up at random where the visitor sees it.** At the berth that's an open spot in the home view, 60 to 210
  from the camera, before the haze takes it; while sailing, ahead of or beside the ship, 24 to 75 away. It keeps off the
  ways between docks and never comes during a commanded trip. With no room in view it waits a second and looks again.
  Between two visits it rests 35 to 75 s: the first 16 to 38 were too often (changed with the sound, #350).
- Two seals lie on sand, on `northeastern` and `mastercontrol`. The fishing boat has a stretch of the west side to itself.
- Dolphins came every 1 to 3 minutes of sailing at first, which hardly anyone saw, since visitors stop in between. Now the
  first come 8 to 18 s after the visitor sails and the next every 30 to 60 s, stops included, and only with room to leap.
- The animals keep out of each other too: a seal once came up inside the whale's flipper. A seal has its whole way in and
  out to itself from before it moves, and a fast ship has 1.5 s before it meets a whale's line, so the water shows it first.
  Parking at a dock counts as a trip, since nothing stops the ship then.
- Limits, agreed first: scene 190,400 bytes, helm 11,500, home 85,000 triangles. The animals' chunk measured 10,877
  bytes, over the 6 to 8 KB I expected; its limit is that plus 10%. A drop has 4 sides, which keeps a whole visit at
  84,300 triangles and 130 calls at 1280x800. A frame with the whale up takes 0.7 ms longer than without the animals.
- Main's CI was red after PR #347: planning the ship's way was cut into parts too long for a slow computer. Fixed here.

#### Task 10c: Losing the connection, and the bottle (#341)

**Status:** merged 2026-12-24 (PR #349).

**Files:** create `src/lib/scene/signal.ts`, `scene3d/signal.ts` (a lazy chunk), `scene3d/SignalWarning.tsx`,
`scene3d/BottleNote.tsx`, `src/content/bottle.yaml` with its schema, and tests; modify `helm.ts`, `HelmButtons.tsx`,
`DockPrompt.tsx`, `ObjectList.tsx`, `pick.ts`, `sail.ts`, `Scene3D.tsx`, the snapshot, `docs/content-guide.md`, SPEC.

**Interfaces:**

- `createSignal({ random })` with `step(dt, past)`, `skip()`, and
  `state: { phase: 'clear' | 'losing' | 'lost' | 'beam' | 'ride', left: number, homeward: boolean }`.
- `helmLocked: boolean` is true in `lost`, `beam`, and `ride`. **The helm itself checks it**, not only the button.

- [x] **Step 1: failing tests for the countdown:** 10 s, stops and runs back when the ship gets closer, a slow frame or a
      hidden tab never eats it, and the endings are 4 to 1 over many seeds.
- [x] **Step 2: failing tests for the locked helm** (the bug in the mock): in each locked phase the button, a click on the
      ship, W, arrows, Shift, `Boost`, and a held pointer change neither speed nor course. A key held through the ride does
      nothing after it until pressed again. The helm comes back to whoever had it, and to nobody else.
- [x] **Step 3: failing tests for leaving midway:** a command, Esc, `Pause motion`, a turned phone, and a hidden tab in each
      phase all end with clear weather, all names back, and the ship in open water.
- [x] **Step 4: draw it** as the mock: warning, weather, error, beam, ride. The warning is an alert that speaks once, not
      each second. Component tests for its texts and for reduced motion.
- [x] **Step 5: the bottle:** failing tests for the schema, `Read` in reach and its key, the click from afar, the keyboard
      list, focus in and back out, `Write back`, and Esc. Then the paper and the text I approved.
- [x] **Step 6:** e2e at desk and phone sizes, axe on both cards, budgets, SPEC, `pnpm check`, the PR.

**Done differently:**

- `createSignal` also takes whether the ship is heading home, since a trip by command counts as coming back, and has `locked()`.
  The open water past the buoys is its own file (`opening.ts`), so the bay's shape stayed as it was.
- The countdown flipped on and off each frame while a ship past the buoys headed home, saying "restored" over and over. While
  it heads home it doesn't start again.
- **The bottle's message has no store.** One more atom outside the startup code made the page's start 180 bytes bigger, so both cards
  take what they show from the scene's own state, and the page starts with 85 bytes less than before.
- On short screens (320x568, a phone held sideways) the paper covered half the helm's buttons and hid its own. There it takes the whole height,
  and the helm's buttons hide while it's open.
- The dark covered the harbor only, as agreed first. Seeing it on the preview I wanted the whole page black, and nothing but the harbor
  until the beam or the whale is done, so commands and buttons wait until then. The sun sets with the countdown instead of fading.
- Water showed behind the sun, since the sea went on to 900 and the sun stood at 535. The sea ends at 560 now, with the sun at its edge.
- The helm's camera stayed 62 behind the ship, but 35 after the whale's ride. I liked that better, so it's 35 everywhere (`HELM_AWAY`).
- Closing the bottle's message put the focus on my name, and the next key to steer drew a ring around it. After a mouse, or where nothing had
  the focus, it goes nowhere now; the keyboard still gets it back. The helm's buttons let go of a mouse's focus for the same reason.
- The sky followed the ship by the sea's cells, so the sun slid and jumped back while sailing. It follows smoothly now.
- `Write back` sent the ship home, since the contact form counts as a selection. By hand the ship and the helm stay.
- Limits, agreed first: scene 191,400 bytes (measured 191,096) and helm 12,000 (11,825). The signal's chunk measured 4,831 and the
  bottle's 1,487 (I expected about 1,200); each limit is that plus 10%. After the fixes they are 4,862 and 1,526. Animals went from 11,050 to 11,385, within their limit.
- `personal`'s view on phones is left for Task 11, as agreed.

### Task 10f: Sound, off by default

**Status:** #350, approved on 2026-12-24, in progress. The issue's text is in [the design](stage-8-sound-design.md) §12.

**Files:** create `src/lib/scene/sound.ts`, `scene3d/sound.ts` (a lazy chunk), `scene3d/sound-kit.ts`,
`scene3d/sound-harbor.ts`, `scene3d/sound-music.ts`, `scene3d/SoundButton.tsx`, `tests/e2e/sound.spec.ts`, and tests; modify `Scene3D.tsx`, the test hook's
types, `budgets.json`, `check-budgets.mjs`, `privacy.yaml`, SPEC, ADR 0014, `stage-8-design.md` §8, and the cluster's `CLAUDE.md`.

**Interfaces:**

- `createEars({ random })` in `lib/scene/sound.ts`, with `hear(now, harbor): Cue[]`. `harbor` is how things are now; a cue starts
  a sound, stops one, or sets a level. No Web Audio, no three.js.
- `startSound(context, read)` in `scene3d/sound.ts`, with `playing()` and `stop()`. It asks `read` for the harbor every 50 ms.
- `__scene3d.sound()` says what plays now, for the e2e tests.

- [x] **Step 0: first commit:** STATUS and this plan (10c merged), the design, the reference, and the flake fix: `arrived` in
      `scene3d.spec.ts` waits with `FRAMED`. Proof, with each frame blocked for 1 s on the way home: the old wait failed at the line CI had, the
      new one passed. Slowed from start to end the test ran out of its 90 s, so it asks the page once instead of nine times: 66 s now.
- [x] **Step 1: failing tests for the rules:** each row of design §3 starts and stops when it should; two cranes at most; nothing starts
      twice; motion off; hidden; inside; the booth; the storm up and down with the countdown; silence in the black; both rescues,
      skipped with Esc too; the music comes back after the ride's tune; whatever leaves midway leaves nothing playing.
- [x] **Step 2: failing tests for the switch:** off by default, `aria-pressed`, the stored choice, storage that throws, no Web Audio, a
      chunk that fails to load, turned off again while it loads, and a returning visitor whose first click or key starts it.
- [x] **Step 3: the sounds** as the reference has them, with the crane timed from `LIFT_MS`. Measure each one offline against the
      reference: peak and loudness within 1 dB.
- [x] **Step 4: wire it in.** If the scene needs more than 192,500 bytes, stop and ask.
- [x] **Step 5: e2e** at desk and phone sizes: no sound chunk before the click, on, off, remembered, keyboard, hidden tab, flat map, axe, and
      the row at 320. Find out first whether CI's WebKit has Web Audio: Playwright's WebKit on Windows has none, and there the test
      checks that no switch shows.
- [x] **Step 6:** budgets, SPEC, ADR 0014, the privacy line, `pnpm check`, the review, the PR. I listen on the preview.

**Notes:**

- A second flake turned up in WebKit while this ran: the ship's test picked an island before the page knew that motion was on again.
  It waits for `Pause motion` now. With the change told 1.5 s late, the old test failed at the same line and the new one passed.
- The review found three things, fixed: a loop stopped while it still faded in would have clicked, the message that the sound
  isn't available was out of sight on phones at the booth, and the first click counts now too, for Safari.

### Task 11: The flat harbor (#313)

**Files:** modify `ClusterMap.astro` (split: `FlatIsland.astro`, `FlatControlPlane.astro`), `map-sync.ts`, their
tests.

**Design (approved 2026-12-25, from mocks over the real page):** the concept's flat map, with these differences.

- **Order from the 3D harbor** ([islands design](stage-8-islands-design.md) §7): work on the left with the newest further up,
  education upper right, `personal` lower right, past places furthest out (wide) or on top (upright). By role and date, never by name.
- **Bigger pods, closer rows on phones:** pods stand 26px apart at 375x812, where the concept has about 18px.
- **Added:** gold flags inside the island's edge, the kubelets' huts, and a barge while replicas wait (on the outer side; on
  phones in front, with the name under it). The ship lies on the island's inner side, and fades out and in, since a straight
  line would cross land.
- **Drawn small,** names drop their second line (`Ready, 2 pods`). Inside a pod nothing changes.
- **Under 24px** pods stay links, and the island's details list the same ones (WCAG 2.5.8, equivalent): 360x640, 320x568,
  844x390, and 1024x700 with the details open.

- [x] **Step 1: failing tests:** the map draws every node, pod, part, and flag from `sceneLayout`, each a real link
      with a name; phases, stacks, barges, filter, selection, and the ship's dock follow the stores.
- [x] **Step 2: draw it** as the concept's flat map for both arrangements: sea, islands, yards, containers, lighthouse
      island, light strings, ship, and names. It fits the free area beside open cards.
- [x] **Step 3: check** without JavaScript, with WebGL off, after a lost context, and in print. Targets at least 24px
      with room around them (WCAG 2.5.8).
- [x] **Step 4:** e2e on CI's GPU-less browsers (they see this map), `pnpm check`, commit, open the PR.

**As built (merged 2026-12-25, PR #353):**

- `flat-plan.ts` and the layout's `Plan` are gone: `layout.ts` is the 3D scene's alone, and `flat.ts` has the map's spots. More nodes
  than places go in rows of two below, and the view grows, in place of the rings and the search for room for barges.
- A node with more than seven pods of its own gets smaller pods, not a bigger island.
- The ship lies under a past island's name on wide screens, where the neighbor's barge comes up on its inner side.
- At 1024x700 and less with the details open, the four upper names didn't fit in a row: the past ones move a line down and inward.
- Past islands' pods fade by their fill only. On the lighter ground their outline is what gives them 3:1.
- Flags past the usual spots (four certificates, five awards on an island) fly around the island's edge, and the build fails if that's full.
- Barges are no longer in anything's link: axe found words on screen (`unscheduled`) that the island's name didn't have.

### Task 12: Plain view, share cards, and icon (#314)

**Files:** create `.github/scripts/harbor-picture.mjs` (beside `og-cards.mjs`), `src/assets/harbor.webp`,
`src/components/plain/HarborPicture.astro`; modify `src/pages/plain/index.astro`, the share card template, `public/og/`,
`public/favicon.svg`, `SiteMark.astro`, the README picture, SPEC §3 (the `assets` folder) and §5.

**Design (approved 2026-12-25, from mocks over the real pages):** the picture framed and as wide as the page's column (edge to edge on
phones); cards with the harbor behind all of it, in place of a strip, with narrower text so that nothing runs into the island; the
icon with an orange outline. Added on the same day: an `About` link and smooth scrolling on the plain view (#355).

- [x] **Step 1: the script** opens the fixtures build on a GPU, hides the cards and names, and saves the harbor at
      2400x900. The file is committed. Running it again gives the same picture.
- [x] **Step 2: the plain view** shows it on top through `astro:assets` with width and height, sizes for 320 to 2560,
      at most 60 KB on a phone and 160 KB on a desk, `alt="The cluster drawn as a harbor at dusk"`, and not in print.
      Failing e2e first: the picture has a size before it loads, `/plain/` still runs no scene code.
- [x] **Step 3: share cards and icon:** orange hexagon, the harbor in place of the hex strip. `pnpm og`.
- [x] **Step 4:** Lighthouse on `/plain/` at 90 or more on mobile, `pnpm check`, commit, open the PR.

**As built (2026-12-25, merged as PR #356):**

- The picture is 172 KB in the repository and 7 to 55 KB on the page. Lighthouse mobile on `/plain/`: 95, 96, and 99, layout shift 0.
- The cards are JPEGs of about 100 KB: as PNGs with the harbor they were over our 200 KB. A title over 40 characters has smaller
  type, so none is cut and the text keeps 24px from my name and the address.
- `About` is the first section link and is marked at the top of the page. A click scrolls there; a link from another page lands at
  once, since only a click's own scroll is smooth. With reduced motion nothing scrolls smoothly.
- A link that was only just focused still gets to its section: only a click's own scroll is smooth, or Chromium drops the jump.

### Bug fix before Task 12a: Dock covers Boost at the helm (#357)

Found in CI on PR #356 and merged on 2026-12-25 as PR #358, in its own PR (`fix/stage-8-dock-over-boost`). Only where `Dock` stands changes, not how it or `Boost` looks.

- [x] A failing test that puts the pier's point all over the picture, with the details open and folded.
- [x] `Dock` and `Read` go by where `Boost` really is.
- [x] The four "fits its buttons" tests repeated without retries (Chromium five times, WebKit twice).

### Task 12b: A compact header and three small groups at the bottom (#359)

Decided on 2026-12-25, before Task 12a: the harbor is calm, the controls under it aren't. Picked from mocks over the real page:
[`harbor-controls.jpg`](../concepts/harbor-controls.jpg). The issue has the scope and the criteria. One PR,
`feat(ui): make the harbor's header and controls compact`, on `feat/stage-8-calm-controls`. The header joined it the same day:
[`harbor-header.jpg`](../concepts/harbor-header.jpg).

**Design:**

| Group  | At rest                                       | Changes to                                                                                          |
| ------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Left   | `$`, the input (`kubectl get pods`), an arrow | The terminal over it, 560px or 48vw, with `Or try` and the two acting buttons on its last line      |
| Middle | `Explore`, `Take the helm`                    | `<` and the seven sections; or the keys and `Leave the helm`; `Self-heal`, `Break something` added  |
| Right  | Pause and sound as icons, `Hide buttons`      | `Show buttons` alone. Under 1100px it says `Hide` and `Show`, with the full name for screen readers |

- **Sizes:** 44px tall everywhere (38px on the desk until 2026-12-26: too small beside the scene, and under our own 44px target).
  13px words, 14px from 1280 and 15px from 1440, where the open sections still fit in the middle. 24px from the sides, 20px from the bottom, at least 12px
  between groups. The prompt is 212px at rest and grows up to the middle group while the terminal is open, since commands are longer.
- **One thing open at a time:** the terminal folds the sections, and the sections fold the terminal. A pod that starts to fail folds
  the sections too, so `Self-heal` is in sight.
- **The sections:** 9px of room at both ends, a thin line after `<`, and an underline as wide as the word. A section keeps its mark
  while its view shows.
- **When a pod fails:** `Self-heal` in the failed color, then `Break something` while a pod is left to break. One that restarts counts
  as neither. The commands work as before at any time.
- **Hidden:** `Dock`, `Read`, and `Boost` stay at the helm, and Esc still leaves it. Whatever opens the terminal brings the buttons back,
  so no answer is lost. Nothing is stored.
- **`Show details`** stays where it is, but only while closed details have a view or a selection to go back to.
- **The color key** keeps its look and its place, but shows only with a node or a pod selected, or a pod failing. Not on phones, as now.
- **Phones:** one plate: `Explore`, `Take the helm`, pause, sound. No `Hide buttons` (it doesn't fit at 320). `Self-heal` is a plate of its
  own over it, at the right. The scene fills both rows of the page's grid, and the details window keeps its cell above the plate.
- **Before the page is ready, and without JavaScript:** `Explore` is a link to the plain view. Without JavaScript the ten links show.
- **Hover, at the top and the bottom:** the text or icon turns `--accent` and a 2px line slides in under it from the left
  ([`harbor-hover.png`](../concepts/harbor-hover.png)). No fills: I turned down blue, white, peach, and solid orange. `Contact` keeps its
  dark text and gets a dark line, and `Self-heal` a red one. The prompt gets an `--accent-soft` border and brighter text. `Take the helm` stays
  dark orange at rest (`--accent-fill`). The open section's line is white, so it isn't mistaken for the hover's. No slide with reduced
  motion, only for a pointer that hovers, and the focus ring stays as it is.
- **Copy:** `Try a chip below, or double-click a pod to step inside it` becomes `Try Explore below, or double-click a pod to step inside it`.

**The header on `/`** (the other pages keep their top bar as it is):

- **Left, two lines:** my name at its size now, then my role (still 14px, so it stays the largest paint) and `Open to work`. While
  something is selected the crumbs take the second line, on the desk. The tagline goes: the about view and the plain view have it.
- **Right, one plate:** `Plain view` with its symbol, `Resume`, and `Contact` in solid orange, joined like the groups below. It is 40px tall
  on the desk with 14px text (34px and 12.5px until 2026-12-26), 36px on phones with 12.5px text, and each button takes a press over
  44px. It stays shorter than the groups below on purpose: the solid orange looks bigger than it is.
- **Even gaps:** 16px (13px on phones) between `Plain view` and `Resume`, and the same from `Resume` to the orange. Equal padding on
  every button looks uneven, because two paddings meet between the first two.
- **During the arrival** the plate is hidden and keeps its room (decided 2026-12-26): with only `Contact` hidden it had an empty end.
  `Skip` and Esc lead to it.
- **Health** shows only while a pod fails, on the desk as now. **The version** moves to a `Version` row in the about view.
- **Heights:** 66px at 1280 (109px now), and 104px at 390 and 110px at 320 (152px now). Phones: my name and the plate on one row, my
  role, then `Open to work`. Under 360px `Open to work` goes beside my name and the plate goes last. The symbol shows at 320 too.

**Files:**

- Header: `SceneHeader.astro`, `SiteNav.astro`, `HealthPill.astro`, `crumbs.ts`, `lib/commands/panel.ts`, and the fade behind the header in
  `ClusterStage.astro`. `Arrival.astro` hides parts of the header by `data-intro`, so it changes too.
- Create: `src/lib/game/health.ts`, `src/lib/state/controls.ts`, `src/components/terminal/ExploreBar.tsx`,
  `src/components/terminal/HideButtons.tsx`, `tests/e2e/controls.spec.ts`, and a test beside each.
- Modify: `chips.ts` (a `group`), `random.ts` and `delete.ts` (read `health.ts`), `Terminal.tsx`, `TerminalInput.tsx`, `recipes.ts`,
  `lib/state/scene.ts`, `Scene3D.tsx`, `HelmButtons.tsx`, `SoundButton.tsx`, `DetailPanel.tsx`, `ClusterStage.astro`, `index.astro`,
  `Arrival.astro`, `Labels.tsx`, `lib/scene/labels.ts`, `lib/scene/arrival.ts`, `global.css`.
- Docs: SPEC §4 (layouts), "Terminal behavior", and the arrival's line; ADR 0012 (`Self-heal` is no longer always there) and ADR 0014;
  the `CLAUDE.md` of the components and of the cluster.

**Interfaces:**

- `health.ts`: `failingPods(snapshot: ClusterSnapshot): string[]` and `breakablePods(snapshot: ClusterSnapshot): string[]`, both slugs.
  `pickChaosTarget` and `delete.ts` use them, so the buttons and the commands can't disagree.
- `controls.ts`: `$exploreOpen: atom<boolean>`, `$controlsHidden: atom<boolean>`, `openExplore(): void`, `closeExplore(): void`. The
  rules of "one thing open at a time" and "hidden" are listeners here, not in components.
- `lib/state/scene.ts`: `$steering: atom<boolean>`, set by Scene3D. It goes there because an atom outside startup's code costs 180 bytes.
- `chips.ts`: `group: 'section' | 'pod' | 'break' | 'heal'` in place of `acts`.
- `recipes.ts`: `plate` and `plateButton(kind?: 'main' | 'heal')` in place of `commandChip`.
- Slots in the terminal's island, empty in React: `[data-slot="helm"]` in the middle and `[data-slot="view"]` on the right. Scene3D draws the
  helm's button and keys, pause, and sound into them with `createPortal`. `Boost` stays in `[data-helm]`.

**Steps:** each one starts with its failing tests and ends with a commit.

- [x] **Step 0: first commit:** STATUS and this plan (#357 merged), the issue, the picture.
- [x] **Step 1: which pods, and the state** (`health.test.ts`, `controls.test.ts`). All healthy: none failing, all on Ready nodes breakable.
      Some failing: both lists hold some. All failing: none breakable. `ContainerCreating` and `Terminating` are in neither, a past node's
      pods in neither, and clones count. `openExplore()` sets `$terminalOpen` to false; `$terminalOpen` true closes the sections and shows
      the buttons; a first failing pod closes the sections.
- [x] **Step 2: the desk's row** (`Terminal.test.tsx`, `ExploreBar.test.tsx`, `HideButtons.test.tsx`). `Explore` has `aria-expanded`; opening
      it moves the focus to the marked section or the first, and `<` or Esc gives it back. A click on the prompt or its first letter opens
      the terminal, focus alone doesn't. `Hide buttons` moves the focus to `Show buttons` and back, and the terminal returns as it was.
      The empty space between groups lets clicks through to the sea.
- [x] **Step 3: the scene's buttons in the row** (`HelmButtons.test.tsx`, `SoundButton.test.tsx`). Pause is an icon named `Pause motion` or
      `Resume motion`. At the helm the left and middle groups give way to `W A S D steer`, `E dock`, and `Leave the helm`; a coarse pointer
      gets `Hold the water to steer` in place of the keys. On the 2D map both slots are empty. The labels keep off the three groups, not
      the whole row (`LABEL_COVERS`), and the home view is worked out from the row's real height.
- [x] **Step 4: phones.** The scene to the bottom of the screen, the home view fitted above the plate, `Boost` above it, and the sections as a
      line to swipe that keeps the marked one in view. At 320, 390, and 844x390.
- [x] **Step 5: what shows only when it helps:** the color key, `Show details`, the lamp kept clear of every island's name (one more box for
      `labels.ts` to avoid, never a rule by name), and the dark tag for `you`.
- [x] **Step 6: the header and the hover** (the line shows on hover, not on a touch, and doesn't slide with reduced motion).
      Tests: `panel.test.ts`, `crumbs.test.ts`, `health-pill.test.ts`, and `top-bar.spec.ts`. The about view has the version, and
      its tagline still. The pill is hidden while all is healthy, on `/` only. e2e: the gaps between the buttons are equal to 1px, a press
      takes 44px, the role isn't cut at 390, and the longest crumbs with a pod failing overlap nothing at 900.
- [x] **Step 7: e2e** (`controls.spec.ts`): the groups' share of the width at 1280 and 1920 (50% at most), one line and no overlap at 900, 1024, and
      2560, `Explore` open at 900, break until nothing is left and heal, hide and show, the keyboard through all of it, no JavaScript, the 2D map, and axe in
      every state. Older tests change only where a button moved; the PR lists them (about 14 files press a chip or a card's button).
- [x] **Step 8:** SPEC (the header in §4 too), the ADRs, `CLAUDE.md`, budgets, `pnpm check`, side by side with the pictures at 1280 and 390, the review, the PR.

**What could bite:**

1. Taking the helm, or breaking a pod, with the sections open: the way back is in sight. Test: Steps 1 and 3.
2. The window crosses 900px with the terminal or the sections open, or with the buttons hidden: a phone has no `Show buttons`, so nothing
   may stay hidden there. Test: Step 7.
3. The 3D scene goes (lost context) at the helm: the slots empty and `$steering` ends, so the prompt is back. Test: Step 3.
4. The data file fails to load with the buttons hidden or on a phone: the error and `Retry` show. Test: Step 2.
5. A larger default text size or 200% zoom: the groups go on two lines, not over each other. The header too. Test: Step 7.

**Budgets:** startup and `/` have 62 bytes left, so this goes over. Asked for: up to 112,500 for both, and the island's limit by the same
amount. The scene stays under 192,500. If it needs more, stop and ask.

**As built:** startup 112,493 and `/` 112,495, the island's limit 42,472, and the scene 192,499. Two things differ from the pictures: the open
terminal grows for a table, whose words broke at 48vw, and a live island has one more spot for its name, clear of the lamp at 320.

**The harbor holds still (2026-12-26):** the scene framed itself over the open terminal, so opening it slid the harbor up 95px at
1280x720. The terminal covers only the left half now, so only the row of buttons counts, and the terminal lies over the water.

### Task 12d: An arrival card and a turn of the lighthouse (#362)

Decided on 2026-12-26 from playable mocks. The site never says what it is, so a first visit gets a card that does, and one turn of
the light past all six islands for whoever wants it. Words on the container's doors or in the sea were turned down: they looked bad, or
like someone else's site. So were boxes over the islands, which cluttered the harbor and missed the two behind the camera. One PR,
`feat(boot): greet visitors with a card and a turn of the light`, on `feat/stage-8-arrival-card`. The issue has the scope and the criteria.

**The card** (the look is the mock's, in the booth's paper colors): `PORT OF SOHAN PATIL` and `ARRIVAL CARD`, "Welcome to my portfolio.",
"It runs like a Kubernetes cluster. Islands are places I worked or studied, and containers are projects.", the ship's four details, and three answers.

| Answer                 | Stamp            | Then                                                          |
| ---------------------- | ---------------- | ------------------------------------------------------------- |
| `Hiring`               | `WELCOME ABOARD` | Experience opens, with `Resume` and `Contact` in the header   |
| `Looking around`       | `ALL ASHORE`     | The turn starts. On the 2D map only the card goes             |
| `Here for the kubectl` | `ACCESS GRANTED` | The terminal opens. On phones, which have none, the pods list |

- **Place:** bottom left on a desk, above the prompt; on phones above the row of buttons. Its `Close` stands over its top right corner.
- **Small screens:** under 360px the gray hints go, so each answer is one line. On a short screen (844x390) the text and the answers stand
  side by side. Neither was in the mock, so I see a picture of both first.
- **Once per session,** as the arrival: answered or closed, it's remembered in `sessionStorage` (in a try/catch; without storage it shows on each page).
  It was once per browser at first. Changed on 2026-12-26: whoever sees the arrival again gets the card again too.
  The arrival itself still plays once per session, as now.
- **Added on 2026-12-26, after I tried it:** the header's buttons keep off my name on narrow phones; `Break something` and `Self-heal`
  show the whole island from further out (I picked A of two), and from inside a pod they step out: the first crashes that very
  pod, as in a real cluster; the main container inside has the pod's color; a crashing pod's events say `BackOff`; and `LICENSE` is the MIT text alone, so GitHub names it.
- **It doesn't take the focus.** A polite live region says it's there, and it comes next in the tab order after the header.

**The turn:** the camera stands behind the lighthouse and goes around it clockwise with the light. It starts and ends at the home view.

| Value                      | Picked ("quick")                                                          |
| -------------------------- | ------------------------------------------------------------------------- |
| Rest at an island          | 1.35 s, drifting 0.07 rad                                                 |
| A move                     | 0.62 s, and 0.33 s more per radian                                        |
| The way home               | 1.5 s; after `Skip`, 1.1 s                                                |
| Behind the lamp, on a desk | 34 back, 15 aside, 25 up                                                  |
| Behind the lamp, on phones | 44 back, 9 aside, 31 up                                                   |
| The two far islands        | zoom 2.15 (Mumbai, from the other side) and 2 (Sparks), a little brighter |
| Light                      | exposure from 1.3 down to 0.88 for near islands                           |

- **Order** by angle from the home view: Mumbai, Northeastern, my own projects, Capgemini, MasterControl, Sparks. It's worked out from the
  layout, so a new island joins by itself.
- **Words** at the bottom over a soft fade: the name in white, one line in the beam's yellow. A live region says them.
- **Meanwhile** the labels and the bottom buttons are hidden and `inert`, and `Skip` has the focus. The header stays.
- **Reduced motion:** a cut to each island, 2.5 s each, with no drift.
- **To see it again:** a `Show me around` button in the About view. It wasn't in the mock, so I approve it with this plan, or it goes.

**How:**

- `src/content/intro.yaml`: the welcome, the line, and one line per island, with a schema. The build fails when an island on the map has no line.
- `src/lib/scene/turn.ts`: the path as pure math (the stops, and where the camera is at a time). No three.js.
- `src/lib/state/intro.ts`: whether the card shows, what was picked, and remembering it.
- `components/cluster/ArrivalCard.tsx` and `scene3d/turn.ts` with its caption: two chunks, loaded only when they're needed.
- `Scene3D.tsx`: one hook for the turn, which has the camera as the flight does. The beam follows it.

**Steps:**

- [x] **Step 1: failing unit tests, then the path:** every island once, clockwise, home at both ends, no jump between two frames, about 15 s,
      and an island added to the layout gets its stop.
- [x] **Step 2: failing tests, then the content and the state:** a missing line fails the build; no card after an answer, on a `?run=` link, or without
      storage twice in a visit.
- [x] **Step 3: failing component tests, then the card,** with its answers, keys, stamp, and small screens.
- [x] **Step 4: the turn in the scene,** with `Skip`, the caption, and reduced motion. A press on `Skip` must not reach the button under it, which
      happened in the mock.
- [x] **Step 5: the sea at MasterControl.** From behind the lamp its faces look like tiles in the light. Find out why first. A change to how the
      sea is drawn gets shown to me before and after.
- [x] **Step 6: e2e** (`intro.spec.ts`): each answer at 390 and 1280, `Skip`, Esc, a scroll, reduced motion, the 2D map, a `?run=` link, a second visit,
      and axe on the card and the turn, at 320, 390, 844x390, 768, 1280, and 2560. The shared fixture marks the card as seen for every other test.
- [x] **Step 7:** SPEC §9, the content guide, the privacy text, budgets, frame rate, `pnpm check`, side by side with the mock, the review, the PR.

**What could bite:**

1. The card shows while something else opens: a contact link, a card, the helm. It closes for all of them. Test: Step 6.
2. The window is resized, or crosses 900px, during the turn: the path uses the new size and home is refitted. Test: Step 4.
3. The 3D scene goes (lost context) or is paused during the turn: it ends, and the buttons come back. Test: Step 4.
4. A command, a pod breaking, or a selection during the turn: the turn ends first. Test: Step 4.
5. Lighthouse and the share pictures load a first visit: the card may change LCP and the pictures. Check both in Step 7.

**Budgets:** the scene has 1 byte left, and startup and `/` have 7. Asked for: the scene up to 193,000 (from 192,500), startup and `/` up to
112,800 (from 112,500), and up to 6,000 for the two new chunks together, which load after the arrival. The mock is 5,289 bytes in all. If
it needs more, stop and ask.

**Built, and what came out differently:**

- **The tiles in the sea** are the low sun's glare on the water's flat faces, not the lighthouse's light: without the glare they're gone,
  and without it the home view looks the same. The turn takes the glare away while the camera is out and gives it back on the way home,
  so nothing changes in the harbor as it was approved. Dragging the camera there by hand still shows them, as before.
- **Startup** first grew by 2.7 KB, since the lazy chunks each use bits of the state and the bundler cut it into seven files. The state is
  one chunk now, and the config another (`astro.config.mjs`), so it ends at 112,773.
- **`Show me around`** closes the details and starts the turn. It isn't there on the 2D map.

### Task 12c: Suggestions in the terminal (#361)

Decided on 2026-12-26, to build after Task 12d and before 12a. The issue has the scope and the criteria. #359 moved the
sections behind `Explore`, which left the terminal with two suggestions and nothing while you type. Picked: next steps while the
prompt is empty, and a list of matches while you type, both inside the terminal's box. One PR,
`feat(terminal): suggest commands and next steps`, on `feat/stage-8-terminal-suggestions`. Merged on 2026-12-27 as PR #364.

**Design:**

| Prompt          | The box shows                                                                         |
| --------------- | ------------------------------------------------------------------------------------- |
| Empty           | The result, and `Next` with up to three buttons that fit it, in the place of `Or try` |
| A command       | Up to five matches, one per row, with a plain name beside each                        |
| A name in it    | Matches in columns, featured projects first: for `k scale`, only what can scale       |
| Too many to fit | As many as fit, and `1 to 5 of 16` with `Back` and `More` on the last line            |
| A wrong word    | `Nothing matches "z". After k get you can use:`, and what could be in its place       |

- **One word at a time:** picking a word fills it in and suggests the next. It never runs a half-finished command.
- **Matching:** anywhere in a name or in the plain name. `oct` finds `deploy/oct-data-api`, and `skills` finds `kubectl top skills`.
- **Keys:** nothing is picked until an arrow is pressed, so Enter runs what was typed. Esc closes the list. Up and Down go through the
  history while the prompt is empty, and a line brought back from it opens no list until it's edited. Tab completes as it does now,
  but the second Tab's popup goes: the list shows the same matches, and the popup would cover it.
- **The box** keeps its size and doesn't scroll, and the harbor doesn't move. The list covers the output and the `Next` row, 160px in all:
  five rows of 27px and a line of 24px for `Back` and `More`. On touch screens each is 44px, so two rows fit beside it.
- **Names** go in two columns, or three on wide screens. Projects keep their `order`, which puts the three featured ones first.

| After                                 | `Next`                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------- |
| Start, About, and anything not listed | Projects, Step inside a pod, Break something                               |
| Projects                              | The first project, Step inside a pod, Break something                      |
| One project                           | Step inside it, Run 3 copies, Delete it                                    |
| Experience or one island              | One of its projects, Projects, Skills                                      |
| Skills or one skill                   | Projects with the top skill (or the first match), Projects, Certifications |
| Certifications, Achievements, Updates | The other two, and Projects                                                |
| Inside a pod                          | The next two things in the room, Break something, Leave                    |
| Something is broken                   | Self-heal, Look at the (or a) broken pod, Break something                  |
| A broken pod, with others broken      | Self-heal, Fix it, Look at another broken pod                              |
| The only broken pod                   | Self-heal, Fix it, Break something                                         |

A step that can't work is left out (`Run 3 copies` on a cordoned island), and none repeats the last command.

**How** (approved on 2026-12-26):

- `lib/commands/complete.ts`: `completions`, out of `run.ts` and so out of startup, which makes room for the rest.
- `lib/commands/suggest.ts`: the whole commands with their plain names, the matching, and the order. `lib/commands/next-steps.ts`: the next steps.
- `components/terminal/Suggestions.tsx`: the list and the `Next` row, a lazy chunk with those three, loaded when the prompt gets the focus or
  the terminal opens. Its own budget: `suggestBytes`. If startup or the island still needs more, stop and ask.
- The prompt is a `combobox` for screen readers, so tests that looked for a `textbox` look for that.

- [x] **Step 1: failing unit tests, then the code,** for the matches (a prefix first, then inside a name, featured first), the plain
      names, and the next steps for each kind of result.
- [x] **Step 2: failing component tests, then the list,** with its keys, its count, and what a screen reader hears.
- [x] **Step 3: `Next`** in the place of `Or try`.
- [x] **Step 4: e2e** at 900, 1280, and 1920: scale a deployment by keyboard, by mouse, and by touch, with axe on the open list.
- [x] **Step 5: budgets, SPEC "Terminal behavior", and the pictures.**

**Built, and what came out differently:**

- **No budget was raised.** Completion left startup for the new chunk, so startup ends about 220 bytes smaller than before. The buttons'
  labels come in as a prop: imported in the chunk, they had joined the config that every page loads.
- **`Next` keeps all three buttons** down to 900px, where the word `Next` is only for screen readers and a long project name is cut short.
- **Names** fit in three columns only when they are short, since the box stays 560px wide.
- **A command that needs a name** (`k scale`) lists the names before the space is typed.
- **More and Back** (asked for on 2026-12-26, after trying the preview): the last line said `keep typing to narrow it down`, which only helps
  someone who knows what is there. A mouse or a finger couldn't get past the first page, and a wrong word closed the list. The
  buttons are 44px tall on touch screens, so a page there has two rows. A scrolling list was turned down: nothing scrolls inside a card.
- **The review** found 11 things, all fixed with a test each. The worst: a pod that changed while something was picked dropped the pick,
  so Enter ran half a line.
- **Two bugs found on the preview,** fixed here. Space after a click on the output drew a ring around it. And the huts hung over
  the edge of their islands (#365): they were sunk 0.7 into the ground. They now stand on the grass, clear of the path and the outline,
  a little further from the pier where the path is. The pier lamps' cache never got a hit, so it went, which paid for the change.
- **Inside a pod** (asked for on 2026-12-26): `Projects` had filled the empty place in `Next`, and picking a project then showed its card
  over another pod's room. The mismatch was older: v0.8.2 has it too (#366). Now `Next` goes round the room two things at a time, with
  `Break something` and `Leave` after them, and opening something else in the harbor steps outside to it.
- **Several broken pods** (asked for on 2026-12-27): the button always led to the first broken pod in the list, so from another broken one it
  went to askTRACE, and then vanished. It goes round them now, and `Fix it` heals the one that's open. In the harbor's order, since which
  broke first doesn't matter to a visitor.
- **Esc** (asked for on 2026-12-27): it went home but left the last pod's result and buttons in the terminal. It brings back `cluster-info` now,
  which runs nothing and stays out of the history.
- **The turn of the light (#362)** stuck at its first island once on CI's WebKit: the loop draws a frame that takes over 500 ms by itself and
  says the tab was hidden, and the turn counted no time for hidden frames. Such a frame counts for up to a second now.
- **Later, in its own issue (#367):** a plunger in the harbor that breaks something, and `Break something` beside `Leave` on phones. Pictures first.
- `Step inside a pod` and `Break something` aren't always in the terminal now: after one project, for example, `Next` is about that
  project. Both come back after `help` or About, and stepping inside is in each project's details too.

### Task 12a: The booth in the phone's view of personal (#354)

Decided on 2026-12-25, after Task 11: on upright phones the view of `personal` moves so that the booth is in it. The issue
has the scope and the criteria. The new view gets shown to me before it's built. It goes before Task 13, so that the audits cover the new view.
One PR on `feat/stage-8-booth-phone-view`, which also fixes the turn of the light skipping an island (#368). Merged on
2026-12-27 as PR #369.

- [x] **Step 1: #368,** failing test first: a frame of the turn counts for at most 0.75 s, hidden or not, and the frames time the words.
- [x] **Step 2: pictures** of the new view beside today's at 390x844, 375x812, and 320x568, and my OK.
- [x] **Step 3: failing unit tests, then the view,** for `personal` on upright phones only.
- [x] **Step 4: e2e** in `booth.spec.ts`: the booth's spot on screen at the phone sizes, and a tap on it that opens it.
- [x] **Step 5: budgets, SPEC section 7, and the pictures in the PR.**

**Built, and what came out** (view approved on 2026-12-27, from pictures):

- **The view** looks along the pier, from 70 away and a little higher (`boothSideView` in `camera.ts`). Moved sideways only, the
  ship covered the counter; from lower down, the `Say hi!` bubble covered a pod.
- **Tap sizes:** the largest square on a pod goes from 34px to 29px at 390x844 and from 21px to 18px at 320x568, which was under 24px before.
  The window lists the same pods as links there.
- **Tablets keep their view,** as #354 says: `upright` is for them too, so the new view is for screens under 600px wide. The preview
  showed that it had gone to tablets.
- **Not in it:** a pod on `personal` still gets today's view. The notice board is behind the ship.
- **No budget was raised.** The view cost about 100 bytes more than there was room for. It came back from code that was there twice: the
  camera's placing by angle, a point's spot on the screen, and the test hook's list of names. The loop no longer tells a draw
  that the tab was hidden, since only the turn of the light asked (#368).

### Task 12e: Clouds in the dusk sky, and a breeze (#371)

Decided on 2026-12-27, for 0.9.0 and before Task 13, so that the audits cover it. The issue has the scope and the criteria.
One PR on `feat/stage-8-dusk-clouds`, merged on 2026-12-27 as PR #372.

- [x] **Step 1: pictures** of two or three cloud styles beside today's at 390x844, 768x1024, and 1280x800, the breeze in
      motion, and what each costs. Then my pick, and my OK for any limit that goes up.
- [x] **Step 2: failing unit tests, then the rules** in `lib/scene`: the clouds' places and drift, when a breeze comes and
      where it goes, and the wind's swell in `sound.ts`.
- [x] **Step 3: the drawing,** its colors in `tokens.css`, dark with the sunset when the connection is lost.
- [x] **Step 4: e2e** for reduced motion and a paused harbor, and the triangle and draw call counts.
- [x] **Step 5: budgets, SPEC sections 5 and 7, and the pictures in the PR.**

**Design** (picked on 2026-12-27, from [pictures and clips](https://claude.ai/artifact/Hv5hC1BdVxQcwXkmQWjStm)): style C, a few
big heaps with thin bands above them, and the breeze with its curls. Small puffs and long bands alone were turned down.

- **Clouds:** `lib/scene/clouds.ts` says where each one is. They go around the sky clockwise, which is to the right wherever you
  look, and fade out before the sun and in again past it. From high up they fade, since there they would lie over the sea.
- **Breeze:** `lib/scene/breeze.ts` says when one comes (25 to 70 seconds after the last), its gust, and its four streaks, two with a curl.
  It crosses whatever the camera looks at, to the right, a little elsewhere each time.
- **Wind:** the gust is one more level in `lib/scene/sound.ts`, which the wind loop follows.
- **Lost connection:** the clouds darken by the sea's own `storm`, and no breeze starts while there's any.
- **Drawing:** `scene3d/air.ts`, a lazy chunk of its own that the bay loads. No limit goes up: only the new chunk gets one.
  The plunger (#367) will need a raise, which is decided with its pictures.

**Built** (2026-12-27): as designed. Clouds add 277 triangles and 5 draw calls at home on a desk, a breeze up to 256 and 1. What came up:

- A breeze is laid across the view it starts in. Once the camera went around it, a curl was a ring over the lamp. So its streaks fade for a
  camera that goes around them, and none starts in the turn of the light.
- The whale's ride home outlasts its storm, so a breeze could start before the connection was back. The signal holds it until then (`air.hold`).
- The unit test that no breeze starts in a storm, in a container, or from high up looked only at the last moment, and passed
  without the rule. It looks at every step now.
- `pnpm harbor` and `pnpm og` would draw the clouds into the plain view's picture and the share cards. They weren't run: those stay as they are.

### Task 12f: The plunger (#367)

Decided on 2026-12-27, for 0.9.0, after 12e and before Task 13. The issue has the idea and the criteria. It never replaces a
button that's there. Pictures first. Started on 2026-12-27 on `feat/stage-8-plunger`. Approved on 2026-12-28, from films of a mock.

The first pictures had it at the lighthouse's front: turned down, since nothing may stand in front of the control plane. It
still belongs in the home view.

The second had it on a rock beside the lighthouse: turned down, since it looked bigger than the ship. The idea now is one small
raft that drifts at random. It's super slow, turns only in curves, rocks from side to side, and never follows the visitor
(that felt weird) or speeds up.

**The route.** Every visit starts left of the lighthouse. On a desk the raft then passes behind the lighthouse once, without
stopping, drifts on the right side, and goes last through the water between `capgemini` and `personal`, for whoever stays.
On an upright screen it goes from the left to the front, since the other two are out of view there. Its bubble never shows
through the lighthouse.

**The ship.** Steered into the raft, it slides along its side, and the raft rocks harder for a few seconds. On a trip of its own it
plans its way around the raft, which waits. Parked in the way, the raft goes around it, or waits near where it is and tries again.

**Limits, agreed first:** the 3D scene 193,500 bytes (194,100 since step 6, for how a pod breaks), 85,700 triangles at home, and 6,000 bytes for the plunger's own file.
Draw calls stay at 140.

- [x] **Step 1: the route** (`lib/scene/drift.ts`), failing tests first, with the real home view at six sizes: the order holds in
      every visit, one pass behind the tower, never on land or over the ship, no sudden turns or speed, still at `step(0)`.
- [x] **Step 2: the ship and the raft:** the sailor's trips and the helm's water know the raft; `stir` after a touch.
- [x] **Step 3: the raft in 3D** (`scene3d/plunger.ts`, a lazy chunk after the booth's): handle, bubble, picking, keyboard list,
      labels off the raft and its bubble, no shadow.
- [x] **Step 4: the flat map's plunger**, in one place left of the lighthouse, and `Break something` beside `Leave` on phones.
- [x] **Step 5: e2e** in Chromium and WebKit (press, heal, keyboard, flat map, phone), axe, limits, SPEC, and the folder's notes.
- [x] **Step 6: the press and the crash**, after I tried it on the preview: the camera left before `Told you!` could be read, and the pod
      was red in one frame. Films of a mock, then: 1.2 seconds for the words, the camera goes, and the pod breaks in front of
      you (shakes, flashes, reddens, smoke grows) with a far-off boom, picked by ear from four. The other film had the boom
      first and the camera going to look: turned down, since most visitors have the sound off.
- [x] **Step 7: it only breaks**, after I tried that too: while a pod failed, a press healed it, which made no sense for a plunger. It
      comes up again by itself, the next press breaks another pod, and with none left it says `Nothing left!`.
      The boom couldn't be heard: it was nearly all under 100 Hz, which laptops and phones don't play, and above 250 Hz no louder
      than the sea and the music. It has more of what they do play now, and is about 12 dB over both.

Found on the way: the booth's own light (`near` in `booth.ts`) never shows, because three.js reuses another material's
program. We keep the booth as it looks today: with the light my face is too fair. Don't "fix" it.

- The whale could come up right under the raft: it surfaces as near as 31 units from the lighthouse. The animals now keep 8 units off
  the raft. They were first given the bay, and the raft is added to its plan later, so they never heard of it.
- The raft took three draws, which made 141 with a pod failing on a desk. The handle moves in the raft's own shader now, so it takes two.
- Held sideways a phone drew more than the limits before this task: 147 to 149 calls and 85,742 triangles with the whale up. With the
  raft it's up to 151 and 86,188. The limits were only ever tested on a desk and an upright phone. Task 13 looks at it.
- The preview check needed a retry once: GitHub Pages answered 503 as it swapped the deploy, and the test counted the browser's log of it
  as an error of the page. Now only the page it ends up with has to be clean.
- On an upright phone the raft is out of the picture for about 2.5 to 3 minutes on its way to the front: the lighthouse's island fills
  the narrow screen.
- A certificate's name can be hidden behind the raft at 320 wide and at 844x390. Task 13 looks at it.
- Not tested: a real phone or tablet, iOS Safari, and a screen reader.

### Task 13: Checks on the finished site (#315)

One PR per audit that finds something, as in Stage 7. Reports go in `docs/audits/`.

- [x] **Step 1: accessibility:** axe on every page and state; a keyboard-only pass of arrival, buttons, map, cards,
      prompt, room, contact, plain view; contrast from screenshots in every state at 375 and 1280; 200% and 400% zoom;
      reduced motion. Screen readers passed in Stage 7 and aren't repeated.
  - [x] **1a, axe:** a table of every page and state against the tests that check it, then runs for the states with no check
        (the turn of the light, names over the scene, 400% zoom). What axe can't decide goes to 1c.
  - [x] **1b, keyboard:** Tab and Shift+Tab from the address bar through every stop at 1280x800, 375x812, and 640x400: arrival,
        card, turn, buttons, map (3D and flat), details, prompt and suggestions, room, booth, bottle, helm, plunger, contact,
        plain view. Each stop: order, a visible ring, not covered, no trap, and where the focus goes after.
  - [x] **1c, contrast:** screenshots at 375 and 1280 of every state, measuring text (4.5:1, or 3:1 when large) and rings and
        icons (3:1) against the pixels really behind them, several frames each, since the scene moves.
  - [x] **1d, zoom:** 200% (640x400) and 400% (320x200 and 320x256), with the rule's text spacing: nothing cut, covered, or sideways.
  - [x] **1e, reduced motion:** the system's setting and `Pause motion`, from the start and turned on midway: nothing moves by
        itself, and every state still arrives.
  - [x] **1f, fix and report:** a failing test first for each AA failure. A fix that changes how something looks waits for my yes, with
        pictures. Then `docs/audits/accessibility.md`, with Stage 7's results kept below the new ones.

  **Found** (merged on 2026-12-28 as PR #377): five AA failures, in the [report](../audits/accessibility.md). All are fixed. The fifth fix, a taller shade under the
  words of the turn on narrow phones, changed the look: approved from pictures on 2026-12-28. The camera that stopped too close in a container (#376) is fixed in the same PR:
  the step inside set the camera's limit before it measured the card that had just opened.

- [x] **Step 2: performance:** Lighthouse mobile at 90 or more, frame rate, draw calls, and memory on this machine's GPU
      and with software graphics, battery use idle against v0.8.2, and the fallback on a slowed GPU. A phone held sideways
      draws more than the scene's limits (Task 12f's notes). Measure all of it first (2a to 2e), then fix.
  - [x] **2a, Lighthouse:** the production build, mobile profile, every page in `lighthouserc`, five runs each and ten of `/`, with
        the GPU and with software graphics, every run counted. The bar is a median of 90. `/` with a GPU is an accepted limit (#265):
        compare it with 0.8.2 on the same day, so a drop shows.
  - [x] **2b, draw calls and triangles:** the most the scene draws at 320x568, 375x812, 844x390, 768x1024, 1280x800, and 1920x1080, at
        home with the whale up, a breeze, and a pod failing, then from above, at the helm, and in the room. For 844x390, a list of what is drawn there and
        isn't on a desk.
  - [x] **2c, frame rate and memory:** frame times during the arrival, a glide, sailing, the helm, and at rest, on the NVIDIA GPU,
        the AMD one, and software graphics. Memory at the start, after ten minutes at rest, and after twenty rounds of room, helm, and
        flat map: it must level off.
  - [x] **2d, battery at rest:** this build against 0.8.2, both visible and untouched for ten minutes: frames drawn, processor and GPU
        time, GPU watts, and what Windows says the battery loses with the charger out. Also with motion paused and the tab hidden, where nothing may draw.
        Done in 18 s runs with the charger in; the part with it out was skipped, as agreed on 2026-12-29.
  - [x] **2e, the fallback on a slowed GPU:** a shader that keeps the real GPU busy, set to about 40, 20, 10, and 2 frames a second,
        with the real limits (25 for 3 s) at 60 and 165 Hz. Under 25 the flat map takes over with its notice, and `Try 3D again` works; at 40 the
        3D scene stays. Check first: on a fast screen, quick empty ticks between slow draws may hide how slow the scene is.
  - [x] **2f, fix and report:** an issue and a failing test first for each broken budget. A fix that changes how something looks waits for my yes,
        with pictures and numbers. Then `docs/audits/performance.md`, with Stage 7's results kept below the new ones.
        **Found:** the flat map never took over on a slow GPU (#382), and the harbor held the page up while it loaded (#383). Both are fixed, in the
        [report](../audits/performance.md). `/` with a GPU is at a median of 84.5 (66 before, 99 for 0.8.2 the same hour), which I accepted on 2026-12-29.
- [x] **Step 3: browsers:** Chrome, Firefox, and WebKit at phone, tablet, and desk sizes, and a real phone if I can.
      What isn't tested is written down. CI has no GPU, and its Firefox has no 3D, so the checks here start there. Steps 3 and 4 share one PR.
  - [x] **3a, the WebKit fallback:** the speed check judged the harbor while its last parts still loaded. Decided on 2026-12-29: it waits for the
        landmarks, booth, and plunger, or about 10 s after the first frame at most. The limit stays 25. Measure repeat and first visits before and after,
        and whether loading alone lowers the sharpness for good.
  - [x] **3b, scripted pass, motion on:** Chrome, Edge, Firefox, and WebKit at 320x568, 375x812, 844x390, 768x1024, 1280x800, and 1920x1080, plus
        2560x1440 for layout: arrival, turn of the light, map, details, containers, booth, bottle, lost connection, helm, plunger, sound, terminal,
        suggestions, contact (mocked), flat map, plain view, other pages, printing, and turning the phone.
  - [x] **3c, e2e:** the 3D tests in Firefox with the GPU, which CI can't run.
  - [x] **3d, pictures:** the same moments side by side in Chrome, Firefox, and WebKit.
  - [x] **3e, my iPhone:** a short checklist in Safari on the PR's preview. All six steps were fine on my iPhone 15 Pro.
  - [x] **3f, report:** `docs/audits/cross-browser.md`, with Stage 7's results kept below the new ones.
        **Found:** six breaks (#389 to #394), in the [report](../audits/cross-browser.md). WebKit on Windows still goes to the flat map: the settled
        harbor runs at 22 to 25 frames a second there, which isn't the loading. Safari on my iPhone 15 Pro stays in 3D.
        I also found the plunger's gaps, where the mouse missed it (#396), fixed in the same PR.
- [x] **Step 4: fix** what they find, each with a test. Cosmetic leftovers are listed, not fixed.
      Steps 3 and 4 merged on 2026-12-30 as PR #395 (#315, #389 to #394, #396). Sizes after it: scene 194,980 of 195,000 and plunger 5,677 of
      6,000. CI's dashboard tests run in more jobs since then: on main the longest dashboard job took 11 minutes of its 15, and `e2e (webkit)` 13 of 20.

### Task 14: Docs, sign-off, and 0.9.0 (#316)

- [x] **Step 1: docs:** README (short, new picture), `architecture.md`, SPEC read through against the site, the cluster
      and CI `CLAUDE.md` files without gotchas that no longer apply, runbooks, STATUS, this plan's retrospective.
- [x] **Step 2: sign-off summary** with screenshots at 320, 768, 1280, and 1920, and what is untested.
- [x] **Added on 2026-12-30:** a new social image for the repo page, which still showed the dashboard from before the harbor. The code is all rights
      reserved and I take no contributions ([ADR 0015](../adr/0015-all-rights-reserved.md)).
- [ ] **Step 3: release:** I merge the release PR (our commits make it 0.9.0 by themselves), then check the live site.

## Sign-off (2026-12-30)

**What shipped:** the cluster is a harbor at dusk that fills the screen (Tasks 1 to 8). A pod opens as a container (9), and the arrival plays while the page
loads (10). Around it are a bay with animals, a booth, a bottle, and a way to lose the connection (10a to 10e), and sound (10f). The flat map, the plain view,
and the share cards have the same look (11, 12). The controls became three small groups, with suggestions in the terminal, an arrival card, clouds, and a
plunger (12a to 12f). Three audits checked it all (13): [accessibility](../audits/accessibility.md), [performance](../audits/performance.md), and
[browsers](../audits/cross-browser.md). Live with 0.9.0, once its release PR (#319) is merged.

| 320x568                                                    | 768x1024                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| ![The harbor on a small phone](../assets/stage-8/320.webp) | ![The harbor on an upright tablet](../assets/stage-8/768.webp) |

![The harbor at 1280x800](../assets/stage-8/1280.webp)

![The harbor at 1920x1080](../assets/stage-8/1920.webp)

The pictures are taken with reduced motion, so `Pause motion` isn't in them.

**No feature is lost:** on 2026-12-30 I ran 67 commands on the live 0.8.2 and on this build, in the flat map's page at 1280x800. 60 print the same. The other
seven are meant to differ: `top skills` and `get pods -o wide` show the skills I updated (PR #379), `describe node control-plane` and
`describe svc sohan` are new, `version` names the commit, and the two chaos ones pick a random pod. Neither page logged an error. Seven pages at
ten widths from 320 to 2560 don't scroll sideways, in Chromium.

**Not tested:** Safari on a Mac or an iPad, iPhones other than my 15 Pro, the regular Firefox release, any real Android phone, 3D speed on a real phone,
the harbor's sound in Safari on a computer, a screen reader on what came since Stage 7, and the share cards in LinkedIn and Slack.

**Retrospective:**

- **Went well:** a clickable concept before any code, and pictures before every change of look, so little was built twice. One PR per task kept `main` working
  all along. The audits found what tests can't: the flat map never took over on a slow GPU (#382), and a slow load left the harbor blurred
  for the whole visit (#390).
- **Didn't go well:** the plan had 14 tasks, and 12 more came in as I had ideas. The 3D scene grew from 160 to 195 KB, past the 180 KB we meant to stop at, one
  agreed raise at a time. CI's machines draw the harbor about once a second, so slow 3D tests cost many rounds of fixes, and the dashboard tests now
  need 15 jobs. `/` fell from 99 to 84.5 in Lighthouse with a GPU, which I accepted.
- **Next stage:** no new features. Real devices come first, since they are the biggest gap. The scene has 20 bytes left, so anything that adds to it has to take
  something out. A later idea gets an issue right away, not a task in the running stage.

## Risks

- **Download size.** See design §6: stop and ask past 180,000 bytes.
- **CI's WebKit dashboard job runs near its 900 s limit.** New e2e tests may push it over. We ask before raising the
  limit or splitting the job.
- **A mixed look on `main` until Task 12.** A production problem means rolling back to `v0.8.2` first.
- **Weak graphics.** A scene that never rests may send more machines to the flat map. Task 5 measures it early, and
  Task 13 again.

## Known and accepted, moved here from STATUS (2026-12-27)

- A page from before a release does without the helm until a refresh. Accepted on 2026-12-23: a self-updating page isn't worth it.
- Badges (#228): two open tabs keep the last tab's write (each reads storage once); a streamed `logs -f` shows the unlock
  line before its lines finish.
- Concept gap (#244): `delete pod`'s final lines print without the `$ kubectl delete pod` line above them.
- `Take the helm` once showed square corners. Fixed in PR #363, though I only saw it when forcing it: reopen it if it comes back.
- Once, a `?run=describe node` link on a preview didn't open the view (typing worked); not investigated.
- WebKit's lost WebGL context (2026-12-25): once in `home.spec.ts`, and once in `top-bar` and `transitions` at the same time,
  after 10 minutes. No crash or driver reset in Windows' log. A game had 12 GB of memory then.
