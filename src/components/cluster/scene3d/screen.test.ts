import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UPRIGHT_QUERY } from '@/components/ui/useDesk';
import { DESK_QUERY } from '@/lib/utils/screen';

import { sceneScreen, watchScreen } from './screen';

/** A window whose two screen queries we control. */
function fakeWindow(desk: boolean, upright: boolean) {
  const now = new Map([
    [DESK_QUERY, desk],
    [UPRIGHT_QUERY, upright],
  ]);
  const listeners = new Set<() => void>();
  const win = {
    matchMedia: (media: string) => ({
      matches: now.get(media) ?? false,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }),
  } as unknown as Window;
  const turn = (nextDesk: boolean, nextUpright: boolean) => {
    now.set(DESK_QUERY, nextDesk).set(UPRIGHT_QUERY, nextUpright);
    for (const listener of listeners) listener();
  };
  return { win, turn, listeners };
}

describe('sceneScreen', () => {
  it.each([
    ['a desk-size screen', true, false, { phone: false, arrangement: 'wide' }],
    ['an upright phone', false, true, { phone: true, arrangement: 'upright' }],
    ['a phone on its side', false, false, { phone: true, arrangement: 'wide' }],
  ] as const)('tells %s', (_, desk, upright, expected) => {
    expect(sceneScreen(fakeWindow(desk, upright).win)).toEqual(expected);
  });
});

describe('watchScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports a turned phone once, after it settles', () => {
    const { win, turn } = fakeWindow(false, true);
    const onChange = vi.fn();
    const stop = watchScreen(onChange, win);
    turn(false, false);
    turn(false, true);
    turn(false, false);
    expect(onChange).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(onChange).toHaveBeenCalledOnce();
    stop();
  });

  it('says nothing when the screen ends up as it was', () => {
    const { win, turn } = fakeWindow(false, true);
    const onChange = vi.fn();
    const stop = watchScreen(onChange, win);
    turn(false, false);
    turn(false, true);
    vi.runAllTimers();
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it('stops listening, even mid-turn', () => {
    const { win, turn, listeners } = fakeWindow(false, true);
    const onChange = vi.fn();
    const stop = watchScreen(onChange, win);
    turn(false, false);
    stop();
    vi.runAllTimers();
    expect(onChange).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });
});
