import type { ClusterNode } from '@/lib/content/cluster';

/**
 * Where the harbor's islands stand, and how big things are on them (stage-8 #306, #343), in the concept's units.
 * `layout.ts` puts the nodes on them; the 2D map has its own, in `flat.ts`.
 */

/** What the camera looks at best: a wide screen, or an upright phone. */
export type Arrangement = 'wide' | 'upright';

/** An island's radius, a past one's, and the size of the pods that go with it (1.6 and 1.2 times the concept's). */
export const ISLAND = 15.5;
export const PAST_ISLAND = 12.8;
export const POD = { size: 2.784, across: 5.5, deep: 4.7 };
/**
 * The containers' quay is a hexagon beside the landmark, never in front of it (#343): its middle from the island's,
 * toward the side of the pier, and how far out its corners are. The landmark is on the other side, a little back.
 */
export const QUAY = { x: 6.6, z: 3, out: 8.2 };
export const LANDMARK = { x: -6.5, z: 2 };
/** The top of an island and of the lighthouse's rock. */
export const DECK = 2.2;
/**
 * A kubelet's hut stands on the grass beside the pier: how far past the pier's angle, and how far out as a share of
 * the radius. With the quay on that side of the pier there's less room, so it's nearer the pier and the edge. Its
 * light is on the roof (a past island's, on a post): where its requests come and go.
 */
export const HUT = { quay: [0.19, 0.99], path: [0.44, 0.94], light: 4.9 } as const;
export const LIGHT = 4.2;
/**
 * The crane's mast, as shares of the radius from the middle (`x` to the island's outer side); the jib's height,
 * how far the hook goes out on it, and where the hook is parked.
 */
export const CRANE = { x: 0.8, z: -0.16, jib: 15.6, reach: 19.6, hook: { out: 13, drop: 3 } };
/** A barge: its size, the top of its deck, and the spacing of the two rows of four on it. */
export const BARGE = { width: 20.4, depth: 7.68, deck: 1.1, across: 4.8, deep: 3.36 };
/** The visitor's ship (#310), from its middle: how far to the bow and to the stern, and how wide it is. */
export const HULL = { bow: 6, stern: 5, beam: 3.8 };
/** The lighthouse island: its deck, and its shore at the waterline. */
export const LIGHTHOUSE = { radius: 10, shore: 13.8 };
/** The top of the lighthouse island's deck, where its parts stand. */
export const PART_FOOT = 2.25;
/** Where its parts stand on its deck, as the concept has them: [x, z] from its middle, and how tall. */
export const PARTS = {
  'kube-apiserver': { at: [0, -1.6], height: 18.6 },
  etcd: { at: [-6, 1.2], height: 5.2 },
  'kube-scheduler': { at: [6, 1.2], height: 6.6 },
  'kube-controller-manager': { at: [0, 6], height: 4.6 },
} as const;
/** The control plane's kubelet hut, at the back left of the lighthouse island's deck, and its light on the roof. */
export const LIGHTHOUSE_HUT = { at: [-5, -6.5], light: 5.3 } as const;
/**
 * A gold flag (#309): its pole, the pennant that flies out to the right of it at `share` of the pole (an in-progress
 * certificate's), and where a pole stands, as shares of an island's radius or on the lighthouse's deck.
 */
export const FLAG = {
  pole: 5.4,
  share: 0.56,
  pennant: { width: 2.1, height: 1.1, drop: 1.2 },
  out: 1.02,
  foot: 2,
};
/**
 * The concept's trees on a live island: angle, how far out as a share of the radius, and size. One this near (in
 * radians) to the pier or the hut would stand in the way, so it's left out.
 */
export const TREES = [
  [2.5, 1, 1.2],
  [2.75, 1.03, 0.9],
  [3, 1, 1.35],
  [3.35, 1.03, 1],
  [3.6, 1, 1.25],
  [3.9, 1.02, 0.85],
  [-1.75, 1.03, 0.9],
  [1.75, 1.03, 1],
] as const;
export const TREE_GAP = 0.2;
/** How far past the rim a barge's middle lies, where the crane reaches all of its deck (#308). */
const BARGE_OUT = 10.5;
/**
 * How far from its middle an island of this radius has things, as in the concept. A bigger island's shore
 * grows with it; the ship and the barges don't, so they stay as far from the rim as that shore lets them.
 */
export const REACH = {
  shore: (radius: number) => radius * 1.25,
  pierFrom: (radius: number) => radius * 1.14,
  /** The end of a pier, where the ship's side is. */
  pierTo: (radius: number) => radius + 8.17,
  dock: (radius: number) => radius + 10.45,
  /** A past island's buoys, from the outside. */
  buoys: (radius: number) => radius * 1.82,
  /** A past island has no pier; the ship stays a bit further out, clear of the buoys. */
  pastDock: (radius: number) => Math.max(radius + 11.4, radius * 1.82 + HULL.beam / 2 + 0.5),
  barge: (radius: number) => Math.max(radius + BARGE_OUT, radius * 1.25 + 4.6),
};

/** The harbor's middle, and where the sun sets from there: clockwise from straight back, as home looks (#343). */
export const LIGHTHOUSE_AT = [0, -6] as const;
export const SUNSET = -0.5;

