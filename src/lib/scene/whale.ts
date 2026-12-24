import { smoothstep } from './bay';

import type { Circle, ShipAt } from './hull';
import type { Room, Splashes } from './swimmers';

/**
 * The humpback in the bay (stage-8 #340): the water swells, it comes up, blows twice, and dives with its tail up. Its
 * body follows the way its head went, so it bends. All along its own line; lengths are its own, before `SIZE`.
 */

export const SIZE = 0.95;
/** From its snout to the end of its spine: the points the drawing bends along, and how far apart they are. */
export const SPINE = { nose: 8.2, points: 42, apart: 0.5 };
/** Where on its line the snout starts and ends, and how fast it swims. */
const LINE = { from: -9, to: 40, pace: 3.3 };
/** What of its line it's ever near the top on. */
const ALONG = { from: -9, to: 25 };
/** Half as wide as its flukes. */
const HALF = 4.6;
/** Seconds between two visits, before the first one, and after a try that found no room. */
const REST = { least: 16, more: 22, first: 6, again: 1 };
/**
 * The least there is between it and the ship when it comes up, or how many seconds a fast ship sails first: the water
 * has to swell before it stops the ship. And how fast the ship is by hand at most.
 */
const KEEP = { ship: 24, seconds: 1.5, hand: 45 };
/** Where it comes up beside a ship that sails: ahead of it, and to starboard. */
const AHEAD = [
  [44, 17],
  [44, -17],
  [56, 24],
  [56, -24],
  [34, 24],
  [34, -24],
  [70, 0],
  [24, 27],
  [24, -27],
] as const;
/** How often it looks for room in the view. */
const LOOKS = 24;
/** The ship counts as sailing this long after it moved. */
const SAILING = 8;
/** Its two breaths, and how long each takes. */
const BREATHS = { at: [2.2, 9.5], long: 2.6 };

/** Drops a second off its tail. */
const DRIPS = 300;

export interface SpinePoint {
  x: number;
  y: number;
  /** Which way the body goes there, up from its line. */
  a: number;
}
/** Its line on the water: where it starts, and which way it goes. */
interface Line {
  x: number;
  z: number;
  turn: number;
}

/** How high its back is, at each spot of its line. */
const wayAt = (snout: number, x: number) =>
  -8.5 +
  8.15 * smoothstep(-11, 1.5, x) +
  0.3 * Math.sin(x * 0.42) -
  16 * smoothstep(12, 34, x) +
  2.9 * smoothstep(13, 20, snout) * Math.exp(-(((x - 14.5) / 4.1) ** 2));

/** Bends `spine` to where its body is with the snout at `snout`, `time` seconds into its tail's beat. */
export function bend(spine: SpinePoint[], snout: number, time: number): void {
  let x = snout;
  spine.forEach((point, i) => {
    const back = i * SPINE.apart;
    const beat = 0.55 * (back / 17) ** 1.6;
    const swing = time * 2.1 - back * 0.33;
    const slope = Math.atan((wayAt(snout, x + 0.35) - wayAt(snout, x - 0.35)) / 0.7);
    point.x = x;
    point.y = wayAt(snout, x) + beat * Math.sin(swing);
    point.a = slope + 0.33 * beat * Math.cos(swing);
    x -= SPINE.apart * Math.cos(point.a);
  });
}

export interface Whale {
  /** Moves it on; true while it's up. */
  step: (dt: number, ship: ShipAt) => boolean;
  /** Its body now, from the snout back, and its line. */
  spine: readonly SpinePoint[];
  line: () => Line;
  up: () => boolean;
  /** How far the water swells over it before it comes up, and where. */
  swell: () => { x: number; z: number; high: number };
  /** What of its line it still has to swim. */
  solids: () => Circle[];
  /** Comes up now if it has room; says whether it does. */
  call: () => boolean;
  /** Gone at once. */
  rest: () => void;
}

