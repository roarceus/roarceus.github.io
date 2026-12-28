import { describe, expect, it } from 'vitest';

import { CLOUDS, cloudAt, HEAPS, SKY_AT, SUN_WIDE } from './clouds';

const TURN = 2 * Math.PI;
/** How far a cloud's edge is from the middle of the sun, to its nearer side. */
const clear = (angle: number, half: number) => Math.min(angle, TURN - angle) - half;
const every = (step: number, until: number) =>
  Array.from({ length: Math.ceil(until / step) }, (_, i) => i * step);
/** A cloud takes this long around the sky, in seconds: about 48 minutes. */
const ROUND = TURN / 0.0022;

describe('the clouds (#371)', () => {
  it('are on both sides of the sun when the page opens, in plain view', () => {
    const now = CLOUDS.map((cloud) => ({ ...cloud, ...cloudAt(cloud, 0) }));
    const near = now.filter(({ angle, show }) => show === 1 && Math.min(angle, TURN - angle) < 0.55);
    expect(near.some(({ angle, shape }) => angle < Math.PI && shape < HEAPS)).toBe(true);
    expect(near.some(({ angle, shape }) => angle > Math.PI && shape < HEAPS)).toBe(true);
  });

  it('never cover the sun, however long they drift', () => {
    for (const cloud of CLOUDS)
      for (const time of every(20, ROUND * 1.1)) {
        const { angle, half } = cloudAt(cloud, time);
        expect(clear(angle, half)).toBeGreaterThan(SUN_WIDE);
      }
  });

  it('stay low in the sky, over the horizon', () => {
    for (const { y } of CLOUDS) {
      // The header fades the sky from about 60 up on a desk.
      expect(y).toBeGreaterThan(25);
      expect(y).toBeLessThan(56);
    }
    expect(SKY_AT).toBeGreaterThan(555);
  });

  it('drift slowly to the right, each by the same share, and fade where they start over', () => {
    for (const cloud of CLOUDS) {
      let last = cloudAt(cloud, 0);
      for (const time of every(2, ROUND * 1.1).slice(1)) {
        const next = cloudAt(cloud, time);
        if (next.angle > last.angle) expect((next.angle - last.angle) / 2).toBeLessThan(0.0025);
        // Out of sight on both sides of the jump.
        else expect(Math.max(last.show, next.show)).toBeLessThan(0.15);
        last = next;
      }
    }
  });

  it('leave no big hole in the sky, now or later', () => {
    for (const time of [0, 600, 1500, 2400]) {
      const angles = CLOUDS.map((cloud) => cloudAt(cloud, time).angle).sort((a, b) => a - b);
      const gaps = angles.slice(1).map((angle, i) => angle - (angles[i] ?? 0));
      expect(Math.max(...gaps)).toBeLessThan(0.75);
    }
  });
});
