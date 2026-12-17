/**
 * The low frame rate check (stage-4 Task 12, design doc §10): when the scene moves slower than
 * `below` frames a second over the last `forMs` of motion, `onLow` runs once and the page falls back
 * to the 2D map. Only frames that follow a moving frame count: render-on-demand frames (a hover, a
 * click) aren't a frame rate, and motion in bursts (heartbeats) adds up across the idle gaps. We judge
 * under 25, not 30: Energy Saver and Low Power Mode hold a healthy screen at 30, give or take a frame.
 */

/**
 * A gap over this is slow, and counts for only this much until `STREAK` slow gaps came right before it
 * (#235): a one-off stall (a shader compile) is one slow frame, but at 1 fps every gap is the frame rate.
 */
const STALL = 100;
/** Two, not one: two stalls in a row among fast frames aren't a slow scene. */
const STREAK = 2;

/**
 * Whether a frame counts toward the frame rate: it follows motion, after the boot, with motion on, and
 * the tab wasn't hidden since the frame before it.
 */
export const countsFrame = ({
  moved,
  booted,
  reduced,
  hidden,
}: {
  moved: boolean;
  booted: boolean;
  reduced: boolean;
  hidden: boolean;
}) => moved && booted && !reduced && !hidden;

export function watchFps(onLow: () => void, { below = 25, forMs = 3000 } = {}) {
  const gaps: number[] = [];
  let total = 0;
  /** How many slow gaps in a row; frames that don't count leave it alone, as motion comes in bursts. */
  let slow = 0;
  let last: number | undefined;
  let fired = false;

  return {
    /** A drawn frame at `now`; `counts` when the frame before it moved (and nothing exempts this one). */
    frame(now: number, counts: boolean) {
      const gap = last === undefined ? undefined : now - last;
      last = now;
      if (fired || !counts || gap === undefined) return;
      const counted = slow < STREAK ? Math.min(gap, STALL) : gap;
      slow = gap > STALL ? slow + 1 : 0;
      gaps.push(counted);
      total += counted;
      // Keep just enough of the most recent frames to cover the window.
      for (let oldest = gaps[0]; oldest !== undefined && total - oldest >= forMs; oldest = gaps[0]) {
        total -= oldest;
        gaps.shift();
      }
      if (total >= forMs && (gaps.length * 1000) / total < below) {
        fired = true;
        onLow();
      }
    },
  };
}

/**
 * How sharp the scene draws (#304): a slow scene draws fewer pixels before it would fall back. After `frames`
 * moving frames in a row each over `slowMs` apart, the pixel ratio's scale drops by a quarter, down to half.
 * It never comes back up for that scene: going sharp again would only make it slow again.
 */
export function sharpness({ slowMs = 50, frames = 3, floor = 0.5, step = 0.25 } = {}) {
  let scale = 1;
  let slow = 0;
  let last: number | undefined;
  return {
    scale: () => scale,
    /** A frame drawn at `now`; `moving` when it follows motion. The new scale when it changes. */
    frame(now: number, moving: boolean): number | undefined {
      const gap = last === undefined ? undefined : now - last;
      last = moving ? now : undefined;
      if (gap === undefined) return undefined;
      if (gap <= slowMs) {
        slow = 0;
        return undefined;
      }
      if (++slow < frames || scale <= floor) return undefined;
      slow = 0;
      scale = Math.max(floor, scale - step);
      return scale;
    },
  };
}
