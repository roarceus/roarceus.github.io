import { describe, expect, it, vi } from 'vitest';

import { fences } from '../../../../tests/support/fences';
import { countsFrame, frameCosts, sharpness, watchFps } from './fps';

/** Feeds `count` frames `every` ms apart from `from`, each counting or not; returns the last time. */
function feed(watch: ReturnType<typeof watchFps>, from: number, every: number, count: number, counts = true) {
  let now = from;
  for (let i = 0; i < count; i++) {
    now += every;
    watch.frame(now, counts);
  }
  return now;
}

describe('watchFps', () => {
  it('stays quiet at 60 fps', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    feed(watch, 0, 1000 / 60, 600);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('fires once after a few seconds below the threshold', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    // 20 fps: 50 ms a frame. Not yet at 2.9 s of frames.
    const at = feed(watch, 0, 50, 58);
    expect(onLow).not.toHaveBeenCalled();
    feed(watch, at, 50, 200);
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it('ignores a short slow patch in a fast stream', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    let at = feed(watch, 0, 1000 / 60, 120);
    at = feed(watch, at, 100, 5);
    feed(watch, at, 1000 / 60, 300);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('never counts frames that are not motion, however far apart', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    // Render on demand: one frame every 400 ms (a hover, a click), none of them a frame rate.
    feed(watch, 0, 400, 100, false);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('adds up slow motion across idle gaps, as heartbeats come in bursts', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    let at = 0;
    for (let burst = 0; burst < 6; burst++) {
      // The first frame of a burst follows an idle gap: it doesn't count.
      at += 4300;
      watch.frame(at, false);
      at = feed(watch, at, 50, 14);
      if (burst < 4) expect(onLow).not.toHaveBeenCalled();
    }
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it('skips the gap a hidden tab leaves, so it is no frame time', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    let at = feed(watch, 0, 1000 / 60, 100);
    for (let i = 0; i < 5; i++) {
      at += 5000;
      watch.frame(at, false);
      at = feed(watch, at, 1000 / 60, 60);
    }
    expect(onLow).not.toHaveBeenCalled();
  });

  it('judges only the most recent window, so an early slow patch is forgotten', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    // 2 s at 20 fps, then fast: the last 3 s are mostly fast.
    let at = feed(watch, 0, 50, 40);
    at = feed(watch, at, 1000 / 60, 600);
    expect(onLow).not.toHaveBeenCalled();
    feed(watch, at, 50, 10);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('uses 25 fps over 3 s by default', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    // 20 fps for 2.9 s, then past 3 s.
    const at = feed(watch, 0, 50, 58);
    expect(onLow).not.toHaveBeenCalled();
    feed(watch, at, 50, 5);
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it('leaves a screen capped at 30 fps alone, missed frames and all (Energy Saver, Low Power Mode)', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    let at = 0;
    for (let i = 0; i < 20; i++) {
      at = feed(watch, at, 1000 / 30, 28);
      // A missed vsync now and then.
      at = feed(watch, at, 2000 / 30, 2);
    }
    expect(onLow).not.toHaveBeenCalled();
  });

  it('counts a one-off stall (a shader compile, a short hidden tab) as one slow frame, not its length', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    // 40 fps with a 900 ms hitch in the middle.
    let at = feed(watch, 0, 25, 60);
    at = feed(watch, at, 900, 1);
    feed(watch, at, 25, 120);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('still falls back when every frame stalls', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    feed(watch, 0, 400, 40);
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it('falls back within 5 s at a steady 1 fps, even right after fast frames', () => {
    for (const fast of [0, 600]) {
      const onLow = vi.fn();
      const watch = watchFps(onLow);
      const at = feed(watch, 0, 1000 / 60, fast);
      // The first frame has no gap before it.
      if (fast === 0) watch.frame(0, true);
      feed(watch, at, 1000, 5);
      expect(onLow).toHaveBeenCalledTimes(1);
    }
  });

  it.each([1000, 1500, 2000, 3000])('falls back when every gap is %i ms', (every) => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    watch.frame(0, true);
    feed(watch, 0, every, 5);
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it.each([
    [60, 1000],
    [60, 2000],
    [30, 1000],
    [30, 2000],
  ])('stays in 3D at %i fps with one stall of %i ms', (rate, stall) => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    let at = feed(watch, 0, 1000 / rate, 300);
    at = feed(watch, at, stall, 1);
    feed(watch, at, 1000 / rate, 300);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('stays in 3D after two stalls in a row among fast frames', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    let at = feed(watch, 0, 1000 / 60, 300);
    at = feed(watch, at, 2000, 2);
    feed(watch, at, 1000 / 60, 300);
    expect(onLow).not.toHaveBeenCalled();
  });

  it('forgets earlier stalls once a fast frame comes between', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    let at = feed(watch, 0, 1000 / 60, 300);
    for (let i = 0; i < 4; i++) {
      at = feed(watch, at, 2000, 1);
      at = feed(watch, at, 1000 / 60, 30);
    }
    expect(onLow).not.toHaveBeenCalled();
  });

  it('never counts a hidden gap among slow frames, and falls back once 1 fps goes on', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    watch.frame(0, true);
    let at = feed(watch, 0, 1000, 3);
    // Hidden for a minute: longer than the whole window.
    at += 60_000;
    watch.frame(at, false);
    expect(onLow).not.toHaveBeenCalled();
    feed(watch, at, 1000, 5);
    expect(onLow).toHaveBeenCalledTimes(1);
  });

  it('adds up 1 fps motion that comes a frame or two at a time', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow);
    let at = 0;
    for (let burst = 0; burst < 3; burst++) {
      at += 4300;
      watch.frame(at, false);
      at = feed(watch, at, 1000, 2);
    }
    expect(onLow).toHaveBeenCalledTimes(1);
  });
});

describe('frameCosts', () => {
  /** The costs of the frames that count, from draws and ticks at the given times. `done` is when the GPU has each. */
  function costsOf(ticks: number[], draws: number[], done: number[], hidden: number[] = []) {
    let now = 0;
    const costs = frameCosts(fences((frame) => (done[frame] ?? Infinity) <= now));
    const found: number[] = [];
    let last = 0;
    for (now of ticks) {
      costs.tick(now, hidden.includes(now), (at, moved) => {
        if (moved) found.push(at - last);
        last = at;
      });
      if (draws.includes(now)) costs.drawn(now, true);
    }
    return found;
  }

  it('is the time between two frames where the page waits for each', () => {
    expect(costsOf([0, 16, 32, 232, 248], [0, 16, 32, 232], [16, 32, 232, 248])).toEqual([16, 16, 200]);
  });

  it('is what the GPU took where the page goes on without it, not how late the frame was', () => {
    // Drawn every 10 ms, finished every 40: each is later than the one before, and none took longer.
    const ticks = Array.from({ length: 21 }, (_, i) => i * 10);
    expect(costsOf(ticks, [0, 10, 20, 30], [40, 80, 120, 160])).toEqual([30, 40, 40]);
  });

  it('is the longest wait before the next draw where the fence is over at once, as in software graphics', () => {
    // Drawn, answered a tick later, and the page held up only after that.
    const ticks = [0, 7, 14, 160, 167, 600, 607, 614, 760, 767, 1200, 1207];
    expect(costsOf(ticks, [0, 600, 1200], [7, 607, 1207])).toEqual([433, 433]);
    expect(costsOf([0, 7, 14, 160, 167, 174], [0, 167], [7, 174])).toEqual([146]);
  });

  describe('holds (#411)', () => {
    /** Draws at `draws`, done at `done`: whether the next frame has to wait at each of `ticks`. */
    const heldAt = (ticks: number[], draws: number[], done: number[]) => {
      let now = 0;
      const costs = frameCosts(fences((frame) => (done[frame] ?? Infinity) <= now));
      return ticks.filter((tick) => {
        now = tick;
        costs.tick(now, false, () => undefined);
        const held = costs.holds(now);
        if (draws.includes(now)) costs.drawn(now, true);
        return held;
      });
    };

    it('lets a quick GPU have a few frames waiting', () => {
      expect(heldAt([0, 16, 32, 48, 64], [0, 16, 32, 48], [40, 56, 72, 88])).toEqual([]);
    });

    it('waits once a frame takes long, and sends one at a time from then on', () => {
      const ticks = [0, 50, 150, 300, 310, 320, 700, 710];
      expect(heldAt(ticks, [0, 310], [300, 700])).toEqual([150, 320]);
    });

    it('goes on by itself where the driver never answers', () => {
      expect(heldAt([0, 200, 4900, 5100], [0], [])).toEqual([200, 4900]);
    });
  });

  it('skips the frames that waited while the tab was hidden', () => {
    expect(
      costsOf([0, 16, 60_000, 60_016, 60_032], [0, 16, 60_000, 60_016], [16, 60_000, 60_016], [60_000]),
    ).toEqual([16]);
  });

  it('counts a frame as late as a hidden one while the GPU still works: that is no covered window', () => {
    expect(costsOf([0, 600, 1200, 1800], [0, 600, 1200], [1190, 1790], [600, 1200])).toEqual([600, 600]);
  });

  it('never counts a frame that nothing moved in, however late the next one is', () => {
    const costs = frameCosts(fences(() => true));
    const each = vi.fn();
    costs.drawn(0, false);
    costs.tick(5000, false, each);
    costs.drawn(5000, true);
    costs.tick(5016, false, each);
    expect(each).toHaveBeenCalledExactlyOnceWith(5000, false);
  });

  it('gives up on a graphics driver that never answers', () => {
    const asked = fences(() => false);
    const costs = frameCosts(asked);
    for (let i = 0; i < 200; i++) {
      costs.drawn(i * 16, true);
      costs.tick(i * 16 + 16, false, (_, moved) => {
        expect(moved).toBe(false);
      });
    }
    expect(asked.kept()).toBeLessThan(40);
  });

  it('finds the 18 frames a second of a GPU I slowed here, on a 143 Hz screen', () => {
    // The gaps between the browser's frames, and in which of them the scene drew and the GPU was done.
    const gaps = [
      7, 7, 7, 7, 7, 28, 7, 7, 42, 7, 49, 56, 7, 42, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7,
    ];
    const ticks = gaps.reduce<number[]>((all, gap) => [...all, (all.at(-1) ?? 0) + gap], [0]);
    const at = (frames: number[]) => frames.map((frame) => ticks[frame] ?? NaN);
    const found = costsOf(ticks, at([4, 6, 9, 10, 11]), at([9, 11, 12, 14, 23]));
    const mean = found.reduce((sum, cost) => sum + cost, 0) / found.length;
    expect(found).toHaveLength(4);
    expect(1000 / mean).toBeGreaterThan(15);
    expect(1000 / mean).toBeLessThan(22);
  });
});

describe('countsFrame', () => {
  const moving = { moved: true, arrived: true, reduced: false };

  it('counts a frame that follows motion after the arrival', () => {
    expect(countsFrame(moving)).toBe(true);
  });

  it('never counts render on demand, the arrival, or reduced motion', () => {
    expect(countsFrame({ ...moving, moved: false })).toBe(false);
    expect(countsFrame({ ...moving, arrived: false })).toBe(false);
    expect(countsFrame({ ...moving, reduced: true })).toBe(false);
  });
});

describe('sharpness', () => {
  /** Frames `gap` ms apart, all moving. */
  const frames = (watch: ReturnType<typeof sharpness>, from: number, count: number, gap: number) => {
    let changed: number | undefined;
    for (let i = 0; i < count; i++) changed = watch.frame(from + i * gap, true) ?? changed;
    return changed;
  };

  it('stays full while frames are quick', () => {
    const watch = sharpness();
    expect(frames(watch, 0, 60, 16)).toBeUndefined();
    expect(watch.scale()).toBe(1);
  });

  it('draws fewer pixels after three slow frames in a row, down to half', () => {
    const watch = sharpness();
    expect(frames(watch, 0, 4, 80)).toBe(0.75);
    expect(frames(watch, 1000, 4, 80)).toBe(0.5);
    expect(frames(watch, 2000, 8, 80)).toBeUndefined();
    expect(watch.scale()).toBe(0.5);
  });

  it('ignores one slow frame among quick ones, and the gaps between bursts of motion', () => {
    const watch = sharpness();
    watch.frame(0, true);
    watch.frame(16, true);
    watch.frame(200, true);
    watch.frame(216, true);
    watch.frame(232, false);
    watch.frame(5000, true);
    watch.frame(5016, true);
    expect(watch.scale()).toBe(1);
  });
});
