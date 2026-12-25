import { boothPlace } from './booth-place';
import { offHull, type Circle } from './hull';
import { type SceneLayout, type Vec3 } from './layout';
import { easeInOutCubic } from './motion';
import { BARGE, HULL, REACH } from './places';
import { sailMs, type Pilot, type Pose } from './sail';

import type { Bay as Closed } from './bay';
import type { OpenBay } from './opening';

/**
 * Steering the visitor's ship by hand (stage-8 #329). `sail.ts` keeps where the ship is; this says where it goes next.
 * It checks the ship's own outline against what's in the harbor, not rounds it stays out of: by hand it may come as
 * close to a shore as it likes, whichever way it lies. Pure, and in the steering's own chunk.
 */

/** Where to on the water, up to 1 long: how much of the top speed. */
export interface Course {
  x: number;
  z: number;
  /** Backing up: the bow points the other way. */
  astern?: boolean;
}

/**
 * Units a second, how many times that with a boost, how fast it gets there and slows down (a share a second), and the
 * bow's radians a second, as fast as the view behind it can turn along without making anyone dizzy.
 */
const SPEED = { top: 22, boost: 1.7, gain: 2.2, turn: 1.2 };
/**
 * How far off the bow a key or a held pointer steers, which is how sharp the ship turns: the camera turns with it. And
 * the share of the top speed for turning alone and for backing up.
 */
const RUDDER = { key: 0.4, pointer: 0.5, slow: 0.5 };
/** A spot further around than this is behind the ship, which then backs up. */
const BEHIND = 2.1;
/** Slower than this it lies still. */
const STILL = 0.15;
/** The ship slows down this far from the pointer, and stops this far from it. */
const NEAR = { slow: 9, stop: 1.5 };
/** Drawn from the middle: an island's sand (a share of its radius), and the lighthouse's rock. */
const LAND = { island: 1.42, lighthouse: 12.9 };
/** How wide a pier is. */
const PIER = 2.1;
/** The water kept between the hull and anything else: a docked ship is 0.38 from its pier. */
const GAP = 0.15;
/** How far past the outermost shores and docks the harbor goes. */
const EDGE = 20;
/** A dock this near can be sailed to. */
const IN_REACH = 14;
/** No point of the hull moves further than this between two checks. */
const STEP = 0.6;
/** Planning a trip looks this often, or a pier's corner could slip in between. */
const LOOK = 0.3;
/** How often a pose is pushed out of what it touches. */
const PUSHES = 10;
/** After a longer frame the ship moves on by only this many ms. */
const LONGEST = 400;

const flat = (x: number, z: number): Vec3 => [x, 0, z];
const shortWay = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** The harbor's edge: a box around everything in it. Without the bay (#339) the ship stays in it. */
export function edgeOf({ nodes, docks, ship }: SceneLayout) {
  const spots = [
    ship,
    ...Object.values(docks),
    ...nodes.flatMap(({ position: [x, , z], radius }) => [
      flat(x - radius, z - radius),
      flat(x + radius, z + radius),
    ]),
  ];
  const [xs, zs] = [spots.map(([x]) => x), spots.map(([, , z]) => z)];
  return {
    left: Math.min(...xs) - EDGE,
    right: Math.max(...xs) + EDGE,
    top: Math.min(...zs) - EDGE,
    bottom: Math.max(...zs) + EDGE,
  };
}

type Spot = readonly [x: number, z: number];
/** The hull seen from above, a little wider than its curved bow. */
const { bow, stern, beam } = HULL;
const OUTLINE: readonly Spot[] = [
  [bow, 0],
  [bow / 2 + 0.6, beam / 2],
  [-stern, beam / 2],
  [-stern, -beam / 2],
  [bow / 2 + 0.6, -beam / 2],
];
/** Straight out from each of its sides, and how far the hull goes that way: the least and the most. */
const SIDES = OUTLINE.map(([ax, az], i) => {
  const [bx, bz] = OUTLINE[(i + 1) % OUTLINE.length] ?? [ax, az];
  const long = Math.hypot(bx - ax, bz - az);
  const [x, z] = [(bz - az) / long, (ax - bx) / long];
  const all = OUTLINE.map(([px, pz]) => px * x + pz * z);
  return { x, z, low: Math.min(...all), high: Math.max(...all) };
});

/** Something in the water: its corners and how far out from them it goes, across its sides, and how big it is. */
interface Shape {
  at: Spot;
  corners: readonly Spot[];
  round: number;
  sides: readonly Spot[];
  reach: number;
  /** Half its width and length. */
  half: Spot;
}
const round = ([x, , z]: Vec3, radius: number): Shape => ({
  at: [x, z],
  corners: [[x, z]],
  round: radius,
  sides: [],
  reach: radius,
  half: [0, 0],
});
/** `angle` is where it points, as a pier or a barge has it. */
const box = ([x, , z]: Vec3, angle: number, width: number, length: number): Shape => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return {
    at: [x, z],
    corners: [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ].map(([a = 0, b = 0]) => {
      const [across, along] = [(a * width) / 2, (b * length) / 2];
      return [x + across * cos + along * sin, z - across * sin + along * cos];
    }),
    round: 0,
    sides: [
      [cos, -sin],
      [sin, cos],
    ],
    reach: Math.hypot(width, length) / 2,
    half: [width / 2, length / 2],
  };
};

/** How deep the hull is in something, and the way out; a negative depth is how far off it is, or less. */
interface Depth {
  deep: number;
  x: number;
  z: number;
}

