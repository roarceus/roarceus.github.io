# Stage 6: Game layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** The concept's four game commands, badges with "cluster explored: N%", six easter eggs, and
GoatCounter events, behind `chaosMode` until the sign-off releases v0.7.0.

**Architecture:** A runtime game overlay (`lib/game/`, pure) on the static snapshot, read everywhere
through `withGame`; game commands return their first lines plus a `GameAction`, and a sequencer in
`lib/state/game.ts` plays the action's pure step list (phase, size, route, wait, select, print). The
commands live in one lazy chunk; badges and the explored list persist in `localStorage`.

**Execution:** native (chosen 2026-12-10): implemented in-session task by task, then one fresh
reviewer checks each PR's branch before it is marked ready. Plan approved 2026-12-10.

**Tech Stack:** Astro 7, React 19 islands, nanostores, TypeScript 6, Tailwind 4 tokens, three `0.187.0`,
Vitest 5, Playwright 1.65 + axe.

**Spec:** [`stage-6-design.md`](stage-6-design.md); SPEC §5, §7, §8, §10b, §11; inventory §1 and §6;
gap audit P10 to P13. [Milestone: Stage 6](https://github.com/roarceus/roarceus.github.io/milestone/7):
one issue per task (below); this plan is #226.

## Global Constraints

- No new runtime or dev dependencies.
- Budgets (design §3): `gameBytes` new, measured plus 10%; `sceneBytes` grows to measured plus 1 KB per
  PR, about 3 KB in total; `islandBytes`, `startupBytes`, `pages["index.html"]` re-baselined to measured
  plus 10% only in the PR that crosses them, reason in `budgets.json`'s `$comment`.
- Game output strings exactly as design §4 (inventory §1 and §6); tones ok, warn, bad, cmd.
- Timings: delete Running 900 ms after ContainerCreating; restart 800 ms; scale 700 ms; shrink target
  0.05; packets use `HOP_MS` 420. Replicas 1..4; at most 12 pods per node.
- Reduced motion: every wait 0, no packets, no shrink, grow, or shake; same lines, same final state.
- Everything behind `chaosMode` (default `false`); GoatCounter behind `analytics` (default `false`).
  CI's dashboard build sets `PUBLIC_ENABLED_FLAGS=fixtures,chaosMode`.
- `localStorage` only through `lib/state/progress.ts` (and Task 8's opt-out), every access in try/catch.
- No glow or gradients in the chrome; tokens only; `--scene-*` only in the scene.
- CSP: unchanged until Task 8, which adds only the GoatCounter origin to `img-src` and `connect-src`.
- Copy: no em or en dashes, no middle dots, no curly quotes; first person in docs.
- Every internal URL through `url()`; scene-only code stays out of `run.ts` and `terminal.ts`.
- E2e conventions in `tests/e2e/CLAUDE.md`; game e2e tests are `@dashboard`.

## Review Focus

- **Leaving `/` mid-sequence** (a page transition while a pod is Terminating): no timer fires after,
  no error in the console, and coming back starts with a clean overlay (Task 1 e2e).
- **Typing during a sequence:** `get pods` mid-delete runs at once and shows `Terminating` `0/1`; the
  final lines still print and are announced once (Task 2 e2e).
- **Turning reduced motion on mid-sequence:** the sequence finishes at once with the same final state
  and lines (Task 1 unit with a motion switch between steps).
- **Storage that throws or holds junk** (private mode, `{"badges": 5}`): the game works, nothing is
  stored, no console error (Task 6 unit and e2e).
- **Every pod already failing:** `chaos start` prints `chaos: every pod is already failing` and changes
  nothing (Task 3 unit).

---

## Sub-stage 6a: game state and delete pod

### Task 1: Game overlay, sequencer, and the health pill (#227)

Split in two PRs (2026-12-10): #227 is the overlay, the generator, the sequencer, `run.ts`, and the
terminal and panel reading `$liveSnapshot` (`withGame` over the snapshot), with ADR 0011 (Steps 1 to 3,
plus Step 4's `get pods` READY). #238 is the rest of Step 4 (scene, 2D map, pill) and Steps 5 and 6.
#238 is in two PRs too (2026-12-10, over 500 lines): the first renders game state in the scene and on
the 2D map (Step 4 but the pill); the second adds the pill, `__game`, CI's `fixtures,chaosMode` build,
and `game.spec.ts` (Step 4's pill, Steps 5 and 6).
`GameAction`, the `game` field on results, and its `play` call in `run.ts` land with Task 2, the first command that
returns an action: until then nothing would build its steps.

**Files:**

- Create: `src/lib/game/overlay.ts` (+ test), `src/lib/game/random.ts` (+ test),
  `src/lib/game/steps.ts` (+ test), `src/lib/state/game.ts` (+ test), `docs/adr/0011-game-state-overlay.md`
- Modify: `src/lib/commands/types.ts` (`game?: GameAction` on results), `src/lib/state/run.ts` (start a
  sequence after a result with `game`), `src/lib/commands/get.ts` and `describe.ts` and `panel.ts`
  (read through `withGame`), `src/components/cluster/scene3d/{adapter,build}.ts` (phase materials,
  size easing, shake), `src/components/cluster/map-sync.ts` (2D `data-phase`, scale, clone circles),
  `src/lib/scene/layout.ts` (slots for `max(12, count)`), `src/components/layout/TopBar.astro`
  (pill script), `src/components/terminal/Terminal.tsx` (`__game` hook in fixtures),
  `.github/budgets.json`, `.github/workflows/ci.yml` (dashboard flags), `tests/e2e/CLAUDE.md`

**Interfaces:**

- Produces: `type GamePhase = PodPhase | 'ContainerCreating' | 'Terminating' | 'CrashLoopBackOff'`;
  `interface GameState { pods: Record<string, { phase: GamePhase; size: number }>; replicas:
Record<string, number> }`; `emptyGame(): GameState`; `withGame(s: ClusterSnapshot, g: GameState):
ClusterSnapshot` (clones as pods `<slug>-r<i>` with `cloneOf`); `failing(g, s): number`.
- Produces: `type GameAction = { kind: 'delete' | 'restart' | 'chaos'; slug: string } | { kind:
'scale'; slug: string; replicas: number }`; `type Step = { kind: 'phase'; slug; phase } | { kind:
'size'; slug; size } | { kind: 'route'; route: Route } | { kind: 'wait'; ms } | { kind: 'select';
selection } | { kind: 'replicas'; slug; count } | { kind: 'print'; lines: Line[] }`;
  `createRandom(seed: number): () => number`.
- Produces: `$game: ReadableAtom<GameState>`; `play(steps: Step[]): Promise<void>`; `resetGame():
void` (cancels timers); `sequenceDone(): Promise<void>` (resolves when none plays).

- [x] **Step 1: Failing tests:** `overlay.test.ts`: `withGame` with an empty game deep-equals the
      snapshot; a CrashLoopBackOff override shows in the pod and `failing` is 1; `replicas: { asktrace: 3 }` adds `asktrace-r2`, `asktrace-r3` after `asktrace` on its node. `random.test.ts`: seed 1
      gives the same first five numbers twice, all in [0, 1). `steps.test.ts` is filled by Tasks 2 to 5.
      `game.test.ts` (fake timers): `play([phase, wait 900, phase])` sets the second phase only after
      900 ms; with reduced motion it sets both at once and drops `route` steps; `resetGame()` mid-play
      leaves `emptyGame()` and fires nothing later; a `select` step is skipped when `$selection`
      changed since the play started; switching reduced motion on mid-play finishes at once.
- [x] **Step 2: Run** `pnpm exec vitest run src/lib/game src/lib/state/game` and see them fail.
- [x] **Step 3: Implement** the overlay, generator (mulberry32), store, and sequencer; `run.ts` calls
      `play` for a result's `game` without awaiting it, and awaits `sequenceDone()` before running a
      command whose verb is a game verb; `resetGame()` runs on `astro:before-swap` and unmount.
- [x] **Step 4: Render:** `get pods` READY `0/1` for CrashLoopBackOff, Terminating, ContainerCreating
      (unit in `get.test.ts`); the scene's phase materials and size easing, the shake only with motion;
      `map-sync` sets `data-phase` and scale; the pill shows `All pods healthy` or `<n> pod(s) failing`
      with `data-health="ok|bad"` and a fixed width. ADR 0011 records the overlay.
- [x] **Step 5: E2e** (`@dashboard`, a new `game.spec.ts`): through `__game.set(...)`, a failing pod
      turns the pill to `1 pod failing` at 1280 and the 2D map's `data-phase` at 320; leaving `/` and
      coming back shows `All pods healthy`. Production build: `__game` is undefined.
- [x] **Step 6: Run** `pnpm check` and both e2e builds; record the scene, island, and startup sizes
      in the PR. Commit `feat(game): add the game overlay, sequencer, and live health pill`.

### Task 2: delete pod and self-healing (#152)

**Files:** Create `src/lib/commands/game/delete.ts` (+ test), `src/lib/commands/game/index.ts` (the lazy
chunk's entry); modify `src/lib/commands/registry.ts` (one `game` loader beside `interior`),
`src/lib/game/steps.ts`, `src/lib/commands/panel.ts` and `DetailPanel.tsx` (the `delete pod` button),
`.github/budgets.json` (`gameBytes`), `tests/e2e/game.spec.ts`.

**Interfaces:** Consumes Task 1. Produces `deleteSteps(s: ClusterSnapshot, slug: string): Step[]` and
the loader `loadGame(): Promise<GameCommands>`, which Tasks 3 to 7 add to.

As built (2026-12-10, startup had 375 bytes left): the lazy chunk builds the steps and a result carries
them as `game?: Step[]` (no `GameAction` type), so `run.ts` only calls `play`; `GAME_VERBS` moved to
`lib/state/game.ts`, so `lib/game/steps.ts` loads only with the chunk. The loader is `registry.ts`'s
`game` (entry `commands/game/index.ts`, chunk `game.*.js`), and `delete` registers only with
`chaosMode`. The sequence starts with the concept's request (kubectl, apiserver, etcd, apiserver)
before the three routes, as inventory §6 has it; a result whose steps start with `select` opens that
panel (`effects.ts`). Startup crossed its budget: calling `play` brings Task 1's sequencer (tree-shaken
until then, about 410 bytes) into startup, so `startupBytes` and `pages["index.html"]` were re-baselined
to measured plus 10% (Global Constraints).

Split in two PRs (2026-12-10, over 500 lines): #152 is the command, its steps, the run path, the panel
effect, the game chunk and its budget, with unit tests. #244 is the scene flying
`$gameRoute`, the pod panel's `delete pod` button, and the Step 5 e2e (Step 6's screenshots with it).
#245 merged part one and closed #152 (2026-12-10).

- [x] **Step 1: Failing tests:** `delete.test.ts`: the first two lines and tones exactly (design §4); a
      cordoned or unscheduled slug gives `error: only pods on Ready nodes can be recreated here` (bad).
      `steps.test.ts`: `deleteSteps` is select, Terminating, size 0.05, three routes in the order
      controller-manager, scheduler, `kubelet/<node>`, size 1 with ContainerCreating, wait 900, Running
      (also for a Completed pod), print the three final lines.
- [x] **Step 2: Run** and see them fail; **Step 3: implement**; **Step 4: run** and pass.
- [x] **Step 5 (#244): E2e:** the Self-heal chip at 1280x800 and 1024x700 prints both groups in order and
      ends Running; at 320 the window shows the final lines; with reduced motion both groups print at
      once; `get pods` typed mid-delete shows `Terminating`; the pod panel's `delete pod` button is a
      44px target and keyboard reachable; axe clean mid-sequence and after.
- [x] **Step 6 (#244): Commit** `feat(game): add delete pod packets, panel button, and e2e`; concept screenshots at 1280x800
      and 1024x700 in the PR.

## Sub-stage 6b: chaos

### Task 3: chaos start (#154)

**Files:** Create `src/lib/commands/game/chaos.ts` (+ test); modify `src/lib/game/random.ts`
(`pickChaosTarget`), `steps.ts`, `game.spec.ts`, and `src/components/terminal/game-hook.ts`
(`__game.seed(n)`, moved here from #238: nothing read the generator before `chaos start`).

**Interfaces:** Produces `pickChaosTarget(s: ClusterSnapshot, g: GameState, rng: () => number): string
| undefined` (candidates: pods on Ready nodes, clones included, not CrashLoopBackOff, sorted by slug).

As built (2026-12-11): `pickChaosTarget(s, rng)` takes the live snapshot (`withGame`), which is what
a command's context holds, so it reads the game's phases there instead of taking `GameState` too.
`random.ts` also keeps the game's generator (`gameRandom`, seeded from the clock; `seedRandom` backs
`__game.seed`). `chaosSteps` is select then CrashLoopBackOff, so the pod's panel opens with the result
as `delete pod`'s does; on phones the window shows a game command's lines anyway (`DetailPanel`), since
chaos prints no final lines (design §5). The adapter's `state()` gains `rocking` (pods the shake tilts
now), so e2e reads the shake: the adapter rocks pods on z, it has no x offset. `gameBytes` re-baselined
to the measured 982 plus 10%. Review (my call): the pick also skips pods mid-delete (Terminating,
ContainerCreating), or the delete would bring the pod back Running under the chaos line.

- [x] **Step 1: Failing tests:** a fixed `rng` returning 0 picks the first slug by sort; no candidates
      gives `chaos: every pod is already failing` and no action; the two lines and tones exactly; a
      clone's hint names its original (`hint: kubectl rollout restart deploy/asktrace`); `chaos`,
      `chaos start`, `chaos anything` all run it.
- [x] **Step 2: Run, implement, run.**
- [x] **Step 3: E2e:** with `__game.seed(1)`, Break something picks the known pod, the pill reads
      `1 pod failing`, `get pods` shows `0/1 CrashLoopBackOff`; at 320 the window shows the lines; with
      reduced motion no shake (the adapter's x offset stays 0 via `__scene3d.state()`).
- [x] **Step 4: Commit** `feat(game): add chaos start`; screenshots in the PR.

### Task 4: rollout restart (#155)

**Files:** Create `src/lib/commands/game/rollout.ts` (+ test); modify `steps.ts`, `game.spec.ts`.

**Interfaces:** Produces `restartSteps(s: ClusterSnapshot, slug: string): Step[]` (the original and all
its clones).

As built (2026-12-11): `restartSteps(s, slug)` takes the live snapshot, as `chaos` does, and finds the
clones there (`cloneOf`). Before the long packet it sends the concept's `request()` (kubectl,
apiserver, etcd, apiserver), as `delete pod` does; the concept awaits both. `deleteSteps` and
`restartSteps` share one builder. `deploy/`, `deployment/`, and `deployments/` all name a deployment;
a pod on a cordoned node restarts (the concept checks only for a node). My wording for two errors the
concept has no case for: no name gives `error: required resource not specified` (kubectl's), and a
subcommand other than `restart` is an unknown command. `gameBytes` re-baselined to the measured 1328
plus 10%.
Phones have chips but no command input, so they couldn't run the hint's command. My call
(2026-12-11): `chaos start`'s hint now links its command (the line's `parts`), so a tap runs the restart
anywhere; the concept's hint is plain text, and the line reads the same.

- [x] **Step 1: Failing tests:** `rollout restart deploy/<slug>` and bare `<slug>` both work; a clone
      slug, an unknown slug, or an unscheduled one gives `Error from server (NotFound): deployments.apps "<slug>" not found` (bad); final lines include `badge unlocked: survived chaos`
      (warn) on every restart; `restartSteps` has one route apiserver, controller-manager, apiserver,
      scheduler, apiserver, kubelet and `wait 800` before Running.
- [x] **Step 2: Run, implement, run.**
- [x] **Step 3: E2e:** chaos then the hint's command returns the pill to `All pods healthy`; restarting
      while another pod fails keeps `1 pod failing`.
- [x] **Step 4: Commit** `feat(game): add rollout restart`; screenshots in the PR.

## Sub-stage 6c: scale

### Task 5: scale deployments (#153)

**Files:** Create `src/lib/commands/game/scale.ts` (+ test); modify `steps.ts`, `interior.ts` (clone
refusal), `panel.ts` and `DetailPanel.tsx` (`scale to 3`; no game buttons or Step inside on clones),
`map-sync.ts`, `game.spec.ts`, `src/lib/scene/layout.test.ts`, and the 3D clones in
`scene3d/adapter.ts` (moved here from #238: `scale` is the first thing that makes clones; place them on
`cloneSlots` from `lib/scene/clones.ts` and the node `slots` from `layout.ts`, as the 2D map does). Clones only go on Ready nodes: a cordoned
era's 12 slots reach past its platform.

**Interfaces:** Produces `scaleSteps(s: ClusterSnapshot, g: GameState, slug: string, n: number):
Step[]`.

As built, part one (2026-12-11; part two, #249, adds the 3D clones, the panel's `scale to 3`, and the
phone e2e): `scaleSteps(s, slug, n)` takes the live snapshot, as `restartSteps` does, and counts the
clones there. The concept sends one request, then a packet per new clone, and starts the next packet
while the last clone is still ContainerCreating, so its 700 ms wait splits the packet's. A full node
still sends the packet that finds it full. `scale` takes `deploy/`, `deployment/`, `deployments/`, or
the bare name, as `rollout` does. The concept's select also opens the panel, so a sequence's select
step now opens its panel too (for the command's entry), which shows the node's after scaling. Scaling
down drops the removed clones' game state, so one scaled back starts fresh. `NODE_PODS` (12) moved to
`lib/scene/clones.ts`, which the layout and the game chunk both read. `gameBytes` re-baselined to the
measured 1744 plus 10%.

As built, part two (#249, 2026-12-11): the 3D scene follows the live snapshot: `withClones(layout,
places)` in `layout.ts` puts each clone on its node's slot from `cloneSlots`, after its pod, with its
pod's size and a label; Scene3D adds or removes the mesh (`buildScene`'s `addPod` and `removePod`),
the pick target, and the object list row, and the adapter's `add` and `remove` give a clone its pod's
node, skills, and phase material and grow it in from 0. The pod panel's `scale to 3` runs
`kubectl scale deploy/<slug> --replicas=3`; a clone's panel has no `step`, so no row. `sceneBytes`
went to the measured 159022 plus 1 KB.

- [x] **Step 1: Failing tests:** `--replicas=0`, `5`, `x`, a clone, or a cordoned pod give `error: try scale deploy/<pod on a Ready node> --replicas=1..4` (bad); up adds clones in order, each a route
      apiserver, scheduler, apiserver, kubelet, then ContainerCreating, wait 700, Running; down removes
      the newest first; a node already at 12 pods adds none and still prints `scaled to <n>`; adding
      clones never moves an existing pod (layout test); `exec -it asktrace-r2 -- sh` gives `error: replicas share the same insides, step into the original pod` (bad).
- [x] **Step 2: Run, implement, run.**
- [x] **Step 3: E2e:** `scale to 3` adds two pods in 3D and on the 2D map at 1280 and 320, selects the
      node; `get pods` lists the clones after the original; a clone's panel has no buttons.
- [x] **Step 4: Commit** `feat(game): add scale with replica pods`; screenshots in the PR.

## Sub-stage 6d: badges

### Task 6: Badges and cluster explored (#228)

**Files:** Create `src/lib/game/badges.ts` (+ test), `src/lib/state/progress.ts` (+ test),
`src/lib/commands/game/badges.ts` (+ test); modify `src/lib/state/run.ts` (unlock and seen hooks),
`panel.ts` and `DetailPanel.tsx` (badges list view, the about view's explored line), `game.spec.ts`.

**Interfaces:** Produces `BADGES: readonly { name: BadgeName; line?: string; hint: string }[]`;
`explored(seen: ReadonlySet<string>, s: ClusterSnapshot): number` (floor of percent); `parseProgress(raw:
string | null, s: ClusterSnapshot): Progress`; `$progress`; `markSeen(key: string): void`; `unlock(name:
BadgeName): string | undefined` (the line, only on a new unlock).

As built (#228, 2026-12-12): `lib/game/badges.ts` holds the pure rules (`BADGES`, `exploredKeys`,
`seenKey`, `explored`, `parseProgress`, `earned`, `BADGE_TYPES`); `lib/state/progress.ts` holds
`$progress` and `recordRun(keys, event)`, which marks seen keys, unlocks, and returns the unlock lines
(instead of separate `markSeen` and `unlock`). It reads storage once the cluster loads. `run.ts`
earns `first-command` before the command runs (so `get badges` agrees with the line under it), then
marks the panel's detail (never a game command's, decision 4; `interior` inside a pod) and unlocks
`survived-chaos` on a restart and `easter-egg` on a result with `egg` (Task 7 sets it). Unlock lines
go in `result.after`, under the output and in the live region; the phone window, which shows a run's
view rather than its output, shows them above the view. `get badges` wraps `get` in the registry and
loads the game chunk; `-o yaml|name` and `-n kube-system` open no panel, as for any `get`. My calls:
an error or a typo counts as a first command (any non-blank line); a line typed before the cluster
loads earns nothing until the next one; two open tabs keep the last write; a streamed `logs -f`
shows the unlock line before its lines finish.

- [x] **Step 1: Failing tests:** each unlock rule in design §6.1; the line prints once and never for
      `survived-chaos` (its line is the restart's); `explored` keys per §6.2, lists mark nothing;
      `parseProgress` drops bad JSON, unknown badges, and stale keys; a storage whose `getItem` and
      `setItem` throw leaves the game working and writes nothing; `get badges` table and footer exactly
      as §6.1.
- [x] **Step 2: Run, implement, run.**
- [x] **Step 3: E2e:** a first chip click prints `badge unlocked: first command`; a reload keeps it and
      `get badges` shows `Unlocked`; the about view's line links to `get badges` at 320 and 1280; with
      `localStorage` throwing (an init script) nothing errors.
- [x] **Step 4: Commit** `feat(game): add badges and cluster explored` (#252).

## Sub-stage 6e: easter eggs

### Task 7: Easter eggs (#229)

I approved design §7's lines as drafted on 2026-12-12.

As built (#229, 2026-12-12): `game/eggs.ts` holds `egg(cmd)`, which returns the egg's result (with
`egg: true`) or undefined. `run.ts` keeps only the verb names (`sudo`, `rm`, `vim`, `vi`, `nano`,
`k9s`, `whoami`, `auth`, empty without `chaosMode`) and asks the game chunk, through `registry.ts`'s one
`game` loader, before the unknown-command error; `get` asks it for `secrets` and `secret` before its
unknown type. None is in the registry, so `help`, Tab, and `?run=` never offer them, except that `get`
is read-only, so `?run=get secrets` runs the egg (the only way to one on a phone, which has no input).
An egg sends no packet and opens no panel. My calls: `sudo` alone counts; `rm` counts only as
`rm -rf /` or `rm -rf /*`; `auth` only as `auth whoami`; `vim` and friends take any arguments.

**Files:** Create `src/lib/commands/game/eggs.ts` (+ test); modify `src/lib/commands/run.ts` (the egg
verbs go to the game chunk before the unknown-command path), `game.spec.ts`.

- [x] **Step 1: Failing tests:** each input in design §7 gives its exact lines and tones and unlocks
      `easter-egg`; `get secrets` inside a pod still runs the interior's command; none appears in
      `help` or Tab completion; with `chaosMode` off each is `error: unknown command`.
- [x] **Step 2: Run, implement, run.**
- [x] **Step 3: Commit** `feat(game): add easter eggs` (#253).

## Sub-stage 6f: analytics

### Task 8: GoatCounter page views and command events (#230)

The GoatCounter account exists (2026-12-12): site code `roarceus`, https://roarceus.goatcounter.com, so
this task stays in Stage 6. To weigh while building: a per-browser opt-out for my own visits.
GoatCounter's IP ignore list already works; its `#toggle-goatcounter` flag works only with
`count.js`, which we don't use, so an opt-out would be ours (a stored flag that `count` checks).

As built (#230, 2026-12-12): I chose the query-param opt-out. `?count=off` on any page stores
`roarceus.count.off` in this browser and `?count=on` clears it; `count` checks it. That makes
`lib/analytics/goatcounter.ts` the second `localStorage` user beside `progress.ts` (every access in
try/catch): going through `progress.ts` would pull nanostores into the page-view script. `count` also
sends nothing off the production origin, so a local production build never counts. Events name the
resource in kubectl's form: plural for `get` (`cmd/get-pods`), singular for `describe` and `delete`
(`cmd/delete-pod`); any `--help` is `cmd/help`, since such a line runs help whatever its verb. Page
views send the path only (no referrer or title), from `components/layout/PageView.astro`, which
`BaseLayout` renders only with `analytics`; `eventPath` and `countCommand` sit in
`lib/analytics/events.ts`, loaded by `run.ts` per run. The CSP helper takes both endpoints
(`cspDirectives({ contact, analytics })`).

**Files:** Create `src/lib/analytics/goatcounter.ts` and `events.ts` (+ tests),
`src/components/layout/PageView.astro`; modify `src/lib/seo/csp.ts`, `.github/scripts/check-csp.mjs`,
`src/pages/404.astro`, `src/config/features.ts`
(`analytics: false`), `src/config/site.ts` (site code), `src/lib/state/run.ts` (the "Stage 6 analytics
hook"), `src/layouts/BaseLayout.astro` (page view), `astro.config.mjs` (CSP), README (manual setup).

**Interfaces:** Produces `eventPath(cmd: ParsedCommand, known: boolean): string` (`cmd/get-pods`,
`cmd/unknown`); `count(path: string, opts: { event: boolean }): void`.

- [x] **Step 1: Failing tests:** `eventPath` never contains a name, flag, or argument beyond verb and
      resource; `count` builds `https://<code>.goatcounter.com/count?p=...&e=true` and does nothing
      with the flag off, in fixtures, or on a preview base path.
- [x] **Step 2: Run, implement, run;** a static test checks the CSP gains only the GoatCounter origin.
- [x] **Step 3: Commit** `feat(config): send goatcounter page views and command events` (#254).

## Sub-stage 6g: sign-off

### Task 9: Stage 6 sign-off and v0.7.0 (#231)

As built (#231, 2026-12-12): only `pages["plain/index.html"]` crossed its budget (measured 3553 with
the page view), so it alone is re-baselined; the island (33466) and startup (103331) stay under theirs.
The dashboard sends its page view from the island: one more module script on `/` (any, even one with no
imports) made WebKit reveal it without its view transition, 3 to 8 times in 30 runs against 0 in 20
on main. The flag-off unit tests now check each game command and egg runs through the registry.
The new axe tests (`a11y.spec.ts`, "accessibility of the game on home") run the Self-heal chip on the 2D
map, since software 3D on CI's WebKit can hold fades longer than Terminating lasts (#233).

- [x] **Step 1:** Remove `chaosMode` (and `analytics` if Task 8 shipped) from `features.ts`, keep the on
      branches, update `chips.test.ts`, `features.test.ts`, `ci.yml`, and the production e2e gate test.
- [x] **Step 2:** axe on `/` mid-sequence and after, motion on and off, at 320, 768, 1280; README
      (features, commands, architecture diagram, status), STATUS retrospective, this plan ticked.
- [x] **Step 3:** Merge release-please's PR when I approve; production smoke passes, and a page view
      and a command show in https://roarceus.goatcounter.com (the first real count). Done 2026-12-13:
      #240 released v0.7.0 (6c75d995), deploy and smoke (10 of 10) passed, and I saw both counts and
      checked `?count=off` in my browsers.

## PR order

6a (Task 1, then Task 2), 6b (Task 3, then Task 4), 6c (Task 5), 6d (Task 6), 6e (Task 7, after the
copy approval), 6f (Task 8, when the site code exists), 6g (Task 9). One PR per task; Task 1 splits into
two PRs (overlay and sequencer; rendering and pill) if it passes about 500 lines.

## Sign-off and retrospective

Moved from `docs/STATUS.md` in #265 (Stage 7).

**Stage 6 (Game layer): done and in production as v0.7.0** (#255 merged as 30eb3c3c, release PR #240
merged as 6c75d995 on 2026-12-13). The sign-off (#255, #231) removed the `chaosMode` and `analytics`
flags, so the game and GoatCounter ship in production. Milestone closed 2026-12-13. Plan: [`stage-6.md`](stage-6.md); design:
[`stage-6-design.md`](stage-6-design.md);
[milestone](https://github.com/roarceus/roarceus.github.io/milestone/7). Flags: `fixtures` only (off).

- **Shipped (16 merged PRs, #232 to #254 except release PR #240, and this sign-off):** #232 design and
  plan. Test and runner fixes outside the tasks: #234 (WebKit settle flake, #233), #237 (empty
  `ubuntu.sources`, #236). 6a: #239 overlay, sequencer, ADR 0011 (#227); #242 game state in the scene
  and 2D map (#238); #243 health pill, `__game`, `game.spec.ts` (#241); #245 and #246 `delete pod`
  (#152, #244). 6b: #247 `chaos start` (#154); #248 `rollout restart` (#155). 6c: #250 and #251
  `scale` (#153, #249). 6d: #252 badges and cluster explored (#228). 6e: #253 easter eggs (#229). 6f:
  #254 GoatCounter (#230). 6g: this PR (#231): flags removed, `plain/index.html` budget re-baselined,
  axe on `/` mid-sequence and after (320, 768, 1280; motion off and on), README and this file.
- **Sign-off:** links: [milestone](https://github.com/roarceus/roarceus.github.io/milestone/7), release
  PR #240, #255's preview (screenshots in its description). After the release (2026-12-13): the
  Release workflow's deploy and production smoke (10 of 10) passed, and I saw the first real page view
  and command at https://roarceus.goatcounter.com and checked `?count=off` in my browsers. Not verified: real iOS Safari, a slow GPU, 3D speed on a real phone.
- **Retrospective:** the overlay (ADR 0011) paid off: one `$liveSnapshot` fed the terminal, panel,
  both maps, and the scene, so every command after `delete pod` was mostly steps and lines. Splitting a
  task in two PRs whenever it passed 500 lines (Tasks 1, 2, and 5) kept reviews small. The costs were
  budgets (the island grew twice; one stray import of `layout.ts` cost 3.3 KB) and timing: sequences
  under reduced motion, a hover caching pick targets, and pod sizes read from shrunk meshes each hid a
  bug that only a test caught. Keeping the whole stage behind `chaosMode` let every PR merge without a
  release, but it doubled each gate test (on and off); next stage, flag only what can sit half done. The
  dashboard WebKit flakes are still open and go to Stage 7. Stage 5's sign-off and retrospective moved
  to [`stage-5.md`](stage-5.md).

## Decisions (2026-12-12; the stage numbers here are superseded by 2026-12-14's)

2026-12-14's are in [`stage-7.md`](stage-7.md).

Design §7's egg lines approved as drafted. The GoatCounter account exists, so 6f stays in Stage 6 (a
per-browser opt-out is weighed in Task 8). #235 is for Stage 7; the dashboard WebKit flakes stay a
known issue, not worked on. Milestones: Stages 4 and 5 closed, all named "Stage N: Name"; the "3D
cluster view" stage is gone, so Missions is Stage 8 (v1.1.0, milestone 10) and Incidents Stage 9
(v1.2.0, milestone 11). SPEC §11 and the README follow; ADRs and old plans stay as written.
