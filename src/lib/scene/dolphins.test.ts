import { describe, expect, it, vi } from 'vitest';

import { seeded } from './bay';
import { createDolphins, DOLPHIN } from './dolphins';
import { offHull, type ShipAt } from './hull';

const STEP = 1 / 30;
const quiet = () => ({ ring: vi.fn(), foam: vi.fn(), drop: vi.fn(), splash: vi.fn() });
/** Around in a wide circle, in open water. */
const sail = (time: number, speed: number, bend = 0.05): ShipAt => {
  const far = speed / bend;
  return {
    at: [far * Math.sin(bend * time), 0, far * Math.cos(bend * time)],
    heading: bend * time,
  };
};
const setup = (seed: number, room = () => 50) => {
  const water = quiet();
  return { water, pod: createDolphins({ room, random: seeded(seed * 131 + 7), water }) };
};
/** When each visit starts, and how many come, over ten minutes at this speed. */
const visits = (seed: number, speed: number) => {
  const { pod } = setup(seed);
  const starts: number[] = [];
  const counts: number[] = [];
  let here = false;
  let seen = new Set<number>();
  for (let time = 0; time < 600; time += STEP) {
    const now = pod.step(STEP, sail(time, speed));
    if (now && !here) {
      starts.push(time);
      seen = new Set();
    }
    pod.all.forEach((one, i) => one.seen && seen.add(i));
    if (!now && here) counts.push(seen.size);
    here = now;
  }
  return { starts, counts };
};

describe('the dolphins', () => {
  it('come one to three at a time, soon at first and then every half to whole minute, boosting or not', () => {
    const all = new Set<number>();
    for (let seed = 1; seed < 8; seed++) {
      const { starts, counts } = visits(seed, 22);
      const [first = NaN, ...gaps] = starts.map((at, i) => at - (starts[i - 1] ?? 0));
      expect(first).toBeGreaterThan(7);
      expect(first).toBeLessThan(20);
      expect(gaps.length).toBeGreaterThan(8);
      for (const gap of gaps) {
        expect(gap).toBeGreaterThan(29);
        expect(gap).toBeLessThan(61);
      }
      for (const count of counts) {
        expect(count).toBeGreaterThan(0);
        expect(count).toBeLessThan(4);
        all.add(count);
      }
      const boosted = visits(seed, 37);
      expect(boosted.counts).toEqual(counts);
      boosted.starts.forEach((at, i) => {
        expect(Math.abs(at - (starts[i] ?? 0))).toBeLessThan(1.5);
      });
    }
    expect([...all].sort()).toEqual([1, 2, 3]);
  });

  it('come as often to someone who stops in between, but only once the ship sails again', () => {
    for (let seed = 1; seed < 8; seed++) {
      const { pod } = setup(seed);
      let [sailed, here, count] = [0, false, 0];
      for (let time = 0; time < 300; time += STEP) {
        // Five seconds of sailing, then ten of rest.
        const moves = time % 15 < 5;
        if (moves) sailed += STEP;
        const now = pod.step(STEP, sail(sailed, 22));
        if (now && !here) {
          count++;
          expect(time % 15).toBeLessThan(6);
        }
        here = now;
      }
      expect(count).toBeGreaterThanOrEqual(4);
    }
  });

  it('wait for open water, on whichever side there is some', () => {
    let open = false;
    /** Land to one side of the ship all the way around, and on both until it opens. */
    const { pod } = setup(4, ((x: number, z: number) =>
      open && Math.hypot(x, z) > 22 / 0.05 ? 50 : 0) as () => number);
    let time = 0;
    for (; time < 60; time += STEP) expect(pod.step(STEP, sail(time, 22))).toBe(false);
    open = true;
    let seen = 0;
    for (; time < 75; time += STEP) {
      pod.step(STEP, sail(time, 22));
      seen += pod.all.filter((one) => one.seen).length;
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('never come while the ship lies still, or is on a trip of its own', () => {
    const { pod } = setup(3);
    for (let time = 0; time < 400; time += STEP) expect(pod.step(STEP, sail(0, 22))).toBe(false);
    for (let time = 0; time < 400; time += STEP)
      expect(pod.step(STEP, { ...sail(time, 200), trip: true })).toBe(false);
  });

  it('never come closer to the hull than their own size, however the ship turns', () => {
    let leaps = 0;
    for (let seed = 1; seed < 20; seed++) {
      const random = seeded(seed * 17 + 1);
      const { pod } = setup(seed);
      let ship: ShipAt = { at: [0, 0, 0], heading: 0 };
      let bend = 0;
      for (let frame = 0; frame < 500; frame++) {
        if (frame === 60) pod.call();
        if (frame % 25 === 0) bend = (random() - 0.5) * 2.4;
        // Some turn right around, faster than by hand.
        if (seed % 4 === 0 && frame % 40 < 10) bend = 9;
        const heading = ship.heading + bend * STEP;
        const speed = seed % 2 ? 37 : 22;
        ship = {
          at: [
            ship.at[0] + Math.cos(heading) * speed * STEP,
            0,
            ship.at[2] - Math.sin(heading) * speed * STEP,
          ],
          heading,
        };
        pod.step(STEP, ship);
        for (const { seen, at } of pod.all) {
          if (!seen) continue;
          leaps++;
          expect(offHull(ship, at.x, at.z)).toBeGreaterThan(2.5 * DOLPHIN - 0.01);
        }
      }
    }
    expect(leaps).toBeGreaterThan(500);
  });

  it('leap only over open water, and splash as they come out and go in', () => {
    const { pod, water } = setup(2);
    const shut = setup(2, () => 1);
    for (const { pod: some } of [{ pod }, shut]) {
      some.step(STEP, sail(0, 22));
      for (let time = STEP; time < 3; time += STEP) some.step(STEP, sail(time, 22));
      some.call();
    }
    let seen = 0;
    for (let time = 3; time < 18; time += STEP) {
      pod.step(STEP, sail(time, 22));
      shut.pod.step(STEP, sail(time, 22));
      seen += pod.all.filter((one) => one.seen).length;
      expect(shut.pod.all.some((one) => one.seen)).toBe(false);
    }
    expect(seen).toBeGreaterThan(30);
    expect(water.splash.mock.calls.length).toBeGreaterThan(3);
    expect(water.splash.mock.calls.length % 2).toBe(0);
    expect(shut.water.splash).not.toHaveBeenCalled();
    pod.call();
    pod.rest();
    expect(pod.step(STEP, sail(18, 22))).toBe(false);
  });
});
