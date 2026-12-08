/**
 * The low frame rate check (stage-4 Task 12, design doc §10): when the scene moves slower than
 * `below` frames a second over the last `forMs` of motion, `onLow` runs once and the page falls back
 * to the 2D map. Only frames that follow a moving frame count: render-on-demand frames (a hover, a
 * click) aren't a frame rate, and motion in bursts (heartbeats) adds up across the idle gaps. We judge
 * under 25, not 30: Energy Saver and Low Power Mode hold a healthy screen at 30, give or take a frame.
 */

/** A longer gap is a hidden tab, not frame time. */
const MAX_GAP = 1000;
/** One gap counts for at most this: a one-off stall (a shader compile) is one slow frame, not a slow scene. */
const STALL = 100;

/** Whether a frame counts toward the frame rate: it follows motion, after the boot, with motion on. */
export const countsFrame = ({
  moved,
  booted,
  reduced,
}: {
  moved: boolean;
  booted: boolean;
  reduced: boolean;
}) => moved && booted && !reduced;

export function watchFps(onLow: () => void, { below = 25, forMs = 3000 } = {}) {
  const gaps: number[] = [];
  let total = 0;
  let last: number | undefined;
  let fired = false;

  return {
    /** A drawn frame at `now`; `counts` when the frame before it moved (and nothing exempts this one). */
    frame(now: number, counts: boolean) {
      const gap = last === undefined ? undefined : now - last;
      last = now;
      if (fired || !counts || gap === undefined || gap > MAX_GAP) return;
      const counted = Math.min(gap, STALL);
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
