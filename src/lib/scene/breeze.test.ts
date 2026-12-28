import { describe, expect, it } from 'vitest';

import { seeded } from './bay';
import { createBreeze, LASTS, STREAKS, streakPath, WAITS } from './breeze';

const DT = 1 / 30;
/** Runs it for this long; the seconds at which each breeze began and ended. */
function run(seconds: number, seed = 7, free: (time: number) => boolean = () => true) {
  const breeze = createBreeze(seeded(seed));
  const began: number[] = [];
  const ended: number[] = [];
  let blowing = false;
  for (let time = 0; time < seconds; time += DT) {
    breeze.step(DT, free(time));
    const now = breeze.share() !== undefined;
    if (now && !blowing) began.push(time);
    if (!now && blowing) ended.push(time);
    blowing = now;
  }
  return { breeze, began, ended };
}

describe('when a breeze comes (#371)', () => {
  it('comes now and then, never on a beat, and one at a time', () => {
    const { began, ended } = run(1200);
    expect(began.length).toBeGreaterThan(12);
    const waits = began.slice(1).map((time, i) => time - (ended[i] ?? 0));
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(WAITS.least - 0.1);
    expect(Math.max(...waits)).toBeLessThanOrEqual(WAITS.most + 0.1);
    expect(new Set(waits.map(Math.round)).size).toBeGreaterThan(8);
    ended.forEach((time, i) => {
      expect(time - (began[i] ?? 0)).toBeCloseTo(LASTS, 0);
    });
  });

  it('shows the first one soon enough to be seen', () => {
    for (let seed = 1; seed < 20; seed++) expect(run(30, seed * 991).began[0]).toBeLessThan(26);
  });

  it('starts none while it may not, and then does not come late with two', () => {
    const { began } = run(400, 7, (time) => time > 200);
    expect(began[0]).toBeGreaterThan(200);
    expect((began[1] ?? 0) - (began[0] ?? 0)).toBeGreaterThan(WAITS.least);
  });

  it('finishes one that is on its way when the weather turns', () => {
    const breeze = createBreeze(seeded(3));
    breeze.blow();
    breeze.step(1, false);
    expect(breeze.share()).toBeCloseTo(1 / LASTS);
  });

  it('is gone at once when motion stops', () => {
    const breeze = createBreeze(seeded(3));
    breeze.blow();
    breeze.step(2, true);
    expect(breeze.gust()).toBeGreaterThan(0.5);
    breeze.rest();
    expect(breeze.share()).toBeUndefined();
    expect(breeze.gust()).toBe(0);
  });

  it('swells and dies down smoothly', () => {
    const breeze = createBreeze(seeded(3));
    breeze.blow();
    const gusts = Array.from({ length: Math.floor(LASTS / DT) }, () => {
      breeze.step(DT, true);
      return breeze.gust();
    });
    expect(Math.max(...gusts)).toBeCloseTo(1, 1);
    expect(gusts[0]).toBeLessThan(0.05);
    expect(gusts.at(-1)).toBeLessThan(0.05);
    gusts.slice(1).forEach((gust, i) => {
      expect(Math.abs(gust - (gusts[i] ?? 0))).toBeLessThan(0.05);
    });
  });

  it('crosses at another place each time, never with a curl right in the middle', () => {
    const breeze = createBreeze(seeded(11));
    const shifts = Array.from({ length: 30 }, () => {
      breeze.blow();
      return breeze.shift();
    });
    expect(new Set(shifts).size).toBe(30);
    for (const shift of shifts) {
      expect(Math.abs(shift)).toBeGreaterThanOrEqual(0.05);
      expect(Math.abs(shift)).toBeLessThanOrEqual(0.12);
    }
  });
});

describe('the way of a streak (#371)', () => {
  it.each(STREAKS.map((streak) => [streak.curls ? 'one with a curl' : 'a plain one', streak] as const))(
    'goes across to the right without a corner, %s',
    (_, streak) => {
      const path = streakPath(streak);
      expect(path[0]?.x).toBeCloseTo(-0.5);
      expect(path.at(-1)?.x).toBeCloseTo(0.5);
      const heads = path.map(({ head }) => head);
      // As round as it can be with this few pieces.
      heads.slice(1).forEach((head, i) => {
        expect(Math.abs(head - (heads[i] ?? 0))).toBeLessThan(0.35);
      });
      expect((heads.at(-1) ?? 0) - (heads[0] ?? 0)).toBeGreaterThan(streak.curls ? 6 : -0.5);
      if (!streak.curls) for (const { head } of path) expect(Math.abs(head)).toBeLessThan(0.3);
    },
  );

  it('has two with a curl and two without, and few pieces in all', () => {
    expect(STREAKS.filter(({ curls }) => curls)).toHaveLength(2);
    expect(STREAKS).toHaveLength(4);
    const pieces = STREAKS.reduce((sum, streak) => sum + streakPath(streak).length - 1, 0);
    // Two triangles each: the scene at home has 700 left for the clouds and this.
    expect(pieces).toBeLessThanOrEqual(130);
  });
});
