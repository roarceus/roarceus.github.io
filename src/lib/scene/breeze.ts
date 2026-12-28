/**
 * A breeze that crosses the harbor now and then (stage-8 #371): when one comes, how hard it blows, and the way of its
 * streaks. Pure; `scene3d/air.ts` draws it, and the wind swells with its gust (`sound.ts`).
 */

/** Seconds between two, the longest before the first, and how long one takes. */
export const WAITS = { least: 25, most: 70, first: 25 };
export const LASTS = 5;
/** How far to a side one crosses, as a share of its length: never in the middle, where a curl would ring the lamp. */
const SHIFT = { least: 0.05, most: 0.12 };

/** One streak: how high and how far away, as shares of its length, when it starts, how long it is, and if it curls. */
interface Streak {
  up: number;
  away: number;
  late: number;
  long: number;
  curls: boolean;
}
export const STREAKS: readonly Streak[] = [
  { up: 0.01, away: 0, late: 0, long: 0.36, curls: true },
  { up: 0.06, away: -0.08, late: 0.12, long: 0.26, curls: false },
  { up: -0.07, away: 0.14, late: 0.06, long: 0.3, curls: false },
  { up: 0.1, away: -0.14, late: 0.2, long: 0.3, curls: true },
];
/** Pieces of a streak, and what part of them its curl gets, which is this much of its way. */
const PIECES = { plain: 16, curls: 48 };
const CURL = { from: 0.36, takes: 0.24, first: 0.2, last: 0.85 };

export interface Bend {
  /** From -0.5 to 0.5 across, and up; `along` is the share of the way, and `head` where it goes from there. */
  x: number;
  y: number;
  along: number;
  head: number;
}

/** A streak's way, drawn by its heading so that a curl is as smooth as the rest: a slow wave, and a whole turn in it. */
export function streakPath({ up, curls }: Streak): Bend[] {
  const pieces = curls ? PIECES.curls : PIECES.plain;
  const from = CURL.from + up * 1.2;
  const { takes, first, last } = CURL;
  const along = (i: number) => {
    const share = i / pieces;
    if (!curls) return share;
    if (share < first) return (share / first) * from;
    if (share < last) return from + ((share - first) / (last - first)) * takes;
    return from + takes + ((share - last) / (1 - last)) * (1 - from - takes);
  };
  const path: Bend[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i <= pieces; i++) {
    const at = along(i);
    const k = Math.min(1, Math.max(0, (at - from) / takes));
    const head = 0.2 * Math.sin(at * 6.5 + up * 170) + (curls ? 2 * Math.PI * k * k * (3 - 2 * k) : 0);
    path.push({ x, y, along: at, head });
    const step = along(i + 1) - at;
    x += Math.cos(head) * step;
    y += Math.sin(head) * step;
  }
  const wide = path.at(-1)?.x ?? 1;
  return path.map((bend) => ({ ...bend, x: bend.x / wide - 0.5, y: bend.y / wide + up }));
}

export interface Breeze {
  /** Goes on by this many seconds. While it's not `free` none starts, but one on its way goes on. */
  step: (dt: number, free: boolean) => void;
  /** Starts one now. */
  blow: () => void;
  /** None at all, and the wait starts over. */
  rest: () => void;
  /** How much of it is over, from 0 to 1, or nothing while there's none. */
  share: () => number | undefined;
  /** How hard it blows, from 0 to 1. */
  gust: () => number;
  /** How far to the side this one crosses, as a share of its length. */
  shift: () => number;
}

export function createBreeze(random: () => number = Math.random): Breeze {
  const { least, most, first } = WAITS;
  let wait = first * (0.4 + 0.6 * random());
  let since: number | undefined;
  let shift = 0;
  const pause = () => {
    since = undefined;
    wait = least + (most - least) * random();
  };
  const share = () => (since === undefined ? undefined : since / LASTS);
  const blow = () => {
    since = 0;
    const off = SHIFT.least + (SHIFT.most - SHIFT.least) * random();
    shift = random() < 0.5 ? -off : off;
  };
  return {
    step: (dt, free) => {
      if (since !== undefined) {
        since += dt;
        if (since >= LASTS) pause();
        return;
      }
      wait -= dt;
      if (wait <= 0 && free) blow();
    },
    blow,
    rest: () => {
      if (since !== undefined) pause();
    },
    share,
    gust: () => Math.sin((share() ?? 0) * Math.PI) ** 1.2,
    shift: () => shift,
  };
}
