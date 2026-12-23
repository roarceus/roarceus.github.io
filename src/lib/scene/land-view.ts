import type { Vec3 } from './layout';

/**
 * The camera behind the ship, near land (stage-8 #339): it comes closer when a hill or a rock would be between it and
 * the ship, and goes over what it can't get in front of. Pure, and in the steering's own chunk.
 */

/** How high over the water the camera at the helm looks: the ship's bridge. */
export const HELM_EYE = 4.5;
/** It never comes closer than this share, and it looks this far ahead of what's in its way. */
const CLOSER = { least: 0.42, spare: 0.08 };
/** Over the ground: what it wants, and what it always has. */
const OVER = { wish: 2, least: 0.5 };
/** Shares a second it comes closer, goes back out, and goes up and down. */
const RATE = { closer: 9, back: 2, up: 9, down: 3 };
/** As good as there. */
const NEAR = 0.004;

/** `share` of its offset from the ship, and how far `up` from there; `moves` until both rest. */
interface LandView {
  step: (
    target: Vec3,
    offset: Vec3,
    ms: number,
    atOnce: boolean,
  ) => { share: number; up: number; moves: boolean };
}

export function createLandView(ground: (x: number, z: number) => number): LandView {
  let share = 1;
  let up = 0;
  return {
    step: ([x, y, z], [dx, dy, dz], ms, atOnce) => {
      const before = [share, up];
      const ease = (rate: number) => (atOnce ? 1 : 1 - Math.exp((-rate * ms) / 1000));
      let wish = 1;
      for (let t = 0.3; t <= 1.02; t += 0.04)
        if (y + dy * t < ground(x + dx * t, z + dz * t) + OVER.wish - 0.4) {
          wish = Math.max(CLOSER.least, t - CLOSER.spare);
          break;
        }
      share += (wish - share) * ease(wish < share ? RATE.closer : RATE.back);
      if (Math.abs(wish - share) < NEAR) share = wish;
      const under = ground(x + dx * share, z + dz * share) - (y + dy * share);
      const over = Math.max(0, under + OVER.wish);
      up += (over - up) * ease(over > up ? RATE.up : RATE.down);
      if (Math.abs(over - up) < NEAR) up = over;
      // Never in the ground, however fast that comes.
      up = Math.max(up, under + OVER.least);
      return { share, up, moves: share !== before[0] || up !== before[1] };
    },
  };
}
