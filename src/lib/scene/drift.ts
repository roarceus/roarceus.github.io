import { offHull, type Circle, type ShipAt } from './hull';
import { SUNSET } from './places';
import { keepOut } from './sail';

import type { Arrangement, SceneLayout, Vec3 } from './layout';

/**
 * Where the raft with the plunger drifts (stage-8 #367): around the lighthouse, super slow and in curves, never on land,
 * through the ship, or after the visitor. Pure: no three.js. It starts left of the lighthouse in the home view; on a desk it
 * passes behind it once, stays on the right for a while, and goes last through the water in front.
 */

/** Units a second. */
const PACE = 0.3;
/** Radians a second, and how fast the turning itself changes. */
const TURN = { most: 0.13, ease: 0.5 };
/** It looks this many steps ahead, keeps this much open water around it, and makes do with less on its way somewhere. */
const AHEAD = { steps: 10, each: 1.3, keep: 3, tight: 1.8 };
/** The raft as a circle, and the least water it keeps from the ship. */
export const RAFT = 2.1;
const KEEP = 0.8;
/** Closer than this the ship touches it, and its rocking calms down over a few times this many seconds. */
const TOUCH = { near: 0.4, lasts: 1.5 };
/** The water around the berth, the docks, and the lighthouse, and how much further from the rest than the ship. */
const CLEAR = { berth: 8.2, dock: 11, lighthouse: 16.2, rest: 2 };
/** No further from the lighthouse than this. */
const MOST = 46;
/** The lighthouse's tower, from its middle to each side. */
const TOWER = 3.4;
/** Half of the chart: a spot for every unit, with the lighthouse near its middle. */
const HALF = 54;
const SIZE = HALF * 2 + 1;
const FAR = 1e9;
/** The eight spots around one, and how far they are. */
const AROUND = [
  [1, 1],
  [-1, 1],
  [SIZE, 1],
  [-SIZE, 1],
  [SIZE + 1, 1.41],
  [SIZE - 1, 1.41],
  [1 - SIZE, 1.41],
  [-1 - SIZE, 1.41],
] as const;
/** Shares of the sharpest turn it chooses from. */
const TURNS = [0, 0.06, -0.06, 0.14, -0.14, 0.3, -0.3, 0.6, -0.6, 1, -1];
/** The home view on a desk looks past the lighthouse this way. */
const FACING = -SUNSET - 0.07;

/** The home view: what of the water shows in it, and what's in its way. */
export type Eye = ReturnType<typeof eyeOf>;
/** `project` says where a spot on the water is in the picture, from -1 to 1. */
export function eyeOf(
  { x: ex, z: ez }: { x: number; z: number },
  { width, height }: { width: number; height: number },
  project: (x: number, z: number) => readonly [x: number, y: number],
  /** How far its bubble reaches to each side, for each unit it is away: it keeps its size from afar. */
  bubble = 0,
) {
  /** How far something is along the way to a spot, and beside that way; less than 0 is on its right. */
  const from = ([mx, , mz]: Vec3, x: number, z: number) => {
    const away = Math.hypot(x - ex, z - ez);
    const [dx, dz] = [mx - ex, mz - ez];
    return {
      away,
      ahead: (dx * (x - ex) + dz * (z - ez)) / away,
      beside: (dz * (x - ex) - dx * (z - ez)) / away,
    };
  };
  const shows = (x: number, z: number) => {
    const [px, py] = project(x, z);
    return Math.abs(px) < 1 - 116 / width && py < 0.45 && py > -0.72;
  };
  return {
    shape: width / height,
    shows,
    /** The lighthouse's tower is before it or its bubble. */
    behindTower: (tower: Vec3, x: number, z: number) => {
      const { away, ahead, beside } = from(tower, x, z);
      return ahead < away && Math.abs(beside) < TOWER + bubble * away;
    },
    inFront: (tower: Vec3, x: number, z: number) => {
      const { away, ahead, beside } = from(tower, x, z);
      return ahead > away && Math.abs(beside) < 14;
    },
    /** In plain sight left of the tower, off every island, and not much further out than the nearest one. */
    onTheLeft: (
      { controlPlane, nodes }: Pick<SceneLayout, 'controlPlane' | 'nodes'>,
      x: number,
      z: number,
    ) => {
      const tower = from(controlPlane.position, x, z);
      const lands = nodes.map(({ position }) => from(position, x, z));
      const nearest = Math.min(
        ...[controlPlane, ...nodes].map(({ position }) => Math.hypot(position[0] - ex, position[2] - ez)),
      );
      return (
        shows(x, z) &&
        tower.away < nearest * 1.5 + 12 &&
        tower.beside > (tower.ahead > tower.away ? 17 : Math.max(8.5, TOWER + 0.5 + bubble * tower.away)) &&
        lands.every(({ away, ahead, beside }) => ahead < 0 || ahead > away || Math.abs(beside) > 17)
      );
    },
  };
}

