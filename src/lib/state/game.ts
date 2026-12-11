import { atom, computed } from 'nanostores';

import type { Selection, Step } from '@/lib/commands/types';
import { emptyGame, withGame, type GamePod, type GameState } from '@/lib/game/overlay';
import type { Route } from '@/lib/scene/route';

import { $reducedMotion } from './motion';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { announce, appendEntry, cancelAnnounce, newEntryId, summarize, type Entry } from './terminal';

/**
 * The game's state and its sequencer (design §3, ADR 0011). A sequence plays outside the run queue, so
 * commands typed during it run at once; `run.ts` holds back the next game command until it ends. The
 * game resets on reload and on leaving `/` (`resetGame`).
 */

/**
 * The game's verbs (`delete pod`, `rollout restart`, `scale`, `chaos start`): each waits for the
 * sequence that plays.
 */
export const GAME_VERBS: ReadonlySet<string> = new Set(['delete', 'rollout', 'scale', 'chaos']);

export const $game = atom<GameState>(emptyGame());

/** The cluster as every reader sees it: the snapshot with the game on it; undefined until it loads. */
export const $liveSnapshot = computed([$snapshot, $game], (snapshot, game) =>
  snapshot.data === undefined ? undefined : withGame(snapshot.data, game),
);

/** A sequence's packets for the scene. A new object each time, so the same route twice fires twice. */
export const $gameRoute = atom<{ id: number; route: Route } | undefined>(undefined);

let generation = 0;
let routeId = 0;
const playing = new Set<Promise<void>>();
/** Ends every pending wait at once (reset, or reduced motion turning on). */
const pendingWaits = new Set<() => void>();

function setPod(slug: string, change: Partial<GamePod>): void {
  const game = $game.get();
  const phase = $liveSnapshot.get()?.projects.find((project) => project.slug === slug)?.phase ?? 'Running';
  const pod = { phase, size: 1, ...game.pods[slug], ...change };
  $game.set({ ...game, pods: { ...game.pods, [slug]: pod } });
}

function wait(ms: number): Promise<void> {
  if (ms <= 0 || $reducedMotion.get()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      stop();
      pendingWaits.delete(done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    // Turning reduced motion on mid-sequence lands the rest at once (SPEC §5).
    const stop = $reducedMotion.listen((reduced) => {
      if (reduced) done();
    });
    pendingWaits.add(done);
  });
}

const same = (a: Selection | undefined, b: Selection | undefined) =>
  a?.kind === b?.kind && a?.name === b?.name;

function apply(step: Exclude<Step, { kind: 'wait' | 'select' }>): void {
  switch (step.kind) {
    case 'phase':
      setPod(step.slug, { phase: step.phase });
      return;
    case 'size':
      setPod(step.slug, { size: step.size });
      return;
    case 'replicas': {
      const game = $game.get();
      $game.set({ ...game, replicas: { ...game.replicas, [step.slug]: step.count } });
      return;
    }
    case 'route':
      if (!$reducedMotion.get()) $gameRoute.set({ id: ++routeId, route: step.route });
      return;
    case 'print': {
      const entry: Entry = {
        id: newEntryId(),
        input: '',
        source: 'game',
        result: { kind: 'lines', lines: step.lines },
      };
      appendEntry(entry);
      announce(summarize(entry));
    }
  }
}

async function sequence(steps: readonly Step[], started: number): Promise<void> {
  // The selection the sequence expects: the command's, then each select step's own.
  let selected = $selection.get();
  // Keeps the reduced-motion preference live for the whole sequence.
  const stop = $reducedMotion.listen(() => undefined);
  try {
    for (const step of steps) {
      if (started !== generation) return;
      if (step.kind === 'wait') await wait(step.ms);
      else if (step.kind === 'select') {
        // Once the visitor opened something else, the sequence leaves the panel and camera alone.
        if (!same($selection.get(), selected)) continue;
        $selection.set(step.selection);
        selected = step.selection;
      } else apply(step);
    }
  } finally {
    stop();
  }
}

/** Plays the steps in order; resolves when they end or the game resets. Never rejects. */
export function play(steps: readonly Step[]): Promise<void> {
  const run = sequence(steps, generation).catch(() => undefined);
  playing.add(run);
  void run.finally(() => playing.delete(run));
  return run;
}

/** Counts resets: a game result from before the last one must not play (`run.ts`). */
export const gameGeneration = (): number => generation;

/** Resolves once no sequence plays. */
export async function sequenceDone(): Promise<void> {
  while (playing.size > 0) await Promise.all(playing);
}

/** Stops every sequence (no step fires later) and empties the game: on leaving `/` and on unmount. */
export function resetGame(): void {
  generation += 1;
  for (const done of [...pendingWaits]) done();
  $game.set(emptyGame());
  $gameRoute.set(undefined);
  cancelAnnounce();
}
