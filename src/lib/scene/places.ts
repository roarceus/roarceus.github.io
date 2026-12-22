/**
 * Where the islands stand (stage-8 #306): the concept's `LAYOUTS`, in its units, which the whole layout
 * uses. Pure numbers; `layout.ts` puts the nodes on them.
 */

/** Islands around the lighthouse, or in two columns on an upright phone. */
export type Arrangement = 'wide' | 'upright';

/** The concept's island: its radius, and the pods' size and spacing that go with it. */
export const ISLAND = 9.5;
export const POD = { size: 2.32, across: 4.6, deep: 3.9 };
/** The top of an island and of the lighthouse's rock. */
export const DECK = 2.2;
/**
 * A kubelet's hut stands beside the pier, this far from its middle line and this share of the radius out. Its
 * light (or a past island's, on a post) is where its requests come and go.
 */
export const HUT = { aside: 3, out: 1.06 };
export const LIGHT = 4.2;
/**
 * The crane's mast, as shares of the radius from the middle (`x` to the island's outer side); the jib's height,
 * how far the hook goes out on it, and where the hook is parked.
 */
export const CRANE = { x: 0.8, z: -0.34, jib: 13.4, reach: 13.6, hook: { out: 9, drop: 3 } };
/** A barge: its size, the top of its deck, and the spacing of the two rows of four on it. */
export const BARGE = { width: 17, depth: 6.4, deck: 1.1, across: 4, deep: 2.8 };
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
/** How far past the rim a barge's middle lies: in open water, or where the crane reaches all of its deck (#308). */
const BARGE_OUT = { open: 9.975, crane: 8.775 };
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
  /** A past island has no pier; the ship stays a bit further out. */
  pastDock: (radius: number) => radius + 11.4,
  barge: (radius: number, out = BARGE_OUT.open) => Math.max(radius + out, radius * 1.25 + 3.9),
};

/** Angles are in radians from the z axis (toward the viewer), as three.js turns things around y. */
export interface Place {
  at: readonly [number, number];
  radius: number;
  /** Past islands have neither. */
  pier?: number;
  barge?: number;
}

interface Places {
  controlPlane: readonly [number, number];
  /** Where the visitor's ship lies while nothing is selected. */
  ship: readonly [number, number];
  /** Projects with no node at all: open water behind the lighthouse. */
  raft: readonly [number, number];
  /**
   * In recency order: front left, front right, back right. The concept has the last two the other way round;
   * here the more recent job stands in front (ADR 0014, rule 11).
   */
  live: readonly Place[];
  /** Back left. */
  personal: readonly Place[];
  past: readonly Place[];
  /** How far past the rim the barges lie. */
  bargeOut: number;
}

export const PLACES: Record<Arrangement, Places> = {
  wide: {
    controlPlane: [0, -6],
    ship: [7, 25],
    raft: [0, -28],
    live: [
      { at: [-32, 8], radius: ISLAND, pier: 0.95, barge: -1.96 },
      { at: [32, 8], radius: ISLAND, pier: -0.95, barge: 1.96 },
      { at: [29, -45], radius: ISLAND, pier: -0.5, barge: 1.96 },
    ],
    personal: [{ at: [-29, -45], radius: ISLAND, pier: 0.5, barge: -1.96 }],
    past: [
      { at: [-66, -84], radius: 10.5 },
      { at: [66, -84], radius: ISLAND },
    ],
    // Beside the cranes, on the outer sides, so they lift from the barges (#308).
    bargeOut: BARGE_OUT.crane,
  },
  upright: {
    controlPlane: [0, -2],
    ship: [6, 25],
    raft: [0, -56],
    live: [
      { at: [-16, 47], radius: ISLAND, pier: 2.68, barge: -2.75 },
      { at: [16, 47], radius: ISLAND, pier: -2.68, barge: 2.75 },
      { at: [16, -38], radius: ISLAND, pier: -0.5, barge: 0.36 },
    ],
    personal: [{ at: [-16, -38], radius: ISLAND, pier: 0.5, barge: -0.36 }],
    past: [
      { at: [-18, -84], radius: 10.5 },
      { at: [18, -84], radius: ISLAND },
    ],
    // Beside the cranes they'd stick out past the columns, and everything would be drawn smaller.
    bargeOut: BARGE_OUT.open,
  },
};