/** How far each spot of the chart is from the nearest one that isn't `on`. */
function depths(on: readonly boolean[]): Float32Array {
  const far = Float32Array.from(on, (is) => (is ? FAR : 0));
  const count = far.length;
  // Down and up again, each time from the four spots before it.
  for (const way of [1, -1])
    for (let n = 0; n < count; n++) {
      const i = way > 0 ? n : count - 1 - n;
      const least = far[i] ?? 0;
      if (least > 0)
        far[i] = Math.min(
          least,
          (far[i - way] ?? FAR) + 1,
          (far[i - SIZE * way] ?? FAR) + 1,
          (far[i - (SIZE + 1) * way] ?? FAR) + 1.41,
          (far[i - (SIZE - 1) * way] ?? FAR) + 1.41,
        );
    }
  return far;
}
/** The same, with how deep in it the others are below 0. */
function chartOf(on: readonly boolean[]): Float32Array {
  const out = depths(on.map((is) => !is));
  return depths(on).map((far, i) => far - (out[i] ?? 0));
}

/** Where it stays a while. `u` is to the right of the lighthouse in the home view, and `v` toward the visitor. */
interface Stretch {
  name: 'left' | 'right' | 'front';
  /** Seconds. */
  stay: number;
  in: (u: number, v: number, x: number, z: number) => boolean;
  /** Where it only goes on its way there when it must. */
  not: (u: number, v: number) => boolean;
}

export interface Drift {
  step: (dt: number, ship: ShipAt) => void;
  at: () => { x: number; z: number };
  /** Where it stays, or where it was last on its way to the next one. */
  stretch: () => Stretch['name'];
  /** How hard it rocks from the ship's touch, from 0 to 1. */
  stir: () => number;
  /** What stops the ship, by hand and on its trips. */
  solids: () => Circle[];
}

