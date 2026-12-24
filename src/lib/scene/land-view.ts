import type { Vec3 } from './layout';

/**
 * The camera behind the ship, near land (stage-8 #339): it comes closer when a hill or a rock would be between it and
 * the ship, and goes over what it can't get in front of. Pure, and in the steering's own chunk.
 */

/** How high over the water the camera at the helm looks: the ship's bridge. */
export const HELM_EYE = 4.5;
/** It never comes closer than this share, and it looks this far ahead of what's in its way. */
const CLOSER = { least: 0.42, spare: 0.08 };
/**
 * It looks this far to both sides too (radians), so it has moved before the ship's turn takes it into something. The
 * steps are narrower than the lighthouse looks from the furthest it can be.
 */
const ASIDE = [0, 0.16, -0.16, 0.32, -0.32, 0.48, -0.48, 0.64, -0.64, 0.8, -0.8];
const NO_MATTER = 1;
/** Over the ground: what it wants, and what it always has. */
const OVER = { wish: 2, least: 0.5 };
/** Shares a second it comes closer, goes back out, and goes up and down; and the most units a second it goes up. */
const RATE = { closer: 9, back: 2, up: 9, down: 3, most: 130 };
/** As good as there. */
const NEAR = 0.004;
/** Less than this is only rounding, which would keep the page drawing for good. */
const ROUNDING = 1e-6;

/** `share` of its offset from the ship, and how far `up` from there; `moves` until both rest. */
interface LandView {
  step: (
    target: Vec3,
    offset: Vec3,
    ms: number,
    atOnce: boolean,
  ) => { share: number; up: number; moves: boolean };
}

/** From where it is, which is as far out as it goes unless it was left near land. */
export function createLandView(
  ground: (x: number, z: number) => number,
  from = { share: 1, up: 0 },
): LandView {
  let { share, up } = from;
  let started = false;
  return {
    step: ([x, y, z], [dx, dy, dz], ms, atOnce) => {
      const [shareWas, upWas] = [share, up];
      const ease = (rate: number) => (atOnce ? 1 : 1 - Math.exp((-rate * ms) / 1000));
      // The further aside something is, the less it matters yet.
      const ways = ASIDE.map((aside) => {
        const [cos, sin] = [Math.cos(aside), Math.sin(aside)];
        return { x: dx * cos - dz * sin, z: dz * cos + dx * sin, counts: 1 - Math.abs(aside) / NO_MATTER };
      });
      const ahead = { x: dx, z: dz };
      let wish = 1;
      for (const way of ways)
        for (let t = 0.3; t < 1 + CLOSER.spare + 0.04; t += 0.04)
          if (y + dy * t < ground(x + way.x * t, z + way.z * t) + OVER.wish - 0.4) {
            const front = Math.max(CLOSER.least, Math.min(1, t - CLOSER.spare));
            wish = Math.min(wish, 1 - (1 - front) * way.counts);
            break;
          }
      /** How far it would have to rise to be this much over the ground, that near to the ship and that way. */
      const rise = (way: { x: number; z: number }, t: number, over: number) =>
        ground(x + way.x * t, z + way.z * t) + over - (y + dy * t);
      let over = 0;
      for (const way of ways)
        for (let t = Math.min(wish, share); t < share + 0.04; t += 0.04)
          over = Math.max(over, rise(way, Math.min(t, share), OVER.wish) * way.counts);
      const most = atOnce || !started ? Infinity : up + (RATE.most * ms) / 1000;
      up = Math.min(most, up + (over - up) * ease(over > up ? RATE.up : RATE.down));
      if (Math.abs(over - up) < NEAR) up = over;
      // Never through something on its way closer: it waits until it's over that.
      const next =
        Math.abs(wish - share) < NEAR
          ? wish
          : share + (wish - share) * ease(wish < share ? RATE.closer : RATE.back);
      if (atOnce || rise(ahead, next, OVER.least) <= up) share = next;
      const least = rise(ahead, share, atOnce ? OVER.wish : OVER.least);
      // Nor in the ground. Only the lighthouse comes too fast for that, and `ground` leaves room around it.
      up = Math.max(atOnce ? 0 : up, Math.min(least, most));
      started = true;
      const moves = Math.max(Math.abs(share - shareWas), Math.abs(up - upWas)) > ROUNDING;
      return { share, up, moves };
    },
  };
}
