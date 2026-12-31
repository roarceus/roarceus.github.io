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

/** More frames than a browser lets wait for the GPU: past this the driver doesn't answer. */
const UNANSWERED = 30;

/**
 * A frame the GPU works on for longer than this makes the next one wait (#411): Chrome let up to seven of software graphics'
 * frames wait in line, and the page's next question to WebGL stood still behind all of them. A driver that doesn't answer
 * holds nothing up for longer than `most`.
 */
const HOLD_MS = { over: 100, most: 5000 };

/**
 * What each drawn frame took (#382), whoever was slow: the page, or the GPU, which draws apart from it. The
 * browser's own frames can't say: at rest the scene draws at most every second one, a slow GPU lets a few wait,
 * and the page gets quick, empty frames in between. So a fence goes in after each draw, and says when the GPU got there.
 */
export function frameCosts(
  gl: Pick<
    WebGL2RenderingContext,
    | 'fenceSync'
    | 'getSyncParameter'
    | 'deleteSync'
    | 'SYNC_GPU_COMMANDS_COMPLETE'
    | 'SYNC_STATUS'
    | 'SIGNALED'
  >,
) {
  /** `wait` is the longest between two of the browser's frames before the next draw, `done` when the GPU was. */
  const sent: { sync: WebGLSync; at: number; moved: boolean; wait: number; done?: number }[] = [];
  /** The browser's last frame, when the GPU was done with the frame before, and the sum of all costs. */
  let last = 0;
  let free = 0;
  let total = 0;
  /** The GPU took long for the last frame it finished, and when that was. */
  let slow = false;
  let finished = 0;
  return {
    /** Whether the next frame should wait for the GPU, as of the last `tick`. */
    holds(now: number): boolean {
      const first = sent.find(({ done }) => done === undefined);
      if (!first) return false;
      const waited = now - first.at;
      return waited < HOLD_MS.most && (slow || waited > HOLD_MS.over);
    },
    /** After drawing the frame of `now`; `moved` when something still moves after it. */
    drawn(now: number, moved: boolean) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) sent.push({ sync, at: now, moved, wait: 0 });
    },
    /**
     * Each of the browser's frames, before drawing. Calls `each` for every drawn frame that's over now, on a clock
     * on which it took as long as since the call before, and with whether it was motion, seen all the way.
     */
    tick(now: number, hidden: boolean, each: (at: number, moved: boolean) => void) {
      const latest = sent.at(-1);
      if (latest) latest.wait = Math.max(latest.wait, now - last);
      for (const frame of sent) {
        if (frame.done !== undefined) continue;
        if (gl.getSyncParameter(frame.sync, gl.SYNC_STATUS) !== gl.SIGNALED) break;
        // At some point since the browser's last frame: from then, or a fast GPU on a slow screen looks slow.
        frame.done = Math.max(frame.at, last);
        slow = frame.done - Math.max(frame.at, finished) > HOLD_MS.over;
        finished = frame.done;
      }
      // A frame that's half a second late counts as hidden, since a covered window gets none (`loop.ts`). A GPU
      // that still works on the last one isn't covered, it's slow.
      const drop = (hidden && latest?.done !== undefined) || sent.length > UNANSWERED;
      for (
        let next = sent[0];
        next && (drop || (next !== latest && next.done !== undefined));
        next = sent[0]
      ) {
        sent.shift();
        gl.deleteSync(next.sync);
        const start = Math.max(next.at, free);
        free = next.done ?? last;
        // Software graphics say they're done at once, and hold up the browser's next frames instead.
        total += Math.max(next.wait, free - start);
        each(total, next.moved && !drop);
      }
      last = now;
    },
  };
}

/**
 * Whether a frame counts toward the frame rate: something moved in it, after the arrival, with motion on, and the whole
 * harbor was there. Its last parts load while it already shows, which is slow on a good computer too (#315).
 * `frameCosts` leaves out what a hidden tab held up.
 */
export const countsFrame = ({
  moved,
  arrived,
  reduced,
}: {
  moved: boolean;
  /** The arrival is over, and the whole harbor is there. */
  arrived: boolean;
  reduced: boolean;
}) => moved && arrived && !reduced;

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
      last = now;
      if (!moving || gap === undefined) return undefined;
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
