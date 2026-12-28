import { afterEach, describe, expect, it, vi } from 'vitest';

import { SHOTS } from '@/lib/scene/sound';

import { FakeAudioContext, FakeAudioParam } from '../../../../tests/support/audio';
import { harborSounds } from './sound-harbor';
import { createSoundKit } from './sound-kit';
import { startMusic } from './sound-music';

/** A real browser throws on a time before 0, on a value that's no number, and on an exponential ramp to 0. So does this. */
function harbor(random = 0.5) {
  vi.spyOn(Math, 'random').mockReturnValue(random);
  vi.stubGlobal('AudioParam', FakeAudioParam);
  const context = new FakeAudioContext();
  const kit = createSoundKit(context as unknown as AudioContext);
  const out = kit.gain(1, context.destination as unknown as AudioNode);
  return { context, kit, out, ...harborSounds(kit) };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('harborSounds', () => {
  it('has every sound the rules can ask for', () => {
    expect(Object.keys(harbor().shots).sort()).toEqual([...Object.keys(SHOTS), 'crane'].sort());
    expect(Object.keys(harbor().loops).sort()).toEqual(['engine', 'sea', 'storm', 'wind']);
  });

  it.each([0, 0.5, 0.999])('plays each of them, whatever the dice say (%s)', (random) => {
    const { context, kit, out, shots, loops } = harbor(random);
    for (const [name, { play }] of Object.entries(shots)) {
      const before = context.gains.length;
      for (const id of name === 'crane' ? ['in:a', 'out:a', 'barge:a'] : [undefined])
        expect(() => {
          play(0.04, kit.way(1, out, kit.echo(out)), id);
        }, name).not.toThrow();
      expect(context.gains.length, name).toBeGreaterThan(before);
    }
    for (const [name, { start }] of Object.entries(loops))
      expect(() => {
        const { set, stop } = start(out);
        set?.(1, 1);
        set?.(0, 0);
        stop(1);
      }, name).not.toThrow();
  });

  it('has a wind that swells with a gust and comes back (#371)', () => {
    const { context, out, loops } = harbor();
    const before = context.gains.length;
    const { set } = loops.wind.start(out);
    /** Its own level, which was made at this. */
    const level = context.gains.slice(before).find(({ gain }) => gain.value === 0.16);
    const swell = (gust: number) => {
      set?.(gust, 0);
      return level?.gain.value ?? 0;
    };
    const calm = swell(0);
    expect(swell(1)).toBeGreaterThan(calm);
    expect(swell(0)).toBe(calm);
  });

  it('fades out what is stopped while it still fades in, without a click', () => {
    const { context, kit, out, loops } = harbor();
    const started = [...Object.values(loops).map(({ start }) => start(out)), startMusic(kit, out)];
    context.currentTime = 0.4;
    for (const { stop } of started) stop(0.3);
    expect(context.gains.filter(({ gain }) => gain.jumped)).toEqual([]);
  });

  it('plays the music on and on, and stops it', () => {
    const { context, kit, out } = harbor();
    const music = startMusic(kit, out);
    for (let at = 0; at < 80; at += 0.5) {
      context.currentTime = at;
      music.step();
    }
    const made = context.gains.length;
    music.stop(1);
    expect(made).toBeGreaterThan(200);
  });
});
