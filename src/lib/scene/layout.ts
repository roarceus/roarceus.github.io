import { COMPONENTS } from '@/lib/commands/kube-system';
import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { GROUND_PLACES, NODE_PODS, placeUnder, WAITING_SHOWN, waitingText, type ClonePlaces } from './clones';
import {
  BARGE,
  CRANE,
  DECK,
  FLAG,
  HUT,
  ISLAND,
  LIGHT,
  LIGHTHOUSE,
  LIGHTHOUSE_HUT,
  PART_FOOT,
  PARTS,
  PLACES,
  POD,
  REACH,
  TREE_GAP,
  TREES,
  type Arrangement,
  type Place,
} from './places';

export type { Arrangement } from './places';

/**
 * Where everything in the cluster sits (design doc stage-4 §5): pure math shared by the 2D map and the 3D
 * scene, so both show the same arrangement. Units are scene units on the ground plane (x, z) with y up;
 * the 2D map draws x and z from above. The places and units are the harbor concept's (`places.ts`).
 */

export type Vec3 = readonly [number, number, number];
type Shape = 'prism' | 'cylinder' | 'octahedron' | 'torus';

export interface SceneLayout {
  nodes: {
    name: string;
    position: Vec3;
    radius: number;
    cordoned: boolean;
    /** Its light: on the hut beside the pier, or on a past island's post. */
    kubelet: Vec3;
    /** Pod centers for `max(12, count)` pods: its own pods on the first ones, clones on the rest. */
    slots: Vec3[];
    /** How many of them are on the ground; the rest stand on those (`placeUnder`). */
    ground: number;
    /** The middle of its pier, which points at `angle`; a past island has neither pier nor barge. */
    pier: { angle: number; at: Vec3; length: number } | undefined;
    /** Where its replicas wait for room (#280). */
    barge:
      | { angle: number; at: Vec3; slots: Vec3[]; /** The hook gets to all of its deck. */ inReach: boolean }
      | undefined;
    /** Its mast, on the outer side, and where the parked jib points: over the yard. A past island has none. */
    crane: { at: Vec3; angle: number } | undefined;
    /** Where its trees stand on the ground, and how big each is; a past island has none. */
    trees: { at: Vec3; size: number }[];
  }[];
  controlPlane: {
    position: Vec3;
    radius: number;
    /** The light on its hut: the control plane runs its components as static pods (ADR 0007, exception 7). */
    kubelet: Vec3;
    /** Each part stands on the deck at `position` and is `height` tall. `shape` is the 2D map's, until Task 11. */
    components: { name: string; position: Vec3; height: number; shape: Shape }[];
  };
  pods: {
    slug: string;
    node: string | undefined;
    position: Vec3;
    size: number;
    phase: PodPhase;
    faded: boolean;
    /** A game clone's pod (#249): `withClones` adds them. */
    cloneOf?: string;
    /** How far it's turned around y, on a barge. */
    turn?: number;
  }[];
  /** Projects with no node (none today) stand on a raft behind the lighthouse. */
  raft: Vec3;
  waiting: Vec3[];
  /** Where the visitor's ship lies, and where it moors at each island. */
  ship: Vec3;
  docks: Record<string, Vec3>;
  /**
   * Gold flags (#309): `position` is the foot of the pole, `raised` how far up it the pennant flies. `node` is where
   * an achievement was earned; certificates fly on the lighthouse island.
   */
  markers: {
    kind: 'certificate' | 'achievement';
    id: string;
    position: Vec3;
    node: string | undefined;
    raised: number;
  }[];
  /** Priority: 0 selection (set at runtime), 1 nodes, 2 pods, 3 components and markers. */
  labels: {
    id: string;
    text: string;
    anchor: Vec3;
    priority: 0 | 1 | 2 | 3;
    /** Where it goes when the anchor's spot is taken, best first, in place of the usual ones (`labelSpots`). */
    fallbacks?: Vec3[];
  }[];
}

/** `CKA in-progress`: the short name in the certificate's title, else its id. */
const certText = ({ id, name, status }: ClusterSnapshot['certifications'][number]) =>
  `${/\((\w+)\)/.exec(name)?.[1] ?? id} ${status}`;

