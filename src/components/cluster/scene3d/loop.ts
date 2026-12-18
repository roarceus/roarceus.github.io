/**
 * Render on demand (stage-4 Task 7, design doc §10): a frame is drawn only after `invalidate()`
 * (and once at the start), several requests in one frame draw once, and nothing is drawn while the
 * tab is hidden. When the tab shows again, a request made while it was hidden draws then. While
 * something moves (4c's motion clock), `draw` returns true and the next frame follows; once it
 * returns false the loop is idle again. Once the page swaps out for the next one, nothing draws: the
 * browser needs a quick frame for the view transition's snapshot, and skips the transition without one.
 * A frame that never comes (CI's WebKit can drop one under software WebGL) is drawn half a second later
 * anyway: one lost callback must not leave the scene frozen mid-motion.
 */
/** How long a requested frame may take before it's drawn without the browser. */
const LATE_MS = 500;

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
}

export function startLoop(
  /**
   * Gets the frame's time, and whether the tab was hidden since the last frame (`doc.hidden` is already
   * false by then); returns true while something still moves.
   */
  draw: (now: number, wasHidden: boolean) => boolean,
  {
    doc = document,
    win = typeof window === 'undefined' ? undefined : window,
    raf = (fn) => requestAnimationFrame(fn),
    caf = (id) => {
      cancelAnimationFrame(id);
    },
  }: LoopDeps = {},
): Loop {
  let frame: number | undefined;
  let dirty = true;
  let paused = false;
  let disposed = false;
  let wasHidden = false;
  let left = false;
  let late: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    if (frame !== undefined || !dirty || paused || disposed || left || doc.hidden) return;
    const run = (now: number) => {
      clearTimeout(late);
      late = undefined;
      frame = undefined;
      dirty = false;
      const hid = wasHidden;
      wasHidden = false;
      // A request made during the draw stays; a moving draw asks for the next frame itself.
      if (draw(now, hid)) dirty = true;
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
