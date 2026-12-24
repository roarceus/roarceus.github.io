import type { SceneLayout, Vec3 } from './layout';

/**
 * The bay around the harbor (stage-8 #339): where its shore runs, how high the land is, and what stands in its water.
 * Pure, and the same every time. Around the bay's middle, angle 0 is away from the viewer and more goes to the right.
 */

/** Where the bay opens to the sea and the sun, and half of how wide, in radians. */
export const MOUTH = { at: -0.5, half: 0.34 };
/** How far the shore is from the lighthouse at least, and from any island (#343). */
const LEAST = 241;
const WIDE = 67;
/** The ship keeps this far off the shore's waterline, where the sand is just under water. */
const SHALLOWS = 6;
/** The last buoys, as shares of the way to the shore, and how far past them the way out is closed. */
const GATE = { buoys: [0.66, 0.84], closed: 0.95 };
/** How many rocks stand in the water, and the least there is between two of them. */
const ROCKS = { most: 24, apart: 27 };
/** What the rocks leave free for the fishing boat (#340): from and to an angle, around this share of the way out. */
const ROUND = { from: -1.6, to: -0.4, share: 0.66, wide: 0.11 };
/** Its round in there, a bit further out than the middle, clear of the furthest island. */
export const FISHING = { from: -1.42, to: -0.58, share: 0.7 };
/** The village: its houses, from this angle on, how far apart, and how wide and tall each is to the camera. */
const VILLAGE = { homes: 11, from: 1.42, apart: 0.034, wide: 3, tall: 5.4 };
/** How far a buoy lane starts from the middle, and how far its buoys stand off its line. */
const LANE = { from: 118, off: 5, count: 4 };

/** How far inland, and how high there: always `rise`, and this share of the land's height. */
export const SLOPE: readonly { out: number; rise: number; share: number }[] = [
  { out: -5, rise: -2.4, share: 0 },
  { out: 0, rise: 0.1, share: 0 },
  { out: 5, rise: 1.1, share: 0 },
  { out: 8, rise: 1.6, share: 0.34 },
  { out: 14, rise: 2, share: 0.62 },
  { out: 25, rise: 1, share: 0.86 },
  { out: 42, rise: 0, share: 1 },
  { out: 66, rise: 0, share: 0.8 },
  { out: 100, rise: -3, share: 0 },
];
/** The sea's floor, which is as good as no land. */
const FLOOR = -3;

export const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const shortWay = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** From the way out, in radians to either side. */
const offMouth = (angle: number) => Math.abs(shortWay(angle - MOUTH.at));
/** Hills, from 0 to 1, that go on without a seam around the bay. */
export const hills = (angle: number, seed: number) =>
  (Math.sin(angle * 5 + seed) +
    0.6 * Math.sin(angle * 11 + seed * 2.3) +
    0.35 * Math.sin(angle * 23 + seed * 4.1) +
    1.95) /
  3.9;

/** The same numbers every time, from 0 to 1. */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Something round that stops the ship, and how high it stands for the camera. */
interface Solid {
  x: number;
  z: number;
  r: number;
  height: number;
}
interface Rock {
  at: Vec3;
  size: number;
  /** Low and flat, for the seals (#340). */
  seal?: boolean;
}
type FindName = 'cave' | 'wreck' | 'camp' | 'bottle';

/** The cave's stones, from its middle: [x, z, radius, height], with the opening toward +z. */
const CAVE: readonly (readonly [number, number, number, number])[] = [
  [-9.5, -5, 8, 13],
  [9.5, -6, 9, 13],
  [0, -4, 6.5, 13],
  [-9.5, 5, 2.6, 2],
  [10, 5.5, 2.1, 2],
  [-7.5, 0, 3.4, 9],
  [7.5, 0, 3.4, 9],
];

