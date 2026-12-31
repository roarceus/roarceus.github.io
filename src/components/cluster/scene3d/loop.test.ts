import { afterEach, describe, expect, it, vi } from 'vitest';

import { fences } from '../../../../tests/support/fences';
import { frameCosts, sharpness, watchFps } from './fps';
import { startLoop, type Motion } from './loop';

/** A document whose `hidden` we flip, and a frame queue we flush by hand. */
function setup(
  draw: (now: number, idle: boolean) => Motion = vi.fn((): Motion => 'still'),
  onTick?: (now: number, wasHidden: boolean) => void,
  holds?: (now: number) => boolean,
) {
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
  const loop = startLoop(draw, { doc, raf, caf, onTick, holds });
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

  it('waits with a frame while the graphics are still busy with the last one, and draws it after (#411)', () => {
    let busy = false;
    const { draw, flush, loop } = setup(undefined, undefined, () => busy);
    flush();
    busy = true;
    loop.invalidate();
    flush();
    flush();
    expect(draw).toHaveBeenCalledOnce();
    busy = false;
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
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
      return moving-- > 0 ? 'moving' : 'still';
    });
    flush(10);
    flush(20);
    flush(30);
    flush(40);
    expect(times).toEqual([10, 20, 30]);
  });

  it('stops a moving loop while the tab is hidden and picks it up when it shows', () => {
    const draw = vi.fn((): Motion => 'moving');
    const { flush, setHidden } = setup(draw);
    flush();
    setHidden(true);
    flush();
    expect(draw).toHaveBeenCalledTimes(1);
    setHidden(false);
    flush();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('tells the first tick after the tab was hidden, and only that one', () => {
    const hid: boolean[] = [];
    const { flush, setHidden } = setup(
      () => 'moving',
      (_, wasHidden) => hid.push(wasHidden),
    );
    flush();
    setHidden(true);
    setHidden(false);
    flush();
    flush();
    expect(hid).toEqual([false, true, false]);
  });
});

