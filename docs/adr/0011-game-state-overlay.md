# 0011. Game state is a runtime overlay on the snapshot

- **Status:** accepted
- **Date:** 2026-12-10
- **Deciders:** Sohan Patil

## Context

Until Stage 6 the cluster snapshot (`cluster.<hash>.json`, built from `src/content/`) was the only
source of pod state: every command, the panel, both maps, and the 3D scene read it, and it never
changed after it loaded. Stage 6's game commands (design §3, §4) change pods at runtime: `delete pod`
takes a pod through Terminating and ContainerCreating, `chaos start` puts one in CrashLoopBackOff,
`rollout restart` cycles one, and `scale` adds replicas. Those states must show the same way in
`get pods`, `describe`, the panel, both maps, the scene, and the health pill, and they reset on reload
and on leaving `/` (design §2.8).

## Decision

- The game's state is a small overlay, `GameState` in `src/lib/game/overlay.ts` (pure, no DOM): a
  phase and a size per changed pod, and a replica count per original pod. Clones are pods named
  `<slug>-r2` to `<slug>-r4` with `cloneOf` set, placed right after their pod in its list.
- Every reader sees the cluster through one function, `withGame(snapshot, game)`. The store
  `$liveSnapshot` in `src/lib/state/game.ts` is that function over `$snapshot` and `$game`; commands
  (through `run.ts`), the panel, and in the next PR the maps, the scene, and the pill read it. An empty
  game returns the snapshot itself, so nothing changes until a game command runs.
- `PodPhase` in `src/lib/content/cluster.ts` widens to include `ContainerCreating`, `Terminating`, and
  `CrashLoopBackOff`, so the overlaid snapshot keeps the `ClusterSnapshot` type. Content still only
  produces `ContentPhase` (`Running`, `Pending`, `Completed`) through `podPhase()`.
- A game command returns its first lines and a `GameAction`; a pure function in `src/lib/game/` turns
  the action into timed steps (Tasks 2 to 5), and the sequencer in `src/lib/state/game.ts` plays them
  outside the run queue. A game verb waits for the sequence that plays (`sequenceDone()`).
- The terminal island calls `resetGame()` on `astro:before-swap` and on unmount, which cancels every
  pending step and empties the overlay. Nothing is stored; badges (Task 6) persist on their own.

## Alternatives considered

- **Mutate the snapshot in place:** no way back to the content's state without reloading it, and every
  reader would need to know when it changed.
- **Readers ask the game store directly** (each command, map, and the scene checks `$game` next to the
  snapshot): the game's rules would spread across every reader, and clones would need special cases
  in each list.
- **A separate `GamePhase` type outside the snapshot:** `withGame` couldn't return a `ClusterSnapshot`,
  so every reader would need a second type for the same data.

## Consequences

- The snapshot stops being the only source of pod state; anything new that shows pods reads
  `$liveSnapshot`, not `$snapshot`.
- Code that switches on a pod's phase must handle the three game phases (TypeScript enforces it for
  the `Record<PodPhase, ...>` maps). Inside a pod's room a game phase shows the pending color.
- Rendering in the scene and on the 2D map, and the health pill, follow in the next PR (#238).