/**
 * Two shapes with no hollows are apart when some line fits between them, and one along a side always will. Planning a
 * trip asks this some 30,000 times, so it works in plain numbers, from the ship's point of view (`x`, `z`, turned), and
 * stops at the first line with `GAP` to spare.
 */
function depthIn(shape: Shape, x: number, z: number, cos: number, sin: number): Depth {
  const { corners, round: radius } = shape;
  let deep = Infinity;
  let [outX, outZ] = [0, 0];
  /** Along the line `ax`, `az`, on which the hull goes from `low` to `high`; true if it fits between them. */
  const across = (ax: number, az: number, low: number, high: number) => {
    let from = Infinity;
    let to = -Infinity;
    for (const [px, pz] of corners) {
      const [dx, dz] = [px - x, pz - z];
      const at = (dx * cos - dz * sin) * ax + (dx * sin + dz * cos) * az;
      if (at < from) from = at;
      if (at > to) to = at;
    }
    from -= radius;
    to += radius;
    if (to - low < deep) [deep, outX, outZ] = [to - low, ax, az];
    if (high - from < deep) [deep, outX, outZ] = [high - from, -ax, -az];
    return deep < -GAP;
  };
  const acrossHull = (ax: number, az: number) => {
    let low = Infinity;
    let high = -Infinity;
    for (const [px, pz] of OUTLINE) {
      const at = px * ax + pz * az;
      if (at < low) low = at;
      if (at > high) high = at;
    }
    return across(ax, az, low, high);
  };
  const search = () => {
    for (const side of SIDES) if (across(side.x, side.z, side.low, side.high)) return;
    for (const [sx, sz] of shape.sides) if (acrossHull(sx * cos - sz * sin, sx * sin + sz * cos)) return;
    if (!radius) return;
    // A round thing has a side toward each of the hull's corners.
    const [dx, dz] = [shape.at[0] - x, shape.at[1] - z];
    const [ax, az] = [dx * cos - dz * sin, dx * sin + dz * cos];
    for (const [px, pz] of OUTLINE) {
      const far = Math.sqrt((px - ax) ** 2 + (pz - az) ** 2) || 0.01;
      if (acrossHull((px - ax) / far, (pz - az) / far)) return;
    }
  };
  search();
  return { deep, x: outX * cos + outZ * sin, z: outZ * cos - outX * sin };
}

/** How far a spot is from something; 0 or less in it. */
function offFrom({ at, round: radius, sides, half }: Shape, x: number, z: number): number {
  const [dx, dz] = [x - at[0], z - at[1]];
  if (radius) return Math.sqrt(dx * dx + dz * dz) - radius;
  let sum = 0;
  sides.forEach(([sx, sz], i) => {
    sum += Math.max(0, Math.abs(dx * sx + dz * sz) - (half[i] ?? 0)) ** 2;
  });
  return Math.sqrt(sum);
}

/**
 * Routes run over a grid of places, this many units apart, and of ways to lie. The columns meet at x = 0, the middle of
 * the narrow water between a phone's back islands.
 */
const GRID = 2;
const WAYS = 16;
const WAY = (2 * Math.PI) / WAYS;
/** The least water the ship's middle needs, how much it likes, and how much longer the closest water counts. */
const WATER = { least: HULL.beam / 2 + GAP, best: 7, close: 3 };
/** What astern, sideways, and a turn by one way cost, in units ahead. */
const COST = { astern: 0.8, sideways: 2, turn: 1.2 };
/** Sailing by itself the hull may come this much closer than `GAP`: by hand it can end up with no room at all. */
const SLACK = 0.05;
/** How many poses the ship remembers on its way into a tight spot. */
const REMEMBERED = 5000;
/** How often a route is smoothed. */
const SMOOTH = 40;
/** A radian's turn takes as long as this many units: at a trip's fastest the ship still turns, not spins. */
const TURN = 13;

/** The least comes out first. */
function createQueue() {
  const heap: [cost: number, item: number][] = [];
  return {
    push: (cost: number, item: number) => {
      let i = heap.push([cost, item]) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        const parent = heap[up];
        if (!parent || parent[0] <= cost) break;
        heap[i] = parent;
        i = up;
      }
      heap[i] = [cost, item];
    },
    pop: (): number | undefined => {
      const first = heap[0];
      const last = heap.pop();
      if (!first || !last || !heap.length) return first?.[1];
      let i = 0;
      for (;;) {
        let next = 2 * i + 1;
        if ((heap[next + 1]?.[0] ?? Infinity) < (heap[next]?.[0] ?? Infinity)) next++;
        const child = heap[next];
        if (!child || child[0] >= last[0]) break;
        heap[i] = child;
        i = next;
      }
      heap[i] = last;
      return first[1];
    },
  };
}
const AROUND = [-1, 0, 1]
  .flatMap((dz) => [-1, 0, 1].map((dx) => [dx, dz] as const))
  .filter(([x, z]) => x || z);

export interface Waters {
  /** Moves the ship from one pose toward another, along what's in its way. It never touches anything. */
  slide: (from: Pose, to: Pose) => Pose;
  /** Says where the ship was steered, so that it can sail back out of a tight spot. */
  passed: (pose: Pose) => void;
  /** Sails from any spot it was steered to, a tight one too, where `sailPath` can't always get away. */
  pilot: Pilot;
}