type Spot = readonly [number, number];
/** `far` from the lighthouse, `turn` clockwise of the sunset. */
const out = (turn: number, far: number): Spot => {
  const angle = SUNSET + turn;
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(LIGHTHOUSE_AT[0] + Math.sin(angle) * far), round(LIGHTHOUSE_AT[1] - Math.cos(angle) * far)];
};
/** Where the visitor's ship lies while nothing is selected. */
export const BERTH = out(0.92, 31);
/** Projects with no node at all: open water. */
export const RAFT = out(1.5, 60);

/** Angles are in radians from the z axis (toward the viewer), as three.js turns things around y. */
export interface Place {
  at: Spot;
  radius: number;
  /** Which way its front faces: to the lighthouse, give or take. */
  front: number;
  /** Its crane's side, seen from the lighthouse; the pier and the barge are on it too. */
  side: 1 | -1;
  /** Past islands have neither. */
  pier: number | undefined;
  barge: number | undefined;
}

type Kind = 'work' | 'education' | 'personal';
/** One place: how far clockwise of the sunset, how far out, and how far its front is turned off the lighthouse. */
type Stand = readonly [turn: number, far: number, twist: number];
interface Sector {
  /** The newest first. Every distance, gap, and turn is its own: balanced, never mirrored. */
  stands: readonly Stand[];
  /** Where more of them go, from here to there and from this far out: the first spot that has room. */
  more: { from: number; to: number; far: number };
}
/** The direction is the kind of work, and the distance is age. */
const LIVE: Record<Kind, Sector> = {
  work: {
    stands: [
      [-0.58, 104, 0.3],
      [-1.95, 90, 0.18],
    ],
    more: { from: -1.2, to: -2.6, far: 88 },
  },
  education: { stands: [[0.56, 74, -0.22]], more: { from: 1.1, to: 1.9, far: 92 } },
  personal: { stands: [[2.3, 84, -0.25]], more: { from: 2, to: 3.1, far: 96 } },
};
const PAST: Record<Kind, Sector> = {
  work: { stands: [[-0.185, 148, 0]], more: { from: -0.55, to: -0.95, far: 160 } },
  education: { stands: [[0.22, 163, 0]], more: { from: 0.55, to: 0.95, far: 158 } },
  personal: { stands: [], more: { from: 0.55, to: 0.95, far: 158 } },
};
/** Nodes put there by the way, by twist, so they don't stand in rank and file. */
const TWISTS = [0.24, -0.16, 0.1, -0.28];
/** How far around an island its pier, its barge, and a moored ship go, past the rim, and the water between two. */
const AROUND = 17.5;
const CLEAR = 2;
const kindOf = (role: ClusterNode['role']): Kind => (role === 'teaching' ? 'education' : role);

/**
 * Where each node stands, by its role and its place in `nodes`, which come newest first; never by its name. One that
 * has no stand left, or grew too big for its own, goes to the first spot in its sector that has room.
 */
export function placesOf(
  nodes: readonly { name: string; role: ClusterNode['role']; cordoned: boolean; radius: number }[],
): Map<string, Place> {
  const taken: { at: Spot; reach: number }[] = [
    { at: LIGHTHOUSE_AT, reach: 38 },
    { at: RAFT, reach: BARGE.width / 2 },
  ];
  const places = new Map<string, Place>();
  const take = (node: (typeof nodes)[number], [turn, far, twist]: Stand): boolean => {
    const { radius, cordoned } = node;
    const at = out(turn, far);
    const reach = Math.max(radius + AROUND, radius * 1.25 + 12);
    if (
      taken.some(
        (other) => Math.hypot(at[0] - other.at[0], at[1] - other.at[1]) < reach + other.reach + CLEAR,
      )
    )
      return false;
    taken.push({ at, reach });
    const angle = SUNSET + turn;
    const front = Math.atan2(-Math.sin(angle), Math.cos(angle)) + twist;
    // Beside the sunset the cranes stand on the outer side; behind home, on the side away from it.
    const side = cordoned || turn > 0 === Math.abs(turn) < Math.PI / 2 ? 1 : -1;
    places.set(node.name, {
      at,
      radius,
      front,
      side,
      pier: cordoned ? undefined : front + 0.5 * side,
      barge: cordoned ? undefined : front + 1.9 * side,
    });
    return true;
  };

  const counts = new Map<Sector, number>();
  const left = nodes.filter((node) => {
    const sector = (node.cordoned ? PAST : LIVE)[kindOf(node.role)];
    const index = counts.get(sector) ?? 0;
    counts.set(sector, index + 1);
    const stand = sector.stands[index];
    return !stand || !take(node, stand);
  });
  left.forEach((node, i) => {
    const { from, to, far } = (node.cordoned ? PAST : LIVE)[kindOf(node.role)].more;
    const twist = node.cordoned ? 0 : (TWISTS[i % TWISTS.length] ?? 0);
    const steps = Math.ceil(Math.abs(to - from) / 0.1);
    for (let step = 0; ; step++) {
      const turn = from + ((to - from) * (step % (steps + 1))) / steps;
      // Each step out is its own length, so the next one isn't level with it.
      if (take(node, [turn, far + 7 * Math.floor(step / (steps + 1)) + 3 * (step % (steps + 1)), twist]))
        return;
    }
  });
  return places;
}
