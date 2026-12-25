import { describe, expect, it, vi } from 'vitest';

import { bayOf, seeded } from './bay';
import { offHull, type ShipAt } from './hull';
import { LAYOUTS, roomOf } from './test-harbor';
import { bend, createWhale, SIZE, SPINE } from './whale';

const STEP = 1 / 30;
const quiet = () => ({ ring: vi.fn(), foam: vi.fn(), drop: vi.fn(), splash: vi.fn() });

describe.each(LAYOUTS)('the whale, %s', (_, layout) => {
  const bay = bayOf(layout);
  const room = roomOf(layout, bay);
  const setup = (seed: number, sees: (x: number, z: number) => boolean = () => true) => {
    const random = seeded(seed * 7919 + 3);
    const water = quiet();
    const blow = vi.fn();
    const inView = () => {
      const [x, , z] = bay.spot(random() * 6.28, random());
      return [x, z] as const;
    };
    return { random, water, blow, whale: createWhale({ room, inView, sees, random, water, blow }) };
  };
  const berth: ShipAt = { at: layout.ship, heading: 1 };
  /** All of it on the water: its flukes to both sides. */
  const body = ({ spine, line }: ReturnType<typeof createWhale>) => {
    const { x, z, turn } = line();
    return spine
      .filter(({ y }) => y > -1.7)
      .map((point) => [x + Math.cos(turn) * point.x * SIZE, z - Math.sin(turn) * point.x * SIZE] as const);
  };

  it('comes up only where all of it has room, 24 or more from the ship, and off its ways between docks', () => {
    let visits = 0;
    for (let seed = 1; seed < 30; seed++) {
      const { whale, random } = setup(seed);
      const [x, , z] = bay.spot(random() * 6.28, random() * 0.9);
      const ship: ShipAt = seed % 2 ? berth : { at: [x, 0, z], heading: random() * 6 };
      for (let frame = 0; frame < 1200; frame++) {
        // Sampled: each look measures every way the ship may sail.
        if (!whale.step(STEP, ship) || frame % 40) continue;
        visits++;
        for (const [bx, bz] of body(whale)) {
          expect(room(bx, bz, true)).toBeGreaterThan(4);
          expect(Math.hypot(bx - ship.at[0], bz - ship.at[2])).toBeGreaterThan(24);
        }
      }
    }
    expect(visits).toBeGreaterThan(20);
  });

  it('comes up beside a ship that sails, on either side of it', () => {
    const sides = new Set<number>();
    for (let seed = 1; seed < 12; seed++) {
      const { whale } = setup(seed);
      const [x, , z] = bay.spot(2, 0.5);
      let ship: ShipAt = { at: [x, 0, z], heading: 0 };
      for (let time = 0; time < 30 && !whale.up(); time += STEP) {
        ship = { at: [x + (time % 2), 0, z], heading: 0 };
        whale.step(STEP, ship);
      }
      expect(whale.up()).toBe(true);
      const { x: lineX, z: lineZ, turn } = whale.line();
      const [dx, dz] = [lineX + Math.cos(turn) * 8 - ship.at[0], lineZ - Math.sin(turn) * 8 - ship.at[2]];
      expect(Math.hypot(dx, dz)).toBeLessThan(75);
      expect(dx).toBeGreaterThan(0);
      sides.add(Math.sign(dz));
    }
    expect(sides.size).toBe(2);
  });

  it('comes up beside the ship only where the visitor sees it', () => {
    let both = 0;
    for (let seed = 1; seed < 60; seed++) {
      const [x, , z] = bay.spot((seed * 2.4) % 6.28, 0.5);
      /** Which side it comes up on, when only that side is in view, or none. */
      const side = (seen: (dz: number) => boolean) => {
        const { whale } = setup(seed, (_x, atZ) => seen(atZ - z));
        for (let time = 0; time < 7 && !whale.up(); time += STEP)
          whale.step(STEP, { at: [x + (time % 2), 0, z], heading: 0 });
        const { z: lineZ, turn } = whale.line();
        return whale.up() ? Math.sign(Math.round(lineZ - Math.sin(turn) * 8 * SIZE - z)) : undefined;
      };
      const [left, right] = [side((dz) => dz < -1), side((dz) => dz > 1)];
      expect([-1, undefined]).toContain(left);
      expect([1, undefined]).toContain(right);
      expect(side(() => false)).toBeUndefined();
      if (left && right) both++;
    }
    expect(both).toBeGreaterThan(5);
  });

  it('shows itself before the fastest ship is there', () => {
    let visits = 0;
    for (const pace of [22, 37])
      for (let seed = 1; seed < 80; seed++) {
        const { whale } = setup(seed);
        const [x, , z] = bay.spot((seed * 2.4) % 6.28, 0.3);
        let ship: ShipAt = { at: [x, 0, z], heading: 0 };
        for (let time = 0; time < 2; time += STEP) {
          ship = { at: [x + time * pace, 0, z], heading: 0 };
          whale.step(STEP, ship);
        }
        if (!whale.call()) continue;
        visits++;
        const off = Math.min(...whale.solids().map((c) => offHull(ship, c.x, c.z) - c.r));
        // By then the water swells and a ring runs out.
        expect(off).toBeGreaterThan(pace * 1.2);
      }
    expect(visits).toBeGreaterThan(20);
  });

  it('takes a spot at random, and none that is hidden', () => {
    const spots = new Set<string>();
    for (let seed = 1; seed < 9; seed++) {
      const { whale } = setup(seed);
      whale.step(STEP, berth);
      expect(whale.call()).toBe(true);
      spots.add(whale.line().x.toFixed());
    }
    expect(spots.size).toBeGreaterThan(5);
    const { whale } = setup(1, () => false);
    whale.step(STEP, berth);
    expect(whale.call()).toBe(false);
  });

  it('leaves over half a minute between two visits', () => {
    const { whale } = setup(3);
    const rests: number[] = [];
    let since: number | undefined;
    for (let time = 0; time < 900; time += STEP) {
      const was = whale.up();
      whale.step(STEP, berth);
      if (was && !whale.up()) since = time;
      else if (!was && whale.up() && since !== undefined) rests.push(time - since);
    }
    expect(rests.length).toBeGreaterThan(6);
    expect(Math.min(...rests)).toBeGreaterThan(34);
  });

  it('waits while the ship is on a trip of its own', () => {
    const { whale } = setup(2);
    for (let time = 0; time < 60; time += STEP)
      expect(whale.step(STEP, { ...berth, trip: true })).toBe(false);
    expect(whale.call()).toBe(false);
  });

  it('never jumps between frames, and swells, splashes, blows twice, and shows its tail', () => {
    const { whale, water, blow } = setup(4);
    whale.step(STEP, berth);
    whale.call();
    let last = whale.spine.map((point) => ({ ...point }));
    let [most, high, tail] = [0, 0, 0];
    let breaths = 0;
    let blew = false;
    while (whale.step(STEP, berth)) {
      whale.spine.forEach((point, i) => {
        const was = last[i] ?? point;
        most = Math.max(most, Math.hypot(point.x - was.x, point.y - was.y));
        expect(Math.abs(point.a - was.a)).toBeLessThan(0.15);
      });
      last = whale.spine.map((point) => ({ ...point }));
      high = Math.max(high, whale.swell().high);
      if ((whale.spine[7]?.x ?? 0) > 5) tail = Math.max(tail, whale.spine[35]?.y ?? 0);
      const blows = blow.mock.calls.length > 0;
      blow.mockClear();
      if (blows && !blew) breaths++;
      blew = blows;
    }
    expect(most).toBeLessThan(0.6);
    expect(high).toBeGreaterThan(1);
    expect(breaths).toBe(2);
    expect(tail).toBeGreaterThan(1);
    expect(water.splash).toHaveBeenCalledTimes(2);
    expect(whale.swell().high).toBe(0);
  });

  it('is solid all along what it still has to swim, and nowhere once it is gone', () => {
    const { whale } = setup(5);
    expect(whale.solids()).toEqual([]);
    whale.step(STEP, berth);
    whale.call();
    while (whale.step(STEP, berth)) {
      const solids = whale.solids();
      for (const [x, z] of body(whale))
        expect(Math.min(...solids.map((c) => Math.hypot(c.x - x, c.z - z) - c.r))).toBeLessThan(0);
    }
    expect(whale.solids()).toEqual([]);
    whale.call();
    whale.rest();
    expect(whale.up()).toBe(false);
    expect(whale.solids()).toEqual([]);
  });
});

it('keeps the whale as long, however it bends', () => {
  const spine = Array.from({ length: SPINE.points }, () => ({ x: 0, y: 0, a: 0 }));
  for (let snout = -9; snout < 40; snout += 0.5) {
    bend(spine, snout, snout);
    const long = spine.slice(1).reduce((sum, { x, y }, i) => {
      const was = spine[i] ?? { x, y };
      return sum + Math.hypot(x - was.x, y - was.y);
    }, 0);
    expect(long).toBeGreaterThan(18);
    expect(long).toBeLessThan(25);
  }
});
