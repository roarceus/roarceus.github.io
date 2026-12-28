import { COMPONENTS } from '@/lib/commands/kube-system';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { GROUND_PLACES, NODE_PODS, placeUnder, WAITING_SHOWN } from './clones';
import { hexagon } from './layout';

import type { Arrangement } from './places';

/**
 * The harbor on the 2D map (stage-8 #313): the concept's flat map, seen from straight above. It has its own spots,
 * apart from the 3D scene's, since the real distances would draw the pods too small to click. Runs at build time only.
 */

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;

export interface Point {
  x: number;
  y: number;
}
interface Box extends Point {
  width: number;
  height: number;
}
/** A deck for waiting pods: its box, from the top left corner, and where they stand. */
interface FlatBarge extends Box {
  slots: Point[];
  /** The middle of its label's baseline. */
  label: Point;
}
export interface FlatIsland {
  name: string;
  cordoned: boolean;
  at: Point;
  /** Where its pods stand: its own on the first ones, clones on the rest, the second level last. */
  slots: Point[];
  /** How big its pods are drawn; under 1 when it has more of its own than places. */
  size: number;
  /** The middle of its name. */
  tag: Point;
  /** Its kubelet's hut, where the string of lights ends. */
  hut: Point;
  /** The middle of the visitor's ship while it's here. */
  dock: Point;
  /** On its outer side, or under its name on a phone; a past island has none. */
  barge: FlatBarge | undefined;
}
export interface FlatHarbor {
  /** The SVG's view: left, top, width, height. */
  view: readonly [number, number, number, number];
  lighthouse: Point;
  islands: FlatIsland[];
  parts: { name: string; at: Point }[];
  /** `key` is the scene object's; `half`: a certificate in progress flies at half the pole. */
  flags: { key: string; at: Point; half: boolean }[];
  ship: Point;
  /** The raft with the plunger (#367), which doesn't drift here. */
  plunger: Point;
  /** For projects with no node (none today). */
  raft: FlatBarge | undefined;
}

/** The islands' rings from the water in, and the lighthouse's: hexagons with a corner on top, as the concept's. */
export const RINGS = { shallows: 12.6, sand: 11.6, grass: 10.5, yard: 9.3 };
export const LIGHTHOUSE_RINGS = { shallows: 9, rock: 8, yard: 6.9 };
export const FLAT_POD = { width: 3.7, height: 2.7 };
/** What a click takes around a pod, which is also how far apart they stand, and around a part or a flag. */
export const TARGET = { width: 4.5, height: 4.4, small: 4.3 };
/** The room a pod gets on a barge, where the map's CSS draws it at 0.9. */
const CELL = { width: 3.7, height: 2.9, edge: 0.35 };
/** How far up a pod on another one is drawn. */
const LIFT = 1.2;

/** A hexagon with a corner on top, as an SVG polygon's points. */
export const hexagonAt = ({ x, y }: Point, radius: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i;
    return `${String(r2(x + radius * Math.sin(angle)))},${String(r2(y + radius * Math.cos(angle)))}`;
  }).join(' ');
/** Spots as map-sync reads them. */
export const spots = (list: readonly Point[]): string =>
  list.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ');

type Side = -1 | 1;
type Kind = 'work' | 'school' | 'personal';
interface Seats {
  lighthouse: Point;
  ship: Point;
  /** The newest first, by the kind of work, as the 3D harbor's sectors (`places.ts`): work left, the rest right. */
  live: Record<Kind, readonly (readonly [number, number])[]>;
  past: Record<Kind, readonly (readonly [number, number])[]>;
  /** Where the others go: rows of two under the rest. */
  more: { x: number; y: number; step: number };
  /** From an island's middle toward the lighthouse to its dock, and how far in a past one's name moves. */
  dock: number;
  inward: number;
  /** Water around everything. */
  pad: { side: number; top: number; bottom: number };
}
const SEATS: Record<Arrangement, Seats> = {
  wide: {
    lighthouse: { x: 0, y: 4 },
    ship: { x: 0, y: 21.5 },
    live: {
      work: [
        [-24, -15],
        [-33, 17],
      ],
      school: [[24, -15]],
      personal: [[33, 17]],
    },
    past: { work: [[-56, -14]], school: [[56, -14]], personal: [] },
    more: { x: 33, y: 49, step: 32 },
    dock: 14,
    inward: 2,
    pad: { side: 3.1, top: 1.4, bottom: 4.9 },
  },
  upright: {
    lighthouse: { x: 0, y: 0 },
    ship: { x: 0, y: 18.5 },
    live: {
      work: [
        [-15, -20],
        [-15, 20],
      ],
      school: [[15, -20]],
      personal: [[15, 20]],
    },
    past: { work: [[-15, -50]], school: [[15, -50]], personal: [] },
    more: { x: 15, y: 56, step: 36 },
    dock: 12.8,
    inward: 0,
    pad: { side: 5.1, top: 1.4, bottom: 4.4 },
  },
};

