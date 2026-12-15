import { cleanStores } from 'nanostores';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { $motionPaused, $reducedMotion } from './motion';

/** A `matchMedia` whose reduced-motion answer we flip, telling its listeners like a browser. */
function stubMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', (text: string) => {
    expect(text).toBe('(prefers-reduced-motion: reduce)');
    return query;
  });
  return {
    flip: (value: boolean) => {
      query.matches = value;
      listeners.forEach((fn) => {
        fn();
      });
    },
    listeners,
  };
}

afterEach(() => {
  $motionPaused.set(false);
  cleanStores($reducedMotion);
  vi.unstubAllGlobals();
});

describe('$reducedMotion', () => {
  it('reads the preference when something listens', () => {
    stubMedia(true);
    const stop = $reducedMotion.listen(() => undefined);
    expect($reducedMotion.get()).toBe(true);
    stop();
  });

  it('follows the preference while it is listened to, and lets go after', () => {
    const media = stubMedia(false);
    const seen: boolean[] = [];
    const stop = $reducedMotion.subscribe((value) => seen.push(value));
    media.flip(true);
    expect(seen).toEqual([false, true]);
    stop();
    cleanStores($reducedMotion);
    expect(media.listeners.size).toBe(0);
  });

  it('is on while the visitor has paused motion on the page, and back off after (WCAG 2.2.2)', () => {
    stubMedia(false);
    const seen: boolean[] = [];
    const stop = $reducedMotion.subscribe((value) => seen.push(value));
    $motionPaused.set(true);
    $motionPaused.set(false);
    expect(seen).toEqual([false, true, false]);
    stop();
  });

  it('stays on after resuming when the system asks for reduced motion', () => {
    const media = stubMedia(false);
    const stop = $reducedMotion.listen(() => undefined);
    $motionPaused.set(true);
    media.flip(true);
    $motionPaused.set(false);
    expect($reducedMotion.get()).toBe(true);
    stop();
  });

  it('is false where there is no matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const stop = $reducedMotion.listen(() => undefined);
    expect($reducedMotion.get()).toBe(false);
    stop();
  });
});
