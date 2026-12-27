import { SUNSET } from './places';

import type { SceneLayout, Vec3 } from './layout';

/**
 * One turn of the lighthouse's light past every island (#362): the camera stands behind the lighthouse and goes around it
 * clockwise with the beam, from the home view and back to it. Pure math; `scene3d/turn.ts` moves the camera with it.
 * Angles are seen from the lighthouse, clockwise from the far side (-z), as `out` in `places.ts` counts them.
 */

/** Seconds: a rest at an island, a move, more of it per radian, and the way home. */
const PACE = { rest: 1.35, move: 0.62, perRadian: 0.33, home: 1.5 };
/** The camera takes a little longer than the first move to leave the home view. */
const LEAVE_S = 0.2;
/** While it rests it still drifts this far to each side. */
const DRIFT = 0.035;
/** An island's name shows from this share of the move to it, until just before the next move. */
const NAMED = { from: 0.55, before: 0.05 };
/** With motion off it cuts to each island and stays this long, in seconds. */
export const STILL_S = 2.5;
/** What the camera looks at before the first island, and how much closer than at home it comes to one this `far`. */
const NEAR = 90;
const zoomOf = (far: number, past: boolean) => (past ? far / 76 : Math.max(1, 1 + (far - 84) / 100));

/** How far the camera is behind the lighthouse, to its side, and up, and where it looks beside an island. */
const BEHIND = {
  desk: { back: 34, aside: 15, up: 25, look: [1, 0] },
  upright: { back: 44, aside: 9, up: 31, look: [0, 2] },
} as const;

type Harbor = Pick<SceneLayout, 'nodes' | 'controlPlane'>;

export interface Pose {
  /** Which way the light points, and how far away it looks. */
  angle: number;
  far: number;
  /** On which side of the light the camera stands: 1 is its right, and in between while it changes. */
  aside: number;
  zoom: number;
  /** How much of the turn's view it is, against the home view: 0 to 1. */
  share: number;
  /** The island whose name shows. */
  node: string | undefined;
}

export interface Turn {
  seconds: number;
  at: (seconds: number) => Pose;
}

const FULL = 2 * Math.PI;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** Starts and stops softly. */
export const soft = (t: number) => clamp(t) ** 3 * (clamp(t) * (6 * clamp(t) - 15) + 10);
const between = (a: number, b: number, t: number) => a + (b - a) * t;

/** Clockwise from `from`, up to a whole turn. */
const past = (angle: number, from: number) => (((angle - from) % FULL) + FULL) % FULL;

/** Every island on the map, clockwise from the sunset, so a new one takes its place by itself. */
function stopsOf({ nodes, controlPlane }: Harbor) {
  const [x, , z] = controlPlane.position;
  const all = nodes.map(({ name, position, cordoned }) => ({
    name,
    cordoned,
    angle: SUNSET + past(Math.atan2(position[0] - x, z - position[2]), SUNSET),
    far: Math.hypot(position[0] - x, position[2] - z),
  }));
  const live = all.filter(({ cordoned }) => !cordoned);
  return all
    .map(({ name, cordoned, angle, far }) => {
      // A far island is seen between nearer ones: from the other side of the light, the nearest of them moves out of the way.
      const turns = live.map((other) => past(other.angle - angle + Math.PI, 0) - Math.PI);
      const nearest = turns.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0;
      return { name, angle, far, aside: cordoned && nearest > 0 ? -1 : 1, zoom: zoomOf(far, cordoned) };
    })
    .sort((a, b) => a.angle - b.angle);
}

/** `home` is the angle that the home view looks past the lighthouse at. `still` cuts where nothing may move. */
export function planTurn(harbor: Harbor, home: number, still = false): Turn {
  const stops = stopsOf(harbor);
  if (still) {
    const seconds = stops.length * STILL_S;
    return {
      seconds,
      at: (t) => {
        const stop = stops[Math.min(stops.length - 1, Math.floor(Math.max(0, t) / STILL_S))];
        const over = !stop || t >= seconds;
        const { name, ...view } = stop ?? { name: undefined, angle: home, far: NEAR, aside: 0, zoom: 1 };
        return { ...view, share: over ? 0 : 1, node: over ? undefined : name };
      },
    };
  }

  let time = 0;
  let last = { angle: home, far: NEAR, aside: 0, zoom: 1 };
  const legs = stops.map((stop) => {
    const to = stop.angle - DRIFT;
    const move = PACE.move + Math.abs(to - last.angle) * PACE.perRadian;
    const leg = { at: time, move, from: last, to, stop };
    time += move + PACE.rest;
    last = { ...stop, angle: stop.angle + DRIFT };
    return leg;
  });
  const end = time;
  const leave = (legs[0]?.move ?? 0) + LEAVE_S;

  return {
    seconds: end + PACE.home,
    at: (t) => {
      const back = soft((t - end) / PACE.home);
      const share = Math.min(soft(t / leave), 1 - back);
      const leg = legs.findLast(({ at }) => at <= t) ?? legs[0];
      if (!leg || t >= end) {
        const { far, aside, zoom } = last;
        return { angle: between(last.angle, home + FULL, back), far, aside, zoom, share, node: undefined };
      }
      const { move, from, to, stop } = leg;
      const since = t - leg.at;
      const moved = soft(since / move);
      const rested = clamp((since - move) / PACE.rest);
      const named = since > move * NAMED.from && since < move + PACE.rest - NAMED.before;
      return {
        angle: between(from.angle, to, moved) + 2 * DRIFT * rested,
        far: between(from.far, stop.far, moved),
        aside: between(from.aside, stop.aside, moved),
        zoom: between(from.zoom, stop.zoom, moved),
        share,
        node: named ? stop.name : undefined,
      };
    },
  };
}

/** Where the camera stands for a pose, and what it looks at. */
export function eyeOf(
  { angle, far, aside }: Pose,
  { controlPlane }: Pick<Harbor, 'controlPlane'>,
  upright: boolean,
): { eye: Vec3; look: Vec3 } {
  const [x, , z] = controlPlane.position;
  const { back, aside: off, up, look } = BEHIND[upright ? 'upright' : 'desk'];
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  /** So far along the light, and so far to its right. */
  const spot = (along: number, right: number, y: number): Vec3 => [
    x + sin * along + cos * right,
    y,
    z - cos * along + sin * right,
  ];
  return { eye: spot(-back, off * aside, up), look: spot(far, look[0], look[1]) };
}