/** The concept's parts on the deck, from the lighthouse's middle. */
const PARTS: Record<string, readonly [number, number]> = {
  'kube-apiserver': [0, -1.3],
  etcd: [-4.3, 1.2],
  'kube-scheduler': [4.3, 1.2],
  'kube-controller-manager': [0, 4.2],
};
/** Where flags fly, from the middle: the certificates', then an island's (`x` is mirrored on the right of the map). */
const CERTIFICATES = [
  [-5.6, -3.8],
  [5.6, -3.8],
  [0, -6],
  [-5.2, 5.6],
] as const;
const AWARDS = [
  [-8.9, -4.6],
  [8.9, -4.6],
  [-4.5, -8.75],
  [4.5, -8.75],
] as const;
const LAST_AWARD = [8.9, 4.7] as const;
type Offset = readonly [number, number];
const apart = ([x, y]: Offset, [ox, oy]: Offset) =>
  Math.abs(x - ox) >= TARGET.width || Math.abs(y - oy) >= TARGET.width;

/**
 * Spots for `count` flags on one island: the usual ones, then what's free around its edge, from the top, never over
 * its name.
 */
function flagSpots(
  count: number,
  usual: readonly Offset[],
  standing: readonly Offset[],
  edge: number,
): Offset[] {
  const rim = [edge, edge + 1, edge + 2].flatMap((radius) =>
    Array.from({ length: 48 }, (_, i): Offset => {
      const angle = (Math.ceil(i / 2) * (i % 2 === 0 ? 1 : -1) * Math.PI) / 24;
      return [Math.sin(angle) * radius, -Math.cos(angle) * radius];
    }).filter(([, y]) => y < edge * 0.7),
  );
  const found = usual.slice(0, count);
  while (found.length < count) {
    const next = rim.find((spot) => [...usual, ...standing, ...found].every((other) => apart(spot, other)));
    if (!next) throw new Error(`The 2D map has no room for ${String(count)} flags on one island (flat.ts)`);
    found.push(next);
  }
  return found;
}

const point = (x: number, y: number): Point => ({ x: r2(x), y: r2(y) });

/** A deck of `columns` with its top left corner at `x`, `y`. */
function deck(columns: number, x: number, y: number, label: (box: Box) => Point): FlatBarge {
  const box = {
    x: r2(x),
    y: r2(y),
    width: r2(columns * CELL.width + 2 * CELL.edge),
    height: r2((WAITING_SHOWN / columns) * CELL.height + 2 * CELL.edge),
  };
  return {
    ...box,
    slots: Array.from({ length: WAITING_SHOWN }, (_, i) =>
      point(
        x + CELL.edge + ((i % columns) + 0.5) * CELL.width,
        y + CELL.edge + (Math.floor(i / columns) + 0.5) * CELL.height,
      ),
    ),
    label: label(box),
  };
}
const over = ({ x, y, width }: Box) => point(x + width / 2, y - 0.8);

/** Places for `count` pods of its own, from the middle, back to front, then the second level; `size` makes them fit. */
function yard(count: number): { slots: Point[]; size: number } {
  const ground = Math.max(GROUND_PLACES, count);
  const places = hexagon(ground, { across: TARGET.width, deep: TARGET.height });
  const ordered = [
    ...places.slice(0, GROUND_PLACES).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    ...places.slice(GROUND_PLACES),
  ];
  const half = Math.cos(Math.PI / 6);
  const reach = Math.max(
    ...ordered.map(([x, y]) => {
      const [out, up] = [Math.abs(x) + FLAT_POD.width / 2, Math.abs(y) + FLAT_POD.height / 2];
      return Math.max(out, out / 2 + up * half);
    }),
  );
  const size = Math.min(1, Math.floor(((RINGS.yard * half) / reach) * 100) / 100);
  return {
    size,
    slots: Array.from({ length: Math.max(NODE_PODS, ground) }, (_, slot) => {
      const under = placeUnder(slot, ground);
      const [x, y] = ordered[under ?? slot] ?? [0, 0];
      return point(x * size, (y - (under === undefined ? 0 : LIFT)) * size);
    }),
  };
}

/** Where each node's island stands: by its kind of work and its place in `nodes`, newest first; never by its name. */
function seat(nodes: ClusterSnapshot['nodes'], { live, past, more }: Seats): Point[] {
  const taken = new Map<unknown, number>();
  const next = (list: unknown) => {
    const index = taken.get(list) ?? 0;
    taken.set(list, index + 1);
    return index;
  };
  return nodes.map(({ role, cordoned }) => {
    const kind: Kind = role === 'work' || role === 'personal' ? role : 'school';
    const seats = (cordoned ? past : live)[kind];
    const found = seats[next(seats)];
    if (found) return point(...found);
    const side: Side = kind === 'work' ? -1 : 1;
    return point(side * more.x, more.y + next(side) * more.step);
  });
}

