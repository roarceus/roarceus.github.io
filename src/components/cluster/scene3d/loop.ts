/**
 * Render on demand (stage-4 Task 7, design doc §10): a frame is drawn only after `invalidate()`
 * (and once at the start), several requests in one frame draw once, and nothing is drawn while the
 * tab is hidden. When the tab shows again, a request made while it was hidden draws then. While
 * something moves (4c's motion clock), `draw` returns 'moving' and the next frame follows; while only the
 * sea and the huts' lights do, it returns 'ambient' and draws about 30 times a second (#307), or 'beating' and
 * about 60 while a heartbeat flies (#311); once it returns 'still' the loop is idle again. Once the page swaps out for the next one, nothing draws: the
 * browser needs a quick frame for the view transition's snapshot, and skips the transition without one.
 * A frame that never comes (CI's WebKit can drop one under software WebGL) is drawn half a second later
 * anyway: one lost callback must not leave the scene frozen mid-motion.
 */
/** How long a requested frame may take before it's drawn without the browser. */
const LATE_MS = 500;
/**
 * Between idle motion's frames, whatever the screen can do (ADR 0014, rule 9). A heartbeat crosses the harbor in under
 * a second: at 30 frames it jumped further than it is wide.
 */
const IDLE_MS = { ambient: 1000 / 30, beating: 1000 / 60 };
/** A frame this much early is on time: a screen's ticks jitter, and waiting for the next one would stutter. */
const EARLY_MS = 4;
/**
 * Where a frame takes over `ms`, idle motion waits `times` as long before its next one: software rendering, or
 * an old laptop, would otherwise spend all its time on the sea, and clicks and typing would wait (#307). One
 * long stall (a computer waking up) counts for `most`, so the sea never stands still for long.
 */
const SLOW = { ms: 50, times: 4, most: 500 };

/** What a drawn frame leaves moving: something the visitor started, the harbor by itself (also a heartbeat), or nothing. */
export type Motion = 'still' | 'ambient' | 'beating' | 'moving';

interface Loop {
  /** Something changed: draw on the next frame. */
  invalidate: () => void;
  /** Stop drawing (a fallback to the 2D map) until `resume()`. */
  pause: () => void;
  resume: () => void;
  /** Stop for good and remove the listener. */
  dispose: () => void;
}

interface LoopDeps {
  doc?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  raf?: (fn: FrameRequestCallback) => number;
  caf?: (id: number) => void;
  /**
   * Every animation frame while the loop runs, drawn or not: what the computer can do, where the capped draws
   * don't say. `wasHidden` as in `draw`. `resting` while idle motion waits after a slow frame: these frames
   * draw nothing, so they're quick, and say nothing about the computer.
   */
  onTick?: ((now: number, wasHidden: boolean, resting: boolean) => void) | undefined;
}

export function startLoop(
  /**
   * Gets the frame's time, and whether the tab was hidden since the last frame (`doc.hidden` is already
   * false by then), and whether only idle motion asked for it; returns what still moves.
   */
  draw: (now: number, wasHidden: boolean, idle: boolean) => Motion,
  {
    doc = document,
    win = typeof window === 'undefined' ? undefined : window,
    raf = (fn) => requestAnimationFrame(fn),
    caf = (id) => {
      cancelAnimationFrame(id);
    },
    onTick,
  }: LoopDeps = {},
): Loop {
  let frame: number | undefined;
  let dirty = true;
  let paused = false;
  let disposed = false;
  /** Only idle motion is left: the next frame waits for `due`. */
  let ambient = false;
  let due = 0;
  let drawnAt = 0;
  let ticked: number | undefined;
  /** The longest wait for a frame since the last draw: about what that draw took. */
  let longest = 0;
  let wasHidden = false;
  /** Hidden since the last draw; a tick or more may have passed since. */
  let owed = false;
  let left = false;
  let late: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    if (frame !== undefined || (!dirty && !ambient) || paused || disposed || left || doc.hidden) return;
    const run = (now: number) => {
      clearTimeout(late);
      late = undefined;
      frame = undefined;
      const hid = wasHidden;
      wasHidden = false;
      owed ||= hid;
      const resting = !dirty && longest > SLOW.ms;
      if (ticked !== undefined && !hid) longest = Math.max(longest, Math.min(SLOW.most, now - ticked));
      ticked = now;
      onTick?.(now, hid, resting);
      const rested = longest <= SLOW.ms || now - drawnAt >= SLOW.times * longest;
      if (dirty || (rested && now >= due - EARLY_MS)) {
        const idle = !dirty;
        const hidden = owed;
        dirty = false;
        owed = false;
        drawnAt = now;
        longest = 0;
        const motion = draw(now, hidden, idle);
        ambient = motion === 'ambient' || motion === 'beating';
        const wait = IDLE_MS[motion === 'beating' ? motion : 'ambient'];
        // From when this one was due, not from now, so the jitter doesn't add up; from now after a pause or motion.
        const next = due + wait;
        due = next < now ? now + wait : Math.min(next, now + wait + EARLY_MS);
        // A request made during the draw stays; a moving draw asks for the next frame itself.
        if (motion === 'moving') dirty = true;
      }
      schedule();
    };
    frame = raf(run);
    late = setTimeout(() => {
      if (frame === undefined || doc.hidden) return;
      caf(frame);
      // Drawn without the browser, this frame and the next are no frame rate: the browser held them back
      // (a covered window), and the low frame rate check must not take that for a slow device.
      wasHidden = true;
      run(performance.now());
      wasHidden = true;
    }, LATE_MS);
  };
  const cancel = () => {
    clearTimeout(late);
    late = undefined;
    if (frame === undefined) return;
    caf(frame);
    frame = undefined;
  };
  const onVisibility = () => {
    if (doc.hidden) {
      wasHidden = true;
      cancel();
    } else schedule();
  };
  const onSwap = () => {
    left = true;
    cancel();
  };
  const onShow = (event: Event) => {
    if (!(event as PageTransitionEvent).persisted) return;
    left = false;
    dirty = true;
    schedule();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win?.addEventListener('pageswap', onSwap);
  win?.addEventListener('pageshow', onShow);
  schedule();

  return {
    invalidate: () => {
      dirty = true;
      schedule();
    },
    pause: () => {
      paused = true;
      cancel();
    },
    resume: () => {
      paused = false;
      schedule();
    },
    dispose: () => {
      disposed = true;
      cancel();
      doc.removeEventListener('visibilitychange', onVisibility);
      win?.removeEventListener('pageswap', onSwap);
      win?.removeEventListener('pageshow', onShow);
    },
  };
}