/** Sailing in from the bay: how far apart the places on its map are, and how far inside the harbor's edge it goes. */
const BAY = { grid: 6, inside: 10 };
/** A circle the whole hull turns in. */
const CIRCLE = bow + GAP;
/** The shore wanders: this share of the water straight outward is open on every side. */
const SLANT = 0.7;
/** Getting clear of a shore or a rock: how sharp the ship may turn (radians a unit), and how far it goes at most. */
const LOOSE = { turns: [0, 0.05, -0.05, 0.1, -0.1, 0.16, -0.16], far: 60, step: 1 };
/** Where one bow won't do: its steps, how alike two places are, after how many it gives up, and how many a frame. */
const WORK = { step: 1.5, grid: 1, turn: 0.2, most: 4000, part: 80 };
/** A search hands back after this many poses, a few ms, and goes on in the next frame. */
const PART = 1000;
/** A frame as long as several of these, in ms, has time for as many parts of a plan, up to `most`. */
const PARTS = { each: 50, most: 10 };
/** The same for a look at how much water there is, which is quicker. */
const LOOKS = 3000;
type Search<T> = Generator<undefined, T>;
/** The bay, maybe with its way out open (`opening.ts`, #341). */
type Bay = Closed & Partial<Pick<OpenBay, 'inward' | 'way'>>;

