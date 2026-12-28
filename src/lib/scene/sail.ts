import type { Selection } from '@/lib/commands/types';

import { toward, type SceneLayout, type Vec3 } from './layout';
import { easeInOutCubic } from './motion';
import { HULL, REACH, SUNSET } from './places';

import type { Circle } from './hull';

/**
 * How the visitor's ship gets around the harbor (stage-8 #310): the concept's path over open water, plus room for
 * barges and piers. Pure: no three.js. A heading of 0 points the bow along x, as three.js turns things around y.
 */

/** Open water starts this far from the middle of something. */
export interface Round {
  at: Vec3;
  radius: number;
}

/** The concept's: how far the ship stays from an island, as a share of its radius, and from the lighthouse. */
const CLEAR = { island: 1.62, lighthouse: 15 };
/**
 * A barge's round: its middle this far past the island's rim, and its size. A pier's is around its end, so big that the
 * ship can turn any way outside it without its bow or stern reaching the pier.
 */
const BARGE_ROUND = { out: 5, radius: 16.2 };
const PIER_ROUND = 7;
/** The path's points, how often they're smoothed, and how far past a round's edge they're pushed. */
const POINTS = 26;
const PASSES = 90;
const MARGIN = 0.2;

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t];
/** That far from the middle of an island, on the side of its pier or its barge. */
const beside = ([x, , z]: Vec3, angle: number, far: number): Vec3 => {
  const [atX, atZ] = toward([x, z], angle, far);
  return [atX, 0, atZ];
};

/**
 * What the ship sails around. A barge counts while it's under water too: it may come up. Land comes last, so where two
 * rounds meet the ship keeps off the land first.
 */
export function keepOut({ nodes, controlPlane, pods, raft }: SceneLayout): Round[] {
  return [
    // The raft is there only for a project with no node.
    ...(pods.some(({ node }) => !node) ? [{ at: raft, radius: BARGE_ROUND.radius }] : []),
    ...nodes.flatMap(({ position, radius, pier, barge }) => [
      ...(barge
        ? [{ at: beside(position, barge.angle, radius + BARGE_ROUND.out), radius: BARGE_ROUND.radius }]
        : []),
      ...(pier ? [{ at: beside(position, pier.angle, REACH.pierTo(radius)), radius: PIER_ROUND }] : []),
    ]),
    ...nodes.map(({ position, radius }) => ({ at: position, radius: radius * CLEAR.island })),
    { at: controlPlane.position, radius: CLEAR.lighthouse },
  ];
}

/** The nearest open water. */
function clearOf(rounds: readonly Round[], from: Vec3): Vec3 {
  let at = from;
  // Twice: out of one round can be into the next.
  for (const { at: middle, radius } of [...rounds, ...rounds]) {
    const far = Math.hypot(at[0] - middle[0], at[2] - middle[2]) || 0.01;
    if (far < radius) at = mix(middle, at, (radius + MARGIN) / far);
  }
  return at;
}

const legs = (path: readonly Vec3[]) =>
  path.slice(1).map(([x, , z], i) => Math.hypot(x - (path[i]?.[0] ?? x), z - (path[i]?.[2] ?? z)));
export const sailLength = (path: readonly Vec3[]): number => legs(path).reduce((sum, leg) => sum + leg, 0);

/** The ways the straight line starts out bent, as shares of its length: around the left or the right of what's ahead. */
const BENDS = [0, 0.4, -0.4];
/** A leg this far from open water went through a round: half of the path was pushed out of each side. */
const CUT = 1.2;

/** Closer than this in open water, both ends are at the same place. */
const NEAR = 1;

/**
 * A path over open water: a straight line, pushed out of every round and smoothed, over and over. A dock lies in its
 * pier's round, so the ship first slides straight off the pier, and slides up to it at the end.
 */
