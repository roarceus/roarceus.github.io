import { LIFT_MS } from './lift';
import { easeInOutCubic } from './motion';
import { CRANE } from './places';

/**
 * How an island's crane moves a container (stage-8 #308): the concept's legs and timings. Pure, with no
 * three.js and no layout. A lift's legs add up to `LIFT_MS` (`lift.ts`), which the game's steps wait for.
 */

/** Where the jib points, how far out the hook is, and how high. */
export interface CranePose {
  angle: number;
  reach: number;
  height: number;
}

/** The end of a leg that takes `ms`: the first key only says where the hook starts. */
export interface CraneKey extends CranePose {
  ms: number;
  /** The container hangs on the hook during the leg. */
  carrying: boolean;
  /** The container's size at the end of the leg, as a share of its own: it comes and goes at the pier. */
  size: number;
  /** How far the container is turned at the end of the leg: as on a barge, or not at all. */
  turn?: number;
  /** How far the hook comes in toward the mast halfway through the leg. */
  inward?: number;
}

type Dir = 'in' | 'out';

/** The hook is this far over the bottom of the container it holds. */
export const HOOK = 2.76;
/** Where a crane's hook is until its first lift, on the left side of its island. */
export const PARKED: CranePose = { angle: 0, reach: CRANE.hook.out, height: CRANE.jib - CRANE.hook.drop };
/** The hook's height while the jib swings. */
const UP = CRANE.jib - 1.2;

/** Aims a crane standing at `mast` at a spot. */
export function craneReach(
  mast: { x: number; z: number },
  x: number,
  z: number,
): Pick<CranePose, 'angle' | 'reach'> {
  return {
    angle: Math.atan2(mast.z - z, x - mast.x),
    reach: Math.min(CRANE.reach, Math.hypot(x - mast.x, z - mast.z)),
  };
}

/** A lift from the pier's side of the yard to a place (`in`), or from it (`out`), from where the hook is. */
export function cranePath(
  dir: Dir,
  from: CranePose,
  yard: Pick<CranePose, 'angle' | 'reach'>,
  slot: CranePose,
): CraneKey[] {
  const pier = { ...yard, height: UP };
  const over = { ...slot, height: UP };
  return dir === 'in'
    ? [
        { ...from, ms: 0, carrying: false, size: 0 },
        { ...pier, ms: 300, carrying: false, size: 0 },
        { ...pier, ms: 200, carrying: true, size: 1 },
        { ...over, ms: 550, carrying: true, size: 1 },
        { ...slot, ms: 480, carrying: true, size: 1 },
        { ...over, ms: 220, carrying: false, size: 1 },
      ]
    : [
        { ...from, ms: 0, carrying: false, size: 1 },
        { ...over, ms: 380, carrying: false, size: 1 },
        { ...slot, ms: 300, carrying: false, size: 1 },
        { ...over, ms: 380, carrying: true, size: 1 },
        { ...pier, ms: 480, carrying: true, size: 1 },
        { ...pier, ms: 220, carrying: true, size: 0 },
      ];
}

/** A container for a place further out than this comes in on its way, clear of the landmark beside the quay (#343). */
const CLOSE = 7;
/** When a lift from a barge has its container on the hook, and when that's up, off the barge. */
export const OFF_BARGE = { grip: 680, clear: 1060 };

/** A lift from a barge's deck, where the container stands turned by `turn`, to a place (#308). */
export function bargePath(from: CranePose, deck: CranePose & { turn: number }, slot: CranePose): CraneKey[] {
  const above = { ...deck, height: UP };
  const over = { ...slot, height: UP };
  return [
    { ...from, ms: 0, carrying: false, size: 1, turn: deck.turn },
    { ...above, ms: 380, carrying: false, size: 1 },
    { ...deck, ms: 300, carrying: false, size: 1 },
    { ...above, ms: 380, carrying: true, size: 1 },
    { ...over, ms: 1200, carrying: true, size: 1, inward: Math.max(0, slot.reach - CLOSE) },
    { ...slot, ms: 480, carrying: true, size: 1 },
    { ...over, ms: 220, carrying: false, size: 1 },
  ];
}

/** The crane `ms` into a path. The jib turns the shorter way. */
export function craneAt(path: readonly CraneKey[], ms: number): Required<Omit<CraneKey, 'ms' | 'inward'>> {
  let left = ms;
  for (const [i, { ms: takes, ...to }] of path.entries()) {
    const from = path[i - 1];
    if (from && left < takes) {
      const k = easeInOutCubic(left / takes);
      const turn = to.angle - from.angle;
      return {
        angle: from.angle + Math.atan2(Math.sin(turn), Math.cos(turn)) * k,
        reach: from.reach + (to.reach - from.reach) * k - (to.inward ?? 0) * Math.sin(Math.PI * k),
        height: from.height + (to.height - from.height) * k,
        carrying: to.carrying,
        size: from.size + (to.size - from.size) * k,
        turn: (from.turn ?? 0) + ((to.turn ?? 0) - (from.turn ?? 0)) * k,
      };
    }
    left -= takes;
  }
  const { ms: _, inward: _inward, ...last } = path.at(-1) ?? { ...PARKED, ms: 0, carrying: false, size: 1 };
  return { turn: 0, ...last };
}

/** When the container on top gets out of the crane's way and back: where it goes, and from when to when. */
interface Hop {
  rise: readonly Move[];
  aside: readonly Move[];
}
interface Move {
  from: number;
  to: number;
  start: number;
  end: number;
}
/** Two levels up and a row's width to the front of the yard, clear of the crane and of two containers in front. */
const CLEAR = { rise: 2.05, aside: 2.9 };
const HOPS: Record<Dir, Hop> = {
  // Away before the hook is down, back over the place once the other is up, then down.
  out: {
    rise: [
      { from: 1, to: CLEAR.rise, start: 230, end: 450 },
      { from: CLEAR.rise, to: 0, start: 1050, end: 1450 },
    ],
    aside: [
      { from: 0, to: CLEAR.aside, start: 300, end: 550 },
      { from: CLEAR.aside, to: 0, start: 950, end: 1250 },
    ],
  },
  // Away before the new one comes down, and on top of it once the hook is up again.
  in: {
    rise: [
      { from: 0, to: CLEAR.rise, start: 650, end: 1000 },
      { from: CLEAR.rise, to: 1, start: 1700, end: 2060 },
    ],
    aside: [
      { from: 0, to: CLEAR.aside, start: 850, end: 1150 },
      { from: CLEAR.aside, to: 0, start: 1640, end: 1940 },
    ],
  },
};
/** A lift from a barge sets its container down this much later than one from the pier. */
export const BARGE_LATER = LIFT_MS.barge - LIFT_MS.in;
/** How long the hop takes, from the start of the lift. */
export const HOP_MS: Record<Dir, number> = { out: 1450, in: 2060 };

const moved = (moves: readonly Move[], ms: number): number => {
  let at = moves[0]?.from ?? 0;
  for (const { from, to, start, end } of moves) {
    if (ms >= start) at = ms >= end ? to : from + (to - from) * easeInOutCubic((ms - start) / (end - start));
  }
  return at;
};

/**
 * The container on top of one that's lifted, `ms` into that lift: `rise` in levels over the ground, and how
 * far `aside` toward the front of its yard, in a normal island's units. Straight down and up, it would pass through the
 * other one.
 */
export const hopAside = (dir: Dir, ms: number): { rise: number; aside: number } => ({
  rise: moved(HOPS[dir].rise, ms),
  aside: moved(HOPS[dir].aside, ms),
});
