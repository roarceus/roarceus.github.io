import { HULL } from './places';

import type { Vec3 } from './layout';

/** The ship among what moves in the water (stage-8 #340). On its own, since the helm needs no more of the animals. */

/** Something round that moves in the water and stops the ship. `slack` is how much further it may still come. */
export interface Circle {
  x: number;
  z: number;
  r: number;
  slack?: number;
}
/** The visitor's ship, and whether it's on a trip of its own: far too fast to get out of the way of. */
export interface ShipAt {
  at: Vec3;
  heading: number;
  trip?: boolean;
}
/** How far a spot is from the ship's hull; 0 on it. */
export function offHull({ at, heading }: ShipAt, x: number, z: number): number {
  const [dx, dz] = [x - at[0], z - at[2]];
  const along = dx * Math.cos(heading) - dz * Math.sin(heading);
  const across = dx * Math.sin(heading) + dz * Math.cos(heading);
  return Math.hypot(
    Math.max(0, along - HULL.bow, -HULL.stern - along),
    Math.max(0, Math.abs(across) - HULL.beam / 2),
  );
}
