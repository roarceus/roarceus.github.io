import { describe, expect, it, vi } from 'vitest';

import { countsFrame, watchFps } from './fps';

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

  it('skips a gap over a second (a hidden tab), so it is no frame time', () => {
    const onLow = vi.fn();
    const watch = watchFps(onLow, { below: 30, forMs: 3000 });
    let at = feed(watch, 0, 1000 / 60, 100);
    for (let i = 0; i < 5; i++) {
      at += 5000;
      watch.frame(at, true);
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
});

describe('countsFrame', () => {
  it('counts a frame that follows motion after the boot', () => {
    expect(countsFrame({ moved: true, booted: true, reduced: false })).toBe(true);
  });

  it('never counts render on demand, the boot, or reduced motion', () => {
    expect(countsFrame({ moved: false, booted: true, reduced: false })).toBe(false);
    expect(countsFrame({ moved: true, booted: false, reduced: false })).toBe(false);
    expect(countsFrame({ moved: true, booted: true, reduced: true })).toBe(false);
  });
});
