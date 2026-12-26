import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * Which pods fail and which can still be broken (#359), for the commands and for the buttons that run them, so they
 * can't disagree. Only pods on Ready nodes count, clones included. Takes the live snapshot, whose phases are the game's.
 */

/** Phases that can't break: failing already, or being recreated, which would end Running under the chaos line. */
const BUSY: ReadonlySet<string> = new Set(['CrashLoopBackOff', 'Terminating', 'ContainerCreating']);

const pods = (snapshot: ClusterSnapshot) =>
  snapshot.nodes.filter((node) => !node.cordoned).flatMap((node) => node.pods);

/** What `Self-heal` would recreate: `CrashLoopBackOff`, which only `chaos start` sets. */
export const failingPods = (snapshot: ClusterSnapshot): string[] =>
  pods(snapshot)
    .filter(({ phase }) => phase === 'CrashLoopBackOff')
    .map(({ slug }) => slug);

/** What `chaos start` may pick. */
export const breakablePods = (snapshot: ClusterSnapshot): string[] =>
  pods(snapshot)
    .filter(({ phase }) => !BUSY.has(phase))
    .map(({ slug }) => slug);
