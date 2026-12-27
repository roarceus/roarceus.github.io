# Game conventions (ADR 0011)

- Read pods through `$liveSnapshot` (snapshot plus game overlay), never `$snapshot`.
  Startup code must not import `lib/scene/layout.ts` (the scene and the build's): one import put it in
  a shared startup chunk, +3.3 KB on the island (#238). Clone slots live in `lib/scene/clones.ts`.
- **Crane times (#308):** a pod's way out, in, and in from the barge takes `LIFT_MS` (`lib/scene/lift.ts`), and an island has one crane, so
  steps on one island run one after the other: `rollout restart` too. Import nothing else from `lib/scene/crane.ts`
  here: it brings the islands' tables along (+1.3 KB).
- ContainerCreating lasts about 2.1 s (the crane, then a pause): poll it
  with `expect.poll` and `intervals: [50]`, not `toHaveAttribute`. Commands read the live snapshot
  (`cloneOf`). Line tones: the design's "bad" is `'error'`, "cmd" is `'muted'`. A sequence's `select` step opens its panel too
  (`play(steps, entryId)`), unless the run already opened it; `scale` relies on it for the node panel.
- `__game.seed(n)` seeds `chaos start`'s pick: seed 1 picks
  `neu-grade-calculator` in the fixtures build (#154).
- `rollout restart` takes `deploy/<slug>` or the bare slug, originals only, and
  restarts the clones too; chaos's hint links it, since phones have no command input (#155). On phones the window shows a game command's lines, not the pod panel it opened.
- Under reduced motion both `delete pod` groups land in one
  tick, so the live region says only the final lines' summary (they repeat the first line).
- Badges (#228): `lib/state/progress.ts` is the only `localStorage` user, read once the cluster loads;
  unlock lines ride in `result.after` and `Entry.unlocked`. Every dashboard e2e test starts with empty
  storage, so its first command prints `badge unlocked: first command` under its output.
- Scale-down (#257) takes each clone out by crane, or in 600 ms from the barge. Phones have no command input, so typed
  game and pod e2e cases run at 1280 only.
- Self-heal (#256): `chaos start` notes each crash in `lib/game/crashes.ts` (game state keeps phases,
  not when they changed), and the field selector heals in that order; one failing pod heals exactly as
  `delete pod` does. The chip deletes nothing on a healthy cluster, so `delete pod` e2e types it.
- Pending pods (#280): `GameState.waiting` is the queue, oldest first; `withGame` moves those clones to
  `unscheduled` with no `node`, so check `node`, not `cloneOf`, before treating a replica as running. In
  `steps.ts` the `queue` step comes before `replicas`, or the clone flashes on the full node. The queue is
  only ever non-empty while its node is full. `withClones` hands back the layout's own positions, and
  Scene3D compares them by reference to know what moved. `WAITING` in `layout.ts` places the grid.
- Easter eggs (#229): only their verb names sit in `run.ts`; the game chunk's `egg(cmd)` decides,
  and `?run=get secrets` runs one (`get` is read-only). An egg sets `result.egg`, sends no packet.
- `PodPhase` has three game phases; content produces `ContentPhase` only. Sequencer tests stub `matchMedia`
  for reduced motion, and `actAsync` takes a void function, so wrap `play` as `void play(...)`.
  `actAsync` doesn't wait for a run: a component test that needs one done uses `act(() => runCommand())`.
- `play` never rejects, but a step that throws (a store listener included) is logged with `console.error`, so
  the e2e runtime-error check reports it instead of the game stopping halfway in silence (#304).
- `chaos start` and Self-heal set `leave`, so they take the visitor out of a pod (#362); `chaos start` picks the pod they are in
  first. The room's color follows `$liveSnapshot` in `room.ts` (3D) and `data-phase` in `map-sync.ts` (flat).
