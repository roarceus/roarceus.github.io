import { smoothstep, type Bay } from './bay';
import { offHull, type Circle, type ShipAt } from './hull';
import { headingOf, toward, type Room, type Splashes, type Swimmer } from './swimmers';

import type { SceneLayout, Vec3 } from './layout';

/**
 * The seals in the bay (stage-8 #340): they lie on their rocks, slide in head first when the ship comes near, look at it
 * from the water, and climb out again nose first. The slide and the climb each have a way of their own.
 */

/** How near the ship makes them slide in, and how far off it has to stay, for how long, before they climb out. */
const NEAR = 20;
const CALM = { far: 30, seconds: 5 };
/** How long each step takes: turning to the water, sliding, climbing. */
const TURN = 0.5;
const SLIDE = 1.5;
const CLIMB = 3.4;
/** A seal that looks: how far off the hull it ducks, how much sooner for a fast ship, and how long its duck takes. */
const DUCK = { off: 4, ahead: 0.5, takes: 0.5 };
/** The room it keeps to anything where it comes up, and to the ship. */
const KEEP = { room: 2, ship: 9 };
/** How big it is in the water, before its own size. */
const ROUND = 1.6;
/**
 * Which way from the middle of each seal rock the big one lies. The small one lies across from it, both look out over the
 * water, and neither is in the other or in the rock's loose stone.
 */
const ROCK = { ways: [-0.8, -0.2, -0.5, 0.3] };
/** Two on the islands: which way from the middle they'd like to lie, how big, and how far out as shares of the island. */
const SAND = { ways: [0.75, -0.6], size: 0.85, lies: 1.27, lip: 1.36, edge: 1.5 };

type State = 'rest' | 'turn' | 'slide' | 'under' | 'look' | 'climb';
type Point = readonly [x: number, y: number, z: number];

interface Seal extends Swimmer {
  size: number;
  state: State;
}
interface Place {
  /** The middle of its rock or island. */
  by: Vec3;
  at: Point;
  turn: number;
  size: number;
  /** Where its rock ends, and where the water starts, from its middle. */
  lip: number;
  edge: number;
}

/** A smooth way through these points: where it is after `share` of it, and which way it goes there. */
function wayThrough(points: readonly Point[], share: number): { at: Point; to: Point } {
  const legs = points.length - 1;
  const leg = Math.min(legs - 1, Math.floor(share * legs));
  const t = share * legs - leg;
  const [a, b] = [points[leg], points[leg + 1]] as [Point, Point];
  const [before, after] = [points[leg - 1] ?? a, points[leg + 2] ?? b];
  const mix = (value: (n: 0 | 1 | 2) => number): Point => [value(0), value(1), value(2)];
  // As steep at each point as between its two neighbors.
  const into = (n: 0 | 1 | 2) => (b[n] - before[n]) / 2;
  const outOf = (n: 0 | 1 | 2) => (after[n] - a[n]) / 2;
  return {
    at: mix(
      (n) =>
        (2 * t ** 3 - 3 * t ** 2 + 1) * a[n] +
        (t ** 3 - 2 * t ** 2 + t) * into(n) +
        (3 * t ** 2 - 2 * t ** 3) * b[n] +
        (t ** 3 - t ** 2) * outOf(n),
    ),
    to: mix(
      (n) =>
        (6 * t ** 2 - 6 * t) * (a[n] - b[n]) +
        (3 * t ** 2 - 4 * t + 1) * into(n) +
        (3 * t ** 2 - 2 * t) * outOf(n),
    ),
  };
}

/** Where they lie: up to two on each seal rock, and one on the sand of each of the two newest islands. */
export function sealPlaces(layout: SceneLayout, bay: Bay, room: Room): Place[] {
  const rocks = bay.rocks
    .filter(({ seal }) => seal)
    .flatMap(({ at: by, size }, i): Place[] => {
      const angle = ROCK.ways[i] ?? 0;
      const on = (out: number, share: number, lean: number, big: number): Place => ({
        by,
        at: [by[0] + Math.cos(out) * size * share, 0.9, by[2] + Math.sin(out) * size * share],
        turn: lean - out,
        size: big,
        lip: size * 0.86,
        edge: size * 1.28,
      });
      return [on(angle, 0.48, 0.7, 1.15), ...(i < 3 ? [on(angle + 3, 0.52, 0.4, 0.8)] : [])];
    });
  const sand = layout.nodes.slice(0, 2).flatMap(({ position: by, radius }, i): Place[] => {
    // The nearest to where it likes to lie with open water before it.
    for (let off = 0; off < 63; off++) {
      const angle = (SAND.ways[i] ?? 0) + (off % 2 ? 1 : -1) * Math.ceil(off / 2) * 0.05;
      const at = (far: number, y: number): Point => [
        by[0] + Math.sin(angle) * far,
        y,
        by[2] + Math.cos(angle) * far,
      ];
      const clear = [1.5, 5, 9].every((out) => {
        const [x, , z] = at(radius * SAND.edge + out, 0);
        return room(x, z, true) > (out < 2 ? 0 : KEEP.room) - (out < 2 ? 2 : 0);
      });
      const [x, , z] = at(radius * SAND.edge + 1.5, 0);
      if (!clear || room(x, z) < 1) continue;
      return [
        {
          by,
          at: at(radius * SAND.lies, 0.42),
          turn: angle - (i ? 2.2 : 0.8),
          size: SAND.size,
          lip: radius * SAND.lip,
          edge: radius * SAND.edge,
        },
      ];
    }
    return [];
  });
  return [...rocks, ...sand];
}

