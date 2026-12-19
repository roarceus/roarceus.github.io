import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * Who stands where on an island (stage-8 #306): seven places on the ground, then five on a second level,
 * then the island's barge. Its own module, apart from `layout.ts`: the 2D map's sync runs at startup, the
 * layout only in the scene's lazy chunk and the build.
 */

/** An island's places on the ground; one with more pods of its own grows. */
export const GROUND_PLACES = 7;

/** A node holds at most this many pods with the game's clones (stage-6 plan): `scale` stops there. */
export const NODE_PODS = 12;

/** The ground slot under each second-level one: from the back, so it hides less (the concept's). */
const UNDER = [1, 2, 3, 4, 0];

/** The ground slot under a second-level one; undefined for a slot on the ground. */
export const placeUnder = (slot: number, ground: number): number | undefined => UNDER[slot - ground];

/** The most pods a barge shows waiting (#280); its label counts the rest. */
export const WAITING_SHOWN = 8;

/** The name over the waiting pods, for `count` of them: how many more there are than cubes. */
export const waitingText = (count: number): string =>
  count > WAITING_SHOWN ? `unscheduled  +${String(count - WAITING_SHOWN)} pending` : 'unscheduled';

/** A clone's slot on its pod's node; while it waits for room, its place on the node's barge, oldest first. */
export interface ClonePlace {
  node: string;
  slot: number;
  waiting: boolean;
  cloneOf: string;
}
export type ClonePlaces = Map<string, ClonePlace>;

type Live = Pick<ClusterSnapshot, 'nodes' | 'unscheduled'>;
type Node = ClusterSnapshot['nodes'][number];

const ownPods = (node: Node) => node.pods.filter((pod) => pod.cloneOf === undefined);
const groundOf = (node: Node) => Math.max(GROUND_PLACES, ownPods(node).length);
/** The clones waiting for room on a node. */
const queueOf = ({ unscheduled }: Live, node: Node) =>
  unscheduled.filter(({ cloneOf }) => ownPods(node).some((pod) => pod.slug === cloneOf));

/** How many clones wait for each node, the ones its barge has no room to show included. */
export const waitingOn = (snapshot: Live): Map<string, number> =>
  new Map(
    snapshot.nodes
      .map((node): [string, number] => [node.name, queueOf(snapshot, node).length])
      .filter(([, count]) => count > 0),
  );

/**
 * Where the game's clones go (stage-6 #238): each on a free slot of its pod's node, past the node's own
 * pods, the ground first. A clone already placed (`before`) keeps its slot, with one exception: when a
 * ground slot comes free, the clone over it comes down, or the last one does if nobody stood there, so
 * nobody ever stands over an empty place. Takes the live snapshot (`withGame`), whose clones carry `cloneOf`.
 */
export function cloneSlots(snapshot: Live, before: ClonePlaces = new Map()): ClonePlaces {
  const placed: ClonePlaces = new Map();
  for (const node of snapshot.nodes) {
    const own = ownPods(node).length;
    const ground = groundOf(node);
    /** Which clone has each slot. */
    const taken = new Map<number, string>();
    for (const { slug, cloneOf } of node.pods) {
      const kept = before.get(slug);
      if (cloneOf !== undefined && kept?.node === node.name && !kept.waiting) taken.set(kept.slot, slug);
    }
    const free = () =>
      Array.from({ length: ground - own }, (_, i) => own + i).filter((slot) => !taken.has(slot));
    /** The slots on the second level that have somebody, the last one first. */
    const upstairs = () => [...taken.keys()].filter((slot) => slot >= ground).sort((a, b) => b - a);
    const comeDown = (from: number | undefined, to: number) => {
      const slug = from === undefined ? undefined : taken.get(from);
      if (from === undefined || slug === undefined) return;
      taken.delete(from);
      taken.set(to, slug);
    };
    for (const slot of free()) {
      const top = upstairs().find((each) => placeUnder(each, ground) === slot);
      comeDown(top, slot);
    }
    for (const slot of free()) comeDown(upstairs()[0], slot);

    const slots = new Map([...taken].map(([slot, slug]) => [slug, slot]));
    let next = own;
    for (const { slug, cloneOf } of node.pods) {
      if (cloneOf === undefined) continue;
      let slot = slots.get(slug);
      if (slot === undefined) {
        while (taken.has(next)) next += 1;
        slot = next;
        taken.set(slot, slug);
      }
      placed.set(slug, { node: node.name, slot, waiting: false, cloneOf });
    }
  }
  for (const node of snapshot.nodes) {
    queueOf(snapshot, node)
      .slice(0, WAITING_SHOWN)
      .forEach(({ slug, cloneOf }, slot) => {
        if (cloneOf !== undefined) placed.set(slug, { node: node.name, slot, waiting: true, cloneOf });
      });
  }
  return placed;
}

/** Which pod each second-level clone stands on, by slug. */
export function stacks(snapshot: Live, places: ClonePlaces): Map<string, string> {
  const found = new Map<string, string>();
  for (const node of snapshot.nodes) {
    const clones = [...places].filter(([, place]) => place.node === node.name && !place.waiting);
    const on = new Map([
      ...ownPods(node).map(({ slug }, slot): [number, string] => [slot, slug]),
      ...clones.map(([slug, { slot }]): [number, string] => [slot, slug]),
    ]);
    for (const [slug, { slot }] of clones) {
      const under = on.get(placeUnder(slot, groundOf(node)) ?? -1);
      if (under !== undefined) found.set(slug, under);
    }
  }
  return found;
}