describe('startLoop while only the sea moves (#307)', () => {
  /** Runs `seconds` of ticks at `rate` a second, from 1 s on; returns how many frames it drew. */
  function idle(rate: number, seconds: number, motion: Motion = 'ambient') {
    const draw = vi.fn((): Motion => motion);
    const ticks: number[] = [];
    const { flush, loop } = setup(draw, (now) => ticks.push(now));
    for (let i = 0; i < rate * seconds; i++) flush(1000 + (i * 1000) / rate);
    return { draw, flush, loop, ticks };
  }

  it.each([60, 75, 120, 144, 240])('draws about 30 times a second on a %i Hz screen', (rate) => {
    const { draw } = idle(rate, 10);
    expect(draw.mock.calls.length / 10).toBeLessThanOrEqual(31);
    expect(draw.mock.calls.length / 10).toBeGreaterThanOrEqual(28);
  });

  it('draws every frame of a 30 Hz screen, and never skips one over a few milliseconds of jitter', () => {
    expect(idle(30, 4).draw).toHaveBeenCalledTimes(120);
    const draw = vi.fn((): Motion => 'ambient');
    const { flush } = setup(draw);
    for (let i = 0; i < 240; i++) flush(1000 + (i * 1000) / 60 + (i % 3) - 1);
    expect(draw.mock.calls.length).toBeGreaterThanOrEqual(118);
  });

  it.each([60, 75, 120, 144, 240])('draws a heartbeat about 60 times a second on a %i Hz screen', (rate) => {
    const { draw } = idle(rate, 10, 'beating');
    expect(draw.mock.calls.length / 10).toBeLessThanOrEqual(61);
    expect(draw.mock.calls.length / 10).toBeGreaterThanOrEqual(55);
  });

  it('slows down again once the heartbeat lands', () => {
    let motion: Motion = 'beating';
    const draw = vi.fn((): Motion => motion);
    const { flush } = setup(draw);
    for (let i = 0; i < 60; i++) flush(1000 + (i * 1000) / 60);
    motion = 'ambient';
    flush(2000);
    draw.mockClear();
    for (let i = 1; i <= 60; i++) flush(2000 + (i * 1000) / 60);
    expect(draw.mock.calls.length).toBeLessThanOrEqual(31);
  });

  it('draws every tick while something else moves', () => {
    expect(idle(60, 2, 'moving').draw).toHaveBeenCalledTimes(120);
  });

  it('goes on at its own pace right after something else moved', () => {
    let motion: Motion = 'moving';
    const draw = vi.fn((): Motion => motion);
    const { flush } = setup(draw);
    for (let i = 0; i < 120; i++) flush(1000 + (i * 1000) / 60);
    motion = 'ambient';
    flush(3000);
    draw.mockClear();
    for (let i = 1; i <= 60; i++) flush(3000 + (i * 1000) / 60);
    expect(draw.mock.calls.length).toBeGreaterThanOrEqual(29);
    expect(draw.mock.calls.length).toBeLessThanOrEqual(31);
  });

  it('ticks on every animation frame, drawn or not', () => {
    const { ticks, draw } = idle(60, 1);
    expect(ticks).toHaveLength(60);
    expect(draw.mock.calls.length).toBeLessThan(32);
  });

  it('draws a request at once, and says which draws only the sea asked for', () => {
    const { draw, flush, loop } = idle(60, 1);
    const before = draw.mock.calls.length;
    flush(5000);
    loop.invalidate();
    flush(5001);
    expect(draw.mock.calls.length).toBe(before + 2);
    expect(draw.mock.calls.slice(-2)).toEqual([
      [5000, true],
      [5001, false],
    ]);
  });

  it('draws in the same frame what a tick asks for', () => {
    const draw = vi.fn((): Motion => 'ambient');
    let ask: () => void = () => undefined;
    const { flush, loop } = setup(draw, (now) => {
      if (now === 1010) ask();
    });
    ask = loop.invalidate;
    flush(1000);
    flush(1010);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  describe('on a computer where each draw takes long (#307)', () => {
    /** A frame that follows a draw comes `cost` ms later, any other 16 ms later, for `seconds`. */
    function slow(cost: number, seconds: number) {
      const onLow = vi.fn();
      const fps = watchFps(onLow);
      const sharp = sharpness();
      let draws = 0;
      // Each draw is over by the time the next frame comes, as where the page itself draws it.
      const costs = frameCosts(fences(() => true));
      const { flush } = setup(
        (now) => {
          draws++;
          costs.drawn(now, true);
          return 'ambient';
        },
        (now, hid) => {
          costs.tick(now, hid, (at, moved) => {
            sharp.frame(at, moved);
            fps.frame(at, moved);
          });
        },
      );
      let now = 1000;
      let seen = 0;
      while (now < 1000 + seconds * 1000) {
        const gap = draws > seen ? cost : 16;
        seen = draws;
        flush((now += gap));
      }
      return { onLow, draws, sharp };
    }

    it('leaves the page most of the time: idle motion takes a quarter of it at most', () => {
      const { draws } = slow(200, 20);
      expect((draws * 200) / 20_000).toBeLessThanOrEqual(0.26);
      expect(draws).toBeGreaterThan(15);
    });

    it('still draws fewer pixels, then falls back, though the frames in between are quick', () => {
      const { onLow, sharp } = slow(200, 20);
      expect(sharp.scale()).toBe(0.5);
      expect(onLow).toHaveBeenCalledOnce();
    });

    it('holds nothing back while frames come in time', () => {
      expect(slow(40, 10).draws).toBeGreaterThan(170);
      expect(slow(40, 10).onLow).not.toHaveBeenCalled();
    });
  });

  describe('on a slow GPU, which draws apart from the page and lets frames queue up (#382)', () => {
    /** Idle motion for `seconds` on a screen of `rate` Hz whose GPU takes `ms` a frame. */
    function slowed(ms: number, rate: number, seconds: number, motion: Motion = 'beating') {
      const onLow = vi.fn();
      const fps = watchFps(onLow);
      const sharp = sharpness();
      let now = 1000;
      let before = now;
      /** When the GPU is done with each frame it was given. */
      const done: number[] = [];
      const costs = frameCosts(
        fences((frame) => {
          return (done[frame] ?? Infinity) < now;
        }),
      );
      const { flush } = setup(
        (at) => {
          done.push(Math.max(at, done.at(-1) ?? 0) + ms);
          costs.drawn(at, true);
          return motion;
        },
        (at, hid) => {
          // The loop calls a frame hidden that came over half a second late: a covered window looks the same.
          const late = at - before > 500;
          before = at;
          costs.tick(at, hid || late, (when, moved) => {
            sharp.frame(when, moved);
            fps.frame(when, moved);
          });
        },
      );
      while (now < 1000 + seconds * 1000 && !onLow.mock.calls.length) {
        // The browser gives the page no frame while four wait.
        const full = done.at(-4) ?? 0;
        do now += 1000 / rate;
        while (now < full);
        flush(now);
      }
      return { onLow, sharp, seconds: (now - 1000) / 1000 };
    }

    it.each([60, 144])('falls back at 20, 10, and 2 frames a second on a %i Hz screen', (rate) => {
      for (const ms of [50, 100, 500])
        for (const motion of ['ambient', 'beating', 'moving'] as const) {
          const { onLow, sharp, seconds } = slowed(ms, rate, 20, motion);
          expect(onLow, `${String(ms)} ms, ${motion}`).toHaveBeenCalledOnce();
          expect(seconds).toBeLessThan(15);
          if (ms > 50) expect(sharp.scale()).toBe(0.5);
        }
    });

    it.each([30, 60, 144])('stays in 3D on a %i Hz screen whose GPU keeps up, or nearly', (rate) => {
      for (const ms of [2, 10, 26])
        for (const motion of ['ambient', 'beating', 'moving'] as const)
          expect(slowed(ms, rate, 30, motion).onLow, `${String(ms)} ms, ${motion}`).not.toHaveBeenCalled();
    });
  });

  describe('with the frame rate check on its ticks (Review Focus 3)', () => {
    /** Ticks at `rate` for `seconds`, all of them idle motion. */
    function watched(rate: number, seconds: number, between?: (i: number) => void) {
      const onLow = vi.fn();
      const fps = watchFps(onLow);
      let moved = false;
      const { flush, setHidden } = setup(
        () => {
          moved = true;
          return 'ambient';
        },
        (now, hid) => {
          fps.frame(now, moved && !hid);
        },
      );
      let now = 1000;
      for (let i = 0; i < rate * seconds; i++) {
        between?.(i);
        flush((now += 1000 / rate));
      }
      return { onLow, setHidden };
    }

    it.each([30, 60, 144])('never calls a healthy %i Hz screen slow', (rate) => {
      expect(watched(rate, 20).onLow).not.toHaveBeenCalled();
    });

    it('calls a computer that only manages 10 frames a second slow, once', () => {
      expect(watched(10, 3).onLow).not.toHaveBeenCalled();
      expect(watched(10, 20).onLow).toHaveBeenCalledOnce();
    });

    it('never counts the time the tab was hidden', () => {
      const onLow = vi.fn();
      const fps = watchFps(onLow);
      const { flush, setHidden } = setup(
        () => 'ambient',
        (now, hid) => {
          fps.frame(now, !hid);
        },
      );
      for (let i = 0; i < 20; i++) {
        setHidden(true);
        setHidden(false);
        flush(1000 + i * 60_000);
        flush(1016 + i * 60_000);
      }
      expect(onLow).not.toHaveBeenCalled();
    });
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
    const draw = vi.fn((): Motion => 'moving');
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
    const draw = vi.fn((): Motion => 'still');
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
    const draw = vi.fn((): Motion => (--moves > 0 ? 'moving' : 'still'));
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
    startLoop(() => (calls.length < 3 ? 'moving' : 'still'), {
      doc,
      raf: (fn) => frames.push(fn),
      caf: vi.fn(),
      onTick: (_now, wasHidden) => calls.push(wasHidden),
    });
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
    const draw = vi.fn((): Motion => 'still');
    const doc = { hidden: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    startLoop(draw, { doc, raf: () => 1, caf: vi.fn() });
    vi.advanceTimersByTime(5000);
    expect(draw).not.toHaveBeenCalled();
  });
});