export function sailPath(from: Vec3, to: Vec3, rounds: readonly Round[]): Vec3[] {
  const [first, last] = [clearOf(rounds, from), clearOf(rounds, to)];
  // Back to the pier it was just leaving: no need to go all the way out first.
  if (sailLength([first, last]) < NEAR) return [from, to];
  let best: Vec3[] = [];
  let least = Infinity;
  for (const bend of BENDS) {
    const path = Array.from({ length: POINTS }, (_, i): Vec3 => {
      if (i === POINTS - 1) return last;
      const share = i / (POINTS - 1);
      const [x, y, z] = mix(first, last, share);
      const out = bend * Math.sin(share * Math.PI);
      return i === 0 ? first : [x + (last[2] - first[2]) * out, y, z - (last[0] - first[0]) * out];
    });
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 1; i < POINTS - 1; i++) {
        const middle = mix(path[i - 1] ?? to, path[i + 1] ?? to, 0.5);
        path[i] = clearOf(rounds, mix(path[i] ?? to, middle, 0.5));
      }
    }
    const cuts = path.slice(1).filter((point, i) => {
      const middle = mix(path[i] ?? point, point, 0.5);
      return sailLength([middle, clearOf(rounds, middle)]) > CUT;
    });
    const cost = sailLength(path) + cuts.length * 1000;
    if (cost < least) [best, least] = [path, cost];
  }
  return [...(first === from ? [] : [from]), ...best, ...(last === to ? [] : [to])];
}

/** The least time for each unit of a trip, so the longest ones (#343) move no more than 5.5 units a frame. */
const STEADY = 9.1;
/** The concept's: longer trips take longer, up to a point. */
export const sailMs = (length: number): number =>
  Math.max(Math.min(3600, 900 + 38 * length), length * STEADY);

/** An angle's shortest way round, from -pi to pi. */
const shortWay = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Where the ship is `far` along a path, and which way the path goes there, turning evenly between its points. */
function along(path: readonly Vec3[], far: number): { at: Vec3; heading: number } {
  const lengths = legs(path);
  let left = far;
  let i = 0;
  while (i < lengths.length - 1 && left > (lengths[i] ?? 0)) left -= lengths[i++] ?? 0;
  const leg = (n: number) => {
    const at = Math.min(lengths.length - 1, Math.max(0, n));
    const [a, b] = [path[at], path[at + 1]] as [Vec3, Vec3];
    return { a, b, heading: Math.atan2(a[2] - b[2], b[0] - a[0]) };
  };
  const { a, b, heading } = leg(i);
  const share = Math.min(1, left / Math.max(lengths[i] ?? 0, 0.001));
  // From the middle of one leg to the middle of the next.
  const next = shortWay(leg(share < 0.5 ? i - 1 : i + 1).heading - heading);
  return { at: mix(a, b, share), heading: heading + next * Math.abs(share - 0.5) };
}

/** The island a pod is on. A replica that waits on a barge has none yet: it's by its pod's. */
export function nodeOf(pods: SceneLayout['pods'], name: string | undefined): string | undefined {
  const pod = pods.find(({ slug }) => slug === name);
  return pod?.node ?? pods.find(({ slug }) => slug === pod?.cloneOf)?.node;
}

/** The island the ship belongs at: the pod's you're inside, else the selection's. Undefined is its berth. */
export function portOf(
  { nodes, pods, markers }: Pick<SceneLayout, 'nodes' | 'pods' | 'markers'>,
  selection: Pick<Selection, 'kind' | 'name'> | undefined,
  inside?: string,
): string | undefined {
  if (inside !== undefined) return nodeOf(pods, inside);
  const { kind, name } = selection ?? {};
  if (kind === 'pod') return nodeOf(pods, name);
  if (kind === 'achievement') return markers.find(({ id }) => id === name)?.node;
  return kind === 'node' ? nodes.find((node) => node.name === name)?.name : undefined;
}

export interface Pose {
  at: Vec3;
  heading: number;
}
/**
 * Plans a trip from any spot on the water, however tight, to one of these poses (all at the same place): where the ship
 * is this many ms into it. Undefined if there's no way.
 */
export type Pilot = (
  from: Pose,
  to: readonly Pose[],
) => ((ms: number) => { pose: Pose; done: boolean }) | undefined;

export interface Sailor {
  /** Sets sail for an island's dock, or for the berth, from wherever the ship is; `atOnce` puts it there. */
  go: (port: string | undefined, atOnce?: boolean) => void;
  /** Moves it on by this many ms; true until it lies still. */
  step: (ms: number, reduced: boolean) => boolean;
  at: () => Vec3;
  heading: () => number;
  /**
   * Puts it anywhere, for whoever is at the helm (#329). It's at no port then, so it sails wherever it's sent next, and
   * `pilot` takes it there.
   */
  put: (pose: Pose, pilot: Pilot) => void;
  /** Its trips go around these too, where they are as one starts: the plunger's raft (#367). */
  mind: (afloat: () => readonly Circle[]) => void;
}

/**
 * At an island the ship lies side-on. It turns along the path between these two distances from where it left, and back
 * between the same two before it arrives, so neither end swings into the pier. The concept's bow follows the path a
 * little late instead, which took it over piers and barges.
 */
