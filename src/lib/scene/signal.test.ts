import { describe, expect, it } from 'vitest';

import { createSignal, ENDINGS, flicker, SECONDS, type Around } from './signal';

/** The same numbers every run. */
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const FRAME = 1 / 60;

function setup({ next = () => 0.5, whale = true }: { next?: () => number; whale?: boolean } = {}) {
  const signal = createSignal({ random: next, whale: () => whale });
  let past = -50;
  /** Sails out this fast (less than 0 is home) for this long. */
  const sail = (speed: number, seconds: number, around: Partial<Around> = {}, frame = FRAME) => {
    for (let time = 0; time < seconds - frame / 2; time += frame) {
      past += speed * frame;
      signal.step(frame, { past, homing: false, still: false, ...around });
    }
    return signal.state();
  };
  /** Over the last buoys, with this much of the countdown gone. */
  const lose = (seconds: number, around: Partial<Around> = {}) => {
    past = 0;
    return sail(20, seconds, around);
  };
  return { signal, sail, lose };
}

describe('the countdown', () => {
  it('starts past the last buoys and takes ten seconds', () => {
    const { sail, lose } = setup();
    expect(sail(20, 2)).toMatchObject({ phase: 'clear', left: SECONDS });
    expect(SECONDS).toBe(10);
    expect(lose(0.5)).toMatchObject({ phase: 'losing', homeward: false });
    expect(sail(20, 5).left).toBeCloseTo(4.5, 1);
    expect(sail(20, 4.3).phase).toBe('losing');
    expect(sail(20, 0.4)).toMatchObject({ phase: 'lost', left: 0 });
  });

  it('goes on while the ship only lies there', () => {
    const { sail, lose } = setup();
    lose(1);
    expect(sail(0, 4).left).toBeCloseTo(5, 1);
    expect(sail(0, 5.2).phase).toBe('lost');
  });

  it('stops and runs back as soon as the ship gets closer, and is over at the buoys', () => {
    const { sail, lose } = setup();
    lose(6);
    const { left } = sail(-20, 0.2);
    expect(left).toBeGreaterThan(3.9);
    expect(sail(-20, 0.5)).toMatchObject({ phase: 'losing', homeward: true });
    expect(sail(-20, 2).phase).toBe('clear');
    expect(sail(-20, 1).left).toBe(SECONDS);
  });

  it('comes back once, however far past the buoys the ship still is, and is lost anew only once it turns', () => {
    const { signal, sail, lose } = setup();
    lose(6);
    let back = 0;
    for (let i = 0; i < 5 / FRAME; i++) {
      const before = signal.state().phase;
      const { phase } = sail(-20, FRAME);
      if (before === 'losing' && phase === 'clear') back++;
    }
    expect(back).toBe(1);
    expect(sail(20, 0.5)).toMatchObject({ phase: 'losing', homeward: false });
  });

  it('starts again from where it is when the ship turns away again', () => {
    const { sail, lose } = setup();
    lose(6);
    const { left } = sail(-20, 1);
    expect(left).toBeGreaterThan(5);
    const again = sail(20, 1);
    expect(again.homeward).toBe(false);
    expect(again.left).toBeLessThan(left);
  });

  it('runs back for a ship on its own way home, even while it still plans', () => {
    const { sail, lose } = setup();
    lose(9.9);
    expect(sail(0, 1, { homing: true })).toMatchObject({ phase: 'losing', homeward: true });
  });

  it('is never eaten by one long frame, as after a hidden tab', () => {
    const { signal, lose } = setup();
    const { left } = lose(2);
    signal.step(600, { past: 60, homing: false, still: false });
    expect(signal.state().phase).toBe('losing');
    expect(signal.state().left).toBeGreaterThan(left - 0.6);
  });
});

describe('the endings', () => {
  it('are the beam four times in five and the whale once', () => {
    let rides = 0;
    const runs = 2000;
    for (let seed = 0; seed < runs; seed++) {
      const { lose } = setup({ next: random(seed * 7919) });
      if (lose(10.1).ending === 'ride') rides++;
    }
    expect(rides / runs).toBeGreaterThan(0.17);
    expect(rides / runs).toBeLessThan(0.23);
  });

  it('are always the beam while there is no whale to call', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { lose } = setup({ next: random(seed * 7919), whale: false });
      expect(lose(10.1).ending).toBe('beam');
    }
  });

  it.each([
    ['beam', 0.9],
    ['ride', 0.1],
  ] as const)('go from the error to the %s, and then all is clear', (ending, number) => {
    const { signal, sail, lose } = setup({ next: () => number });
    lose(10.1);
    expect(signal.locked()).toBe(true);
    const { lost, back } = ENDINGS[ending];
    expect(sail(0, lost - 0.3).phase).toBe('lost');
    expect(sail(0, 0.4)).toMatchObject({ phase: ending });
    expect(signal.locked()).toBe(true);
    expect(sail(0, back - 0.3).phase).toBe(ending);
    // Put back in the bay by then.
    signal.step(0.4, { past: -40, homing: false, still: false });
    expect(signal.state()).toMatchObject({ phase: 'clear', left: SECONDS });
    expect(signal.locked()).toBe(false);
  });

  it('are a cut with motion off: the error, and back', () => {
    const { signal, sail, lose } = setup();
    expect(lose(10.1, { still: true })).toMatchObject({ phase: 'lost', ending: 'cut' });
    expect(sail(0, ENDINGS.cut.lost - 0.3, { still: true }).phase).toBe('lost');
    signal.step(0.4, { past: -40, homing: false, still: true });
    expect(signal.state().phase).toBe('clear');
  });

  it.each([0.9, 0.1])('end at once when motion is paused (%f)', (number) => {
    const { signal, sail, lose } = setup({ next: () => number });
    lose(10.1);
    sail(0, 6);
    signal.step(FRAME, { past: -40, homing: false, still: true });
    expect(signal.state().phase).toBe('clear');
  });

  it('end at once when skipped, and only then', () => {
    const { signal, lose } = setup();
    expect(signal.skip()).toBe(false);
    lose(3);
    expect(signal.skip()).toBe(false);
    expect(signal.state().phase).toBe('losing');
    lose(8);
    expect(signal.state().phase).toBe('lost');
    expect(signal.skip()).toBe(true);
    expect(signal.state()).toMatchObject({ phase: 'clear', left: SECONDS });
    expect(signal.locked()).toBe(false);
  });
});

describe('the lights', () => {
  it('are steady in clear weather, and fail in bad', () => {
    for (let time = 0; time < 20; time += FRAME) expect(flicker(time, 0.2)).toBe(true);
    expect(Array.from({ length: 1200 }, (_, i) => flicker(i * FRAME, 1))).toContain(false);
  });

  it('never flash more than three times a second', () => {
    for (const storm of [0.3, 0.5, 0.75, 1]) {
      const on = Array.from({ length: 6000 }, (_, i) => flicker(i * FRAME, storm));
      const flashes = on.map((is, i) => Number(is && on[i - 1] === false));
      for (let i = 0; i + 60 <= flashes.length; i++)
        expect(flashes.slice(i, i + 60).reduce((sum, one) => sum + one, 0)).toBeLessThan(4);
    }
  });
});
