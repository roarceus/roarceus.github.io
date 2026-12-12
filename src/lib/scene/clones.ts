import type { ClusterSnapshot } from '@/lib/content/snapshot';

/** A node holds at most this many pods with the game's clones (stage-6 plan): `scale` stops there. */
export const NODE_PODS = 12;

export type ClonePlaces = Map<string, { node: string; slot: number; cloneOf: string }>;

/**
 * Where the game's clones go (stage-6 #238): each on a free slot of its pod's node, past the node's own
 * pods. A clone already placed (`before`) keeps its slot, and a new one takes the lowest free slot, so
 * nothing on a node moves when a clone comes or goes. A pod waiting for a node has no slots, so its
 * clones aren't placed. Takes the live snapshot (`withGame`), whose clones carry `cloneOf`. Its own
 * module, apart from `layout.ts`: the 2D map's sync runs at startup, the layout only in the scene's
 * lazy chunk and the build.
 */
export function cloneSlots(
  snapshot: Pick<ClusterSnapshot, 'nodes'>,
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
  return placed;
}
