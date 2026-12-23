import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { GROUND_PLACES } from './clones';
import {
  dockOf,
  facing,
  toward,
  yard,
  type Harbor,
  type Island,
  type Placed,
  type Plan,
  type Spot,
} from './layout';
import { LIGHTHOUSE, REACH, type Arrangement } from './places';

/**
 * Where the 2D map has its islands, until it's drawn as the harbor (#313): the concept's rows and sizes (stage-8 #306),
 * or rings when there are more nodes than places. Runs at build time only, so none of it is in the 3D download (#343).
 */

/** The concept's island: its radius, and the pods' size and spacing that go with it. */
const ISLAND = 9.5;
export const POD = { size: 2.32, across: 4.6, deep: 3.9 };
const CRANE = { x: 0.8, z: -0.34, reach: 13.6 };
const BARGE = { width: 17, depth: 6.4, across: 4, deep: 2.8 };

/** Angles are in radians from the z axis (toward the viewer), as three.js turns things around y. */
interface FlatPlace {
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
  live: readonly FlatPlace[];
  /** Back left. */
  personal: readonly FlatPlace[];
  past: readonly FlatPlace[];
  /** How far past the rim the barges lie: in open water, or where a crane reaches all of the deck (#308). */
  bargeOut: number;
}

const PLACES: Record<Arrangement, Places> = {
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
    bargeOut: 8.775,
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
    bargeOut: 9.975,
  },
};

/** The least clear water between two things in the harbor. */
const CLEAR = 0.5;
/** More between neighbors on the rings, and room there for the raft and the ship around the lighthouse. */
const RING = { gap: 4, inner: 26, ship: 17.5 };
/** The rings: the most recent node to the right and behind, past eras to the left. */
const FIRST_ANGLE = -50;
const CORDONED_ANGLE = -165;

const round = (n: number): number => Math.round(n * 100) / 100 + 0;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Places on a hex lattice around the middle: the seven nearest from back to front, left before right (the
 * concept's order), then the next nearest ones.
 */
function groundSlots(count: number): Spot[] {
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
 * An island of at least `base` in radius that fits `count` pods of its own on the ground, and its places:
 * the ones on the ground, then enough on a second level for `NODE_PODS`. A bigger `base` draws everything
 * on it bigger, as the concept does.
 */
function island(count: number, base: number): Island {
  const scale = base / ISLAND;
  const { reach, ...rest } = yard(
    count,
    POD.size * scale,
    scale,
    groundSlots(Math.max(GROUND_PLACES, count)),
  );
  return { ...rest, radius: round(Math.max(base, reach / Math.cos(Math.PI / 6) + 0.9)) };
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

/** How far from its island's middle a barge lies. */
const bargeFar = (radius: number, out = 9.975) => Math.max(radius + out, radius * 1.25 + 3.9);
/** A node on its spot; its barge may still have to move. */
type Set = Omit<Placed, 'front' | 'side' | 'bargeFar'>;
interface Afloat extends Omit<Harbor, 'islands'> {
  bargeOut: number | undefined;
  islands: Set[];
}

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
function moored(harbor: Afloat): Afloat | undefined {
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
    const spot = (angle: number) => toward(at, angle, bargeFar(radius, bargeOut));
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
function onPlaces(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Afloat | undefined {
  const { live, personal, past, controlPlane, ship, raft, bargeOut } = PLACES[arrangement];
  const free = { live: [...live], personal: [...personal], past: [...past] };
  const islands: Set[] = [];
  for (const node of nodes) {
    const kind = node.cordoned ? 'past' : node.role === 'personal' ? 'personal' : 'live';
    const place: FlatPlace | undefined = free[kind].shift();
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
function onRings(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Afloat {
  const { controlPlane } = PLACES[arrangement];
  const plates = nodes.map((node) => ({ ...island(node.pods.length, ISLAND), node }));
  const live = plates.filter((plate) => !plate.node.cordoned);
  const past = plates.filter((plate) => plate.node.cordoned);
  const shores = (list: typeof plates) => list.map((plate) => REACH.shore(plate.radius));
  const widest = (list: typeof plates) => Math.max(0, ...list.map((plate) => plate.radius));

  const liveRing = ringFor(shores(live), RING.inner + REACH.dock(widest(live)));
  const outside = liveRing + bargeFar(widest(live)) + BARGE.depth;
  const pastRing = ringFor(shores(past), outside + REACH.pastDock(widest(past)) + SHIP + RING.gap);
  const liveAngles = spread(shores(live), liveRing, FIRST_ANGLE, false);
  const pastAngles = spread(shores(past), pastRing, CORDONED_ANGLE, true);
  const around = (plate: (typeof plates)[number], ring: number, degrees = 0): Set => {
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

const planOf = (arrangement: Arrangement): Plan => ({
  sizes: { pod: POD, crane: CRANE, barge: BARGE },
  harbor: (nodes): Harbor => {
    const found = onPlaces(nodes, arrangement) ?? onRings(nodes, arrangement);
    const { islands, bargeOut, ...rest } = found;
    return {
      ...rest,
      islands: islands.map((each) => ({
        ...each,
        front: 0,
        // Left islands have their crane on the left, and right ones on the right.
        side: each.at[0] < rest.controlPlane[0] ? -1 : 1,
        bargeFar: bargeFar(each.radius, bargeOut),
      })),
    };
  },
});
export const FLAT: Record<Arrangement, Plan> = { wide: planOf('wide'), upright: planOf('upright') };