export function bayOf(layout: SceneLayout) {
  const { nodes, controlPlane, ship } = layout;
  const middle = [controlPlane.position[0], controlPlane.position[2]] as const;
  const radius = Math.max(
    LEAST,
    ...nodes.map(
      (node) => Math.hypot(node.position[0] - middle[0], node.position[2] - middle[1]) + node.radius + WIDE,
    ),
  );

  /** 1 on land, 0 at the way out. */
  const land = (angle: number) => smoothstep(MOUTH.half - 0.1, MOUTH.half + 0.12, offMouth(angle));
  /** 1 on the viewer's side, where the land is low and far, so the home view looks over it. */
  const front = (angle: number) => smoothstep(1.9, 2.5, Math.abs(shortWay(angle)));
  /** How far the waterline is from the middle. */
  const shore = (angle: number) =>
    radius *
      (1 + 0.055 * Math.sin(3 * angle + 1) + 0.035 * Math.sin(7 * angle + 2) + 0.012 * Math.sin(17 * angle)) +
    75 * front(angle) +
    30 * (1 - land(angle));
  const at = (angle: number, far: number, y = 0): Vec3 => [
    middle[0] + Math.sin(angle) * far,
    y,
    middle[1] - Math.cos(angle) * far,
  ];
  /** A share of the way to the shore. */
  const spot = (angle: number, share: number) => at(angle, shore(angle) * share);
  const angleOf = (x: number, z: number) => Math.atan2(x - middle[0], middle[1] - z);
  const farOf = (x: number, z: number) => Math.hypot(x - middle[0], z - middle[1]);
  /** How far out the ship may go. */
  const rim = (angle: number) =>
    shore(angle) - SHALLOWS - (1 - land(angle)) * (1 - GATE.closed) * shore(MOUTH.at);
  /** How much water is left from a spot straight outward. */
  const room = (x: number, z: number) => rim(angleOf(x, z)) - farOf(x, z);
  /** How high the land gets there. */
  const tall = (angle: number) =>
    (7 + 17 * hills(angle, 1.3)) * (1 - 0.68 * front(angle)) * (0.25 + 0.75 * land(angle));

  /** `near` is in the water beside each one. */
  const find = (angle: number, share: number, by: number) => ({
    at: spot(angle, share),
    near: spot(angle, by),
  });
  const finds: Record<FindName, { at: Vec3; near: Vec3 }> = {
    cave: find(0.42, 0.985, 0.86),
    wreck: find(1.05, 0.72, 0.58),
    camp: find(-1.45, 1.012, 0.88),
    bottle: find(2.45, 0.55, 0.46),
  };

  /** A lane of buoys to every find, then two pairs at the way out, which have a `side`. */
  const lanes: { at: Vec3; phase: number; side?: 'port' | 'starboard' }[] = [];
  Object.values(finds).forEach(({ near }, lane) => {
    const angle = angleOf(near[0], near[2]);
    const far = farOf(near[0], near[2]);
    const from = Math.min(far * 0.62, LANE.from);
    for (let i = 0; i < LANE.count; i++) {
      const [x, , z] = at(angle, from + ((far - from) * i) / 3.6);
      const off = i % 2 ? LANE.off : -LANE.off;
      lanes.push({ at: [x + Math.cos(angle) * off, 0, z + Math.sin(angle) * off], phase: i * 0.55 + lane });
    }
  });
  for (const share of GATE.buoys) {
    lanes.push({ at: spot(MOUTH.at - 0.075, share), phase: share * 5, side: 'port' });
    lanes.push({ at: spot(MOUTH.at + 0.075, share), phase: share * 5, side: 'starboard' });
  }

  /** Where no rock may stand. */
  const busy: (readonly [Vec3, number])[] = [
    ...nodes.map(({ position, radius: size }) => [position, size * 1.9 + 16] as const),
    [controlPlane.position, 34],
    [ship, 24],
    ...lanes.map((lane) => [lane.at, 7] as const),
    ...Object.values(finds).flatMap((place) => [[place.at, 26] as const, [place.near, 20] as const]),
  ];
  const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const random = seeded(7);
  const rocks: Rock[] = [];
  for (let i = 0; i < 400 && rocks.length < ROCKS.most; i++) {
    const angle = random() * 2 * Math.PI - Math.PI;
    if (offMouth(angle) < 0.24) continue;
    const place = spot(angle, 0.42 + random() * 0.48);
    const size = 2.2 + random() * 3.2;
    const share = farOf(place[0], place[2]) / shore(angle);
    if (angle > ROUND.from && angle < ROUND.to && Math.abs(share - ROUND.share) < ROUND.wide) continue;
    if (busy.some(([other, off]) => apart(place, other) < off + size)) continue;
    if (rocks.some((rock) => apart(place, rock.at) < ROCKS.apart)) continue;
    rocks.push({ at: place, size });
  }
  // The seals get the ones nearest to the harbor.
  const closest = [...rocks].sort((a, b) => farOf(a.at[0], a.at[2]) - farOf(b.at[0], b.at[2]));
  for (const rock of closest.slice(0, 4)) Object.assign(rock, { seal: true, size: Math.max(rock.size, 4) });

  /** Which way the cave is turned: it opens toward the harbor. */
  const caveTurn = -angleOf(finds.cave.at[0], finds.cave.at[2]);
  const solids: Solid[] = [
    ...rocks.map(({ at: [x, , z], size }) => ({ x, z, r: size * 1.25, height: size * 1.75 })),
    ...CAVE.map(([x, z, r, height]) => ({
      x: finds.cave.at[0] + x * Math.cos(caveTurn) + z * Math.sin(caveTurn),
      z: finds.cave.at[2] - x * Math.sin(caveTurn) + z * Math.cos(caveTurn),
      r,
      height,
    })),
    { x: finds.wreck.at[0], z: finds.wreck.at[2], r: 9, height: 5 },
    { x: finds.bottle.at[0], z: finds.bottle.at[2], r: 1.2, height: 2 },
  ];

  /** With the lighthouse, the tallest first. */
  const [towerX, , towerZ] = controlPlane.position;
  const tallest = [{ x: towerX, z: towerZ, r: 5, height: 26 }, ...solids].sort((a, b) => b.height - a.height);
  /** No shore is nearer than this: its waves are at most a tenth of the way. */
  const nearest = radius * 0.89;
  /** How high it is there, for what stands on it: at sea, the floor. */
  const ground = (x: number, z: number) => {
    let top = FLOOR;
    const far = farOf(x, z);
    // Most of the bay is nowhere near its shore.
    if (far > nearest) {
      const angle = angleOf(x, z);
      const out = far - shore(angle);
      const next = SLOPE.findIndex((step) => step.out > out);
      const [a, b] = [SLOPE[next - 1], SLOPE[next]];
      if (a && b) {
        const height = tall(angle);
        const [low, high] = [a.rise + a.share * height, b.rise + b.share * height];
        const on = land(angle);
        top = (low + ((out - a.out) / (b.out - a.out)) * (high - low)) * on + FLOOR * (1 - on);
      }
    }
    for (const solid of tallest)
      if ((x - solid.x) ** 2 + (z - solid.z) ** 2 < solid.r ** 2) return Math.max(top, solid.height);
    return top;
  };

  /** The village in the east. */
  const turned = seeded(5);
  const homes = Array.from({ length: VILLAGE.homes }, (_, i) => {
    const angle = VILLAGE.from + i * VILLAGE.apart + turned() * 0.012;
    const [x, , z] = at(angle, shore(angle) + 4 + (i % 3) * 3.4);
    return {
      at: at(angle, farOf(x, z), Math.max(0.6, ground(x, z) - 0.9)),
      angle,
      turn: turned() * 0.5 - angle,
    };
  });
  const [square, edge] = [homes[Math.floor(VILLAGE.homes / 2)]?.at ?? middle, 70];
  /** As `ground`, with the village's roofs, for the camera. */
  const cover = (x: number, z: number) => {
    let top = ground(x, z);
    if (Math.abs(x - square[0]) < edge && Math.abs(z - (square[2] ?? 0)) < edge)
      for (const { at: home } of homes)
        if ((x - home[0]) ** 2 + (z - home[2]) ** 2 < VILLAGE.wide ** 2)
          top = Math.max(top, home[1] + VILLAGE.tall);
    return top;
  };

  return {
    middle,
    radius,
    land,
    front,
    shore,
    rim,
    room,
    tall,
    ground,
    cover,
    homes,
    at,
    spot,
    angleOf,
    farOf,
    finds,
    caveTurn,
    lanes,
    rocks,
    solids,
  };
}
export type Bay = ReturnType<typeof bayOf>;