/** The least clear water between two things in the harbor. */
const CLEAR = 0.5;
/** More between neighbors on the rings, and room there for the raft and the ship around the lighthouse. */
const RING = { gap: 4, inner: 26, ship: 17.5 };
/** The rings: the most recent node to the right and behind, past eras to the left. */
const FIRST_ANGLE = -50;
const CORDONED_ANGLE = -165;

/** The 2D map's shapes for the parts, until Task 11 draws the lighthouse there. */
const SHAPES: Record<string, Shape> = {
  'kube-apiserver': 'prism',
  etcd: 'cylinder',
  'kube-scheduler': 'octahedron',
  'kube-controller-manager': 'torus',
};
/** Names lie in the water in front of their island, past the shallows or the buoys, as shares of its radius. */
const NAME_Y = 0;
const NAME_OUT = { live: 1.62, past: 2.05 };
/**
 * The concept's names on the lighthouse island (#309): the island's, in the water; the controller manager's, on the
 * rock under the deck's front edge, as far out and as high as `ring`, so it's clear of the wheel and of the island's
 * name (in the water it lay under that name, which hid it at home); and where the apiserver's goes when something
 * covers the lantern (the header, once the camera is close): down the front of the tower, as high as `tower` and
 * as far out from its middle as `towerOut`, never off to its side in the beam.
 */
const LIGHTHOUSE_NAMES = {
  node: 14.5,
  ring: [10.2, 0.9],
  tower: [12.5, 8],
  towerOut: [1.3, 1.7],
} as const;
const COMPONENT_ORDER = ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager'];

