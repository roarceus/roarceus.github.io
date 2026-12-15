import type { ClusterSnapshot } from '@/lib/content/snapshot';

/** A node holds at most this many pods with the game's clones (stage-6 plan): `scale` stops there. */
export const NODE_PODS = 12;

/** The most cubes that show a pod waiting for a node (#280); a label counts the rest. */
export const WAITING_SHOWN = 8;

/** The name over the waiting pods, for `count` of them: how many more there are than cubes. */
export const waitingText = (count: number): string =>
  count > WAITING_SHOWN ? `unscheduled  +${String(count - WAITING_SHOWN)} pending` : 'unscheduled';

/** A clone's slot on its node, or with no node its place among the waiting pods, the next one first. */
export type ClonePlaces = Map<string, { node: string | undefined; slot: number; cloneOf: string }>;

/**
 * Where the game's clones go (stage-6 #238): each on a free slot of its pod's node, past the node's own
 * pods. A clone already placed (`before`) keeps its slot, and a new one takes the lowest free slot, so
 * nothing on a node moves when a clone comes or goes. A clone waiting for room stands in the queue
 * (#280), which moves up as the ones before it go. Takes the live snapshot (`withGame`), whose clones
 * carry `cloneOf`. Its own module, apart from `layout.ts`: the 2D map's sync runs at startup, the layout
 * only in the scene's lazy chunk and the build.
 */
export function cloneSlots(
  snapshot: Pick<ClusterSnapshot, 'nodes' | 'unscheduled'>,
  before: ClonePlaces = new Map(),
): ClonePlaces {
  const placed: ClonePlaces = new Map();
  for (const node of snapshot.nodes) {
    const own = node.pods.filter((pod) => pod.cloneOf === undefined).length;
    const clones = node.pods.filter((pod) => pod.cloneOf !== undefined);
    const taken = new Set<number>();
    for (const pod of clones) {
      const kept = before.get(pod.slug);
      if (kept?.node === node.name) taken.add(kept.slot);
    }
    let free = own;
    for (const { slug, cloneOf } of clones) {
      if (cloneOf === undefined) continue;
      const kept = before.get(slug);
      let slot = kept?.node === node.name ? kept.slot : undefined;
      if (slot === undefined) {
        while (taken.has(free)) free += 1;
        slot = free;
        taken.add(slot);
      }
      placed.set(slug, { node: node.name, slot, cloneOf });
    }
  }
  snapshot.unscheduled.slice(0, WAITING_SHOWN).forEach(({ slug, cloneOf }, slot) => {
    if (cloneOf !== undefined) placed.set(slug, { node: undefined, slot, cloneOf });
  });
  return placed;
}