/** In parts, since it looks at all the water of the harbor a few times. */
export function* createDrift(
  layout: SceneLayout,
  arrangement: Arrangement,
  /** The home view as it is now: another window has another one. */
  eye: () => Eye,
  random: () => number = Math.random,
): Generator<undefined, Drift> {
  const upright = arrangement === 'upright';
  const [midX, , midZ] = layout.controlPlane.position;
  const first: Stretch = {
    name: 'left',
    stay: 300,
    in: (u, v, x, z) =>
      view.onTheLeft(layout, x, z) && (upright ? u < 6 && v < 4 : u < -18 && v < 16 && v > -28),
    not: (u, v) => (upright ? u > 6 && v < 18 : u > 14 || v < -22),
  };
  const stretches: Stretch[] = [
    first,
    ...(upright
      ? []
      : [
          {
            name: 'right',
            stay: 180,
            in: (u, v) => u > 20 && v > -22 && v < 14,
            not: (u, v) => v > 14 && u < 16,
          } satisfies Stretch,
        ]),
    {
      name: 'front',
      stay: upright ? 300 : 150,
      in: (u, v, x, z) =>
        upright ? v > 20 && Math.abs(u) < 16 && view.shows(x, z) : v > 16 && Math.abs(u) < 22,
      not: (u, v) => (upright ? u > 6 && v < 18 : (v < -14 && u < 22) || u < -24),
    },
  ];
  const rounds = [
    ...keepOut(layout)
      .filter(({ at }) => at !== layout.controlPlane.position)
      .map(({ at, radius }) => ({ at, radius: radius + CLEAR.rest })),
    { at: layout.ship, radius: CLEAR.berth },
    ...Object.values(layout.docks).map((at) => ({ at, radius: CLEAR.dock })),
    { at: layout.controlPlane.position, radius: CLEAR.lighthouse },
  ];
  /** The home view as it was when it last chose its water. */
  let view = eye();
  /** How far a spot is from the nearest thing it keeps off. */
  const clearAt = (x: number, z: number) =>
    Math.min(...rounds.map(({ at, radius }) => Math.hypot(x - at[0], z - at[2]) - radius));
  /** Every spot of the chart, as the home view on a desk has it too. */
  const spots = Array.from({ length: SIZE * SIZE }, (_, i) => {
    const [x, z] = [(i % SIZE) - HALF, Math.floor(i / SIZE) - HALF];
    const [dx, dz] = [x - midX, z - midZ];
    return {
      x,
      z,
      u: dx * Math.cos(FACING) - dz * Math.sin(FACING),
      v: dx * Math.sin(FACING) + dz * Math.cos(FACING),
    };
  });
  yield;
  const open = spots.map(
    ({ x, z, u, v }) =>
      Math.hypot(x - midX, z - midZ) < MOST &&
      // Under the buttons at the bottom.
      (upright || v < 23 || Math.abs(u) > 34) &&
      clearAt(x, z) > 0,
  );
  yield;
  const chart = chartOf(open);
  yield;
  const on = (v: number) => Math.min(SIZE - 1, Math.max(0, Math.round(v + HALF)));
  const cell = (x: number, z: number) => on(z) * SIZE + on(x);
  const spotOf = (i: number) => spots[i] ?? { x: 0, z: 0, u: 0, v: 0 };

  let n = 0;
  const here = () => stretches[n] ?? first;
  /** The water of the stretch it's in or on its way to, and the spots there it may head for. */
  let own: Float32Array = chart;
  let pool: number[] = [];
  let deepest = 0;
  const learn = () => {
    view = eye();
    const { in: within } = here();
    own = chartOf(spots.map(({ x, z, u, v }, i) => open[i] === true && within(u, v, x, z)));
    deepest = own.reduce((most, far) => Math.max(most, far), 0);
    // A narrow strip has no middle that far from its edges.
    pool = [...own.keys()].filter((i) => (own[i] ?? 0) >= Math.min(2.5, deepest * 0.6));
  };
  const any = () => spotOf(pool[Math.floor(random() * pool.length)] ?? cell(at.x, at.z));

  let at = { x: midX, z: midZ };
  learn();
  yield;
  const start = any();
  at = { x: start.x, z: start.z };
  let goal = at;
  let last: Stretch['name'] = here().name;
  let ship: ShipAt = { at: layout.ship, heading: 0 };
  /** Where the ship was when the way was worked out, and how long ago. */
  let minded = ship;
  let since = 0;
  /** How far each spot is from the goal, over open water. */
  let way: Float32Array = chart;
  let moving = false;
  let left = here().stay;
  let heading = random() * Math.PI * 2;
  let [pace, turn, share, wish, wait, think, stirred] = [1, 0, 0, heading, 0, 0, 0];

  const offShip = (x: number, z: number) => offHull(ship, x, z) - RAFT;
  const off = ({ x, z }: { x: number; z: number }) => Math.hypot(x - at.x, z - at.z);
  const findWay = () => {
    [minded, since] = [ship, 0];
    const { not } = here();
    const far = new Float32Array(SIZE * SIZE).fill(FAR);
    const queue: number[][] = [];
    const put = (i: number, cost: number) => {
      const { x, z } = spotOf(i);
      if ((chart[i] ?? 0) < 1 || (far[i] ?? 0) <= cost || offShip(x, z) < KEEP + 0.4) return;
      far[i] = cost;
      (queue[Math.round(cost * 2)] ??= []).push(i);
    };
    put(cell(goal.x, goal.z), 0);
    for (let k = 0; k < queue.length; k++)
      for (const i of queue[k] ?? []) {
        const [so, { u, v }, deep] = [far[i] ?? 0, spotOf(i), chart[i] ?? 0];
        // Reached cheaper since.
        if (Math.round(so * 2) < k) continue;
        const each = (deep < 2 ? 4 : deep < 4 ? 1.8 : 1) * (moving && not(u, v) ? 8 : 1);
        for (const [step, long] of AROUND) put(i + step, so + long * each);
      }
    way = far;
  };
  /** Heads for a spot of its water: the furthest of a few while it stays, the nearest on its way there. */
  const head = (seconds: number, tries: number, nearer: boolean) => {
    wait = seconds;
    goal = Array.from({ length: tries }, any).reduce((a, b) => (off(b) < off(a) === nearer ? b : a));
    findWay();
  };
  /** What a turn costs: water that gets too narrow, the ship, and not going where it wants to. */
  const cost = (to: number) => {
    let [angle, bend, { x, z }] = [heading, turn, at];
    let sum = Math.abs(to) * 0.4;
    const time = AHEAD.each / PACE;
    const [water, keep] = moving ? [chart, AHEAD.tight] : [own, AHEAD.keep];
    for (let i = 1; i <= AHEAD.steps; i++) {
      bend += (to * TURN.most - bend) * Math.min(1, time * TURN.ease);
      angle += bend * time;
      x += Math.sin(angle) * AHEAD.each;
      z += Math.cos(angle) * AHEAD.each;
      const tight = Math.max(0, keep - (water[cell(x, z)] ?? 0)) ** 2 + Math.max(0, 3 - offShip(x, z)) ** 2;
      sum += (tight * 2) / (i + 3) + ((1 - Math.cos(angle - wish)) * (moving ? 4 : 1)) / AHEAD.steps;
    }
    return sum;
  };
  /** Where to next, twice a second. */
  const plan = () => {
    const now = cell(at.x, at.z);
    if (Math.abs(eye().shape / view.shape - 1) > 0.1) {
      learn();
      wait = 0;
    }
    if (moving && (own[now] ?? 0) >= Math.min(1.5, deepest * 0.5)) {
      moving = false;
      last = here().name;
      left = here().stay;
      wait = 0;
    }
    if (!moving && left <= 0) {
      n = (n + 1) % stretches.length;
      moving = true;
      learn();
      head(400, 40, true);
      if ((way[now] ?? FAR) >= FAR) {
        // The ship lies in the way: it stays a minute longer.
        n = (n + stretches.length - 1) % stretches.length;
        [moving, left, wait] = [false, 60, 0];
        learn();
      }
    } else if (wait <= 0 || off(goal) < (moving ? 4 : 5)) head(moving ? 400 : 150, moving ? 1 : 4, false);
    else if (since > 2 && Math.hypot(ship.at[0] - minded.at[0], ship.at[2] - minded.at[2]) > 1) findWay();
    // A few spots down the way there.
    let i = now;
    for (let ahead = moving ? 6 : 9; ahead > 0; ahead--)
      for (const [step] of AROUND.map(([step]) => [i + step] as const))
        if ((way[step] ?? FAR) < (way[i] ?? FAR)) i = step;
    if ((way[i] ?? FAR) < FAR && i !== now) wish = Math.atan2(spotOf(i).x - at.x, spotOf(i).z - at.z);
    share = TURNS.map((to) => ({ to, sum: cost(to) })).reduce((a, b) => (b.sum < a.sum ? b : a)).to;
  };
  return {
    at: () => at,
    stretch: () => last,
    stir: () => stirred,
    solids: () => [{ ...at, r: RAFT, slack: 0.6 }],
    step: (dt, now) => {
      if (dt === 0) return;
      const moved =
        Math.hypot(now.at[0] - ship.at[0], now.at[2] - ship.at[2]) + Math.abs(now.heading - ship.heading);
      ship = now;
      stirred *= Math.exp(-dt / TOUCH.lasts);
      if (moved > 0.001 && offShip(at.x, at.z) < TOUCH.near) stirred = 1;
      // A ship on a trip planned its way around where the raft is.
      pace += ((now.trip ? 0 : 1) - pace) * Math.min(1, dt * (now.trip ? 6 : 1));
      since += dt;
      wait -= dt;
      think -= dt;
      if (!moving) left -= dt;
      if (think <= 0) {
        think = 0.5;
        plan();
      }
      turn += (share * TURN.most - turn) * Math.min(1, dt * TURN.ease);
      heading += turn * dt;
      const next = {
        x: at.x + Math.sin(heading) * PACE * pace * dt,
        z: at.z + Math.cos(heading) * PACE * pace * dt,
      };
      const room = offShip(next.x, next.z);
      // It would come closer to the ship or to land than it may: it waits, and turns away.
      const clear = clearAt(next.x, next.z);
      if ((room < KEEP && room < offShip(at.x, at.z)) || (clear < 0.1 && clear < clearAt(at.x, at.z))) {
        pace = 0;
        const side = (way: number) => {
          const [x, z] = [at.x + Math.sin(heading + way) * 3, at.z + Math.cos(heading + way) * 3];
          return Math.min(clearAt(x, z), offShip(x, z));
        };
        share = side(1) > side(-1) ? 1 : -1;
        think = 2;
      } else at = next;
    },
  };
}