const round = (n: number): number => Math.round(n * 100) / 100 + 0;
const vec = (x: number, y: number, z: number): Vec3 => [round(x), round(y), round(z)];
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Places on a hex lattice around the middle: the seven nearest from back to front, left before right (the
 * concept's order), then the next nearest ones.
 */
function groundSlots(count: number): [number, number][] {
  const points: { x: number; z: number; d: number }[] = [];
  // Enough rings that the nearest `count` points are all in the lattice.
  const rings = Math.ceil(1.2 * Math.sqrt(count)) + 2;
  for (let i = -rings; i <= rings; i++) {
    for (let j = -rings; j <= rings; j++) {
      const x = (i + j / 2) * POD.across;
      const z = j * POD.deep;
      const d = round(Math.hypot(x, z));
      // The six around the middle count as equally near.
      points.push({ x, z, d: d > 0 && d <= POD.across ? POD.across : d });
    }
  }
  return points
    .sort((p, q) => p.d - q.d || p.z - q.z || p.x - q.x)
    .slice(0, count)
    .map(({ x, z }) => [x, z]);
}

/**
 * Where a flag's pennant can reach as it waves (#309): a disc this far to the right of its pole, this big. A flag
 * keeps this much clear water, or ground, from anything standing there.
 */
const PENNANT = { off: FLAG.pennant.width / 2, radius: 1.2, clear: 0.35 };
/** What stands in a flag's way, as discs on the ground: [x, z, radius]. */
type Standing = readonly [number, number, number];
const MAST_RADIUS = 0.7;
/** A hut, and a past island's post. */
const HUT_RADIUS = 1.4;
const POST_RADIUS = 0.3;
/** The trees' leaves, as shares of their size. */
const LEAVES = 0.95;
/** How far round the rim a flag looks for room, and where the first ones start: alternating sides, then further out. */
const FLAG_STEPS = 96;
/**
 * Awards start 0.13 further round than the concept's 1.07, so Sciencefest's pennant clears Mumbai's pods by enough
 * for a 44px pick target at 1280 home (#309, measured in `targets.test.ts`).
 */
const STARTS = { award: [1.2, 0.32], certificate: [0.5, 0.5] } as const;
/**
 * The lighthouse island's flags stand this far from its middle, at the front of its deck (#309): further round, the
 * camera sees them in front of etcd and the scheduler, which then take most of their pick area.
 */
const LIGHTHOUSE_RIM = 9;
/** The parts, as the discs a flag keeps clear of. */
const PART_RADIUS: Record<string, number> = {
  'kube-apiserver': 2.3,
  etcd: 2.2,
  'kube-scheduler': 2.05,
  'kube-controller-manager': 2.3,
};

/** The `index`-th flag's first angle: left of the front, then right, then a step further round each side. */
function flagStart(kind: keyof typeof STARTS, index: number): number {
  const [first, step] = STARTS[kind];
  return (index % 2 === 0 ? -1 : 1) * (first + Math.floor(index / 2) * step);
}

/**
 * Where a flag's pole stands, `reach` from `center`: the first spot from `start` outward, alternating sides, whose
 * pennant clears everything `standing` and the flags already there. If none does, the roomiest one.
 */
function flagSpot(
  center: Spot,
  reach: number,
  start: number,
  standing: readonly Standing[],
  taken: readonly Spot[],
): Spot {
  const around = [...standing, ...taken.map(([x, z]): Standing => [x + PENNANT.off, z, PENNANT.radius])];
  const room = ([x, z]: Spot): number =>
    Math.min(...around.map(([sx, sz, r]) => Math.hypot(x + PENNANT.off - sx, z - sz) - r - PENNANT.radius));
  let best: { spot: Spot; room: number } | undefined;
  for (let i = 0; i < FLAG_STEPS; i++) {
    const turn = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * ((2 * Math.PI) / FLAG_STEPS);
    const spot = toward(center, start + turn, reach);
    const clear = room(spot);
    if (clear >= PENNANT.clear) return spot;
    if (!best || clear > best.room) best = { spot, room: clear };
  }
  return best?.spot ?? center;
}

/** What stands on a node's island, for its flags to keep clear of. */
function standingOn(node: SceneLayout['nodes'][number]): Standing[] {
  const pod = ((node.slots[0]?.[1] ?? DECK) - DECK) * Math.SQRT2;
  const disc = ([x, , z]: Vec3, radius: number): Standing => [x, z, radius];
  const found = [
    ...node.slots.slice(0, node.ground).map((slot) => disc(slot, pod)),
    disc(node.kubelet, node.cordoned ? POST_RADIUS : HUT_RADIUS),
    ...node.trees.map((tree) => disc(tree.at, LEAVES * tree.size)),
  ];
  if (node.crane) found.push(disc(node.crane.at, MAST_RADIUS));
  if (node.pier) {
    const at: Spot = [node.position[0], node.position[2]];
    const [from, to] = [REACH.pierFrom(node.radius), REACH.pierTo(node.radius)];
    for (let along = from; along <= to; along += 0.5)
      found.push([...toward(at, node.pier.angle, along), 1.05]);
  }
  return found;
}

/** A live island's trees: the concept's, less any in the way of its pier or its hut. */
function treesOf(at: Spot, radius: number, pier: number, hut: Spot): SceneLayout['nodes'][number]['trees'] {
  const hutAngle = facing(at, hut);
  return TREES.filter(([angle]) =>
    [pier, hutAngle].every((taken) => Math.cos(angle - taken) <= Math.cos(TREE_GAP)),
  ).map(([angle, out, size]) => {
    const [x, z] = toward(at, angle, radius * out);
    return { at: vec(x, 0, z), size };
  });
}

/**
 * An island of at least `base` in radius that fits `count` pods of its own on the ground, and its places:
 * the ones on the ground, then enough on a second level for `NODE_PODS`. A bigger `base` draws everything
 * on it bigger, as the concept does.
 */
function island(count: number, base: number) {
  const scale = base / ISLAND;
  const size = POD.size * scale;
  const ground = Math.max(GROUND_PLACES, count);
  const spots = groundSlots(ground);
  const slots = Array.from({ length: Math.max(NODE_PODS, count) }, (_, slot): Vec3 => {
    const under = placeUnder(slot, ground);
    const [x, z] = spots[under ?? slot] ?? [0, 0];
    return [x * scale, DECK + size / 2 + (under === undefined ? 0 : size), z * scale];
  });
  const reach = Math.max(...spots.map(([x, z]) => Math.hypot(x, z) * scale)) + size * 0.75;
  return { size, slots, ground, radius: round(Math.max(base, reach / Math.cos(Math.PI / 6) + 0.9)) };
}

/** Angles (degrees) for platforms of `radii` on a ring of `ring`, `step` at least what keeps them apart. */
function spread(radii: number[], ring: number, start: number, centered: boolean): number[] {
  const steps = radii.slice(1).map((r, i) => {
    const chord = (radii[i] ?? 0) + r + RING.gap;
    return (2 * Math.asin(Math.min(1, chord / (2 * ring))) * 180) / Math.PI;
  });
  const even = radii.length > 0 ? 360 / radii.length : 0;
  const angles = [start];
  for (const step of steps) angles.push((angles.at(-1) ?? start) + (centered ? step : Math.max(step, even)));
  if (!centered) return angles;
  const shift = ((angles.at(-1) ?? start) - start) / 2;
  return angles.map((angle) => angle - shift);
}

/** The ring radius, at least `inner`, at which neighbors of these radii don't touch around a full turn. */
function ringFor(radii: number[], inner: number): number {
  const widest = Math.max(0, ...radii);
  const around = radii.reduce((sum, r) => sum + 2 * r + RING.gap, 0) / (2 * Math.PI);
  const n = radii.length;
  const pair = n > 1 ? (2 * widest + RING.gap) / (2 * Math.sin(Math.PI / n)) : 0;
  return Math.max(inner, around, pair);
}

type Spot = readonly [number, number];
interface Placed extends ReturnType<typeof island> {
  node: ClusterSnapshot['nodes'][number];
  at: Spot;
  pier: number | undefined;
  barge: number | undefined;
}
interface Harbor {
  controlPlane: Spot;
  ship: Spot;
  raft: Spot;
  /** How far past the rim the barges lie. */
  bargeOut: number | undefined;
  islands: Placed[];
}

/** `distance` away from a spot at an angle, as three.js turns things around y. */
export const toward = ([x, z]: Spot, angle: number, distance: number): Spot => [
  x + Math.sin(angle) * distance,
  z + Math.cos(angle) * distance,
];
const facing = ([x, z]: Spot, [tx, tz]: Spot): number => Math.atan2(tx - x, tz - z);
/** Where the ship moors: past the pier, or on the side that faces the lighthouse. */
const dockOf = ({ at, radius, pier }: Placed, lighthouse: Spot): Spot =>
  pier === undefined
    ? toward(at, facing(at, lighthouse), REACH.pastDock(radius))
    : toward(at, pier, REACH.dock(radius));

type Disc = readonly [x: number, z: number, radius: number];
const SHIP = 2.5;
const discGap = (a: Disc, b: Disc) => Math.hypot(a[0] - b[0], a[1] - b[1]) - a[2] - b[2];
/** A barge (or the raft) as three discs that cover it. */
const bargeDiscs = (at: Spot, angle: number): Disc[] =>
  [-5.5, 0, 5.5].map((along) => [...toward(at, angle + Math.PI / 2, along), 4.4]);
/** Clear water between a barge and a disc. */
function bargeGap([bx, bz]: Spot, angle: number, [x, z, radius]: Disc): number {
  const [dx, dz] = [x - bx, z - bz];
  const across = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) - BARGE.width / 2;
  const deep = Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) - BARGE.depth / 2;
  return Math.hypot(Math.max(0, across), Math.max(0, deep)) - radius;
}