interface WhaleDeps {
  room: Room;
  /** A spot on the water in the visitor's view, at random, if there is one. */
  inView: () => readonly [x: number, z: number] | undefined;
  /** Whether a spot is in that view, with no island before it. */
  sees: (x: number, z: number) => boolean;
  random: () => number;
  water: Splashes;
  /** Its breath for `dt` seconds, from its blowhole; `k` goes from 0 to 1. */
  blow: (x: number, y: number, z: number, turn: number, k: number, dt: number) => void;
}

export function createWhale({ room, inView, sees, random, water, blow }: WhaleDeps): Whale {
  const spine: SpinePoint[] = Array.from({ length: SPINE.points }, () => ({ x: 0, y: -9, a: 0 }));
  let line: Line = { x: 0, z: 0, turn: 0 };
  let last: ShipAt | undefined;
  let speed = 0;
  let sailed = Infinity;
  let time = 0;
  /** Seconds on its line; less than 0 until it comes. */
  let clock = -REST.first;
  let snout = LINE.from;
  let ripple = 0;
  let slapped = false;
  const up = () => clock >= 0;
  const spotOf = (along: number, aside = 0): [number, number] => [
    line.x + (Math.cos(line.turn) * along + Math.sin(line.turn) * aside) * SIZE,
    line.z + (Math.cos(line.turn) * aside - Math.sin(line.turn) * along) * SIZE,
  ];
  /** A line with this spot in its middle, if all of it has room. */
  const lineBy = (x: number, z: number, turn: number, ship: ShipAt): Line | undefined => {
    const from = ((ALONG.from + ALONG.to) / 2) * SIZE;
    const keep = Math.max(KEEP.ship, speed * KEEP.seconds) + HALF;
    const found = { x: x - Math.cos(turn) * from, z: z + Math.sin(turn) * from, turn };
    for (let along = ALONG.from; along <= ALONG.to; along += 2) {
      const [px, pz] = [found.x + Math.cos(turn) * along * SIZE, found.z - Math.sin(turn) * along * SIZE];
      if (Math.hypot(px - ship.at[0], pz - ship.at[2]) < keep) return undefined;
      if (room(px, pz) < HALF * SIZE || room(px, pz, true) < HALF * SIZE) return undefined;
    }
    return found;
  };
  const choose = (): Line | undefined => {
    if (!last) return undefined;
    const { at, heading } = last;
    if (sailed < SAILING) {
      const [bowX, bowZ] = [Math.cos(heading), -Math.sin(heading)];
      const first = Math.floor(random() * 2);
      for (let i = 0; i < AHEAD.length; i++) {
        // One side as often as the other.
        const [far, side] = AHEAD[i % 2 === 0 && i < 6 ? i + first : i < 6 ? i - first : i] ?? AHEAD[0];
        const [x, z] = [at[0] + bowX * far - bowZ * side, at[2] + bowZ * far + bowX * side];
        // Beside the ship is often out of the picture: it waits for a spot the visitor sees.
        if (!sees(x, z)) continue;
        const found = lineBy(x, z, heading + (side > 0 ? 1.35 : -1.35), last);
        if (found) return found;
      }
      return undefined;
    }
    for (let i = 0; i < LOOKS; i++) {
      const spot = inView();
      const turn = random() * 2 * Math.PI;
      if (!spot || !sees(...spot)) continue;
      const found = lineBy(...spot, turn, last);
      if (found) return found;
    }
    return undefined;
  };
  const start = (): boolean => {
    const found = last && !last.trip && speed < KEEP.hand ? choose() : undefined;
    if (!found) {
      clock = -REST.again;
      return false;
    }
    line = found;
    clock = ripple = 0;
    slapped = false;
    snout = LINE.from;
    bend(spine, snout, time);
    return true;
  };
  /** Rings where its body goes through the water, and foam along it. */
  const wash = (dt: number) => {
    const wet = spine.filter(({ y }, i) => i < 36 && y > -1.7);
    ripple -= dt;
    const [first, end] = [wet[0], wet.at(-1)];
    if (!first || !end || ripple > 0) return;
    ripple = 0.34;
    for (const { x } of [first, end]) water.ring(...spotOf(x), 1.4 * SIZE, 5.4 * SIZE, 2.3, 0.4);
    const { x } = wet[Math.floor(random() * wet.length)] ?? first;
    water.foam(...spotOf(x, random() < 0.5 ? 2.9 : -2.9), 0.5 * SIZE, 1.5 * SIZE, 1.8, 0.4);
  };
  const splashes = (before: number, dt: number) => {
    const passes = (at: number) => before < at && snout >= at;
    if (passes(-5)) {
      const spot = spotOf(-1);
      water.ring(...spot, 1, 8 * SIZE, 3, 0.35);
      water.foam(...spot, 2 * SIZE, 5 * SIZE, 3, 0.4);
    }
    if (passes(0.5)) water.splash(...spotOf(snout), 1.1 * SIZE);
    const hole = spine[7];
    for (const at of BREATHS.at)
      if (hole && snout > at && snout < at + BREATHS.long) {
        const [x, z] = spotOf(hole.x);
        blow(x, (hole.y + 2.1) * SIZE, z, line.turn, (snout - at) / BREATHS.long, dt);
      }
    const tail = spine[35];
    if (!tail) return;
    // Water runs off the tail, and where it goes under it leaves a ring and a smooth patch.
    if (snout > 18 && tail.y > 0.2)
      for (let left = DRIPS * dt; left > random(); left--) {
        const [x, z] = spotOf(tail.x - 1.6 * Math.cos(tail.a), (random() - 0.5) * 8);
        water.drop(x, (tail.y - 1.6 * Math.sin(tail.a)) * SIZE, z, 0, -0.5, 0, 0.05 + 0.08 * random());
      }
    if (slapped || snout < 20 || tail.x < 14 || tail.y > -0.6) return;
    slapped = true;
    const spot = spotOf(tail.x);
    water.splash(...spot, 1.5 * SIZE);
    water.ring(...spot, 2, 12 * SIZE, 4, 0.5, 0.2);
    water.ring(...spot, 2, 9 * SIZE, 4, 0.4, 0.7);
    water.foam(...spot, 2.5 * SIZE, 5 * SIZE, 5, 0.6);
  };
  return {
    spine,
    line: () => line,
    up,
    call: start,
    rest: () => {
      clock = -REST.first;
    },
    swell: () => {
      const [x, z] = spotOf(-1);
      const high = smoothstep(-9, -3, snout) * (1 - smoothstep(-1.5, 3, snout));
      return { x, z, high: up() ? 1.5 * SIZE * high : 0 };
    },
    solids: () => {
      if (!up()) return [];
      // All it still has to swim: a ship that stops there would have it come up underneath.
      const tail = (spine.findLast(({ y }) => y > -1.7) ?? spine[0])?.x ?? snout;
      const circles: Circle[] = [];
      for (let along = Math.min(tail, ALONG.to); along <= ALONG.to; along += 3) {
        const [x, z] = spotOf(along);
        circles.push({ x, z, r: HALF * SIZE });
      }
      return snout > ALONG.to && spine.every(({ y }) => y < -1.7) ? [] : circles;
    },
    step: (dt, ship) => {
      time += dt;
      if (last) {
        const moved = Math.hypot(ship.at[0] - last.at[0], ship.at[2] - last.at[2]) / dt;
        speed += (moved - speed) * Math.min(1, dt * 3);
        sailed = moved > 1 && !ship.trip ? 0 : ship.trip ? Infinity : sailed + dt;
      }
      last = ship;
      if (!up()) {
        clock += dt;
        if (clock < 0) return false;
        return start();
      }
      clock += dt;
      const before = snout;
      snout = LINE.from + clock * LINE.pace;
      if (snout > LINE.to) {
        clock = -(REST.least + random() * REST.more);
        return false;
      }
      bend(spine, snout, time);
      wash(dt);
      splashes(before, dt);
      return true;
    },
  };
}
