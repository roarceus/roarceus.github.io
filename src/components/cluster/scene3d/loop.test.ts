import { afterEach, describe, expect, it, vi } from 'vitest';

import { startLoop } from './loop';

/** A document whose `hidden` we flip, and a frame queue we flush by hand. */
function setup() {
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
  const draw = vi.fn();
  const loop = startLoop(draw, { doc, raf, caf });
  return {
    loop,
    draw,
    flush: () => {
      const due = frames;
      frames = [];
      due.forEach((fn) => {
        fn(0);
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
});