/** How many angles around its island a barge tries. */
const BARGE_TURNS = 64;

/**
 * The harbor with every barge in open water, or undefined when islands or docks touch, or a barge has
 * nowhere to go. A barge keeps its place's angle unless its own island or a neighbor grew into it.
 */
function moored(harbor: Harbor): Harbor | undefined {
  const { controlPlane, raft, bargeOut, islands } = harbor;
  const land: Disc[] = [
    [...controlPlane, LIGHTHOUSE.shore],
    ...islands.map(({ at, radius }): Disc => [...at, REACH.shore(radius)]),
  ];
  const docks = islands.map((each): Disc => [...dockOf(each, controlPlane), SHIP]);
  const apart =
    land.every((a, i) => land.slice(i + 1).every((b) => discGap(a, b) >= CLEAR)) &&
    docks.every((dock) => land.every((shore) => discGap(dock, shore) >= CLEAR));
  if (!apart) return undefined;

  const piers = islands.map(({ at, radius, pier }) =>
    pier === undefined
      ? []
      : [0.15, 0.5, 0.85].map((along): Disc => {
          const [from, to] = [REACH.pierFrom(radius), REACH.pierTo(radius)];
          return [...toward(at, pier, from + (to - from) * along), 1.5];
        }),
  );
  // Where a pier grew into the ship's place, the ship lies at that pier's dock.
  const reached = piers.findIndex((pier) =>
    pier.some((disc) => discGap(disc, [...harbor.ship, SHIP]) < CLEAR),
  );
  const at = docks[reached];
  const ship: Spot = at ? [at[0], at[1]] : harbor.ship;
  const taken: Disc[] = [...land, ...docks, ...piers.flat(), [...ship, SHIP], ...bargeDiscs(raft, 0)];
  const angles = new Map<string, number>();
  // The islands that grew look for a spot last.
  for (const { node, at, radius, barge } of [...islands].sort((a, b) => a.radius - b.radius)) {
    if (barge === undefined) continue;
    const spot = (angle: number) => toward(at, angle, REACH.barge(radius, bargeOut));
    const angle = Array.from(
      { length: BARGE_TURNS },
      (_, i) => barge + (Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * 2 * Math.PI) / BARGE_TURNS,
    ).find((turned) => taken.every((disc) => bargeGap(spot(turned), turned, disc) >= CLEAR));
    if (angle === undefined) return undefined;
    angles.set(node.name, angle);
    taken.push(...bargeDiscs(spot(angle), angle));
  }
  return {
    ...harbor,
    ship,
    islands: islands.map((each) => ({ ...each, barge: angles.get(each.node.name) })),
  };
}

