import { FISHING, type Bay } from './bay';
import { offHull, type Circle, type ShipAt } from './hull';
import { toward } from './swimmers';

/**
 * The fishing boat (stage-8 #340): back and forth on its round, between two angles of the bay. It gives way: it swings
 * out or in around the ship, and stops when the ship lies ahead.
 */

/** How fast it goes, in radians a second. */
const PACE = 0.013;
/** It minds a ship this near, stops for one ahead this near, and swings out by this share of the way to the shore. */
const MIND = { near: 30, stop: 22, swing: 0.08 };
/** Its hull as two circles this far from its middle, and the least water between them and the ship. */
const HULL = { off: 1.8, r: 1.7, keep: 1 };

export interface Fishing {
  step: (dt: number, ship: ShipAt) => void;
  /** Where it is, and which way it points. */
  at: () => { x: number; z: number; heading: number };
  solids: () => Circle[];
}

export function createFishing(bay: Bay): Fishing {
  let angle = (FISHING.from + FISHING.to) / 2;
  let way = 1;
  let share = FISHING.share;
  let pace = 1;
  const place = (to: number, out: number) => {
    const [x, , z] = bay.spot(to, out);
    return { x, z };
  };
  let now = place(angle, share);
  let heading = -angle;
  const circles = ({ x, z } = now, to = heading): Circle[] =>
    [-HULL.off, HULL.off].map((off) => ({
      x: x + Math.cos(to) * off,
      z: z - Math.sin(to) * off,
      r: HULL.r,
      slack: 3,
    }));
  const off = (ship: ShipAt, all: readonly Circle[]) =>
    Math.min(...all.map(({ x, z, r }) => offHull(ship, x, z) - r));
  return {
    at: () => ({ ...now, heading }),
    solids: () => circles(),
    step: (dt, ship) => {
      const [sx, , sz] = ship.at;
      const far = Math.hypot(sx - now.x, sz - now.z);
      const by = bay.angleOf(sx, sz);
      const near = far < MIND.near;
      const out = near && !ship.trip ? (bay.farOf(sx, sz) > bay.farOf(now.x, now.z) ? -1 : 1) : 0;
      const wish = FISHING.share + out * MIND.swing;
      const ahead = near && Math.sign(by - angle) === way && far < MIND.stop;
      // A ship on a trip planned its way around where the boat is.
      pace += ((ahead || ship.trip ? 0 : 1) - pace) * Math.min(1, dt * (ship.trip ? 6 : 1.5));
      const nextShare = ship.trip ? share : share + (wish - share) * Math.min(1, dt * 0.45);
      const nextAngle = angle + way * pace * PACE * dt;
      const next = place(nextAngle, nextShare);
      const turned = toward(heading, -nextAngle + (way < 0 ? Math.PI : 0), dt * 0.8);
      const left = off(ship, circles(next, turned));
      if (left < HULL.keep && left < off(ship, circles())) {
        // It would come closer than it may: it waits.
        pace = 0;
        return;
      }
      [angle, share, now, heading] = [nextAngle, nextShare, next, turned];
      if (angle > FISHING.to) way = -1;
      if (angle < FISHING.from) way = 1;
    },
  };
}
