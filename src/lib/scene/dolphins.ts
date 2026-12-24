import { smoothstep } from './bay';
import { offHull, type Circle, type ShipAt } from './hull';
import { headingOf, type Room, type Splashes, type Swimmer } from './swimmers';

/**
 * Dolphins (stage-8 #340): while the visitor sails, one to three come alongside every one to three minutes, leap for
 * about ten seconds, and swim off.
 */

/** Seconds of sailing between two visits, and how fast counts as sailing. */
const GAP = { least: 60, more: 120 };
const SAILING = 8;
/** A visit: when they start to leave, when they're gone, and when it's over. */
const VISIT = { leaves: 9.5, gone: 12.5, over: 13 };
/** Where each swims: ahead of the ship's middle, and to its side. The third is on the other side. */
const PLACES = [
  { along: 5, aside: 6.6 },
  { along: 0, aside: 9.2 },
  { along: -3.5, aside: 6.9 },
];
/** Leaps a second, how deep it swims, and how high it leaps from a bit less deep. */
const LEAP = { rate: 0.55, deep: -2, from: -1.9, high: 4.6 };
/** Its size, and how far its middle stays off the hull: half its length. */
export const DOLPHIN = 1.25;
const KEEP = 2.5 * DOLPHIN;
/** How far ahead of a leap there has to be room, and how much. */
const CLEAR = { ahead: [0, 6, 12], room: 3 };

export interface Dolphins {
  all: readonly Swimmer[];
  /** Moves them on; true while any are here. */
  step: (dt: number, ship: ShipAt) => boolean;
  solids: () => Circle[];
  /** They come now. */
  call: () => void;
  rest: () => void;
}

export function createDolphins({
  room,
  random,
  water,
}: {
  room: Room;
  random: () => number;
  water: Splashes;
}): Dolphins {
  const pod = PLACES.map((place) => {
    const swimmer: Swimmer = { at: { x: 0, y: LEAP.deep, z: 0 }, yaw: 0, pitch: 0, seen: false };
    return { ...place, swimmer, side: 1, turn: 0, out: false, leaps: false };
  });
  const gap = () => GAP.least + random() * GAP.more;
  let last: ShipAt | undefined;
  let speed = 0;
  let due = gap();
  /** Seconds into the visit, and how many came. */
  let time = Infinity;
  let count = 0;
  const call = () => {
    if (!last) return;
    time = 0;
    count = 1 + Math.floor(random() * 3);
    due = gap();
    const side = random() < 0.5 ? 1 : -1;
    const [bowX, bowZ] = [Math.cos(last.heading), -Math.sin(last.heading)];
    const { at } = last;
    pod.forEach((one, i) => {
      one.side = i === 2 ? -side : side;
      // Under water, so the first leap comes soon.
      one.turn = 0.55 + i * 0.13;
      one.out = one.leaps = false;
      Object.assign(one.swimmer.at, {
        x: at[0] - bowX * 14 - bowZ * one.side * 18,
        y: LEAP.deep,
        z: at[2] - bowZ * 14 + bowX * one.side * 18,
      });
    });
  };
  const swim = (one: (typeof pod)[number], dt: number, ship: ShipAt) => {
    const { swimmer } = one;
    const { at } = swimmer;
    const [bowX, bowZ] = [Math.cos(ship.heading), -Math.sin(ship.heading)];
    const leaving = ship.trip ? 1 : smoothstep(VISIT.leaves, VISIT.gone, time);
    const aside = (one.aside + leaving * 22 + (1 - smoothstep(0, 1.6, time)) * 8) * one.side;
    const ahead = one.along + speed * 0.33 + leaving * 14;
    const was = { ...at };
    // A ship on a trip is too fast to keep up with: they finish their leap where they are.
    if (!ship.trip) {
      const share = Math.min(1, dt * 3);
      at.x += (ship.at[0] + bowX * ahead - bowZ * aside - at.x) * share;
      at.z += (ship.at[2] + bowZ * ahead + bowX * aside - at.z) * share;
    }
    // Never into the hull, however the ship turns: on whichever side of it that leaves the dolphin.
    if (offHull(ship, at.x, at.z) < KEEP)
      one.side = (at.z - ship.at[2]) * bowX - (at.x - ship.at[0]) * bowZ < 0 ? -1 : 1;
    for (let i = 0; i < 12; i++) {
      const off = offHull(ship, at.x, at.z);
      if (off >= KEEP) break;
      at.x -= bowZ * one.side * (KEEP - off + 0.1);
      at.z += bowX * one.side * (KEEP - off + 0.1);
    }
    const before = one.turn;
    one.turn = (one.turn + dt * LEAP.rate) % 1;
    if (one.turn < before)
      one.leaps =
        leaving < 0.3 &&
        speed > SAILING - 2 &&
        CLEAR.ahead.every((far) => room(at.x + bowX * far, at.z + bowZ * far) > CLEAR.room);
    at.y =
      one.leaps && one.turn < 0.5 ? LEAP.from + LEAP.high * Math.sin((one.turn / 0.5) * Math.PI) : LEAP.deep;
    swimmer.seen = at.y > -1.8;
    if (at.y > -0.4 !== one.out) {
      one.out = !one.out;
      water.splash(at.x, at.z, one.out ? 0.24 : 0.4, bowX * 3, bowZ * 3);
    }
    const [dx, dz] = [at.x - was.x, at.z - was.z];
    const pace = Math.hypot(dx, dz) / dt;
    swimmer.yaw = pace > 2 ? headingOf(dx, dz) : ship.heading;
    swimmer.pitch = Math.atan2((at.y - was.y) / dt, Math.max(11, pace)) * 1.15;
  };
  const rest = () => {
    time = Infinity;
    for (const { swimmer } of pod) swimmer.seen = false;
  };
  return {
    all: pod.map(({ swimmer }) => swimmer),
    call,
    rest,
    solids: () =>
      pod.flatMap(({ swimmer: { seen, at } }) =>
        seen && at.y > -1 ? [{ x: at.x, z: at.z, r: DOLPHIN }] : [],
      ),
    step: (dt, ship) => {
      if (last) {
        const moved = Math.hypot(ship.at[0] - last.at[0], ship.at[2] - last.at[2]) / dt;
        speed += ((ship.trip ? 0 : moved) - speed) * Math.min(1, dt * 3);
      }
      last = ship;
      if (speed > SAILING) {
        due -= dt;
        if (due < 0 && time > VISIT.over) call();
      }
      time += dt;
      if (time > VISIT.over) {
        rest();
        return false;
      }
      pod.slice(0, count).forEach((one) => {
        swim(one, dt, ship);
      });
      for (const { swimmer } of pod.slice(count)) swimmer.seen = false;
      return true;
    },
  };
}
