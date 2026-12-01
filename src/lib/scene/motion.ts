/**
 * The scene's motion clock (stage-4 Task 9, 4c): tweens advanced by the drawn frames' time, so the
 * render-on-demand loop keeps drawing only while one runs. Pure: no three.js, no DOM. Under reduced
 * motion (design doc §12) a tween lands on its end state as it is added, so nothing ever moves.
 */

/** Slow at both ends: the camera glide's curve. */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

interface Tween {
  /** In milliseconds. */
  duration: number;
  /** Defaults to `easeInOutCubic`. */
  ease?: (t: number) => number;
  /** Called each frame with the eased progress, from 0 to 1 (always 1 on the last call). */
  apply: (k: number) => void;
}

export interface Clock {
  /** Starts on the next frame; returns a cancel that leaves things where they are. */
  add: (tween: Tween) => () => void;
  /** Advances every tween to `now` (a frame's time); returns whether any still runs. */
  step: (now: number) => boolean;
  /** Puts every running tween on its end state (reduced motion turned on mid-motion). */
  finish: () => void;
  /** Whether a tween runs: the loop's "keep drawing", and 4e's "this frame counts". */
  active: () => boolean;
}

interface Running extends Tween {
  start: number | undefined;
}

export function createClock({ reduced }: { reduced: () => boolean }): Clock {
  let running: Running[] = [];
  const remove = (tween: Running) => {
    running = running.filter((other) => other !== tween);
  };

  return {
    add: (tween) => {
      if (reduced()) {
        tween.apply(1);
        return () => undefined;
      }
      const entry: Running = { ...tween, start: undefined };
      running = [...running, entry];
      return () => {
        remove(entry);
      };
    },
    step: (now) => {
      // Tweens added while this frame applies wait for the next one.
      for (const tween of running) {
        tween.start ??= now;
        const t = tween.duration <= 0 ? 1 : Math.min(1, (now - tween.start) / tween.duration);
        const ease = tween.ease ?? easeInOutCubic;
        tween.apply(t === 1 ? 1 : ease(t));
        if (t === 1) remove(tween);
      }
      return running.length > 0;
    },
    finish: () => {
      const ending = running;
      running = [];
      for (const tween of ending) tween.apply(1);
    },
    active: () => running.length > 0,
  };
}
