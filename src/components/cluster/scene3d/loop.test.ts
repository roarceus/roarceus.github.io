import { afterEach, describe, expect, it, vi } from 'vitest';

import { startLoop } from './loop';

/** A document whose `hidden` we flip, and a frame queue we flush by hand. */
function setup(draw: (now: number, wasHidden: boolean) => boolean = vi.fn(() => false)) {
  let hidden = false;
  const listeners = new Set<() => void>();
  const doc = {
    get hidden() {
      return hidden;
    },
    addEventListener: vi.fn((_: string, fn: () => void) => listeners.add(fn)),
    removeEventListener: vi.fn((_: string, fn: () => void) => listeners.delete(fn)),
  };
  let frames: FrameRequestCallback[] = [];
  const raf = vi.fn((fn: FrameRequestCallback) => frames.push(fn));
  const caf = vi.fn((id: number) => {
    frames[id - 1] = () => undefined;
  });
  const loop = startLoop(draw, { doc, raf, caf });
  return {
    loop,
    draw,
    flush: (now = 0) => {
      const due = frames;
      frames = [];
      due.forEach((fn) => {
        fn(now);
      });
    },
    setHidden: (value: boolean) => {
      hidden = value;
      listeners.forEach((fn) => {
        fn();
      });
    },
    listeners,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('startLoop', () => {
  it('draws once at the start, then only when asked', () => {
    const { draw, flush, loop } = setup();
    flush();
    expect(draw).toHaveBeenCalledOnce();
    flush();
    expect(draw).toHaveBeenCalledOnce();
    loop.invalidate();
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('merges several requests in one frame into one draw', () => {
    const { draw, flush, loop } = setup();
    flush();
    loop.invalidate();
    loop.invalidate();
    loop.invalidate();
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('draws nothing while the tab is hidden, and catches up once when it shows', () => {
    const { draw, flush, loop, setHidden } = setup();
    flush();
    setHidden(true);
    loop.invalidate();
    loop.invalidate();
    flush();
    expect(draw).toHaveBeenCalledOnce();
    setHidden(false);
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('cancels a frame already asked for when the tab hides', () => {
    const { draw, flush, loop, setHidden } = setup();
    flush();
    loop.invalidate();
    setHidden(true);
    flush();
    expect(draw).toHaveBeenCalledOnce();
  });

  it('stays still after pause until resume', () => {
    const { draw, flush, loop, setHidden } = setup();
    flush();
    loop.pause();
    loop.invalidate();
    setHidden(true);
    setHidden(false);
    flush();
    expect(draw).toHaveBeenCalledOnce();
    loop.resume();
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('never draws again after dispose, and removes its listener', () => {
    const { draw, flush, loop, listeners } = setup();
    loop.invalidate();
    loop.dispose();
    flush();
    loop.invalidate();
    loop.resume();
    flush();
    expect(draw).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('passes the frame time and keeps drawing while the draw says something still moves', () => {
    let moving = 2;
    const times: number[] = [];
    const { flush } = setup((now) => {
      times.push(now);
      return moving-- > 0;
    });
    flush(10);
    flush(20);
    flush(30);
    flush(40);
    expect(times).toEqual([10, 20, 30]);
  });

  it('stops a moving loop while the tab is hidden and picks it up when it shows', () => {
    const draw = vi.fn(() => true);
    const { flush, setHidden } = setup(draw);
    flush();
    setHidden(true);
    flush();
    expect(draw).toHaveBeenCalledTimes(1);
    setHidden(false);
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('tells the first draw after the tab was hidden, and only that one', () => {
    const hid: boolean[] = [];
    const { flush, setHidden } = setup((_, wasHidden) => {
      hid.push(wasHidden);
      return true;
    });
    flush();
    setHidden(true);
    setHidden(false);
    flush();
    flush();
    expect(hid).toEqual([false, true, false]);
  });
});

describe('startLoop while the page leaves', () => {
  /** A window whose events we fire by name. */
  function leaving() {
    const handlers = new Map<string, (event: Event) => void>();
    const win = {
      addEventListener: vi.fn((name: string, fn: (event: Event) => void) => handlers.set(name, fn)),
      removeEventListener: vi.fn((name: string) => handlers.delete(name)),
    };
    let frames: FrameRequestCallback[] = [];
    const draw = vi.fn(() => true);
    const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const loop = startLoop(draw, {
      doc,
      win,
      raf: (fn) => frames.push(fn),
      caf: (id) => {
        frames[id - 1] = () => undefined;
      },
    });
    const flush = () => {
      const due = frames;
      frames = [];
      due.forEach((fn) => {
        fn(0);
      });
    };
    const fire = (name: string, event: object = {}) => handlers.get(name)?.(event as Event);
    return { loop, draw, flush, fire, handlers };
  }

  it('stops drawing once the page swaps out, so its snapshot is quick', () => {
    const { draw, flush, fire } = leaving();
    flush();
    expect(draw).toHaveBeenCalledTimes(1);
    fire('pageswap');
    flush();
    flush();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('draws again when the page comes back from the back-forward cache', () => {
    const { draw, flush, fire } = leaving();
    fire('pageswap');
    flush();
    fire('pageshow', { persisted: true });
    flush();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('removes its window listeners when disposed', () => {
    const { loop, handlers } = leaving();
    loop.dispose();
    expect(handlers.size).toBe(0);
  });
});

describe('startLoop when the browser drops a frame', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws anyway half a second after a frame it asked for never came', () => {
    vi.useFakeTimers();
    const draw = vi.fn(() => false);
    const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    // A browser that takes the request and never calls back (CI's WebKit under software WebGL).
    startLoop(draw, { doc, raf: () => 1, caf: vi.fn() });
    vi.advanceTimersByTime(499);
    expect(draw).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(draw).toHaveBeenCalledOnce();
  });

  it('keeps moving on its own while frames stay away, and stops when nothing moves', () => {
    vi.useFakeTimers();
    let moves = 3;
    const draw = vi.fn(() => --moves > 0);
    const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    startLoop(draw, { doc, raf: () => 1, caf: vi.fn() });
    vi.advanceTimersByTime(5000);
    expect(draw).toHaveBeenCalledTimes(3);
  });

  it("marks a frame it drew without the browser, and the next, as after a pause: they're no frame rate", () => {
    vi.useFakeTimers();
    const calls: boolean[] = [];
    const frames: FrameRequestCallback[] = [];
    const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    startLoop(
      (_now, paused) => {
        calls.push(paused);
        return calls.length < 3;
      },
      { doc, raf: (fn) => frames.push(fn), caf: vi.fn() },
    );
    // The browser holds the first frame back (a covered window): drawn late, and the browser's is dropped.
    vi.advanceTimersByTime(500);
    expect(frames).toHaveLength(2);
    // Then it sends frames again.
    frames[1]?.(1016);
    frames[2]?.(1032);
    expect(calls).toEqual([true, true, false]);
  });

  it('waits for no frame while the tab is hidden', () => {
    vi.useFakeTimers();
    const draw = vi.fn(() => false);
    const doc = { hidden: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    startLoop(draw, { doc, raf: () => 1, caf: vi.fn() });
    vi.advanceTimersByTime(5000);
    expect(draw).not.toHaveBeenCalled();
  });
});
