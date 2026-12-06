import { afterEach, describe, expect, it, vi } from 'vitest';

import { HOLD_MS, HOLD_SCRIPT } from './hold';

/** Runs the head script against a fake page: with or without WebGL2. */
function runScript({ webgl2 }: { webgl2: boolean }) {
  const attributes = new Set<string>();
  const documentElement = {
    setAttribute: (name: string) => attributes.add(name),
    removeAttribute: (name: string) => attributes.delete(name),
  };
  // The script only asks whether the name is there.
  const win: Record<string, unknown> = webgl2 ? { WebGL2RenderingContext: true } : {};
  // The script reads `window` and `document` as globals, as a classic script in the head does.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('window', 'document', HOLD_SCRIPT) as (win: unknown, doc: unknown) => void;
  run(win, { documentElement });
  return () => attributes.has('data-hold3d');
}

describe('HOLD_SCRIPT', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the 2D map back when the browser has WebGL2', () => {
    vi.useFakeTimers();
    expect(runScript({ webgl2: true })()).toBe(true);
  });

  it('leaves the map alone without WebGL2', () => {
    expect(runScript({ webgl2: false })()).toBe(false);
  });

  it('lets the map show after 6 seconds, whatever 3D does', () => {
    vi.useFakeTimers();
    const held = runScript({ webgl2: true });
    vi.advanceTimersByTime(HOLD_MS - 1);
    expect(held()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(held()).toBe(false);
  });
});
