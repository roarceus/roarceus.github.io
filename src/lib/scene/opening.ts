import { MOUTH, type Bay } from './bay';

import type { Vec3 } from './layout';

/**
 * The open sea past the bay's last buoys (stage-8 #341), where `kubectl` loses its cluster. Pure, and in the signal's
 * own chunk: without it the bay stays closed at the buoys.
 */

/** Half of how wide the way out is, in radians: where the shore on either side has no land yet. */
const HALF = MOUTH.half - 0.1;
/** The last buoys, as a share of the way to the shore (`bay.ts`), and how far past them the water goes. */
const SEA = { buoys: 0.84, on: 420 };
/** Where the shore meets the way out it's rounded off, or a hull could cut the corner. */
const CORNER = 10;
/** Sailing in from further out than the bay's map: the first of these shares of the way out that's in sight. */
const INSIDE = [0.8, 0.74, 0.68, 0.6];

export interface OpenBay extends Bay {
  /** Which way is back into the water, from a spot past its edge. */
  inward: (x: number, z: number) => readonly [x: number, z: number];
  /** How far past the last buoys, less than 0 inside. */
  past: (x: number, z: number) => number;
  way: readonly Vec3[];
}

/** The same bay with its way out open. */
export function openBay<T extends Bay>(bay: T): T & OpenBay {
  const { middle, farOf, angleOf, shore, rim } = bay;
  const gate = shore(MOUTH.at) * SEA.buoys;
  const [sin, cos] = [Math.sin(HALF), Math.cos(HALF)];
  const [outX, outZ] = [Math.sin(MOUTH.at), -Math.cos(MOUTH.at)];
  /** From the middle: how far along the way out, and how far to its right. */
  const along = (x: number, z: number) => {
    const [dx, dz] = [x - middle[0], z - middle[1]];
    return [dx * outX + dz * outZ, dz * outX - dx * outZ] as const;
  };
  /** How much water the way out has around a spot: to its nearer side, and to its end. */
  const outside = (x: number, z: number) => {
    const [out, right] = along(x, z);
    return { side: out * sin - Math.abs(right) * cos, end: gate + SEA.on - farOf(x, z) };
  };
  const within = (x: number, z: number) => {
    const { side, end } = outside(x, z);
    return Math.min(side, end);
  };
  const corners = [-1, 1].map((side) => {
    const angle = MOUTH.at + side * HALF;
    const [x, , z] = bay.at(angle, rim(angle));
    // Behind the corner, as far from both edges.
    const way = angle + (side * Math.PI) / 4;
    return { x: x + Math.sin(way) * CORNER, z: z - Math.cos(way) * CORNER, r: CORNER, height: 0 };
  });
  return {
    ...bay,
    solids: [...bay.solids, ...corners],
    room: (x, z) => Math.max(bay.room(x, z), within(x, z)),
    inward: (x, z) => {
      const { side, end } = outside(x, z);
      const far = farOf(x, z) || 1;
      if (bay.room(x, z) >= Math.min(side, end) || end < side)
        return [(middle[0] - x) / far, (middle[1] - z) / far];
      // Straight off the side it's past.
      const right = Math.sign(along(x, z)[1]);
      return [outX * sin + right * outZ * cos, outZ * sin - right * outX * cos];
    },
    past: (x, z) => {
      const off = angleOf(x, z) - MOUTH.at;
      return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < HALF + 0.02 ? farOf(x, z) - gate : -1;
    },
    way: INSIDE.map((share) => bay.spot(MOUTH.at, share)),
  };
}