/** The harbor with only these shapes in it. `trail` is the way into the tight spot the ship is in, oldest first. */
function chart(
  edge: ReturnType<typeof edgeOf>,
  shapes: readonly Shape[],
  trail: readonly Pose[],
  bay: Bay | undefined,
  moving: () => readonly Shape[],
) {
  /** How far a spot is from where the water ends, or a bit less. */
  const room = (x: number, z: number) =>
    bay ? bay.room(x, z) * SLANT : Math.min(x - edge.left, edge.right - x, z - edge.top, edge.bottom - z);
  /** The deepest the hull is in anything, or nearer to it than `GAP`, and the way out. */
  const deepest = ({ at: [x, , z], heading }: Pose): Depth => {
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
    let worst: Depth = { deep: -Infinity, x: 0, z: 0 };
    const take = (depth: Depth) => {
      if (depth.deep > worst.deep) worst = depth;
    };
    const look = (shape: Shape) => {
      const [dx, dz] = [x - shape.at[0], z - shape.at[1]];
      if (dx * dx + dz * dz < (shape.reach + bow + GAP) ** 2) take(depthIn(shape, x, z, cos, sin));
    };
    shapes.forEach(look);
    moving().forEach(look);
    if (room(x, z) < CIRCLE)
      for (const [a, b] of OUTLINE) {
        const [px, pz] = [x + a * cos + b * sin, z + b * cos - a * sin];
        if (bay) {
          const far = bay.farOf(px, pz) || 1;
          const [inX, inZ] = bay.inward?.(px, pz) ?? [(bay.middle[0] - px) / far, (bay.middle[1] - pz) / far];
          take({ deep: -bay.room(px, pz), x: inX, z: inZ });
          continue;
        }
        take({ deep: edge.left - px, x: 1, z: 0 });
        take({ deep: px - edge.right, x: -1, z: 0 });
        take({ deep: edge.top - pz, x: 0, z: 1 });
        take({ deep: pz - edge.bottom, x: 0, z: -1 });
      }
    return { ...worst, deep: worst.deep + GAP };
  };
  /** The nearest pose with this heading that touches nothing, if a few pushes find one. */
  const free = ({ at, heading }: Pose): Pose | undefined => {
    let [x, , z] = at;
    for (let i = 0; i < PUSHES; i++) {
      const out = deepest({ at: flat(x, z), heading });
      if (out.deep <= 0) return { at: flat(x, z), heading };
      const push = out.deep + 0.01;
      [x, z] = [x + out.x * push, z + out.z * push];
    }
    return undefined;
  };
  const near = (a: Pose, b: Pose) => Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) < STEP * 3;
  /** How far a spot is from the nearest thing. */
  const open = (x: number, z: number) => {
    let least = room(x, z);
    for (const shape of shapes) least = Math.min(least, offFrom(shape, x, z));
    return least;
  };
  const slide = (from: Pose, to: Pose): Pose => {
    const long = Math.hypot(to.at[0] - from.at[0], to.at[2] - from.at[2]);
    const turn = Math.abs(shortWay(to.heading - from.heading));
    const steps = Math.max(1, Math.ceil((long + turn * bow) / STEP));
    let pose = from;
    for (let left = steps; left > 0; left--) {
      // A share of what's left, so what a push took off is made up for once there's room.
      const at = flat(
        pose.at[0] + (to.at[0] - pose.at[0]) / left,
        pose.at[2] + (to.at[2] - pose.at[2]) / left,
      );
      const heading = pose.heading + shortWay(to.heading - pose.heading) / left;
      const before = pose;
      // Turned and moved, or only moved where there's no room to turn, or only turned.
      for (const next of [
        { at, heading },
        { at, heading: pose.heading },
        { at: pose.at, heading },
      ]) {
        const found = free(next);
        if (!found || !near(found, before)) continue;
        pose = found;
        break;
      }
    }
    return pose;
  };
  const [left, top] = [Math.floor(edge.left / GRID), Math.floor(edge.top / GRID)];
  const wide = Math.ceil(edge.right / GRID) - left + 1;
  const deep = Math.ceil(edge.bottom / GRID) - top + 1;
  const spotOf = (cell: number) =>
    flat(((cell % wide) + left) * GRID, (Math.floor(cell / wide) + top) * GRID);
  const beside = (cell: number, dx: number, dz: number) => {
    const [x, z] = [(cell % wide) + dx, Math.floor(cell / wide) + dz];
    return x < 0 || z < 0 || x >= wide || z >= deep ? undefined : z * wide + x;
  };
  /** The cells around a spot, itself included. */
  const cellsBy = ([x, , z]: Vec3) => {
    const cell = (Math.round(z / GRID) - top) * wide + Math.round(x / GRID) - left;
    return [cell, ...AROUND.flatMap(([dx, dz]) => beside(cell, dx, dz) ?? [])];
  };
  /** How much water is around the middle of each cell, worked out for the first trip. */
  let water: Float32Array | undefined;
  const sound = function* (): Search<void> {
    if (water) return;
    const found = new Float32Array(wide * deep);
    for (let cell = 0; cell < found.length; cell++) {
      if (cell % LOOKS === LOOKS - 1) yield;
      const [x, , z] = spotOf(cell);
      found[cell] = open(x, z);
    }
    water = found;
  };
  const waterAt = (cell: number) => water?.[cell] ?? 0;
  /** How much longer a step to this cell counts, for being close to something. */
  const close = (cell: number) => 1 + WATER.close * Math.max(0, 1 - waterAt(cell) / WATER.best);
  const poseOf = (state: number): Pose => ({
    at: spotOf(Math.floor(state / WAYS)),
    heading: (state % WAYS) * WAY,
  });
  /** Whether the ship can go straight from one pose to the other. */
  const goes = (from: Pose, to: Pose, clear = open(from.at[0], from.at[2])): boolean => {
    const turn = shortWay(to.heading - from.heading);
    const [dx, dz] = [to.at[0] - from.at[0], to.at[2] - from.at[2]];
    const long = Math.sqrt(dx * dx + dz * dz);
    // So much open water that any way of lying is fine, which is most of the harbor.
    if (clear - long > CIRCLE) return true;
    const steps = Math.ceil((long + Math.abs(turn) * bow) / LOOK);
    for (let i = steps; i > 0; i--) {
      const t = i / steps;
      const pose = { at: flat(from.at[0] + dx * t, from.at[2] + dz * t), heading: from.heading + turn * t };
      if (deepest(pose).deep > SLACK) return false;
    }
    return true;
  };
  /**
   * How far each cell is from a spot over open water, whichever way the ship lies: where to look first. It ends a bit
   * past `from`; what's further stays infinite.
   */
  const farFrom = (to: Vec3, from: Vec3): Float32Array => {
    const far = new Float32Array(wide * deep).fill(Infinity);
    const starts = cellsBy(from);
    let most = Infinity;
    const queue = createQueue();
    for (const cell of cellsBy(to)) {
      const [x, , z] = spotOf(cell);
      far[cell] = Math.hypot(x - to[0], z - to[2]);
      queue.push(far[cell], cell);
    }
    const done = new Uint8Array(far.length);
    for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
      const so = far[cell] ?? 0;
      if (so > most) break;
      if (done[cell]) continue;
      done[cell] = 1;
      if (most === Infinity && starts.includes(cell)) most = so * 1.2 + 25;
      for (const [dx, dz] of AROUND) {
        const next = beside(cell, dx, dz);
        if (next === undefined || waterAt(next) < WATER.least) continue;
        const total = so + Math.hypot(dx, dz) * GRID * close(next);
        if (total >= (far[next] ?? 0)) continue;
        far[next] = total;
        queue.push(total, next);
      }
    }
    return far;
  };
  /** The poses to go through, each straight to the next. */
  const route = function* (from: Pose, goals: readonly Pose[]): Search<Pose[] | undefined> {
    const [goal] = goals;
    if (!goal) return undefined;
    const direct = goals.find(
      (to) => Math.hypot(to.at[0] - from.at[0], to.at[2] - from.at[2]) < GRID && goes(from, to),
    );
    if (direct) return [from, direct];
    yield* sound();
    yield;
    const far = farFrom(goal.at, from.at);
    yield;
    const cost = new Float32Array(far.length * WAYS).fill(Infinity);
    /** The state before each, or -1. */
    const before = new Int32Array(cost.length).fill(-1);
    const queue = createQueue();
    const reach = (state: number, total: number, by = -1) => {
      const left = far[Math.floor(state / WAYS)] ?? Infinity;
      if (left === Infinity || total >= (cost[state] ?? 0)) return;
      cost[state] = total;
      before[state] = by;
      queue.push(total + left, state);
    };
    const statesBy = (at: Vec3) =>
      cellsBy(at).flatMap((cell) => Array.from({ length: WAYS }, (_, way) => cell * WAYS + way));
    const statesFrom = (pose: Pose) =>
      statesBy(pose.at).filter(
        (state) =>
          far[Math.floor(state / WAYS)] !== Infinity &&
          Math.abs(shortWay(poseOf(state).heading - pose.heading)) < WAY &&
          goes(pose, poseOf(state)),
      );
    /** Out of a tight spot the ship first backs out the way it came, as far as it takes. */
    const start = [from];
    /** Where in `start` each state it can go on from is reached. */
    const starts = new Map<number, number>();
    const attach = (): boolean => {
      for (;;) {
        const states = statesFrom(start.at(-1) ?? from).filter((state) => !starts.has(state));
        for (const state of states) {
          starts.set(state, start.length);
          reach(state, 0);
        }
        const back = trail[trail.length - start.length];
        if (back) start.push(back);
        if (states.length) return true;
        if (!back) return false;
      }
    };
    attach();
    const ends = new Map<number, Pose>();
    for (const state of statesBy(goal.at)) {
      const pose = poseOf(state);
      const end = goals.find((to) => Math.abs(shortWay(pose.heading - to.heading)) < WAY && goes(pose, to));
      if (end) ends.set(state, end);
    }
    const done = new Uint8Array(cost.length);
    let looked = 0;
    for (let state = queue.pop(); state !== undefined || attach(); state = queue.pop()) {
      if (++looked % PART === 0) yield;
      if (state === undefined) continue;
      if (done[state]) continue;
      done[state] = 1;
      const end = ends.get(state);
      if (end) {
        const poses = [end];
        let first = state;
        for (let at = state; at >= 0; at = before[at] ?? -1) {
          poses.unshift(poseOf(at));
          first = at;
        }
        return [...start.slice(0, starts.get(first)), ...poses];
      }
      const pose = poseOf(state);
      const so = cost[state] ?? 0;
      const [cell, way] = [Math.floor(state / WAYS), state % WAYS];
      const attempt = (next: number, total: number) => {
        if (
          total < (cost[next] ?? 0) &&
          !done[next] &&
          far[Math.floor(next / WAYS)] !== Infinity &&
          goes(pose, poseOf(next), waterAt(cell))
        )
          reach(next, total, state);
      };
      for (const by of [1, WAYS - 1]) attempt(cell * WAYS + ((way + by) % WAYS), so + COST.turn);
      for (const [dx, dz] of AROUND) {
        const next = beside(cell, dx, dz);
        if (next === undefined || waterAt(next) < WATER.least) continue;
        const long = Math.hypot(dx, dz);
        const ahead = (dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading)) / long;
        const extra = COST.sideways * (1 - Math.abs(ahead)) + (ahead < -0.1 ? COST.astern : 0);
        attempt(next * WAYS + way, so + long * GRID * (close(next) + extra));
      }
    }
    return undefined;
  };
  const smooth = function* (route: readonly Pose[]): Search<Pose[]> {
    const poses = [...route];
    for (let pass = 0; pass < SMOOTH; pass++) {
      if (pass % 4 === 3) yield;
      for (let i = 1; i < poses.length - 1; i++) {
        const [a, pose, b] = [poses[i - 1], poses[i], poses[i + 1]];
        if (!a || !pose || !b) continue;
        const middle = (n: 0 | 2) => (a.at[n] + 2 * pose.at[n] + b.at[n]) / 4;
        const next = {
          at: flat(middle(0), middle(2)),
          heading:
            pose.heading + (shortWay(a.heading - pose.heading) + shortWay(b.heading - pose.heading)) / 4,
        };
        if (goes(a, next) && goes(next, b)) poses[i] = next;
      }
    }
    return poses;
  };
  /** In the harbor's own water, where every pier and barge is, and the exact search can go. */
  const inHarbor = ([x, , z]: Vec3, by = 0) =>
    x > edge.left + by && x < edge.right - by && z > edge.top + by && z < edge.bottom - by;
  /** Whether the ship can go straight there however it lies. */
  const isClear = ([ax, , az]: Vec3, [bx, , bz]: Vec3): boolean => {
    const long = Math.hypot(bx - ax, bz - az);
    for (let at = 0; ;) {
      const t = long ? Math.min(1, at / long) : 1;
      const left = open(ax + (bx - ax) * t, az + (bz - az) * t) - CIRCLE;
      if (left < 0) return false;
      if (t === 1) return true;
      at += Math.max(left, 0.2);
    }
  };
  /** Ahead or astern, straight or in a bow, until there's water all around: the shortest way out of a tight spot. */
  const getClear = (from: Pose): Pose[] | undefined => {
    if (open(from.at[0], from.at[2]) > CIRCLE) return [from];
    let tries = [1, -1].flatMap((way) => LOOSE.turns.map((bend) => ({ way, bend, poses: [from] })));
    for (let far = 0; far < LOOSE.far && tries.length; far += LOOSE.step) {
      const left: typeof tries = [];
      for (const { way, bend, poses } of tries) {
        const last = poses.at(-1) ?? from;
        const { heading } = last;
        const next = {
          at: flat(
            last.at[0] + Math.cos(heading) * way * LOOSE.step,
            last.at[2] - Math.sin(heading) * way * LOOSE.step,
          ),
          heading: heading + bend * LOOSE.step,
        };
        if (!goes(last, next)) continue;
        poses.push(next);
        if (open(next.at[0], next.at[2]) > CIRCLE) return poses;
        left.push({ way, bend, poses });
      }
      tries = left;
    }
    return undefined;
  };
  /** Back the way it came in, which began in open water. */
  const goBack = (from: Pose): Pose[] | undefined => {
    const back = [from];
    for (let i = trail.length - 1; i >= 0; i--) {
      const pose = trail[i] ?? from;
      back.push(pose);
      if (open(pose.at[0], pose.at[2]) > CIRCLE) return back;
    }
    return undefined;
  };
  /** As `getClear`, with as many moves as it takes, ahead, astern, and to either side, the fewest first. */
  const workClear = function* (from: Pose): Search<Pose[] | undefined> {
    const keyOf = ({ at: [x, , z], heading }: Pose) =>
      [x / WORK.grid, z / WORK.grid, shortWay(heading) / WORK.turn].map(Math.round).join();
    const seen = new Set([keyOf(from)]);
    const queue: { pose: Pose; before: number }[] = [{ pose: from, before: -1 }];
    for (let i = 0; i < queue.length && i < WORK.most; i++) {
      if (i % WORK.part === WORK.part - 1) yield;
      const { pose } = queue[i] ?? { pose: from };
      if (open(pose.at[0], pose.at[2]) > CIRCLE) {
        const poses: Pose[] = [];
        for (let at = i; at >= 0; at = queue[at]?.before ?? -1) poses.unshift(queue[at]?.pose ?? from);
        return poses;
      }
      for (const side of [0, Math.PI, Math.PI / 2, -Math.PI / 2])
        for (const bend of [0, WORK.turn, -WORK.turn]) {
          const way = pose.heading + side;
          const next = {
            at: flat(pose.at[0] + Math.cos(way) * WORK.step, pose.at[2] - Math.sin(way) * WORK.step),
            heading: pose.heading + bend,
          };
          const key = keyOf(next);
          if (seen.has(key) || !goes(pose, next)) continue;
          seen.add(key);
          queue.push({ pose: next, before: i });
        }
    }
    return undefined;
  };
  /**
   * The bay as a coarse map, made for the first trip from out there: from each open place, the next one on the shortest
   * way into the harbor. Places are far enough from everything that the ship can lie any way in them.
   */
  let map:
    | { near: (at: Vec3) => number[]; next: Int32Array; far: Float32Array; at: (cell: number) => Vec3 }
    | undefined;
  const mapBay = function* ({ middle, radius }: Bay): Search<NonNullable<typeof map>> {
    const size = 2 * Math.ceil((radius * 1.6) / BAY.grid) + 1;
    const corner = (n: 0 | 1) => middle[n] - ((size - 1) / 2) * BAY.grid;
    const at = (cell: number) =>
      flat(corner(0) + (cell % size) * BAY.grid, corner(1) + Math.floor(cell / size) * BAY.grid);
    const far = new Float32Array(size * size).fill(Infinity);
    const next = new Int32Array(far.length).fill(-1);
    const free = new Uint8Array(far.length);
    for (let cell = 0; cell < free.length; cell++) {
      if (cell % LOOKS === LOOKS - 1) yield;
      const [x, , z] = at(cell);
      free[cell] = Number(open(x, z) > CIRCLE + BAY.grid / Math.SQRT2);
    }
    yield;
    const queue = createQueue();
    free.forEach((is, cell) => {
      if (!is || !inHarbor(at(cell), BAY.inside)) return;
      far[cell] = 0;
      queue.push(0, cell);
    });
    for (let cell = queue.pop(); cell !== undefined; cell = queue.pop())
      for (const [dx, dz] of AROUND) {
        const other = cell + dz * size + dx;
        const total = (far[cell] ?? 0) + Math.hypot(dx, dz) * BAY.grid;
        if (!free[other] || total >= (far[other] ?? 0)) continue;
        far[other] = total;
        next[other] = cell;
        queue.push(total, other);
      }
    /** The places around a spot, the best first. */
    const near = (from: Vec3) => {
      const [x, z] = [(from[0] - corner(0)) / BAY.grid, (from[2] - corner(1)) / BAY.grid].map(Math.round);
      const cells: [number, number][] = [];
      for (let dz = -5; dz <= 5; dz++)
        for (let dx = -5; dx <= 5; dx++) {
          const cell = ((z ?? 0) + dz) * size + (x ?? 0) + dx;
          const total = (far[cell] ?? Infinity) + Math.hypot(dx, dz) * BAY.grid;
          if (total < Infinity) cells.push([total, cell]);
        }
      return cells.sort(([a], [b]) => a - b).map(([, cell]) => cell);
    };
    return { near, next, far, at };
  };
  /** From out in the bay to just inside the harbor, along the shortest open way. */
  const comeIn = function* (from: Pose, bay: Bay): Search<Pose[] | undefined> {
    const start = getClear(from) ?? (yield* workClear(from)) ?? goBack(from);
    const last = start?.at(-1);
    if (!start || !last) return undefined;
    yield;
    map ??= yield* mapBay(bay);
    yield;
    const { near, next, at } = map;
    const seen = (from: Vec3) => near(from).find((cell) => isClear(from, at(cell)));
    const way = [last.at];
    let first = seen(last.at);
    if (first === undefined) {
      // Past the last buoys, further out than the map (#341): straight to the way in.
      const via = bay.way?.find((spot) => isClear(last.at, spot));
      first = via && seen(via);
      if (!via || first === undefined) return undefined;
      way.push(via);
    }
    for (let cell = first; cell >= 0; cell = next[cell] ?? -1) way.push(at(cell));
    const poses = [...start];
    let heading = last.heading;
    for (let i = 0; i < way.length - 1;) {
      // Straight to the furthest place it can see.
      let to = way.length - 1;
      const here = way[i] ?? last.at;
      while (to > i + 1 && !isClear(here, way[to] ?? here)) to--;
      const [x, , z] = way[to] ?? here;
      const [dx, dz] = [x - here[0], z - here[2]];
      const steps = Math.ceil(Math.hypot(dx, dz) / BAY.grid);
      heading = steps ? Math.atan2(-dz, dx) : heading;
      for (let n = 1; n <= steps; n++)
        poses.push({ at: flat(here[0] + (dx * n) / steps, here[2] + (dz * n) / steps), heading });
      i = to;
    }
    return poses;
  };
  const plan = function* (from: Pose, goals: readonly Pose[]): Search<Pose[] | undefined> {
    const out = bay && !inHarbor(from.at) ? yield* comeIn(from, bay) : [from];
    yield;
    const inside = out?.at(-1);
    if (!out || !inside) return undefined;
    const found = yield* route(inside, goals);
    return found && (yield* smooth([...out, ...found.slice(1)]));
  };
  return {
    slide,
    open,
    pilot: ((from, goals) => {
      const [goal] = goals;
      if (!goal) return undefined;
      const search = plan(from, goals);
      let poses: Pose[] | undefined;
      let lengths: number[] = [];
      let length = 0;
      /** When the ship left: it waits while the way is worked out, a part a frame. */
      let left = 0;
      return (ms) => {
        if (!poses) {
          // One part a frame kept a slow computer's ship waiting for ten seconds (#340).
          let parts = Math.min(PARTS.most, (ms - left) / PARTS.each);
          let part = search.next();
          while (!part.done && --parts > 0) part = search.next();
          if (!part.done) {
            left = ms;
            return { pose: from, done: false };
          }
          // No way at all, which no test has found: it's there at once.
          poses = part.value ?? [goal];
          lengths = poses.slice(1).map((pose, i) => {
            const last = poses?.[i] ?? pose;
            const long = Math.hypot(pose.at[0] - last.at[0], pose.at[2] - last.at[2]);
            return Math.max(long, Math.abs(shortWay(pose.heading - last.heading)) * TURN);
          });
          length = lengths.reduce((sum, leg) => sum + leg, 0);
        }
        const share = length ? Math.min(1, (ms - left) / sailMs(length)) : 1;
        let ahead = length * easeInOutCubic(share);
        let i = 0;
        while (i < lengths.length - 1 && ahead > (lengths[i] ?? 0)) ahead -= lengths[i++] ?? 0;
        const [a, b] = [poses[i] ?? from, poses[i + 1] ?? from];
        const t = Math.min(1, ahead / Math.max(lengths[i] ?? 0, 0.001));
        const pose = share < 1 ? undefined : poses.at(-1);
        return {
          done: share === 1,
          pose: pose ?? {
            at: flat(a.at[0] + (b.at[0] - a.at[0]) * t, a.at[2] + (b.at[2] - a.at[2]) * t),
            heading: a.heading + shortWay(b.heading - a.heading) * t,
          },
        };
      };
    }) satisfies Pilot,
  };
}