/** The nodes on the arrangement's places; undefined when there are too many, or two things would touch. */
function onPlaces(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Harbor | undefined {
  const { live, personal, past, controlPlane, ship, raft, bargeOut } = PLACES[arrangement];
  const free = { live: [...live], personal: [...personal], past: [...past] };
  const islands: Placed[] = [];
  for (const node of nodes) {
    const kind = node.cordoned ? 'past' : node.role === 'personal' ? 'personal' : 'live';
    const place: Place | undefined = free[kind].shift();
    if (!place) return undefined;
    const { at, pier, barge } = place;
    islands.push({ ...island(node.pods.length, place.radius), node, at, pier, barge });
  }
  return moored({ controlPlane, ship, raft, bargeOut, islands });
}

/**
 * Any number of nodes of any size around the lighthouse: live ones ringed by recency, with their piers
 * toward it and their barges outside, past eras further out.
 */
function onRings(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Harbor {
  const { controlPlane } = PLACES[arrangement];
  const plates = nodes.map((node) => ({ ...island(node.pods.length, ISLAND), node }));
  const live = plates.filter((plate) => !plate.node.cordoned);
  const past = plates.filter((plate) => plate.node.cordoned);
  const shores = (list: typeof plates) => list.map((plate) => REACH.shore(plate.radius));
  const widest = (list: typeof plates) => Math.max(0, ...list.map((plate) => plate.radius));

  const liveRing = ringFor(shores(live), RING.inner + REACH.dock(widest(live)));
  const outside = liveRing + REACH.barge(widest(live)) + BARGE.depth;
  const pastRing = ringFor(shores(past), outside + REACH.pastDock(widest(past)) + SHIP + RING.gap);
  const liveAngles = spread(shores(live), liveRing, FIRST_ANGLE, false);
  const pastAngles = spread(shores(past), pastRing, CORDONED_ANGLE, true);
  const around = (plate: (typeof plates)[number], ring: number, degrees = 0): Placed => {
    const at: Spot = [
      controlPlane[0] + Math.cos(rad(degrees)) * ring,
      controlPlane[1] + Math.sin(rad(degrees)) * ring,
    ];
    const inward = plate.node.cordoned ? undefined : facing(at, controlPlane);
    return { ...plate, at, pier: inward, barge: inward === undefined ? undefined : inward + Math.PI };
  };
  return {
    controlPlane,
    ship: toward(controlPlane, 0, RING.ship),
    raft: toward(controlPlane, Math.PI, RING.ship + CLEAR),
    bargeOut: undefined,
    islands: [
      ...live.map((plate, i) => around(plate, liveRing, liveAngles[i])),
      ...past.map((plate, i) => around(plate, pastRing, pastAngles[i])),
    ],
  };
}

/** Where things stand on a barge at `at`: two rows of four, turned with it. */
const deckSlots = (at: Spot, angle: number): Vec3[] =>
  Array.from({ length: WAITING_SHOWN }, (_, i) => {
    const along = toward(at, angle + Math.PI / 2, ((i % 4) - 1.5) * BARGE.across);
    const [x, z] = toward(along, angle, (i < 4 ? -0.5 : 0.5) * BARGE.deep);
    return vec(x, BARGE.deck + POD.size / 2, z);
  });

/** A pod's name, floating over it. */
const podLabel = (slug: string, [x, y, z]: Vec3, size: number): SceneLayout['labels'][number] => ({
  id: `pod/${slug}`,
  text: slug,
  anchor: vec(x, y + size, z),
  priority: 2,
});

/** The name over a barge (or the raft) where `count` pods wait. */
const waitingLabel = (id: string, [x, , z]: Vec3, count: number): SceneLayout['labels'][number] => ({
  id,
  text: waitingText(count),
  anchor: vec(x, BARGE.deck + POD.size * 2, z),
  priority: 1,
});

export function sceneLayout(snapshot: ClusterSnapshot, arrangement: Arrangement = 'wide'): SceneLayout {
  const harbor = onPlaces(snapshot.nodes, arrangement) ?? onRings(snapshot.nodes, arrangement);
  const [cx, cz] = harbor.controlPlane;

  const layout: SceneLayout = {
    nodes: [],
    controlPlane: {
      position: vec(cx, 0, cz),
      radius: LIGHTHOUSE.radius,
      kubelet: vec(cx + LIGHTHOUSE_HUT.at[0], LIGHTHOUSE_HUT.light, cz + LIGHTHOUSE_HUT.at[1]),
      components: [],
    },
    pods: [],
    raft: vec(harbor.raft[0], 0, harbor.raft[1]),
    waiting: deckSlots(harbor.raft, 0),
    ship: vec(harbor.ship[0], 0, harbor.ship[1]),
    docks: Object.fromEntries(
      harbor.islands.map((each) => {
        const [x, z] = dockOf(each, harbor.controlPlane);
        return [each.node.name, vec(x, 0, z)];
      }),
    ),
    markers: [],
    labels: [
      {
        id: 'node/control-plane',
        text: 'control-plane',
        anchor: vec(cx, NAME_Y, cz + LIGHTHOUSE_NAMES.node),
        priority: 1,
      },
    ],
  };

  for (const { node, at, radius, size, ground, pier, barge, ...each } of harbor.islands) {
    const [x, z] = at;
    const slots = each.slots.map(([dx, y, dz]) => vec(x + dx, y, z + dz));
    // A live kubelet's hut stands beside the pier; a past one's post on the edge facing the control plane.
    const [kx, kz] =
      pier === undefined
        ? toward(at, facing(at, harbor.controlPlane), radius - 1.8)
        : toward(toward(at, pier, radius * HUT.out), pier + Math.PI / 2, HUT.aside);
    const [px, pz] = toward(at, pier ?? 0, (REACH.pierFrom(radius) + REACH.pierTo(radius)) / 2);
    const trees = pier === undefined ? [] : treesOf(at, radius, pier, [kx, kz]);
    const bargeAt = toward(at, barge ?? 0, REACH.barge(radius, harbor.bargeOut));
    const deck = deckSlots(bargeAt, barge ?? 0);
    // Left islands have it on the left, and right ones on the right.
    const outer = x < cx ? -1 : 1;
    const mast = vec(x + outer * CRANE.x * radius, 0, z + CRANE.z * radius);
    layout.nodes.push({
      name: node.name,
      position: vec(x, 0, z),
      radius,
      cordoned: node.cordoned,
      kubelet: vec(kx, LIGHT, kz),
      slots,
      ground,
      pier:
        pier === undefined
          ? undefined
          : { angle: pier, at: vec(px, 0, pz), length: round(REACH.pierTo(radius) - REACH.pierFrom(radius)) },
      barge:
        barge === undefined
          ? undefined
          : {
              angle: barge,
              at: vec(bargeAt[0], 0, bargeAt[1]),
              slots: deck,
              inReach: deck.every((spot) => Math.hypot(spot[0] - mast[0], spot[2] - mast[2]) <= CRANE.reach),
            },
      crane: node.cordoned ? undefined : { at: mast, angle: outer < 0 ? 0 : Math.PI },
      trees,
    });
    layout.labels.push({
      id: `node/${node.name}`,
      text: node.name,
      anchor: vec(x, NAME_Y, z + radius * (node.cordoned ? NAME_OUT.past : NAME_OUT.live)),
      priority: 1,
    });
    node.pods.forEach((pod, i) => {
      const position = slots[i] ?? layout.raft;
      layout.pods.push({
        slug: pod.slug,
        node: node.name,
        position,
        size,
        phase: pod.phase,
        faded: node.cordoned,
      });
      layout.labels.push(podLabel(pod.slug, position, size));
    });
  }

  for (const short of COMPONENT_ORDER) {
    const component = COMPONENTS.find((candidate) => candidate.short === short);
    const part = PARTS[short as keyof typeof PARTS];
    const shape = SHAPES[short];
    if (!component || !shape) continue;
    const [x, z] = [cx + part.at[0], cz + part.at[1]];
    layout.controlPlane.components.push({
      name: component.name,
      position: vec(x, PART_FOOT, z),
      height: part.height,
      shape,
    });
    // Over its top, as the concept's; the ring's under the deck's front edge, between the flags' and the island's.
    const [ringOut, ringY] = LIGHTHOUSE_NAMES.ring;
    layout.labels.push({
      id: `component/${component.name}`,
      text: short.replace(/^kube-/, ''),
      anchor:
        short === 'kube-controller-manager'
          ? vec(x, ringY, cz + ringOut)
          : vec(x, PART_FOOT + part.height + 1, z),
      priority: 3,
      ...(short === 'kube-apiserver' && {
        fallbacks: LIGHTHOUSE_NAMES.tower.map((y, i) =>
          vec(x, PART_FOOT + y, z + (LIGHTHOUSE_NAMES.towerOut[i] ?? 0)),
        ),
      }),
    });
  }

  // Projects that wait for a node; the game's replicas wait on their island's barge (`withClones`).
  layout.waiting.forEach((position, i) => {
    const pod = snapshot.unscheduled[i];
    if (!pod) return;
    layout.pods.push({
      slug: pod.slug,
      node: undefined,
      position,
      size: POD.size,
      phase: pod.phase,
      faded: false,
    });
    layout.labels.push(podLabel(pod.slug, position, POD.size));
  });
  if (snapshot.unscheduled.length > 0) {
    layout.labels.push(waitingLabel('unscheduled', layout.raft, snapshot.unscheduled.length));
  }

  // Certificates: gold flags on the lighthouse island, from its front corners (#309), clear of its parts and hut.
  const deck: Standing[] = [
    ...layout.controlPlane.components.map(({ name, position: [x, , z] }): Standing => [
      x,
      z,
      PART_RADIUS[name.replace(/-control-plane$/, '')] ?? HUT_RADIUS,
    ]),
    [cx + LIGHTHOUSE_HUT.at[0], cz + LIGHTHOUSE_HUT.at[1], HUT_RADIUS],
  ];
  const certified: Spot[] = [];
  snapshot.certifications.forEach((cert, i) => {
    const [x, z] = flagSpot([cx, cz], LIGHTHOUSE_RIM, flagStart('certificate', i), deck, certified);
    certified.push([x, z]);
    const raised = cert.status === 'issued' ? 1 : FLAG.share;
    layout.markers.push({
      kind: 'certificate',
      id: cert.id,
      position: vec(x, PART_FOOT, z),
      node: undefined,
      raised,
    });
    layout.labels.push({
      id: `certificate/${cert.id}`,
      text: certText(cert),
      anchor: vec(x, PART_FOOT + FLAG.pole + 0.8, z),
      priority: 3,
    });
  });

  // Achievements: gold flags on the rim of the island where they were earned, from the concept's spot, clear of
  // what stands there and of each other (#187, #309).
  const flown = new Map<string, Spot[]>();
  for (const award of snapshot.achievements) {
    const home = layout.nodes.find((node) => node.name === award.node);
    if (!award.node || !home) continue;
    const taken = flown.get(award.node) ?? [];
    flown.set(award.node, taken);
    const center: Spot = [home.position[0], home.position[2]];
    const [x, z] = flagSpot(
      center,
      home.radius * FLAG.out,
      flagStart('award', taken.length),
      standingOn(home),
      taken,
    );
    taken.push([x, z]);
    layout.markers.push({
      kind: 'achievement',
      id: award.id,
      position: vec(x, FLAG.foot, z),
      node: award.node,
      raised: 1,
    });
    layout.labels.push({
      id: `achievement/${award.id}`,
      text: award.id,
      anchor: vec(x, FLAG.foot + FLAG.pole + 0.8, z),
      priority: 3,
    });
  }

  return layout;
}

/**
 * The layout with the game's clones (stage-6 #249): each on its node's slot (`cloneSlots`), after its
 * pod and the clones before it, with its pod's size and looks and a label like its pod's. One waiting for
 * room stands on the node's barge instead, Pending with no node (#280); `waiting` says how many wait for
 * each node (`waitingOn`). The 3D scene draws from it; the static layout never changes, so no pod moves.
 */
export function withClones(
  layout: SceneLayout,
  places: ClonePlaces,
  waiting: ReadonlyMap<string, number> = new Map(),
): SceneLayout {
  if (places.size === 0) return layout;
  const labels = [...layout.labels];
  const nodes = new Map(layout.nodes.map((node) => [node.name, node]));
  const pods = layout.pods.flatMap((pod) => [
    pod,
    ...[...places]
      .filter(([, place]) => place.cloneOf === pod.slug)
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .flatMap(([slug, place]) => {
        const node = nodes.get(place.node);
        const position = (place.waiting ? node?.barge?.slots : node?.slots)?.[place.slot];
        if (!position) return [];
        labels.push(podLabel(slug, position, pod.size));
        const clone = { ...pod, slug, cloneOf: pod.slug, position };
        return place.waiting
          ? [{ ...clone, node: undefined, phase: 'Pending' as const, turn: node?.barge?.angle ?? 0 }]
          : [clone];
      }),
  ]);
  for (const [name, count] of waiting) {
    const barge = nodes.get(name)?.barge;
    if (barge) labels.push(waitingLabel(`barge/${name}`, barge.at, count));
  }
  return { ...layout, pods, labels };
}

/**
 * A point on a raised curve from `from` to `to` (packet paths), at `t` from 0 to 1: the concept's
 * quadratic Bezier, higher for longer spans.
 */
export function arcAt(from: Vec3, to: Vec3, t: number): Vec3 {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const span = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const control: Vec3 = [
    (from[0] + to[0]) / 2,
    (from[1] + to[1]) / 2 + 4.5 + span * 0.12,
    (from[2] + to[2]) / 2,
  ];
  const a = (1 - t) ** 2;
  const b = 2 * (1 - t) * t;
  const c = t ** 2;
  return vec(
    a * from[0] + b * control[0] + c * to[0],
    a * from[1] + b * control[1] + c * to[1],
    a * from[2] + b * control[2] + c * to[2],
  );
}
