import type { Line, Selection } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import type { Route } from '@/lib/scene/packets';

/**
 * A game command's sequence as timed steps (design §3). A game command returns its first lines and an
 * action; pure functions here turn the action into steps (Tasks 2 to 5), and the sequencer in
 * `lib/state/game.ts` plays them.
 */

/**
 * The game's verbs (`delete pod`, `rollout restart`, `scale`, `chaos start`): each waits for the
 * sequence that plays.
 */
export const GAME_VERBS: ReadonlySet<string> = new Set(['delete', 'rollout', 'scale', 'chaos']);

export type Step =
  | { kind: 'phase'; slug: string; phase: PodPhase }
  | { kind: 'size'; slug: string; size: number }
  | { kind: 'replicas'; slug: string; count: number }
  /** Packets through the scene; dropped under reduced motion. */
  | { kind: 'route'; route: Route }
  /** 0 under reduced motion. */
  | { kind: 'wait'; ms: number }
  /** Skipped once the visitor's selection is no longer the one the play started with. */
  | { kind: 'select'; selection: Selection | undefined }
  /** The final lines, as a new entry with no echo. */
  | { kind: 'print'; lines: Line[] };
