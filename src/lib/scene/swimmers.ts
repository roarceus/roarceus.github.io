import { boothPlace } from './booth-place';
import { BARGE, HULL, REACH } from './places';
import { keepOut, sailPath } from './sail';

import type { Bay } from './bay';
import type { SceneLayout, Vec3 } from './layout';

/** What the animals and the fishing boat in the bay share (stage-8 #340). Pure: no three.js. */

/** What breaking the water looks like. `power` is about 1 for a whale; `dx` and `dz` carry the drops along. */
export interface Splashes {
  ring: (x: number, z: number, from: number, to: number, life: number, alpha: number, wait?: number) => void;
  foam: (x: number, z: number, from: number, to: number, life: number, alpha: number) => void;
  drop: (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) => void;
  splash: (x: number, z: number, power: number, dx?: number, dz?: number) => void;
}
/** Where one is drawn: it points along x, and `pitch` lifts its nose. */
export interface Swimmer {
  at: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  seen: boolean;
}

export const shortWay = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** Some of the way from one angle to another, the short way round. */
export const toward = (from: number, to: number, share: number) =>
  from + shortWay(to - from) * Math.min(1, share);
/** Which way something is turned that points along `dx`, `dz`. */
export const headingOf = (dx: number, dz: number) => Math.atan2(-dz, dx);

/** A way the ship sails between two docks, in a circle. */
interface Way {
  path: readonly Vec3[];
  at: readonly [x: number, z: number];
  reach: number;
}
/** All of them, one a part: together they take a third of a second. */
export function* waysIn(layout: SceneLayout): Generator<undefined, Way[]> {
  const stops = [layout.ship, ...Object.values(layout.docks)];
  const keep = keepOut(layout);
  const ways: Way[] = [];
  for (const from of stops)
    for (const to of stops) {
      if (from === to) continue;
      const path = sailPath(from, to, keep);
      const [xs, zs] = [path.map(([x]) => x), path.map(([, , z]) => z)];
      const at = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] as const;
      ways.push({ path, at, reach: Math.max(...path.map(([x, , z]) => Math.hypot(x - at[0], z - at[1]))) });
      yield;
    }
  return ways;
}

/** How far a spot is from the nearest thing in the bay, less than 0 in one. `ways` counts the ship's ways between docks as one. */
export type Room = (x: number, z: number, ways?: boolean) => number;
export function roomIn(layout: SceneLayout, bay: Bay, ways: readonly Way[]): Room {
  const { nodes, controlPlane, pods, raft } = layout;
  const rounds = [
    { x: controlPlane.position[0], z: controlPlane.position[2], r: 13.8 },
    ...nodes.map(({ position: [x, , z], radius, cordoned }) => ({
      x,
      z,
      r: cordoned ? REACH.buoys(radius) + 1 : radius * 1.42,
    })),
    ...bay.solids,
    ...bay.lanes.map(({ at: [x, , z] }) => ({ x, z, r: 2.5 })),
  ];
  const deck = boothPlace(layout)?.deck;
  const boxes = [
    ...(deck ? [deck] : []),
    ...(pods.some(({ node }) => !node)
      ? [{ at: raft, angle: 0, width: BARGE.width, length: BARGE.depth }]
      : []),
    ...nodes.flatMap(({ pier, barge }) => [
      ...(pier ? [{ ...pier, width: 2.1 }] : []),
      ...(barge ? [{ ...barge, width: BARGE.width, length: BARGE.depth }] : []),
    ]),
  ];
  return (x, z, off = false) => {
    let least = bay.room(x, z) * 0.7;
    for (const round of rounds) least = Math.min(least, Math.hypot(x - round.x, z - round.z) - round.r);
    for (const { at, angle, width, length } of boxes) {
      const [dx, dz] = [x - at[0], z - at[2]];
      const across = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) - width / 2;
      const along = Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) - length / 2;
      least = Math.min(least, Math.hypot(Math.max(0, across), Math.max(0, along)));
    }
    if (off)
      for (const { path, at, reach } of ways) {
        if (Math.hypot(x - at[0], z - at[1]) - reach - HULL.bow > least) continue;
        for (let i = 1; i < path.length; i++) {
          const [a, b] = [path[i - 1], path[i]] as [Vec3, Vec3];
          const [wayX, wayZ] = [b[0] - a[0], b[2] - a[2]];
          const long = wayX ** 2 + wayZ ** 2 || 1;
          const t = Math.min(1, Math.max(0, ((x - a[0]) * wayX + (z - a[2]) * wayZ) / long));
          // The bow swings out as the ship turns.
          least = Math.min(least, Math.hypot(x - a[0] - wayX * t, z - a[2] - wayZ * t) - HULL.bow);
        }
      }
    return least;
  };
}