/**
 * `risen` are the islands whose barge is up: the others are under water, and the ship sails over them. With a `bay` the
 * water goes on to its shore, with its animals and its fishing boat as `movers` (#340).
 */
export function createWaters(
  layout: SceneLayout,
  risen: () => ReadonlySet<string>,
  bay?: Bay & { movers?: () => readonly Circle[] },
): Waters {
  const { nodes, controlPlane, pods, raft } = layout;
  const deck = boothPlace(layout)?.deck;
  const shapes: Shape[] = [
    ...(deck ? [box(deck.at, deck.angle, deck.width, deck.length)] : []),
    round(controlPlane.position, LAND.lighthouse),
    ...nodes.flatMap(({ position, radius, cordoned, pier }) => [
      round(position, cordoned ? REACH.buoys(radius) : radius * LAND.island),
      ...(pier ? [box(pier.at, pier.angle, PIER, pier.length)] : []),
    ]),
    ...(pods.some(({ node }) => !node) ? [box(raft, 0, BARGE.width, BARGE.depth)] : []),
    ...(bay?.solids ?? []).map(({ x, z, r }) => round(flat(x, z), r)),
  ];
  const barges = nodes.flatMap(({ name, barge }) =>
    barge ? [{ name, shape: box(barge.at, barge.angle, BARGE.width, BARGE.depth) }] : [],
  );
  const edge = edgeOf(layout);
  const trail: Pose[] = [];
  const charts = new Map<string, ReturnType<typeof chart>>();
  /** What moves in the water, where it is now. */
  let moving: Shape[] = [];
  const look = () => {
    moving = (bay?.movers?.() ?? []).map(({ x, z, r }) => round(flat(x, z), r));
  };
  const chartWith = (up: typeof barges) => {
    const key = up.map(({ name }) => name).join();
    const found =
      charts.get(key) ?? chart(edge, [...shapes, ...up.map(({ shape }) => shape)], trail, bay, () => moving);
    charts.set(key, found);
    return found;
  };
  const every = () => chartWith(barges);
  /** Without the ones the ship is over: one that comes up under it lets it sail away. */
  const clear = ({ at: [x, , z], heading }: Pose) =>
    barges.filter(({ shape }) => depthIn(shape, x, z, Math.cos(heading), Math.sin(heading)).deep <= 0);
  return {
    slide: (from, to) => {
      const up = risen();
      look();
      return chartWith(up.size ? clear(from).filter(({ name }) => up.has(name)) : []).slide(from, to);
    },
    passed: (pose) => {
      const last = trail.at(-1);
      const far = last ? Math.hypot(pose.at[0] - last.at[0], pose.at[2] - last.at[2]) : Infinity;
      const turn = last ? Math.abs(shortWay(pose.heading - last.heading)) * bow : 0;
      // In open water, or put somewhere else: nothing before it matters.
      if (every().open(pose.at[0], pose.at[2]) > bow + GAP + GRID || far > STEP * 2)
        trail.splice(0, trail.length, pose);
      else if (far + turn > 0.05) {
        trail.push(pose);
        if (trail.length > REMEMBERED) trail.shift();
      }
    },
    // By itself it keeps off the ones under water too: they may come up on its way.
    pilot: (from, goals) => {
      const movers = bay?.movers?.() ?? [];
      moving = [];
      if (!movers.length) return chartWith(clear(from)).pilot(from, goals);
      // With the room each may still take, or as much of it as the ship leaves.
      const taken = movers.map(({ x, z, r, slack = 0 }) =>
        round(flat(x, z), Math.max(0.1, Math.min(r + slack, offHull(from, x, z) - GAP))),
      );
      const around = clear(from).map(({ shape }) => shape);
      return chart(edge, [...shapes, ...around, ...taken], trail, bay, () => []).pilot(from, goals);
    },
  };
}

