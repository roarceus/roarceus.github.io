# Stage 4: 3D cluster Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** Port the approved 3D concept to production as the desktop cluster view, with a 2D map for everyone
else, in five sub-stage PRs (4a to 4e), shipping v0.5.0 behind flags.

**Architecture:** A pure layout model in `src/lib/scene/` feeds both renderers: a server-rendered SVG map
(2D) and a plain three.js scene in a thin React island (3D, lazy). Commands stay the only way state changes
(`runCommand` to stores); one adapter is the only bridge from the stores to three.js objects.

**Execution:** native (chosen 2026-11-27): implemented in-session task by task, then one fresh reviewer
checks each sub-stage branch before its PR is marked ready.

**Tech Stack:** Astro 7, React 19 islands, nanostores, TypeScript 6, Tailwind 4 tokens, three `0.187.0`
(npm, pinned), Vitest 5, Playwright 1.65 + axe.

**Spec:** [`docs/plans/stage-4-design.md`](stage-4-design.md) (approved 2026-11-27); ADR 0005; SPEC §4, §7,
§9, §11. Read the design before any task.
[Milestone: Stage 4 — 3D cluster](https://github.com/roarceus/roarceus.github.io/milestone/5), issues #97 to
#109 (one per task) plus #81 (folded into Task 4).

> **2026-12-01, [ADR 0007](../adr/0007-concept-is-the-design.md): the concept is the design.** The rest
> of Stage 4 follows the concept exactly ([inventory](concept-behavior-inventory.md)). The tasks below
> 4c-2 are replaced by the concept-alignment PRs in "Sub-stage 4c+" (planned in the
> [gap audit](concept-gap-audit.md) §7); where a task's text below differs from the concept, the concept
> wins.

## Global Constraints

- three is pinned exactly at `0.187.0`; named imports from `three` and
  `three/addons/controls/OrbitControls.js` only. No CDN, CSP stays `'self'`.
- No `innerHTML`, `outerHTML`, `dangerouslySetInnerHTML`, `eval`, or `set:html` anywhere (static test).
- `lib/` never imports three.js, React, or Astro. three.js code lives in `src/components/cluster/scene3d/`.
- Only `scene3d/adapter.ts` touches three.js objects from store state; components and commands never do.
- Flags: `clusterDashboard` gates the dashboard, new `cluster3d` gates the scene; on in previews, off in
  production.
- 3D loads at every size with WebGL2 (ADR 0008); DPR capped at 2; render on demand; pause when hidden.
- Budgets: 3D chunk about 155 KB gzipped (141 KB measured + 10%); dashboard startup and island limits
  re-baselined in 4a to measured + 10%, stop and ask if the total increase is over about 5 KB gzipped;
  phone and plain-view budgets unchanged.
- `exec` and `exit` never run from `?run=`; base64 is called an encoding, never encryption.
- Content facts only from content files or me; unknowns stay `TODO(sohan)`. Copy: no em or en dashes, no
  `·`, no curly quotes; first person (we, I) in docs.
- Every internal URL through `url()`; dark theme tokens only (`--scene-*` in the scene); WCAG AA.

## Review Focus

- **Crowded nodes:** a node with more pods than the concept's 12 slots must not overlap or drop pods
  silently (test in Task 3: 20 pods on one node all get distinct positions inside the platform).
- **Odd names:** mixed case, short component names (`etcd`), `pod/<slug>` and `<slug>` forms, unknown
  names with a suggestion (tests in Task 2).
- **Crossing 1024x700 mid-session, and 200% zoom:** switch renderer without losing selection or leaving a
  dead canvas (e2e in 4b Task 7 and 4e Task 13).
- **`?run=` to something that doesn't exist, or a privileged verb:** shows the kubectl error or is ignored,
  never crashes or runs `exec` (tests in Task 2 and 4d Task 11).
- **Hidden tab and StrictMode double mount:** no loop running while hidden, no leaked GPU memory (4b Task
  7).

---

## Sub-stage 4a: data, commands, layout, 2D map

Split by size (about 500 lines each): 4a-1 is Task 1 alone (it came to about 480 lines), 4a-2 is Task 2,
and 4a-3 is Tasks 3 to 5.

### Task 1: Content model for the scene (#97)

**Files:**

- Modify: `src/lib/content/schemas/collections.ts` (updates: optional `node`, `project`; achievements:
  optional `node`; certifications: optional `id`)
- Modify: `src/lib/content/cluster.ts` (`ClusterNode`, `clusterNodes`, `unscheduledPods`)
- Modify: `src/lib/content/integrity.ts`, `src/lib/content/snapshot.ts`
- Modify content: `src/content/updates/*.md` (confirmed links), projects moved to `personal` after I confirm
- Test: `cluster.test.ts`, `integrity.test.ts`, `snapshot.test.ts`, `schemas/collections.test.ts`

**Interfaces:**

- Produces: `ClusterNode` gains `cordoned: boolean` and `role: 'work' | 'education' | 'teaching' |
'personal'`; `PERSONAL_NODE = 'personal'` (built in, label `Personal projects`, on the map only when a
  project uses it); `clusterNodes()` now returns cordoned nodes (`cluster: false`) last with
  `cordoned: true` instead of dropping them; `unscheduledPods()` returns only `pending` projects.
- Produces: `SNAPSHOT_VERSION = 2`; snapshot `projects[].story: string[]` (plain-text paragraphs of the
  body), `achievements[].id` and `.node`, `certifications[].id`, `updates[].node` and `.project`.

- [x] **Step 1: Write failing tests**
  - `clusterNodes` keeps `mumbai` with `cordoned: true` after live nodes; live nodes `cordoned: false`.
  - A project with `node: personal` creates the `personal` node (`role: 'personal'`); no project, no node.
  - `unscheduledPods` returns only `pending` projects.
  - Integrity: a `running` or `completed` project without a node fails with
    `project "<slug>" is <status> but has no node`; `node: personal` passes.
  - Achievements: `node` from the field, else from matching `org` to an experience or education org
    (`MasterControl` to `mastercontrol`, `University of Mumbai` to `mumbai`), else `undefined`.
  - Updates: `node`, `project` pass through; an unknown `project` or `node` fails integrity.
  - Ids: certification `id` from the field, else the slug of its name; achievement `id` is the slug of
    its title (`Labs Intern Award` to `labs-intern-award`); duplicate ids fail integrity.
  - Snapshot: `story` has no Markdown markup or HTML; version 2; gzipped size under 30720 bytes.
- [x] **Step 2: Run** `pnpm exec vitest run src/lib/content` and see them fail.
- [x] **Step 3: Implement** the schema fields, `clusterNodes`/`unscheduledPods` changes, integrity rule,
      and snapshot fields. Story paragraphs: split the body on blank lines, strip Markdown syntax to text.
- [x] **Step 4: Content:** set `node`/`project` on the seven linked updates (design §7, including
      `launched-personal-website` to `roarceus-github-io`); set `node: personal` on `roarceus-github-io`
      and `meeting-notes-react`, and `node: mumbai` on `book-review-system`.
- [x] **Step 5: Run** `pnpm exec vitest run src/lib/content` and see them pass; fix any existing test that
      expected cordoned nodes to be dropped (map callers filter `cordoned` until Task 4).
- [x] **Step 6: Commit** `feat(content): add cordoned and personal nodes and scene links`

> As built (PR 4a-1): achievements and certifications already have `id`s in their YAML, so we use those
> instead of slugs from titles. The snapshot also carries `education` (schools on the map), so `describe
node mumbai` has content. The Stage 2 cards show live nodes only until Task 4.
> From review: integrity also reserves the `personal` name, rejects a running project on a cordoned era, a
> link to `personal` when nothing runs there, and an achievement `org` that matches two nodes; `get nodes`
> shows cordoned eras as `Ready,SchedulingDisabled`, aged from their oldest role, degree, or project. Left
> for Task 2: `describe node` shows schools (`mumbai` has no role today). Left for Task 4: selecting a
> cordoned node highlights it on the map.

### Task 2: Commands for the new objects (#98)

**Files:**

- Modify: `src/lib/commands/get.ts`, `describe.ts`, `types.ts`, `run.ts` (completion), `fallback.ts`
- Create: `src/lib/commands/kube-system.ts` (components, names, copy), `src/lib/state/scene.ts`
- Modify: `src/lib/state/selection.ts` (kinds), `src/lib/state/run.ts` (filter results)
- Test: next to each file

**Interfaces:**

- Produces: `Selection.kind` adds `'component' | 'certificate' | 'achievement' | 'home'`.
- Produces: `$sceneFilter = atom<{ skill: string } | undefined>()` in `src/lib/state/scene.ts`.
- Produces: `CommandResult` gains `{ kind: 'filter'; skill: string; rows: ...; lines?: Line[] }` or reuses
  `table` plus a `filter` field (implementer's choice, one shape); `runCommand` sets `$sceneFilter`.
- Produces: `COMPONENTS` in `kube-system.ts`: `{ name: 'kube-apiserver-control-plane', short:
'kube-apiserver', description: string }` and the same for `etcd`, `kube-scheduler`,
  `kube-controller-manager`.

- [x] **Step 1: Write failing tests** (exact kubectl shapes):
  - `get nodes` lists `mumbai` with `Ready,SchedulingDisabled` and `personal` with ROLES `personal`; the
    header count line counts both.
  - `get pods -n kube-system` lists the four static pod names, all `Running`.
  - `describe pod etcd -n kube-system` and `describe pod etcd-control-plane -n kube-system` give the same
    view and select `{ kind: 'component', name: 'etcd-control-plane' }`; `describe pod etcd` without
    `-n kube-system` is `Error from server (NotFound): pods "etcd" not found` with a suggestion.
  - `get cs` and `get componentstatuses` print `Warning: v1 ComponentStatus is deprecated in v1.19+` as the
    first line, then `NAME STATUS MESSAGE ERROR` rows for `scheduler`, `controller-manager`, `etcd-0`.
  - `describe pod <pending-slug>` shows `Status: Pending` and the event `Warning FailedScheduling ...
0/<n> nodes are available` with reason `Unschedulable` (fixture keeps one pending project).
  - `describe certificate <id>` and `describe achievement <id>` select them; unknown ids suggest.
  - `get pods -l skill=terraform -n projects` lists matching pods and sets `$sceneFilter` to
    `{ skill: 'terraform' }`; any other command that selects something clears it; case-insensitive.
  - Tab completes short and long component names after `-n kube-system`, certificate and achievement ids,
    and skill names after `-l skill=`.
  - `?run=` allowlist accepts all of these (read-only).
- [x] **Step 2: Run** `pnpm exec vitest run src/lib` and see them fail.
- [x] **Step 3: Implement** in the files above; copy in `kube-system.ts` describes only what exists now.
- [x] **Step 4: Run** `pnpm exec vitest run src/lib` and see them pass.
- [x] **Step 5: Commit** `feat(commands): add kube-system, cs, certificate, and skill selector commands`

> As built: `get certificates` and `get achievements` name rows by id (with a TITLE column) and link
> to `describe`; the table result carries `warning` and `filter`; `describe node` shows degrees and
> `Unschedulable: true` on cordoned eras; the panel shows nothing new for the new kinds until Task 4.

### Task 3: Layout model (#99)

**Files:**

- Create: `src/lib/scene/layout.ts`, `src/lib/scene/layout.test.ts`

**Interfaces:**

- Produces:

  ```ts
  type Vec3 = readonly [number, number, number];
  interface SceneLayout {
    nodes: { name: string; position: Vec3; radius: number; cordoned: boolean; kubelet: Vec3 }[];
    controlPlane: {
      position: Vec3;
      radius: number;
      components: { name: string; position: Vec3; shape: 'prism' | 'cylinder' | 'octahedron' | 'torus' }[];
    };
    pods: {
      slug: string;
      node: string | undefined;
      position: Vec3;
      size: number;
      phase: PodPhase;
      faded: boolean;
    }[];
    markers: { kind: 'certificate' | 'achievement'; id: string; position: Vec3 }[];
    labels: { id: string; text: string; anchor: Vec3; priority: 0 | 1 | 2 | 3 }[];
  }
  function sceneLayout(snapshot: ClusterSnapshot): SceneLayout;
  function arc(from: Vec3, to: Vec3, segments: number): Vec3[];
  ```

  Label priority: 0 selection, 1 nodes, 2 pods, 3 components and markers.

- [x] **Step 1: Write failing tests:**
  - control plane at `[0, 0, 0]`; live nodes on a ring ordered by recency; cordoned nodes on the outer
    edge; `personal` placed like a live node.
  - Today's fixture snapshot gives the pinned positions (snapshot test of the rounded layout), tuned so the
    arrangement matches the concept's `LAYOUT`.
  - 20 pods on one node all inside its radius with pairwise distance at least `size`.
  - pending pods sit next to the scheduler component; cordoned pods `faded: true`.
  - deterministic: two calls return deep-equal results; no node overlaps another or the control plane.
  - `arc` starts and ends at its points and peaks above both.
- [x] **Step 2: Run** `pnpm exec vitest run src/lib/scene` and see them fail.
- [x] **Step 3: Implement** `sceneLayout` and `arc` (pure math, no three.js).
- [x] **Step 4: Run** and see them pass. **Step 5: Commit** `feat(cluster): add the scene layout model`

> As built: pods sit on a hex lattice (1.4 x pod size apart) and the platform grows to fit it; live
> nodes ring the control plane at about 10.6 units (as in the concept), evenly spaced in recency order;
> cordoned eras sit on an outer ring, back left; Pending pods float in a row beside the scheduler.

### Task 4: The 2D map (#100)

Starts with a short design proposal (desktop, tablet, 1024x700 sizes, selection and filter states, no-JS)
and waits for my go. Covers #81: pod names are the most prominent text with a short tech hint under each,
status pills are quieter, and nodes are sized to their pods.

**Files:**

- Create: `src/components/cluster/ClusterMap.astro` (SVG from `sceneLayout`, top-down),
  `src/components/cluster/map-sync.ts` (store to attribute sync)
- Modify: `ClusterStage.astro` (map from 768px; phones keep the role cards), `Terminal.tsx` (start sync)
- Test: `map-sync.test.ts`, `tests/e2e/dashboard.spec.ts`

**Interfaces:**

- Consumes: `sceneLayout`, `$selection`, `$sceneFilter`, the existing delegated `startPageRunLinks()`.
- Produces: SVG objects as `<a href={plainHref} data-run={command} data-object={kind:name}>`;
  `startMapSync(root: Element): () => void` sets `data-selected` and `data-dimmed` attributes.

- [x] **Step 1: Write failing tests:** `map-sync` marks the selected object and dims non-matching pods
      for a filter, clears on unmount; e2e: every object type is present, clicking a pod runs `describe pod`
      in place and keeps `/`, no-JS links go to plain sections, no scroll at 1024x700, axe clean, no empty
      boxes 768 to 2560px.
- [x] **Step 2: Run** them and see them fail.
- [x] **Step 3: Implement** the SVG map and the sync; delete the Stage 2 cards above 768px.
- [x] **Step 4: Run** them and see them pass, then the budgets: `node .github/scripts/check-budgets.mjs
dist dist-dashboard`. Re-baseline startup and island to measured + 10% only if the total increase is
      under about 5 KB gzipped; otherwise stop and ask.
- [x] **Step 5: Commit** `feat(cluster): replace the placeholder cards with the 2d map`

> As built: the tilt squashes depth to 45% and past eras moved to the left (not back left) so the map is
> shallower; at 1024x700 it is still about 150px tall until the terminal collapses (4b's proportions).
> Pod names would overlap in the hex grid at any size, so one floating label (name and tech) shows on
> hover, focus, or selection, and the panel lists the selected node's pods. Labels keep one on-screen size
> (`--u`, set by map-sync). Budgets re-baselined: island 21451 and startup 91289 measured, plus 10%.

### Task 5: Docs for 4a (#101)

- [x] SPEC §11 (Stage 4 takes boot and pod interior; Stage 5 keeps transitions, states, OG images, phone
      tap-first), SPEC §7 (new commands), README (features, map), STATUS, this plan ticked. Commit
      `docs(docs): update the spec for stage 4`.

---

## Sub-stage 4b: the static 3D scene

Starts with a design proposal for the one-screen proportions at 1024x700 (design §11) and waits for my go.
Approved 2026-11-29. Split by size into six PRs: 4b-1 the proportions (#115), 4b-2 Task 6, 4b-3 Task 7's
build, loop, and cleanup, 4b-4 the adapter and renderer switching, 4b-5 Task 8's picking, camera, Home, and
object list, 4b-6 labels and breadcrumbs.

### Task 5b: One-screen proportions (#115), done in #116

- [x] e2e first: scene and panel sizes at 1024x700, 1280x800, 1920x1080, a pod on one page, and wide
      tables that never cut off; then the grid (`index.astro`), stage, terminal, and table changes.
- Commit `feat(ui): give the panel and scene room on the one-screen layout`.

### Task 6: ADR, dependency, flag, loader (#102), done in #117

> As built (PR 4b-2): `canUse3d(win, enabled)` and `startScene3d(stage)` in `load.ts`, started from the
> terminal island next to the map sync. `Scene3D.tsx` only starts a renderer and clears to the scene
> background, mounted under the map, so the chunk, its budget, and its cleanup are real; the map stays
> the view until Task 7 draws the cluster. A dependency-cruiser rule keeps three.js in `scene3d/`.

- Files: `docs/adr/0006-plain-three-js.md` (numbers and test setup from design §4; ADR 0002's library
  choice marked superseded with a link), `package.json` (`three` `0.187.0` exact, `@types/three` matching),
  `src/config/features.ts` (`cluster3d`), `src/components/cluster/scene3d/load.ts`
  (`canUse3d(win: Window): boolean` for size and WebGL; `loadScene(): Promise<typeof import('./Scene3D')>`),
  `.github/budgets.json` (3D chunk entry, about 155 KB), `.github/scripts/check-budgets.mjs` (measure it).
- Tests: `canUse3d` false below 1024x700, without WebGL, or with the flag off; e2e: the 3D chunk never
  requested on phones, the plain view, or production; a failed import falls back to the 2D map.
- Commit `feat(cluster): add the cluster3d flag and lazy scene loader`.

### Task 7: Scene build, adapter, cleanup (#103)

- Files: `scene3d/build.ts` (`buildScene(layout: SceneLayout, tier: Tier): SceneObjects`),
  `scene3d/adapter.ts` (`connectScene(objects: SceneObjects, stores): () => void`), `scene3d/loop.ts`
  (`startLoop(renderer, scene, camera): Loop` with `invalidate()`, `pause()`, `dispose()`),
  `scene3d/Scene3D.tsx`.
- Tests: adapter with a fake scene (selection recolors only the selected object, filter dims the rest,
  unsubscribes on dispose); e2e (`fixtures` test hook): mount and unmount five times, `renderer.info.memory`
  geometries and textures back to baseline; StrictMode double mount leaves one canvas; hidden tab stops
  frames; crossing 1024x700 switches renderer and keeps the selection.
- Commit `feat(cluster): render the static 3d scene`.

> As built (PR 4b-3, #121, closed #103; Task 7b is #124): `buildScene(layout, tier, palette)` (colors come
> from new `--scene-*` tokens through `palette.ts`; geometries and materials shared by kind; one merged grid
> mesh), `pickTier(caps)` (high: soft shadows; the frame-time probe waits for 4e), `fitCamera` in
> `camera.ts` (the concept's fov and angle, distance fitted to the box), and `startLoop(draw)` (render on
> demand, paused while hidden, `pause`/`resume`/`dispose`). The stage flips to `data-renderer="webgl"` once
> the first frame is drawn and the map fades out; a lost context hands back to the map.
> `startScene3dWithHook` gives the `fixtures` build `window.__scene3d` for the memory e2e.
> `dashboard.spec.ts` runs with `webgl: false` (a new fixture option) so it keeps testing the map. Left for
> 4b-4: the adapter, live renderer switching at 1024x700, rebuilding after a context restore, and the
> fallback notice (design §6).

- [x] 4b-3: build, loop, camera fit, cleanup; unit tests (TDD) and the mount/unmount memory e2e.
- [x] 4b-4 (#124): `adapter.ts` with the fake-scene tests, renderer switching across 1024x700 keeping
      the selection.

> As built (PR 4b-4, #126, closed #124): `connectScene(objects, { palette, podSkills, initial, invalidate })` returns
> `{ state, stop }` (`state` feeds the `fixtures` hook). The selected object moves onto a variant of its
> shared material (node: `--scene-platform-selected` body and `--accent-soft` edges, dashes kept on
> cordoned eras; pod: accent outline, a 0.5 accent glow over its phase color, lifted and 15% larger,
> since the faint tint first tried was easy to miss in the preview; components and markers: accent glow); filtered-out pods drop to the map's 25%. Marker keys are now `kind:id`, like the map's
> `data-object`. `startScene3d` runs for the page's life with the flag on: a 250 ms debounced
> `matchMedia` switch, `$sceneMode` (`3d`, or `2d` for `size`, `lost`, `error`), and the notice in
> `ClusterStage.astro`, announced once through the terminal's live region (`announce`). Choice (approved
> 2026-11-30): a restored context brings the scene back by itself (the issue's criterion); "Try 3D again"
> covers a context that never returns and a failed start, and a fallback survives resizes until then.
> The preview check moved the notice to the top left (the legend floats over the bottom left).

### Task 8: Picking, labels, breadcrumbs, Home, mirrored list (#104, #128)

Split by size into two PRs: 8a (4b-5, #104) and 8b (4b-6, #128).

- Files: `scene3d/pick.ts`, `scene3d/Labels.tsx`, `scene3d/Crumbs.tsx`, `scene3d/ObjectList.tsx`,
  `scene3d/camera.ts` (clamps: min and max distance, max polar angle below the horizon, bounded pan; `home()`).
- Tests: a click on a pod runs `kubectl describe pod <slug>` (echoed in the terminal); drag does not;
  keyboard list reaches every object and Enter runs its command; labels never overlap each other or leave
  the scene box at 1024x700 (declutter by priority); camera can't go under the ground.

- [x] 8a (4b-5, #104): `pick.ts` (raycast on pointer up, not a drag, to `runCommand(cmd, 'link')`), camera
      clamps and `home()`, the Home button, and `ObjectList.tsx` (the mirrored keyboard list). Commit
      `feat(cluster): add scene picking, camera clamps, and the object list`.
      As built (#129): the scene chunk is 146170 bytes gzipped (OrbitControls adds about 7.7 KB); the map's
      control plane components now follow the layout's order (etcd first), like the list.

> Design (approved 2026-11-30): `objectCommand(key)` in `src/lib/scene/` is the one object-to-command
> map (the 2D map, picking, and the list share it). A pointer up within 5px of its pointer down is a
> click: a hit runs its command through `runCommand(cmd, 'link')`, empty ground goes home (no command);
> pickable objects show a pointer cursor. OrbitControls without damping (render on demand); distance
> 0.5x to 1.6x the fitted one, polar angle at most 80 degrees, the target kept inside the cluster's
> ground box; `home()` refits, and a resize also goes home. Home sits top right (secondary button,
> named "Reset camera to the home view"), only in 3D. The list is a `role="toolbar"` ("Scene
> objects") in the map's order (nodes, components, markers, pods), visually hidden until focused, then
> a strip across the top left of Home; one Tab stop with Left/Right/Home/End, Enter runs the command.
> Focus (and canvas hover) shows the selection's accent outline without glow or lift through
> `adapter.focus(key)`; the list is `inert` while the 2D fallback shows. Labels on focus come in 8b.

- [x] 8b (4b-6, #128): `Labels.tsx` (declutter by priority) and `Crumbs.tsx`. Commit
      `feat(cluster): add scene labels and breadcrumbs`.

> As built (4b-6, #130): `declutter()` and `crumbs()` in `src/lib/scene/` (pure, TDD). Labels are HTML over
> the canvas, rendered once; each drawn frame projects their anchors and writes positions straight to
> the spans (no React render per frame). Order: selection, then focus or hover (both kept: pulled
> inside the box and below the overlays and each other), then node names, dropped when they'd overlap
> a placed label, Home, the crumbs, the open list, or the legend. Node names try three spots (under
> the platform, over its middle, past its far edge), since at 1024x700 `capgemini` sits low by the
> legend; the far edge comes last because it can read as the next platform's name (seen at 1280x800). Every label has an 85% `--scene-bg` backdrop (muted text over a lit platform fell to about
> 2.6:1 with a halo alone). A `ResizeObserver` on the label layer and on the overlays asks for a frame:
> the layer is `display: none` during the first frame, and the crumbs grow after the frame that shows
> a new selection. Crumbs: `sohan-cluster` runs `kubectl get nodes` and goes home, `kube-system` runs
> `kubectl get pods -n kube-system`, the rest their `describe`; markers now carry their `node`. The
> open list overlays the crumbs (both stay in the tab order). Scene chunk 148370 bytes gzipped.

## Sub-stage 4c: motion

Starts with a short proposal (timings, reduced-motion behavior) and waits for my go.

> Proposal (approved 2026-11-30). Split by size into three PRs; the skill filter already dims
> the other pods in 3D since #126, so lighting the matching ones rides in 4c-1 instead of its own PR.
>
> - **Render on demand stays.** `startLoop`'s `draw(now)` returns whether something still moves; the
>   loop keeps asking for frames only while it does, then goes idle. A hidden tab still stops it.
> - **Motion clock** (`scene3d/motion.ts`): tweens with start, duration, easing, and an apply callback,
>   advanced by the frame time. Pure timing (easing, progress, packet hops, the boot timeline) lives in
>   `src/lib/scene/motion.ts` and `boot.ts`, TDD. Hand-written: no animation library.
> - **Reduced motion:** a `$reducedMotion` store (live `matchMedia`). With it on, every tween lands on
>   its end state in the same frame, and packets, heartbeats, pulses, and the boot never start. Turning
>   it on mid-motion finishes what is moving at once.
> - **Camera glide:** about 900 ms, ease in-out cubic, on a new selection, a crumb, and Home. A drag,
>   wheel, or a new selection takes over from the glide where it is.
> - **Floating label:** the selected pod's label gains its phase and node (`pod/<slug>`, `Running`,
>   `on <node>`), still placed by `declutter()`.
> - **Packets:** one per command run (a `$lastRun` event from `runCommand`), not for parse errors,
>   `clear`, or the page's seeded first result, and none in 2D. Path: kubectl (the scene's front edge,
>   toward the terminal) to apiserver to etcd and back to apiserver, then to the target node's kubelet
>   for a describe of a node, pod, or marker (components stay on the control plane). Arcs rise with
>   distance; each hop takes 180 to 400 ms by length, so a describe takes about 1.2 to 1.6 s. At most
>   four in flight (the oldest finishes at once). The target pulses once on arrival (scale 1.12, 300 ms).
> - **Heartbeats:** every 5 s, each live kubelet sends a small dot to the apiserver (700 ms, starts
>   spread over 300 ms), so the loop idles about 80% of the time. Cordoned eras send none. They start
>   after the boot.
> - **Frame-time budget (4e):** the motion clock reports when it is active; 4e's low-fps check samples
>   only those frames, after the boot. Idle render-on-demand frames aren't a frame rate.
> - **Boot** (about 2.6 s): 0 to 0.5 s the control plane rises, components one by one; 0.5 to 1.7 s
>   nodes join in layout order (grey `NotReady`, then their color 300 ms later as `Ready`, cordoned eras
>   `Ready,SchedulingDisabled` with dashed edges); 1.5 to 2.4 s pods pop in by node; then labels fade in
>   and the camera glides to the most recent role. A `kubectl get nodes --watch` entry (a page entry like
>   the seed, not in history) streams one line per node event in step and stays after the boot. A Skip
>   button, any key, click, or focus into the terminal jumps to the end state. The panel shows the
>   pre-selected role from the first frame. Skipped under reduced motion, with `?run=`, after a 2D start,
>   and on repeat visits (`sessionStorage`, set when the boot starts, in try/catch in
>   `src/lib/state/boot.ts`). A context restore or a resize back to 3D never boots again.
>
> PRs (each under about 500 lines, each its own issue in "Stage 4 — 3D cluster"):
>
> - **4c-1 (#131):** the loop change, motion clock, `$reducedMotion`, camera glide, floating label,
>   and the skill filter lighting matching pods (accent glow) in 3D. Commit
>   `feat(cluster): add the motion clock, camera glide, and floating label`. First commit: post-4b docs.
> - **4c-2 (#132):** `$lastRun`, packet routes (pure, TDD), packets, arrival pulses, heartbeats.
>   Commit `feat(cluster): send packets and heartbeats through the scene`.
> - **4c-3 (#105):** the boot. Commit `feat(cluster): add the boot sequence`. Closes #105 with its
>   criteria checked across the three PRs.

### Task 9: Boot, packets, heartbeats, pulses, glide, floating label, skill filter (#105)

- Files: `scene3d/motion.ts`, `scene3d/boot.ts`, `src/lib/state/boot.ts` (session flag in try/catch).
- Tests: boot streams `kubectl get nodes --watch` lines, skips on any key or click, skipped under reduced
  motion, on repeat visits, and with `?run=`; after boot the most recent role is selected; every command
  sends one packet (count in the adapter's fake scene); reduced motion: no packets, heartbeats, glides, or
  boot, instant state; skill filter lights the right pods in 3D.
- Commit `feat(cluster): add boot, packets, camera glide, and skill filter`.

- [x] 4c-1 (#131): loop, motion clock, `$reducedMotion`, glide, floating label, skill filter light.
- [x] 4c-2 (#132): packets, arrival pulses, heartbeats. Shipped in #135, with fixes #137 (one terminal
      height on desk) and #140 (panel views for components, certificates, and achievements).
- [x] #141: the seamless desk layout (one full-bleed grid split by 1px lines, as in the concept),
      before the boot, which plays inside it. The name row moved into the top bar too. Shipped in #142.
- [x] #143: open on the about panel (`cluster-info`) with nothing selected, like the concept; changes
      SPEC §9's after-boot selection. Before the boot. Shipped in #144.
- [x] Concept alignment docs (shipped in #156, closed #145): ADR 0007, the behavior inventory, the gap audit, SPEC
      §4, §5, §7, §8, §9, §11, and this plan.
- [x] 4c-3 (#105): the boot, now as the concept's (moved after the alignment PRs; see "Sub-stage 4c+").

> As built (4c-1, #133): `createClock` and `easeInOutCubic` in `src/lib/scene/motion.ts` (pure, TDD);
> `glideCamera` in `scene3d/motion.ts`; `focusView` in `camera.ts` (0.8x the home distance for a node,
> 0.6x for the rest, at the visitor's current angle, the target clamped to the ground box). A selection
> after the start glides; Home, empty ground, and the `sohan-cluster` crumb glide home. A resize (the
> terminal's output changes the scene's height on most commands) refits only a camera still at
> home; any other view keeps its place, or the next command would undo every glide (seen in the
> preview). A drag (OrbitControls `start`) stops a glide, and a selection made mid-drag doesn't glide.
> Each glide step updates the camera's matrices, so a pick right after a cut raycasts from the new view.
> Labels measure per look (selected vs the rest), since the selected pod's label grows by `pod/` and its
> phase and node. Matching pods glow at 0.3 (the selection keeps 0.5). The `fixtures` hook gains
> `moving()` and `state().lit`. Scene chunk 149631 bytes gzipped (+1261).

> As built (4c-2, #135): `$lastRun` in `src/lib/state/run.ts` fires once per command that parsed (an
> unknown name still counts: it reached the apiserver); parse errors, blank lines, `clear`, Ctrl+C, and
> the seeded result never fire it. Routes, hop timing, heartbeat rounds, and the pulse curve are pure in
> `src/lib/scene/packets.ts` (TDD); `arc()` became `arcAt(from, to, t)`.
>
> **Route changed from the proposal (my call, 2026-12-01: it should look good, not be literal):** a
> fixed kubectl spot at the front edge looked like a random start once the camera had glided to a
> node, so a describe's packet now leaves the object it names (a node, pod, component, certificate, or
> achievement, from just above it), goes to the apiserver and etcd, and comes back to the object, which
> pulses as it lands. etcd and the apiserver go straight to each other and back. A command with no
> target leaves from kubectl, the ground under the bottom middle of the view (`viewBottom`, toward the
> terminal; the end of a running glide's view), and returns there. A real describe starts at kubectl
> and never reaches the object; we chose the look. The proposal's kubelet hop is gone.
>
> Packets stop 1.3 above the apiserver and etcd (the preview showed the dot vanishing inside their
> meshes). Hops take `150 + 30 * length` ms, clamped to 180 to 400, so a round trip takes about 1.2 to
> 1.6 s. `scene3d/packets.ts` shares one sphere and two materials (heartbeats smaller, fainter), freed
> on stop. A pulse multiplies the object's scale and, if the adapter rescales it mid-pulse (a
> selection), ends on the adapter's scale. A heartbeat round waits while the tab is hidden or the last
> round still flies. Reduced motion turned on drops packets, dots, and pulses before the clock finishes
> the glide (so nothing lands and pulses). The `fixtures` hook gains `packets()`.

> As built (#143): nothing selected is the about view: `panelView(snapshot, undefined)` builds it (my
> name, role, location, tagline, open to work, Ready and cordoned nodes, project count), and the server
> renders it first. `cluster-info` returns `lines` with `about: true`, which clears the selection and the
> skill filter in `runCommand`; `clear` and Back to a URL without `run` clear the selection too. The
> `sohan-cluster` crumb runs `cluster-info` (it ran `get nodes`). Home and empty ground glide home and, if
> something is selected, run `cluster-info`, so the terminal and URL agree with the panel. On phones a
> `cluster-info` run shows the about view in the sheet, not its lines. The snapshot (version 3) drops
> `selected` and gains `profile.openToWork`; `preselectedRole` and the adapter's `initial` are gone.
> Command examples (`help`, a bare `describe`) name my newest work role's node (`exampleNode`). The
> hint leaves out "step inside a pod" until 4d ships it.

## Sub-stage 4c+: concept alignment (ADR 0007)

One PR per row, in order, each with its issue in "Stage 4 — 3D cluster" and acceptance criteria from the
inventory. Each UI PR posts concept-vs-site screenshots at 1280x800 and 1024x700 and lists any deliberate
difference. Split any that passes about 500 changed lines.

- [x] P1 tokens (#146, shipped in #157): concept palette, `--cfg`, `--sec`, `--gold`, pills, scene colors, AA fixes.
- [x] P2 terminal and proportions (#147, shipped in #158): full-width terminal, 360px panel, 120px output, the
      paging line, the prompt row, the top bar.
- [x] P3 panel content and command output (#148, shipped in #161 to #169): every panel view, the concept's output strings,
      `about`, optional `kubectl`. Three PRs:
  - [x] P3a-1 (#148, shipped in #161): optional `kubectl`/`k`, the `$ kubectl <words>` echo, the
        unknown-command error, `help`, `about`, `config`, `apply`.
  - [x] P3a-2 (#159, shipped in #162): the concept's tables and describe one-liners.
        Decided 2026-12-02: `help` prints the concept's five lines, only working commands clickable;
        the `describe pod` exec hint waits for P8 (#106); any `config` line but `current-context`,
        `get-contexts` and `use-context cluster` opens the plain view for real; certificates are
        READY `False` until issued. Extras (§5 of the gap audit) and kubectl's NotFound errors stay.
  - [x] P3b (#160) panel views: inventory §3, each command's panel effect, contact form strings, pager,
        no footer or status line under the panel. GitHub and LinkedIn links stay on the dashboard
        (my call, 2026-12-02: `cluster-info` no longer prints them), placed with the P3b design.
        P3b-1 (#160) list views, effects, pager, footer: shipped in #164. P3b-2 (#163) the object
        views and home links: shipped in #166. P3b-2b (#165) the contact form: shipped in #169.

#### P3b design (approved 2026-12-02)

- **State:** `$panel` (`src/lib/state/panel.ts`) holds what the panel shows, apart from `$selection`
  (what the scene selects), since `get certificates` shows the list but selects the first cert. The
  panel renders `$panel`, else the about view. Only `state/run.ts` and `deep-link.ts` write either.
- **Effects** (inventory §1), pure in `src/lib/commands/effects.ts`: `get nodes` experience;
  `get pods`/`get projects` projects; `-l skill=x` the skill view and the filter (no matches too);
  `top skills` skills, camera stays; `get certificates` selects the first, list panel; `get
achievements` list; `describe achievement` selects its node (none: nothing), achievement panel;
  `logs updates`/`get events` updates. Lists clear the selection; `get pods`, `top skills`, describes,
  and `cluster-info` clear the skill filter, the other lists keep it (as the concept).
  `get pods -n kube-system` and `-o yaml|name` runs change nothing.
- **Type:** tokens `--text-panel-title` 19px (Inter 600), `--text-panel` 12px (eyebrow, kv, rows),
  `--text-prose` 13.5px, `--text-hint` 12.5px.
- **Lists:** rows are buttons that run their command (accent-soft, underlined, 12px mono) with a muted
  or status-colored right side. Experience: per node (map order), its entries newest first (roles, and
  degrees as `<degree>, <field>`): row title runs `describe node`, start muted; eyebrow org plus
  `, cordoned`. Projects: pod rows (slug, phase colored). Skills: prose hint, per category an eyebrow,
  bars as buttons (name 110px, 8px accent bar at level x 20%, `<n>/5`). Skill: kv `Category` (`-`),
  `Level` (`<n>/5` or `not rated`), `Used in` (`<n> projects`), pod rows. Certificates: name, status
  (amber in progress, green issued). Achievements: title, `<org>, <Mon YYYY>`. Updates: date eyebrow,
  title, newest first.
- **Pager:** `Previous`, `1 / 2`, `Next`, mono 12px, 32px drawn, 44px hit area, only with 2+ pages.
- **Gone:** Copy link and the panel footer, the version and source status line (gap audit §8.2).
- **Widths:** desk (1024x700 up) pages in the 360px column; 768 stacks in flow, rows 44px tall; 320
  in the sheet until P6, long eyebrows wrap. Desk hit areas at least 24px (WCAG 2.5.8).

#### P3b-1 tasks (#160)

- [x] **Task A, effects (TDD):** `PanelTarget` in `commands/types.ts`
      (`Selection | { kind: ListPanel } | { kind: 'skill'; name: string }`); `panelEffect(cmd, result,
snapshot): PanelEffect | undefined` with `{ selection, panel, filter: skill | 'keep' | 'clear' }`;
      `resourceOf` exported from `get.ts`; `keepsCamera` in `state/panel.ts` (so the 3D chunk doesn't
      pull in `get.ts`). `state/run.ts` applies it (panel first, so the scene reads it);
      `clearTerminal` and `deep-link` clear `$panel`; Scene3D's Home checks `$panel` too. Tests in
      `effects.test.ts` per command above, `run.test.ts` for the stores.
- [x] **Task B, list views (TDD):** `panelView(snapshot, target)` builds the seven list views. Tests in
      `panel.test.ts`: order, education titles, cordoned eyebrow, unrated skills, unknown skill, empty
      certificates.
- [x] **Task C, render:** `DetailPanel` renders them with the tokens; the pager restyle; drop
      `CopyLink` (and its file if unused), the footer and the status line. Component tests per view.
- [x] **Task D, verify:** e2e (`dashboard.spec.ts`: each list command's panel, rows run their command,
      pager at 1024x700, no footer), axe, `pnpm check`, screenshots, README.

#### P3b-2 tasks (#163, approved 2026-12-02)

Two PRs. Decided: home `Nodes` and `Pods` are plain text (the concept's); the pod's three buttons
wait for P9 to P11; the repo, demo, and achievement link stay a `Links` kv row until P9.

- [x] **Task A, view builders (TDD):** `panelView` returns the concept's fields for home (GitHub and
      LinkedIn rows), node (roles and degrees, awards, pods, counts), pod (kv, skill chips), component,
      certificate, and achievement. Tests in `panel.test.ts`.
- [x] **Task B, render:** `DetailPanel` renders them with the list views' head and a shared `kv` (`dl`);
      chips and rows run their commands; outside links open a new tab. Component tests per view.
- [x] **Task C, verify:** e2e (`dashboard.spec.ts`: each view's fields, chips and rows run, paging at
      1024x700), axe, `pnpm check`, screenshots, README.
- [x] **P3b-2b, contact (#165, shipped in #169):** `printToTerminal` in `state/run.ts` (TDD); the
      concept's form layout, labels, and placeholders; validation and success print in the terminal
      (`contactmessage.v1/sohan created` plus a packet; no thanks line); our offline and server
      strings print there too; phones repeat the last printed line under the button until P6.
- [x] P4 chips, legend, crumbs (#149): ten two-line chips, the legend, crumbs, filter text, floating
      label, health pill, Esc. Shipped in #170.

#### P4 tasks (#149, approved 2026-12-03, one PR)

Decided: the seven built chips fit one row at 1280 until the other three ship (ten make two rows); the
cluster-level crumbs are plain text, and the pod-level form comes with the interior (#107); pods and
achievements show a name on hover or keyboard focus (the concept has none); the tablet and phone
`Open to work` pills stay until P6.

- [x] **Task A, chips:** `src/config/chips.ts` `commandChips(isOn?)` returns the concept's labels and
      commands in order, `Step inside a pod` behind `podInterior`, `Break something` and `Self-heal`
      behind `chaosMode`; two-line 44px chips; completions float over the output, so the terminal keeps
      its height; `All pods healthy` in the top bar.
- [x] **Task B, stage chrome:** crumbs (`sohan-cluster namespace: career`) and `label selector: skill=<x>
(Esc to clear)` top left in 2D and 3D, six legend items, no stage header row.
- [x] **Task C, labels (TDD):** `src/lib/scene/labels.ts` `labelItems(layout)` and `labelSpots(layout)`: the concept's
      strings, tones, and places; certificates read `CKA in-progress`; the floating label is `pod/<slug> <Phase>` with a pointer.
- [x] **Task D, Esc (TDD):** `escapeScene()` in `state/run.ts` clears the filter, else goes to the about
      view and home; `$homeView` tells the scene to glide home (also sent by `cluster-info`); Esc drops
      `?run=`, closes open completions first, and does nothing in a form. The Home button goes.
- [x] **Task E, verify:** e2e at the four sizes, axe, `pnpm check`, screenshots, README.

- [x] P5 scene motion (#150): real per-command packet routes (gap audit §8), the control-plane kubelet,
      heartbeats (cordoned fainter), pulses, camera, lifts. Shipped in #173.
  - [x] The view switch's symbols (Plain view, Cluster view, Home) are back in the top bar, in this PR
        instead of their own.
  - [x] Nodes stand on the concept's spots (decided 2026-12-03); `personal` has the free one at the back
        left, and more nodes than spots fall back to the old rings.
  - The `exec` route is unit-tested; its e2e test comes with the command (#106).
- [x] P6 small windows and phones ([ADR 0008](../adr/0008-3d-at-every-size.md), approved 2026-12-04):
  - [x] **P6a, small desktop windows (#174, shipped in #175):** the `desk` variant and `DESK_QUERY` (shared by `useDesk.ts` and
        `scene3d/load.ts`) start at 900px wide (`56.25rem`), with no height limit; the body is at least 560px
        (`35rem`) tall; the terminal spans both columns. E2e: 900x700, 1024x600, 1280x650, 1785x675 (grid, no
        page scroll, 3D), and 1280x500 (the page scrolls, nothing cut off).
  - [x] **P6b, phone view:** under 900px, only the 3D scene, a details window, and a row of buttons. Three PRs:
        the upright map (#176), the page with its details window (#177, #179), 3D on it (#151).
    - [x] #176, shipped in #178: `sceneLayout(snapshot, 'upright')` (TDD), drawn by the 2D map in upright windows under 900px. A
          phone on its side keeps the wide arrangement, which fits its shape. The node cards are gone.
    - [x] #151, shipped in #182: the scene uses the upright arrangement too.
    - [x] #177, shipped in #180: phones on their side that are 900px or wider (iPhone Pro Max, 932x430) get the phone view too.
    - [x] #177: the page: full-screen map, name and title over it, buttons, no panel or terminal.
    - [x] #179, shipped in #180: the window: opens on a selection or a button, closes with its button and Esc, returns focus. Contact
          gets the map's full height, so its form fits on one page on most phones.
    - [x] #181, shipped in #183: remove the terminal's scrolling code, which nothing reaches now.
    - [x] #151, shipped in #182: the camera keeps the selected object clear of the window; lighter graphics; 3D loads after
          the page settles. Phones that draw in software keep the 2D map.
    - [x] #177: remove the bottom sheet, Launch cluster, and `#cluster`.
- [x] P7 the boot (#105), the concept's (#184, with #185).

#### P7 tasks (#105, one PR, behind `bootSequence`)

Decided 2026-12-05: phones rise with no watch lines and no closing lines (`Skip boot` and a tap skip it, the
details window stays closed); one announcement at the end; the session key is written when the boot starts,
so a reload mid-boot does not boot again. Proposed: a skip by button or scene press prints the closing three
lines (the concept leaves the partial watch); a skip by command shows that command's output.
Approved 2026-12-05. Found while building: the concept's skip stands the scene at once (`bootT = 99`);
8x applies only after a watch that ends by itself (the inventory said otherwise; fixed). Ctrl+L and Ctrl+C
skip the boot too.

- [x] **Task A, boot plan (TDD):** `src/lib/scene/boot.ts`: `watchLines(snapshot)` (control plane, nodes from
      the snapshot with cordoned ones `Ready,SchedulingDisabled`, `pods <n> scheduled`, the cluster; padded
      to 24, tones), `CLOSING` lines, `shouldBoot({ reduced, run, scene3d, seen, flag })`, `rise(t, delay)`
      and `riseDelay(kind, index, name)` with the concept's timings, `WATCH_MS = 400`, `SKIP_SPEED = 8`.
      Tests in `boot.test.ts`.
- [x] **Task B, boot state (TDD):** `src/lib/state/boot.ts`: `$boot` (`idle`, `running`, `done`),
      `startBoot`, `skipBoot`, the session key in try/catch; `runCommand` skips a running boot first; the
      watch prints as one terminal entry that grows, then the closing lines, then one announcement. Tests
      in `boot.test.ts` and `run.test.ts` (fake timers).
- [x] **Task C, the scene:** `scene3d/boot.ts` scales the control plane, components, nodes, and pods by
      `rise`, keeps the loop drawing while anything rises, and speeds up 8x after a skip; Scene3D starts
      the boot on mount, shows `Skip boot` at the bottom right, skips on a press on the canvas, and holds
      heartbeats until it ends; phones get the rise only. Adapter tests.
- [x] **Task D, verify:** e2e in `scene3d.spec.ts` (`emulateMedia`, `page.clock`): lines 400ms apart, the
      closing lines, Skip boot, a scene press, a command, a reload in the session, reduced motion, `?run=`,
      phones (rise, no lines); axe; `pnpm check`; screenshots at 1280x800, 1024x700, and a phone; README.
- [x] #185, in the boot's PR (#184): the 2D map no longer flashes before 3D. A head script holds it back
      (`data-hold3d`, `scene3d/hold.ts`, its CSP hash in the config); the loader lets it show when 3D draws
      or can't run, and the script after 6 s. E2e samples every frame from the first paint.
- [x] P8 interior commands (#106) and P9 the interior scene (#107), the concept's (sub-stage 4d below).
- P10 to P13 (`delete pod`, `scale`, `chaos`, `rollout restart`) are planned in Stage 6 (#152,
  #153, #154, #155), behind `chaosMode` (gap audit §8).

## Sub-stage 4d: pod interior

Starts with a short proposal (interior layout and panel views) and waits for my go.

**Proposal approved (2026-12-06):**

- Output: the concept's lines (as P3 did), with kubectl's errors where the concept has none.
- The interior commands live in a lazy chunk, `src/lib/commands/interior.ts`: the terminal island has
  about 350 bytes of budget left, so the registry gets only small `exec`, `exit`, and `decode` entries,
  and `get` and `describe` hand their in-pod resources to the chunk.
- P8 (#106) ships the commands and `$sceneLevel` behind `podInterior`; their panel requests wait for the
  panel views in P9. `kubectl get secrets` outside a pod keeps its refusal.
- P9 (#107) ships the concept's room in 3D (phones too), a flat room on the 2D map (the container and four
  resource tiles that run the same commands), the panel views, Step inside, double click, crumbs, and Esc.
- #187 rides in P8's PR: achievement markers go on the rim's far side from each node's kubelet.

#### P8 tasks (#106 and #187, one PR, behind `podInterior`)

- [x] **#187:** a failing distance test in `layout.test.ts` (markers at least one marker width from the
      kubelet, every pod, and each other, fixtures and real content), then the fix in `layout.ts`; the
      snapshot updated on purpose; 3D, the 2D map, and the phone's map checked.
- [x] **Pipes:** the one decode pipeline; any other pipe is an error (TDD). It lives in the interior chunk,
      not the parser: in the parser it cost the island 273 bytes and broke the budget.
- [x] **State and commands:** `$insidePod` (the plan's `$sceneLevel`); `exec`, `exit`, `decode`, `get configmap|secret|service`,
      `get events --for`, `describe svc`; any other command leaves the pod; `?run=` refuses `exec` and
      `exit`; the suggestion list gains `exec -it asktrace -- sh` (TDD).
- [x] **Verify:** `pnpm check`, e2e, budgets, README, gap audit.

#### P9 tasks (#107, behind `podInterior`)

Design approved 2026-12-06: the concept's room and panel views. Three PRs; #107 now covers the first.

- **Ways in:** `exec`, the pod panel's Step inside, the scene's `Step inside <slug>` (pods only, not
  clones), a 350 ms double click. **Out:** Esc, `exit`, the crumbs, any non-interior command; the pod
  stays selected. Phones (no crumbs, no Esc) get a "Leave pod/<slug>" button where "Clear skill" sits.
- **Packets:** unchanged. Only `exec` sends one, as in the concept.
- **2D room:** one template filled by map-sync, not a room per pod. Reduced motion: no glides or spin.

P9a (#107 and #189, this branch):

- [ ] **#189 (moved to [Stage 5](stage-5.md) Task 4):** a failing test (the screen changes while the scene loads), then the fix; checked at 320,
      375, 768, 1280 and a rotation. Not reproduced locally (about 50 headless runs: resizes during
      load, rapid flips, slow chunk and data; the in-app browser both ways round). It showed on a
      deployed preview, but not on #192's preview either (320, 375, 768, a switch, a reload, a turn).
      Left open with what to capture next time; #192 refers to it without closing it.
- [x] **Effects:** in-pod results set the panel to the interior views, built in the lazy chunk and
      carried on the result (island +745 bytes, 27024 of 28907); `exit` shows the pod it left (TDD).
- [x] **Panel views:** container, ConfigMap, Secret, decoded, Service, Events (`panel.ts`, TDD;
      `DetailPanel.tsx`, component tests).
- [x] **Ways in and out:** the pod panel's Step inside, crumbs, Esc, the phone's Leave button; e2e.
- [x] **Verify:** `pnpm check`, e2e, widths, budgets, README, gap audit (shipped in #192).

P9b (#190, this branch): the 2D room.

- [x] **Design:** phone, tablet, and desktop states posted and approved (2026-12-06).
- [x] **Room:** one room template per 2D map in `ClusterMap.astro`; map-sync fills names, runs, and the
      container's phase from `$insidePod`, and swaps the room and the cluster (TDD in `map-sync.test.ts`).
      The room has its own viewBox, which map-sync swaps in, so it fills the box at every size; 44px
      tile targets on phones (island +288 bytes, 27312 of 28907).
- [x] **E2e:** enter by `exec`, click each tile (keyboard too), leave; both maps (`webgl: false`), phones.
- [x] **minimatch:** refresh the lockfile so only 11.0.10 is left (GHSA-3924-r96c-gp9w); own commit.
- [x] **Verify:** `pnpm check`, e2e, widths 320 to 2560, budgets, README, gap audit (shipped in #193).

P9c (#191, this branch): the 3D room, the scene's Step inside, double click.

- [x] **Design:** states per size, motion, and the budget plan approved (2026-12-07). Step inside sits at the
      scene's top right (44px on phones); leaving puts the camera above the pod and lets the selection glide
      (`exit` selects the pod: out to 19); the room is a lazy chunk with its own budget line.
- [x] **Room data (TDD):** `lib/scene/room.ts`: spots, sizes, labels, commands, link curves, and the views;
      `ClusterMap.astro` reads its tile spots from it.
- [x] **Room build (TDD):** `scene3d/room.ts`, lazy: floor, walls, container in its phase color,
      ConfigMap, Secret (padlock, turning), Service (spinning), Events, dashed links and flowing dots; disposes
      all it owns. `build.ts` puts the cluster in one group so it can hide.
- [x] **Wiring:** `$insidePod` enters (700 ms to distance 3.2, then (0,3,4) to (0,10,15) over 1100 ms;
      phones fitted) and leaves; picking swaps to the room; 350 ms double click; labels and the keyboard list
      swap; no heartbeats or packets inside; reduced motion cuts and stops spin and dots.
- [x] **Step inside:** the scene's button, cluster level, a selected pod with a node.
- [x] **Budget:** the budget script follows the scene's dynamic imports; a "3D room chunk" line.
- [x] **E2e:** 3D (swiftshader, phones): button, double click, each object, Esc, `exit`, crumbs, reduced
      motion, widths.
- [x] **Verify:** `pnpm check`, e2e, widths 320 to 2560, budgets, README, gap audit.

### Task 10: Interior commands and parser (#106)

- Files (as shipped): `src/lib/commands/interior.ts` (a lazy chunk: exec, exit, decode, the pipeline
  `get secret <slug>-story -o jsonpath='{.data.story}' | base64 -d`, configmap, secret, svc, events
  `--for`), `registry.ts`, `run.ts` (asks the chunk first), `src/lib/state/scene.ts` (`$insidePod`).
- Tests: kubectl-accurate output for each; `exec` prints `Defaulted container "main" in pod "<slug>"`;
  `exit` outside a pod is a no-op line; the decode output starts with the note that base64 is an encoding;
  any other pipe is a parse error; `exec` and `exit` refused by the `?run=` allowlist.
- Commit `feat(commands): add exec, configmap, secret, svc, and events`.

### Task 11: Interior scene (#107)

- Files: `scene3d/interior.ts`, `Crumbs.tsx`, panel views in `DetailPanel.tsx`.
- Tests: Step inside, double click, and `exec` all enter; Esc, `exit`, and the breadcrumb leave; every
  interior object shows real content; Service links open in a new tab with `noopener noreferrer`.
- Commit `feat(cluster): add the pod interior`.

## Sub-stage 4e: performance, fallbacks, polish

### Task 12: Tiers, low-fps and context-loss fallback (#108)

Shipped in #198.

- [x] Gap check: the low tier, context loss and restore, and Try 3D again already shipped (4b); only
      the low-fps watcher was missing.
- [x] **fps.ts (TDD):** rolling window over counted frames, fires once.
- [x] **Wiring:** after the boot, motion only, never reduced motion; a slow scene unmounts.
- [x] **E2e:** forced low fps (`__fpsWatch`) falls back and Try 3D again returns; reduced motion never does.
- [x] **Verify:** `pnpm check`, e2e, budgets, widths, README, self-review.

- Files (as shipped): `scene3d/fps.ts` (`watchFps(onLow, { below: 25, forMs: 3000 })`, `countsFrame`), wired in
  `Scene3D.tsx`'s loop; `load.ts` (`onSlow`: unmount, the notice, 2D until Try 3D again);
  `src/lib/state/scene.ts` (`$sceneMode` reason `slow`). `pickTier` stays in `build.ts` (caps only, as
  4b shipped it): no `tier.ts` and no frame-time probe, since the watcher catches a slow GPU and the scene
  chunk had about 1 KB left. The `fixtures` build runs the watcher only when a test sets
  `window.__fpsWatch` (CI draws in software).
- Tests: low tier has no shadows; sustained low fps switches to 2D with the notice in the live region;
  `webglcontextlost` switches to 2D and `webglcontextrestored` offers to return; "Try 3D again" works.
- Commit `feat(cluster): add performance tiers and automatic 2d fallback`.

### Task 13: Accessibility audit and concept side-by-side (#109)

Shipped in #199.

- [x] axe on 3D and 2D at 1024x700, 1280x800, 1920x1080, 2560x1440 (`tests/e2e/a11y.spec.ts`); it found
      the 2D map's link names missing their visible hints (2.5.3), fixed in `ClusterMap.astro`.
- [x] 200% zoom (640x400) is the phone page, per SPEC §5 (not a scrolling page): one screen, axe clean,
      on 3D (`a11y.spec.ts`) and 2D (`phone.spec.ts`).
- [x] Side-by-side with the concept at 1280x800 and 1024x700; each deliberate difference in gap audit
      §9 and the PR.
- [x] STATUS sign-off and retrospective; README status and screenshot. Release PR #112 (v0.5.0) is mine
      to merge.
- Commits: `fix(a11y): name the 2d map's hints in its links`, then the docs.

### Task 14: The cluster in production, and the README (#200)

Decided 2026-12-08, so v0.5.0 ships the cluster on the live site. Release PR #112 waits for it.

- [x] **Flags:** `clusterDashboard`, `cluster3d`, `bootSequence`, `podInterior` default to `true` in
      `src/config/features.ts` (ADR 0009); `fixtures` and `chaosMode` stay off.
- [x] **Tests:** production e2e on `/` (dashboard, data file, 3D chunk, no fixtures pages); no test
      asserts the flags off in production.
- [x] **CI and release:** the data file check flips, one Lighthouse run on `/`, smoke checks out the
      deployed tag and always expects the dashboard, `pages["index.html"]` budget set.
- [x] **README:** rewritten for v0.5.0 (cluster live, screenshots, features, diagram, flags, CI/CD).
- [x] **Verify:** `pnpm check`, e2e, budgets, Lighthouse, widths, smoke on the preview, self-review.
- Commit `feat(cluster): turn the cluster on in production`.

## Retrospective

Moved from `docs/STATUS.md` at the Stage 5 sign-off. The concept came after 4a and 4b, so ADR 0007
redid colors, layout, and output in P1 to P7; next stage, settle the visual reference before building.
The scene budget ended with 505 bytes, so small fixes went outside the chunk. CI's software WebGL and
WebKit's resize quirk cost the most e2e time; polling frame state and one resize per page fixed most of
it. A forced fallback needs proof that it took the fallback path: the 2D axe test first ran on 3D. Small
PRs with previews kept reviews quick.