const SIDE = 2;
const FREE = 14;
/** A pier's slide is shorter than this. */
const SLIDE = 6;

/** The ship's place and heading. Told where to go, it always ends there: nothing else holds its position. */
export function createSailor(layout: SceneLayout): Sailor {
  const rounds = keepOut(layout);
  let afloat: () => readonly Circle[] = () => [];
  let at = layout.ship;
  /** At its berth the bow points at the sunset, as home looks, so the arrival's camera hardly turns (#343). */
  const berthed = Math.atan2(Math.cos(SUNSET), Math.sin(SUNSET));
  let heading = berthed;
  /** Null: anywhere, by hand. */
  let port: string | null | undefined;
  let pilot: Pilot | undefined;
  /** Put somewhere since the last step. */
  let steered = false;
  /** `off` is how far the path's heading is from the one the ship left with, and `side` how far from its last one. */
  let trip:
    | {
        path: Vec3[];
        length: number;
        time: number;
        from: number;
        to: number;
        off: number;
        side: number;
        /** The pilot's trip, which goes its own way. */
        by: ReturnType<Pilot>;
      }
    | undefined;

  const land = () => {
    if (!trip) return;
    at = trip.path.at(-1) ?? at;
    heading = trip.to;
    trip = undefined;
    pilot = undefined;
  };
  return {
    at: () => at,
    heading: () => heading,
    put: (pose, by) => {
      ({ at, heading } = pose);
      trip = undefined;
      port = null;
      pilot = by;
      steered = true;
    },
    mind: (floats) => {
      afloat = floats;
    },
    go: (next, atOnce = false) => {
      if (next !== port) {
        port = next;
        const to = (next === undefined ? undefined : layout.docks[next]) ?? layout.ship;
        // Sent away and back before it moved: it's there.
        trip = undefined;
        if (!sailLength([at, to])) return;
        const island = layout.nodes.find(({ name }) => name === next)?.position;
        // Side-on to its island.
        const turned = island ? Math.atan2(to[0] - island[0], to[2] - island[2]) : berthed;
        const by = pilot?.(
          { at, heading },
          (island ? [turned, turned + Math.PI] : [turned]).map((way) => ({ at: to, heading: way })),
        );
        const path = by
          ? [at, to]
          : sailPath(at, to, [
              // Whichever way it's turned, the bow stays off them.
              ...afloat().map(({ x, z, r }): Round => ({ at: [x, 0, z], radius: r + HULL.bow + 0.6 })),
              ...rounds,
            ]);
        trip = {
          path,
          length: sailLength(path),
          time: 0,
          from: heading,
          to: turned,
          off: 0,
          side: 0,
          by,
        };
      }
      if (atOnce) land();
    },
    step: (ms, reduced) => {
      const moved = steered;
      steered = false;
      if (!trip) return moved;
      trip.time += ms;
      if (trip.by && !reduced) {
        const { pose, done } = trip.by(trip.time);
        ({ at, heading } = pose);
        if (done) [trip, pilot] = [undefined, undefined];
        return !done;
      }
      const done = trip.time / sailMs(trip.length);
      if (reduced || done >= 1) {
        land();
        return false;
      }
      const far = trip.length * easeInOutCubic(done);
      at = along(trip.path, far).at;
      // Sliding off a pier or up to one, the bow keeps to the course.
      const course = along(trip.path, Math.max(SLIDE, Math.min(trip.length - SLIDE, far))).heading;
      const near = (left: number) => Math.min(1, Math.max(0, (FREE - left) / (FREE - SIDE)));
      // The same way round as on the frame before, so it never flips over half a turn.
      trip.off += shortWay(course - trip.from - trip.off);
      const loose = trip.from + trip.off * (1 - near(far));
      // A short trip hardly follows its path: it turns evenly from how the ship lay to how it will lie, and is done a
      // bit before the pier.
      const share = Math.min(1, far / Math.min(FREE, trip.length * 0.8));
      const turn = near(trip.length - far) * share;
      // At a pier either side will do: the one it nearly shows already as it starts to turn.
      if (!trip.side && port && Math.cos(trip.to - loose) < 0) trip.to += Math.PI;
      // Counted only from where the turn starts, or it would unwind every turn of the trip at the dock.
      trip.side = turn && trip.side + shortWay(trip.to - loose - trip.side);
      heading = loose + trip.side * turn;
      return true;
    },
  };
}