/** A course this far off the bow (more is further left), or off the stern. */
const offBow = (heading: number, off: number, speed: number, astern: boolean): Course => {
  const way = heading + off + (astern ? Math.PI : 0);
  return { x: Math.cos(way) * speed, z: -Math.sin(way) * speed, astern };
};

/** Where the pressed keys steer: ahead, to either side, or back, as in a car. The camera is behind the ship. */
export function courseOf(
  keys: { up?: boolean; down?: boolean; left?: boolean; right?: boolean },
  heading: number,
): Course | undefined {
  const left = Number(keys.left ?? false) - Number(keys.right ?? false);
  const up = Number(keys.up ?? false) - Number(keys.down ?? false);
  if (!left && !up) return undefined;
  const astern = up < 0;
  // Backing up, the stern goes to the key's side.
  return offBow(heading, left * RUDDER.key * (astern ? -1 : 1), up > 0 ? 1 : RUDDER.slow, astern);
}

/** A course to any side as the ship can take it: turning toward it, or backing up when it's behind. */
export function aimed(course: Course | undefined, heading: number): Course | undefined {
  if (!course) return undefined;
  const to = shortWay(Math.atan2(-course.z, course.x) - heading);
  const astern = Math.abs(to) > BEHIND;
  const off = astern ? shortWay(to - Math.PI) : to;
  const speed = Math.hypot(course.x, course.z) * (astern ? RUDDER.slow : 1);
  return offBow(heading, Math.min(RUDDER.pointer, Math.max(-RUDDER.pointer, off)), speed, astern);
}

