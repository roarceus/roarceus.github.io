import { atom, computed } from 'nanostores';

import type { PanelTarget, Selection, Step } from '@/lib/commands/types';
import { emptyGame, withGame, type GamePod, type GameState } from '@/lib/game/overlay';
import type { Route } from '@/lib/scene/route';
import { onDesk } from '@/lib/utils/screen';

import { $reducedMotion } from './motion';
import { $panel, $panelOpen } from './panel';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import {
  $terminal,
  announce,
  appendEntry,
  cancelAnnounce,
  newEntryId,
  summarize,
  type Entry,
} from './terminal';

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

const same = (a: PanelTarget | undefined, b: Selection | undefined) =>
  a?.kind === b?.kind && (a !== undefined && 'name' in a ? a.name : undefined) === b?.name;

/** Adds `lines` under the output of entry `id`; false when it's gone (cleared) or isn't lines. */
function join(id: number | undefined, lines: Step & { kind: 'print' }): boolean {
  const { entries } = $terminal.get();
  const at = entries.findIndex((each) => each.id === id);
  const entry = entries[at];
  if (entry?.result.kind !== 'lines') return false;
  const result = { ...entry.result, lines: [...entry.result.lines, ...lines.lines] };
  $terminal.setKey('entries', entries.with(at, { ...entry, result }));
  announce(lines.lines.map(({ text }) => text).join(' '));
  return true;
}

function apply(step: Exclude<Step, { kind: 'wait' | 'select' }>, entryId?: number): void {
  switch (step.kind) {
    case 'phase':
      setPod(step.slug, { phase: step.phase });
      return;
    case 'size':
      setPod(step.slug, { size: step.size });
      return;
    case 'replicas': {
      // Clones are `<slug>-r<i>` (overlay.ts), and no content slug takes that shape. Clones scaled away leave no state behind, so one scaled back starts fresh.
      const game = $game.get();
      const clone = `${step.slug}-r`;
      const stays = (slug: string) =>
        !(slug.startsWith(clone) && Number(slug.slice(clone.length)) > step.count);
      $game.set({
        pods: Object.fromEntries(Object.entries(game.pods).filter(([slug]) => stays(slug))),
        replicas: { ...game.replicas, [step.slug]: step.count },
        waiting: game.waiting?.filter(stays),
      });
      return;
    }
    case 'queue': {
      const game = $game.get();
      const others = (game.waiting ?? []).filter((slug) => slug !== step.slug);
      $game.set({ ...game, waiting: step.waiting ? [...others, step.slug] : others });
      return;
    }
    case 'route':
      if (!$reducedMotion.get()) $gameRoute.set({ id: ++routeId, route: step.route });
      return;
    case 'print': {
      if (step.join && join(entryId, step)) return;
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

async function sequence(steps: readonly Step[], started: number, entry?: number): Promise<void> {
  // The selection the sequence expects: the command's, then each select step's own.
  let selected = $selection.get();
  // The panel too: a run that leaves nothing selected (the contact form, a list) still opens its own.
  let panel = $panel.get();
  // Keeps the reduced-motion preference live for the whole sequence.
  const stop = $reducedMotion.listen(() => undefined);
  try {
    for (const step of steps) {
      if (started !== generation) return;
      if (step.kind === 'wait') await wait(step.ms);
      else if (step.kind === 'select') {
        // Once the visitor opened something else, the sequence leaves the panel and camera alone.
        if (!same($selection.get(), selected) || $panel.get() !== panel) continue;
        // Its panel too, as the concept's select (scale opens the node's at the end); the run already
        // opened a first step's, so that one keeps its entry.
        if (entry !== undefined && step.selection && !same($panel.get()?.target, step.selection)) {
          $panel.set({ target: step.selection, id: entry });
          // A window closed on a phone stays closed, over the map the visitor went back to.
          if (onDesk()) $panelOpen.set(true);
        }
        panel = $panel.get();
        $selection.set(step.selection);
        selected = step.selection;
      } else apply(step, entry);
    }
  } finally {
    stop();
  }
}

/**
 * Plays the steps in order; resolves when they end or the game resets. Never rejects. `entry` is the
 * terminal entry of the command that started it, which a panel its select steps open belongs to.
 */
export function play(steps: readonly Step[], entry?: number): Promise<void> {
  // A step that throws (a listener that broke) ends the sequence; said out loud, never swallowed.
  const run = sequence(steps, generation, entry).catch((error: unknown) => {
    console.error(error);
  });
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