export interface Seals {
  all: readonly Seal[];
  /** Moves them on; true while one of them is off its rock. */
  step: (dt: number, ship: ShipAt) => boolean;
  /** The ones in the water, and the way of one that slides in or climbs out. */
  solids: () => Circle[];
  /** Back on their rocks at once. */
  rest: () => void;
}

export function createSeals(
  places: readonly Place[],
  { room, random, water }: { room: Room; random: () => number; water: Splashes },
): Seals {
  let time = 0;
  let last: Vec3 | undefined;
  let speed = 0;
  const seals = places.map(({ by, at, turn, size, lip, edge }, i) => {
    const phase = i * 2.1;
    const out = Math.atan2(at[2] - by[2], at[0] - by[0]);
    const [outX, outZ] = [Math.cos(out), Math.sin(out)];
    const on = (far: number, y: number): Point => [by[0] + outX * far, y, by[2] + outZ * far];
    const from = Math.hypot(at[0] - by[0], at[2] - by[2]);
    const slide = [at, on(lip, at[1] + 0.05), on(edge, -0.35), on(edge + 2.6, -2), on(edge + 5.5, -3.2)];
    const climb = [on(edge + 5, -3), on(edge + 2.2, -1.5), on(edge + 0.2, -0.2), on(lip, at[1] + 0.12), at];
    const seal: Seal = {
      at: { x: at[0], y: at[1], z: at[2] },
      yaw: turn,
      pitch: 0,
      seen: true,
      size,
      state: 'rest',
    };
    let since = 0;
    let calm = 0;
    let wet = false;
    let ducks = Infinity;
    const go = (state: State) => {
      seal.state = state;
      since = 0;
    };
    const put = ([x, y, z]: Point) => {
      Object.assign(seal.at, { x, y, z });
    };
    /** Along one of its ways, hopping as long as it's on land; the way it goes is where its nose points. */
    const follow = (way: readonly Point[], share: number) => {
      const { at: spot, to } = wayThrough(way, Math.min(1, share));
      const dry = Math.max(0, Math.min(1, (spot[1] + 0.3) * 1.4));
      const wave = dry * Math.sin(since * 11);
      put([spot[0], spot[1] + Math.max(0, wave) * 0.22 * size, spot[2]]);
      seal.pitch = Math.atan2(to[1], Math.hypot(to[0], to[2])) + wave * 0.13;
      return headingOf(to[0], to[2]);
    };
    /** Whether the ship lies where it would go in, or come out. */
    const blocked = (ship: ShipAt) =>
      [0, 2.5, 5.5].some(
        (far) => offHull(ship, by[0] + outX * (edge + far), by[2] + outZ * (edge + far)) < 3,
      );
    const steps: Record<State, (dt: number, ship: ShipAt) => void> = {
      rest: (dt, ship) => {
        const up = 0.09 * Math.max(0, Math.sin(time * 0.5 + phase));
        seal.yaw = toward(seal.yaw, turn + 0.18 * Math.sin(time * 0.33 + phase), dt * 2);
        seal.pitch += (up - seal.pitch) * Math.min(1, dt * 3);
        // One after the other.
        const near = Math.hypot(ship.at[0] - at[0], ship.at[2] - at[2]) < NEAR;
        if (near && !ship.trip && since > phase % 0.7 && !blocked(ship)) go('turn');
      },
      turn: (dt) => {
        seal.yaw = toward(seal.yaw, -out, dt * 7);
        seal.pitch = 0.12 * Math.sin(Math.min(1, since / TURN) * Math.PI);
        if (since > TURN) go('slide');
      },
      slide: (dt) => {
        const share = since / SLIDE;
        seal.yaw = toward(seal.yaw, follow(slide, share * share * 0.55 + share * 0.45), dt * 9);
        if (!wet && seal.at.y < -0.25) {
          wet = true;
          water.splash(seal.at.x + outX * 1.2, seal.at.z + outZ * 1.2, 0.55 * size, outX * 2, outZ * 2);
        }
        if (share < 1) return;
        seal.seen = false;
        go('under');
      },
      under: (dt, ship) => {
        if (random() < dt * 1.6) water.ring(seal.at.x, seal.at.z, 0.2, 1.5, 1.4, 0.28);
        if (since < 1.8 + (phase % 1.3) || ship.trip) return;
        if (calm > CALM.seconds) {
          if (blocked(ship)) return;
          // Under water its nose turns to the rock at once.
          seal.yaw = follow(climb, 0);
          seal.seen = wet = true;
          go('climb');
          return;
        }
        // It comes up somewhere else, and not under the ship.
        for (let tries = 0; tries < 12; tries++) {
          const angle = out + (random() - 0.5) * 1.7;
          const far = (edge > 9 ? edge : from) + 7 + random() * 7;
          const [x, z] = [by[0] + Math.cos(angle) * far, by[2] + Math.sin(angle) * far];
          if (offHull(ship, x, z) < KEEP.ship || room(x, z, true) < KEEP.room) continue;
          put([x, -3, z]);
          seal.yaw = headingOf(ship.at[0] - x, ship.at[2] - z);
          seal.pitch = 1.05;
          seal.seen = true;
          ducks = 4.2 + (phase % 2);
          water.ring(x, z, 0.3, 2.4, 1.8, 0.6);
          water.ring(x, z, 0.2, 1.6, 1.6, 0.5, 0.3);
          water.foam(x, z, 0.4, 1.2, 1.4, 0.5);
          go('look');
          return;
        }
      },
      look: (dt, ship) => {
        const { x, z } = seal.at;
        const comes =
          ship.trip === true || offHull(ship, x, z) < DUCK.off + speed * DUCK.ahead || room(x, z) < KEEP.room;
        if (comes) ducks = Math.min(ducks, since);
        const up = smoothstep(0, 0.8, since) * (1 - smoothstep(ducks, ducks + DUCK.takes, since));
        seal.at.y = -3 + up * (1.15 + 0.1 * Math.sin(time * 2.2 + phase));
        seal.yaw = toward(seal.yaw, headingOf(ship.at[0] - x, ship.at[2] - z), dt * 2.5);
        if (random() < dt * 1.3) water.ring(x, z, 0.5, 2, 1.8, 0.4);
        if (since < ducks + DUCK.takes) return;
        water.splash(x, z, 0.12);
        seal.seen = false;
        go('under');
      },
      climb: (dt) => {
        const share = since / CLIMB;
        seal.yaw = toward(seal.yaw, follow(climb, share), dt * 8);
        const { x, y, z } = seal.at;
        if (wet && y > -0.7) {
          wet = false;
          water.splash(x, z, 0.3 * size, -outX, -outZ);
        }
        if (since > 0.8 && share < 0.9 && random() < dt * 22)
          water.drop(x + (random() - 0.5) * 2, y + 0.6, z + (random() - 0.5) * 2, 0, 0.4, 0, 0.07);
        if (share < 1) return;
        put(at);
        go('rest');
      },
    };
    return {
      seal,
      /** Its way in and out, in the water: its own while it's on it, or the ship could sail into it meanwhile. */
      way: [0, 2.5, 5].map((far) => ({
        x: by[0] + outX * (edge + far),
        z: by[2] + outZ * (edge + far),
        r: ROUND * size,
      })),
      step: (dt: number, ship: ShipAt) => {
        since += dt;
        const far = Math.hypot(ship.at[0] - at[0], ship.at[2] - at[2]);
        calm = far > CALM.far ? calm + dt : 0;
        steps[seal.state](dt, ship);
      },
      rest: () => {
        put(at);
        Object.assign(seal, { yaw: turn, pitch: 0, seen: true });
        wet = false;
        calm = 0;
        go('rest');
      },
    };
  });
  return {
    all: seals.map(({ seal }) => seal),
    step: (dt, ship) => {
      time += dt;
      if (last) {
        const moved = Math.hypot(ship.at[0] - last[0], ship.at[2] - last[2]) / dt;
        speed += (moved - speed) * Math.min(1, dt * 6);
      }
      last = ship.at;
      for (const { step } of seals) step(dt, ship);
      return seals.some(({ seal }) => seal.state !== 'rest');
    },
    solids: () =>
      seals.flatMap(({ seal: { seen, state, size, at }, way }) => {
        if (!seen || state === 'rest') return [];
        const own = at.y > -2.6 ? [{ x: at.x, z: at.z, r: ROUND * size, slack: 1 }] : [];
        return state === 'look' ? own : [...own, ...way];
      }),
    rest: () => {
      for (const { rest } of seals) rest();
    },
  };
}