export function flatHarbor(snapshot: ClusterSnapshot, arrangement: Arrangement): FlatHarbor {
  const plan = SEATS[arrangement];
  const { lighthouse, pad } = plan;
  const seats = seat(snapshot.nodes, plan);

  const islands = snapshot.nodes.map(({ name, cordoned, pods }, i): FlatIsland => {
    const at = seats[i] ?? lighthouse;
    /** Which way the open sea is. */
    const side: Side = at.x < lighthouse.x ? -1 : 1;
    const { slots, size } = yard(pods.length);
    const beside = RINGS.shallows * Math.cos(Math.PI / 6) + 0.3;
    const wide = 2 * CELL.width + 2 * CELL.edge;
    const barge =
      arrangement === 'wide'
        ? deck(2, at.x + (side < 0 ? -beside - wide : beside), at.y - 6.2, over)
        : deck(4, at.x + side * 3 - 2 * CELL.width - CELL.edge, at.y + 15.6, ({ x, y, width, height }) =>
            // Its label's top is just under it: a letter is about 2.6 units tall on a small phone.
            point(x + width / 2, y + height + 0.4),
          );
    return {
      name,
      cordoned,
      at,
      size,
      slots: slots.map(({ x, y }) => point(at.x + x, at.y + y)),
      tag: point(at.x - (cordoned ? side * plan.inward : 0), at.y + 12.4),
      hut: point(at.x - side * 9.3, at.y + 4),
      // A wide screen's past islands have a neighbor's barge on that side, so the ship lies under their names.
      dock:
        cordoned && arrangement === 'wide'
          ? point(at.x - side * plan.inward, at.y + 24.5)
          : point(at.x - side * plan.dock, at.y + 1),
      barge: cordoned ? undefined : barge,
    };
  });

  const awards = islands.flatMap((island, i) => {
    const { at, slots } = island;
    const ground = Math.max(GROUND_PLACES, snapshot.nodes[i]?.pods.length ?? 0);
    const won = snapshot.achievements.filter(({ node }) => node === island.name);
    // The hut has the lower corner on the lighthouse's side.
    const usual = [...AWARDS, [at.x < lighthouse.x ? -LAST_AWARD[0] : LAST_AWARD[0], LAST_AWARD[1]] as const];
    const standing = [island.hut, ...slots.slice(0, ground)].map(({ x, y }): Offset => [x - at.x, y - at.y]);
    return flagSpots(won.length, usual, standing, RINGS.grass).map(([x, y], n) => ({
      key: `achievement:${won[n]?.id ?? ''}`,
      at: point(at.x + x, at.y + y),
      half: false,
    }));
  });
  const parts = Object.values(PARTS);
  const certificates = flagSpots(snapshot.certifications.length, CERTIFICATES, parts, LIGHTHOUSE_RINGS.rock);

  const lowest = Math.max(lighthouse.y, ...islands.map(({ at }) => at.y));
  const raft =
    snapshot.unscheduled.length === 0
      ? undefined
      : deck(4, lighthouse.x - 2 * CELL.width - CELL.edge, arrangement === 'wide' ? -27 : lowest + 26, over);

  const [dx, dy] = [RINGS.shallows * Math.cos(Math.PI / 6), RINGS.shallows];
  const boxes = [
    ...islands.map(({ at }) => ({ x: at.x - dx, y: at.y - dy, width: 2 * dx, height: 2 * dy })),
    ...(raft ? [raft] : []),
  ];
  const { shallows } = LIGHTHOUSE_RINGS;
  const left = Math.min(lighthouse.x - shallows, ...boxes.map(({ x }) => x)) - pad.side;
  const top = Math.min(lighthouse.y - shallows, ...boxes.map(({ y }) => y)) - pad.top;
  const right = Math.max(lighthouse.x + shallows, ...boxes.map(({ x, width }) => x + width)) + pad.side;
  const bottom = Math.max(plan.ship.y + 7, ...boxes.map(({ y, height }) => y + height)) + pad.bottom;

  return {
    view: [r2(left), r2(top), r2(right - left), r2(bottom - top)],
    lighthouse,
    islands,
    parts: Object.entries(PARTS).flatMap(([short, [x, y]]) => {
      const part = COMPONENTS.find((each) => each.short === short);
      return part ? [{ name: part.name, at: point(lighthouse.x + x, lighthouse.y + y) }] : [];
    }),
    flags: [
      ...certificates.map(([x, y], i) => ({
        key: `certificate:${snapshot.certifications[i]?.id ?? ''}`,
        at: point(lighthouse.x + x, lighthouse.y + y),
        half: snapshot.certifications[i]?.status !== 'issued',
      })),
      ...awards,
    ],
    ship: plan.ship,
    plunger: point(lighthouse.x - 11, lighthouse.y),
    raft,
  };
}
