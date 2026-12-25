// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Harbor } from '@/lib/scene/sound';

import { FakeAudioContext, FakeAudioParam } from '../../../../tests/support/audio';
import { startSound } from './sound';

const REST: Harbor = {
  helm: false,
  docking: false,
  docks: 0,
  at: [0, 0, 0],
  boost: false,
  lifts: [],
  gulls: 0,
  animals: undefined,
  signal: undefined,
  room: false,
  booth: false,
  note: false,
  badges: 0,
  still: false,
};

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('AudioParam', FakeAudioParam);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  hidden = false;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  const context = new FakeAudioContext();
  let harbor: Harbor | undefined = REST;
  const sound = startSound(context as unknown as AudioContext, () => harbor);
  /** Time goes on, for the page and, while it runs, for the audio. */
  const wait = (ms: number) => {
    for (let time = 0; time < ms; time += 50) {
      if (context.state === 'running') context.currentTime += 0.05;
      vi.advanceTimersByTime(50);
    }
  };
  return {
    context,
    sound,
    wait,
    change: (next: Partial<Harbor> | undefined) => {
      harbor = next && { ...REST, ...next };
    },
    hide: (on: boolean) => {
      hidden = on;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('startSound', () => {
  it('plays nothing until the browser lets the audio run', () => {
    const { context, sound, wait } = setup();
    wait(500);
    expect(sound.playing()).toEqual([]);
    void context.resume();
    wait(100);
    expect(sound.playing()).toEqual(['sea', 'wind', 'music']);
  });

  it('plays every sound for as long as it takes, then forgets it', () => {
    const { context, sound, wait, change } = setup();
    void context.resume();
    wait(100);
    change({ helm: true, note: true, badges: 1, docks: 1, lifts: ['in:asktrace'] });
    wait(100);
    expect(sound.playing()).toEqual(expect.arrayContaining(['horn', 'bottle', 'badge', 'thud', 'crane']));
    wait(4000);
    expect(sound.playing()).toEqual(['sea', 'wind', 'music', 'engine']);
  });

  it('is silent in the black, and plays the rescue after it', () => {
    const { context, sound, wait, change } = setup();
    void context.resume();
    wait(100);
    const lost = { phase: 'lost', left: 0, homeward: false, ending: 'beam' } as const;
    change({ signal: { ...lost, time: 1 } });
    wait(100);
    expect(sound.playing()).toEqual([]);
    change({ signal: { ...lost, time: 4.5 } });
    wait(100);
    expect(sound.playing()).toEqual(['found']);
  });

  it('fades out in a hidden tab, stops the audio, and comes back with it', () => {
    const { context, sound, wait, hide } = setup();
    void context.resume();
    wait(100);
    const [master] = context.gains;
    const level = master?.gain.value ?? 0;
    expect(level).toBeGreaterThan(0);
    hide(true);
    expect(master?.gain.value).toBe(0);
    wait(1000);
    expect(context.state).toBe('suspended');
    hide(false);
    expect(context.state).toBe('running');
    expect(master?.gain.value).toBe(level);
    wait(100);
    expect(sound.playing()).toEqual(['sea', 'wind', 'music']);
  });

  it('goes on when the tab is back before it had faded', () => {
    const { context, wait, hide } = setup();
    void context.resume();
    wait(100);
    hide(true);
    wait(200);
    hide(false);
    wait(2000);
    expect(context.state).toBe('running');
  });

  it('waits while there is no harbor', () => {
    const { context, sound, wait, change } = setup();
    void context.resume();
    change(undefined);
    wait(500);
    expect(sound.playing()).toEqual([]);
  });

  it('ends for good, with nothing left running', () => {
    const { context, sound, wait, hide } = setup();
    void context.resume();
    wait(100);
    sound.stop();
    expect(sound.playing()).toEqual([]);
    expect(context.gains[0]?.gain.value).toBe(0);
    wait(1000);
    expect(context.state).toBe('closed');
    expect(vi.getTimerCount()).toBe(0);
    hide(true);
    hide(false);
    expect(context.state).toBe('closed');
  });

  it('muffles the harbor inside a container, and the music at the booth', () => {
    const { context, wait, change } = setup();
    void context.resume();
    wait(100);
    const [wall, thick, thin] = context.filters;
    expect([wall, thick].map((one) => one?.frequency.value)).toEqual([18_000, 18_000]);
    change({ room: true });
    wait(100);
    expect([wall, thick].map((one) => one?.frequency.value)).toEqual([330, 420]);
    change({ booth: true });
    wait(100);
    expect([wall, thick, thin].map((one) => one?.frequency.value)).toEqual([18_000, 2700, 520]);
  });
});
