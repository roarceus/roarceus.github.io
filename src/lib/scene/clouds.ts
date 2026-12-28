/**
 * The clouds of the dusk sky (stage-8 #371): where each one is, and how they drift. Pure, and the same every time;
 * `scene3d/air.ts` draws them. Angles go clockwise around the bay's middle, from the sun: to the right, wherever one looks.
 */

/** How far away they are: just past the sun, which is at the edge of the sea. */
export const SKY_AT = 566;
/** Half of the sun, in radians, and how much sky stays free beside it. */
export const SUN_WIDE = 0.063;
const FREE = 0.015;
/** Radians a second: about two pixels on a desk, and 48 minutes around the sky. */
const DRIFT = 0.0022;
/** Where they start over, beside the sun, they fade over this much of the way. */
const FADE = 0.04;

/** The first shapes are the big heaps, the rest thin bands. */
export const HEAPS = 2;
/** Half of each shape's width, at size 1 (`SHAPES` in `air.ts`). */
export const HALF_WIDE = [80, 65, 70] as const;

export interface Cloud {
  shape: 0 | 1 | 2;
  /** Where it is at first, how high its base is over the sea, and how big. */
  at: number;
  y: number;
  size: number;
}

const heaps: readonly (readonly [at: number, shape: 0 | 1, y: number, size: number])[] = [
  [0.33, 0, 29, 0.74],
  [0.78, 0, 31, 0.66],
  [1.3, 1, 30, 0.7],
  [1.76, 0, 29, 0.6],
  [2.35, 1, 32, 0.78],
  [2.85, 0, 30, 0.7],
  [3.4, 1, 29, 0.64],
  [3.95, 0, 31, 0.72],
  [4.5, 1, 30, 0.7],
  [5.02, 0, 29, 0.62],
  [5.43, 1, 31, 0.6],
  [5.88, 1, 30, 0.62],
];
const bands: readonly (readonly [at: number, y: number, size: number])[] = [
  [0.21, 50, 0.6],
  [0.53, 52, 0.7],
  [1.05, 48, 0.6],
  [1.55, 53, 0.7],
  [2.1, 50, 0.6],
  [2.62, 47, 0.7],
  [3.12, 52, 0.6],
  [3.68, 49, 0.7],
  [4.22, 53, 0.6],
  [4.76, 48, 0.7],
  [5.22, 52, 0.6],
  [5.72, 47, 0.55],
];
export const CLOUDS: readonly Cloud[] = [
  ...heaps.map(([at, shape, y, size]) => ({ at, shape, y, size })),
  ...bands.map(([at, y, size]) => ({ at, shape: 2 as const, y, size })),
];

/** Where a cloud is after `time` seconds, half of its width, both in radians, and how much of it shows, from 0 to 1. */
export function cloudAt({ shape, at, size }: Cloud, time: number) {
  const half = (HALF_WIDE[shape] * size) / SKY_AT;
  const from = SUN_WIDE + FREE + half;
  const way = 2 * Math.PI - 2 * from;
  const gone = (((at - from + time * DRIFT) % way) + way) % way;
  return { angle: from + gone, half, show: Math.min(1, Math.min(gone, way - gone) / FADE) };
}
