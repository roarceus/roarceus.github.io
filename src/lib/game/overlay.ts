import type { Pod, PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * The game's runtime overlay on the static snapshot (design §3, ADR 0011). Pure: the store in
 * `lib/state/game.ts` holds it, and every reader sees the cluster through `withGame`.
 */

/** A pod the game changed: its phase, and the size it eases toward (1, or 0.05 while it goes). */
export interface GamePod {
  phase: PodPhase;
  size: number;
}

export interface GameState {
  /** By slug, clones (`asktrace-r2`) included. */
  pods: Record<string, GamePod>;
  /** By original slug: how many replicas it runs (1 to 4); clones are `<slug>-r2` and up. */
  replicas: Record<string, number>;
  /** Clones with no room on their pod's node, oldest first (#280): they count as replicas, unscheduled. */
  waiting?: readonly string[] | undefined;
}

export const emptyGame = (): GameState => ({ pods: {}, replicas: {} });

const isEmpty = (game: GameState) =>
  Object.keys(game.pods).length === 0 && Object.keys(game.replicas).length === 0;

/** The pod's clone slugs, for `count` replicas: `<slug>-r2` to `<slug>-r<count>`. */
const cloneSlugs = (slug: string, count: number) =>
  Array.from({ length: Math.max(0, count - 1) }, (_, i) => `${slug}-r${String(i + 2)}`);

/** Each item, then its clones, with every game phase applied. */
function overlay<T extends { slug: string; phase: PodPhase }>(items: readonly T[], game: GameState): T[] {
  return items.flatMap((item) =>
    [
      item,
      ...cloneSlugs(item.slug, game.replicas[item.slug] ?? 1).map((slug) => ({
        ...item,
        slug,
        cloneOf: item.slug,
      })),
    ].map((pod) => {
      const phase = game.pods[pod.slug]?.phase ?? (game.waiting?.includes(pod.slug) ? 'Pending' : undefined);
      return phase === undefined || phase === pod.phase ? pod : { ...pod, phase };
    }),
  );
}

/**
 * The snapshot as the game left it: phase overrides on pods and projects, and each pod's clones right
 * after it, in its list. A waiting clone has no node: it goes with the unscheduled pods, in queue order
 * (#280). An empty game gives the snapshot itself, so nothing re-renders for it.
 */
export function withGame(snapshot: ClusterSnapshot, game: GameState): ClusterSnapshot {
  if (isEmpty(game)) return snapshot;
  const queue = game.waiting ?? [];
  const nodes = snapshot.nodes.map((node) => ({ ...node, pods: overlay<Pod>(node.pods, game) }));
  const pods = nodes.flatMap((node) => node.pods);
  return {
    ...snapshot,
    nodes: nodes.map((node) => ({ ...node, pods: node.pods.filter(({ slug }) => !queue.includes(slug)) })),
    unscheduled: [
      ...overlay(snapshot.unscheduled, game),
      ...queue.flatMap((slug) => pods.find((pod) => pod.slug === slug) ?? []),
    ],
    projects: overlay(snapshot.projects, game).map((project) =>
      queue.includes(project.slug) ? { ...project, node: undefined } : project,
    ),
  };
}

/** How many pods, clones included, are in CrashLoopBackOff: the health pill's count. */
export function failing(game: GameState, snapshot: ClusterSnapshot): number {
  return withGame(snapshot, game).projects.filter((project) => project.phase === 'CrashLoopBackOff').length;
}