/** The way from the ship to a spot on the water, slower close to it. */
export function courseTo(from: Vec3, to: Vec3): Course | undefined {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const far = Math.hypot(dx, dz);
  if (far < NEAR.stop) return undefined;
  const speed = Math.min(1, far / NEAR.slow) / far;
  return { x: dx * speed, z: dz * speed };
}

/** The nearest island whose dock is in reach. */
export function dockNear({ docks }: Pick<SceneLayout, 'docks'>, [x, , z]: Vec3): string | undefined {
  let best: string | undefined;
  let least = IN_REACH;
  for (const [name, [dx, , dz]] of Object.entries(docks)) {
    const far = Math.hypot(dx - x, dz - z);
    if (far < least) [best, least] = [name, far];
  }
  return best;
}

export interface Helm {
  /** Moves the ship on by this many ms, on a course or coasting; true while it moves. */
  step: (ms: number, course: Course | undefined, boost?: boolean) => boolean;
  pose: () => Pose;
}

/** The ship under a visitor's hand, from where it is now. */
export function createHelm({ slide, passed }: Pick<Waters, 'slide' | 'passed'>, from: Pose): Helm {
  let pose = from;
  passed(pose);
  let [vx, vz] = [0, 0];
  /** The last course, which it coasts on. */
  let last: Course = { x: 0, z: 0 };
  const move = (seconds: number, course: Course | undefined, top: number) => {
    const ease = 1 - Math.exp(-SPEED.gain * seconds);
    vx += ((course?.x ?? 0) * top - vx) * ease;
    vz += ((course?.z ?? 0) * top - vz) * ease;
    if (!course && Math.hypot(vx, vz) < STILL) [vx, vz] = [0, 0];
    const to = flat(pose.at[0] + vx * seconds, pose.at[2] + vz * seconds);
    let { heading } = pose;
    if (course) last = course;
    // The bow follows the way the ship goes: not the way it's steered, or it would lean on every shore it slides along.
    // While it still goes the other way (from ahead to astern, or back) the bow stays, or it would turn right around.
    if (Math.hypot(vx, vz) > 1 && vx * last.x + vz * last.z > 0) {
      const most = SPEED.turn * seconds;
      heading += Math.min(
        most,
        Math.max(-most, shortWay(Math.atan2(-vz, vx) + (last.astern ? Math.PI : 0) - heading)),
      );
    }
    const next = slide(pose, { at: to, heading });
    // What a shore took off the speed is gone.
    const [wentX, wentZ] = [(next.at[0] - pose.at[0]) / seconds, (next.at[2] - pose.at[2]) / seconds];
    if (Math.hypot(wentX, wentZ) < Math.hypot(vx, vz)) [vx, vz] = [wentX, wentZ];
    pose = next;
    passed(pose);
  };
  return {
    pose: () => pose,
    step: (ms, course, boost = false) => {
      if (!course && !vx && !vz) return false;
      // Long frames in parts, so the ship covers as much water however few there are.
      const time = Math.min(LONGEST, ms);
      const parts = Math.ceil(time / 20);
      for (let i = 0; i < parts; i++)
        move(time / parts / 1000, course, SPEED.top * (boost ? SPEED.boost : 1));
      return true;
    },
  };
}
