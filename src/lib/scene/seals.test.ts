import { describe, expect, it, vi } from 'vitest';

import { bayOf, seeded } from './bay';
import { offHull, type ShipAt } from './hull';
import { createSeals, sealPlaces, type Seals } from './seals';
import { LAYOUTS, roomOf } from './test-harbor';

const quiet = () => ({ ring: vi.fn(), foam: vi.fn(), drop: vi.fn(), splash: vi.fn() });

const sealOf = ({ all }: Seals, i: number) => {
  const seal = all[i];
  if (!seal) throw new Error('missing');
  return seal;
};

describe.each(LAYOUTS)('the seals, %s', (_, layout) => {
  const bay = bayOf(layout);
  const room = roomOf(layout, bay);
  const places = sealPlaces(layout, bay, room);
  const setup = (seed = 1) => {
    const water = quiet();
    return { water, seals: createSeals(places, { room, random: seeded(seed * 97 + 5), water }) };
  };
  const away: ShipAt = { at: bay.spot(-0.5, 0.9), heading: 0 };
  /** The ship at rest `off` from a seal's place, on its side of the rock. */
  const beside = (i: number, off: number): ShipAt => {
    const place = places[i];
    if (!place) throw new Error('missing');
    const { at, by } = place;
    const far = Math.hypot(at[0] - by[0], at[2] - by[2]);
    const [x, z] = [(at[0] - by[0]) / far, (at[2] - by[2]) / far];
    return { at: [at[0] + x * off, 0, at[2] + z * off], heading: Math.atan2(-x, -z) };
  };

  it('has seven on the rocks and two on the sand, with water before them and no way of the ship', () => {
    expect(places).toHaveLength(9);
    for (const { by, at, edge } of places) {
      const far = Math.hypot(at[0] - by[0], at[2] - by[2]);
      const out = (by_: number) =>
        room(by[0] + ((at[0] - by[0]) / far) * by_, by[2] + ((at[2] - by[2]) / far) * by_, true);
      expect(out(edge + 5.5)).toBeGreaterThan(2);
    }
  });

  /** The middle of its body from tail to nose, and half of its width. */
  const bodyOf = ({ at, turn, size }: (typeof places)[number]) => ({
    r: 0.72 * size,
    spine: Array.from({ length: 20 }, (_n, i) => (i / 4 - 2.5) * size).map(
      (along) => [at[0] + Math.cos(turn) * along, at[2] - Math.sin(turn) * along] as const,
    ),
  });

  it('look out over the water, not inland', () => {
    for (const { by, at, turn } of places) {
      const far = Math.hypot(at[0] - by[0], at[2] - by[2]);
      const out = (Math.cos(turn) * (at[0] - by[0]) - Math.sin(turn) * (at[2] - by[2])) / far;
      expect(out).toBeGreaterThan(0.6);
    }
  });

  it('lie clear of each other and of the loose stone on their rock, and slide past it', () => {
    let pairs = 0;
    places.slice(0, 7).forEach((place, i) => {
      const { r, spine } = bodyOf(place);
      const { by, at, edge } = place;
      for (const other of places.slice(i + 1, 7).filter((one) => one.by === by)) {
        const body = bodyOf(other);
        const apart = spine.flatMap(([x, z]) => body.spine.map(([ox, oz]) => Math.hypot(x - ox, z - oz)));
        expect(Math.min(...apart) - r - body.r).toBeGreaterThan(0.3);
        pairs++;
      }
      // Where `bay-land.ts` draws the stone, in sizes of the rock.
      const rock = bay.rocks.find((one) => one.at === by)?.size ?? NaN;
      const far = Math.hypot(at[0] - by[0], at[2] - by[2]);
      const way = Array.from({ length: 30 }, (_n, step) => 1 + ((edge + 2.6 - far) / far) * (step / 29)).map(
        (share) => [by[0] + (at[0] - by[0]) * share, by[2] + (at[2] - by[2]) * share] as const,
      );
      for (const [x, z] of [...spine, ...way])
        expect(Math.hypot(x - by[0] + 0.75 * rock, z - by[2] + 0.6 * rock)).toBeGreaterThan(0.42 * rock + r);
    });
    expect(pairs).toBe(3);
  });

  it('goes through its steps in order, and lies as it did', () => {
    const { seals } = setup();
    const seal = sealOf(seals, 0);
    const home = { ...seal.at };
    const seen: string[] = [];
    const run = (seconds: number, ship: ShipAt) => {
      for (let time = 0; time < seconds; time += 1 / 30) {
        seals.step(1 / 30, ship);
        if (seen.at(-1) !== seal.state) seen.push(seal.state);
      }
    };
    run(3, away);
    run(12, beside(0, 18));
    expect(seen.slice(0, 5)).toEqual(['rest', 'turn', 'slide', 'under', 'look']);
    run(40, away);
    expect(seen.slice(-4)).toEqual(['look', 'under', 'climb', 'rest']);
    expect(Math.hypot(seal.at.x - home.x, seal.at.y - home.y, seal.at.z - home.z)).toBeLessThan(0.01);
    expect(Math.abs(seal.pitch)).toBeLessThan(0.1);
  });

  it.each(places.map((_place, i) => i))('leads with its nose, in and out (seal %i)', (i) => {
    for (const fps of [60, 30, 10]) {
      const { seals, water } = setup(i + 1);
      const seal = sealOf(seals, i);
      let was = { ...seal.at };
      let most = -1;
      const steps = new Set<string>();
      const wrong: string[] = [];
      for (let time = 0; time < 50; time += 1 / fps) {
        seals.step(1 / fps, time < 8 ? beside(i, 17) : away);
        const { x, y, z } = seal.at;
        const [dx, dy, dz] = [x - was.x, y - was.y, z - was.z];
        const long = Math.hypot(dx, dy, dz);
        was = { x, y, z };
        if (seal.state !== 'slide' && seal.state !== 'climb') continue;
        steps.add(seal.state);
        const flat = Math.cos(seal.pitch);
        const leads =
          (dx * Math.cos(seal.yaw) * flat + dy * Math.sin(seal.pitch) - dz * Math.sin(seal.yaw) * flat) /
          long;
        // It's put at the start of its climb under water.
        if (long < 1e-6 || long > 2) continue;
        most = Math.max(most, -leads);
        if (leads <= 0) wrong.push(`${seal.state} at ${time.toFixed(2)}`);
      }
      expect(wrong).toEqual([]);
      expect([...steps]).toEqual(['slide', 'climb']);
      expect(water.splash).toHaveBeenCalled();
    }
  });

  it('is never in the hull: it ducks before a ship at full boost', () => {
    let looks = 0;
    for (let seed = 1; seed < 9; seed++) {
      const { seals } = setup(seed);
      const i = seed % 7;
      for (let time = 0; time < 9; time += 1 / 30) seals.step(1 / 30, beside(i, 19));
      const seal = sealOf(seals, i);
      // To the start of a look, not into the end of one.
      for (const wait of ['under', 'look'])
        for (let time = 0; time < 40 && seal.state !== wait; time += 1 / 30)
          seals.step(1 / 30, beside(i, 19));
      for (let time = 0; time < 1; time += 1 / 30) seals.step(1 / 30, beside(i, 19));
      if (seal.state !== 'look') continue;
      looks++;
      const from = beside(i, 60).at;
      const far = Math.hypot(seal.at.x - from[0], seal.at.z - from[2]);
      const [x, z] = [(seal.at.x - from[0]) / far, (seal.at.z - from[2]) / far];
      for (let gone = 0; gone < far; gone += 37 / 30) {
        const ship: ShipAt = {
          at: [from[0] + x * gone, 0, from[2] + z * gone],
          heading: Math.atan2(-z, x),
        };
        seals.step(1 / 30, ship);
        if (seal.seen && seal.at.y > -2.6) expect(offHull(ship, seal.at.x, seal.at.z)).toBeGreaterThan(0.5);
      }
    }
    expect(looks).toBe(8);
  });

  it('has its whole way in and out to itself, from before it moves', () => {
    places.forEach(({ by, edge }, i) => {
      const { seals } = setup();
      const seal = sealOf(seals, i);
      const wet: string[] = [];
      let first: ReturnType<Seals['solids']> = [];
      for (let time = 0; time < 60; time += 1 / 30) {
        const was = seal.state;
        seals.step(1 / 30, time < 9 ? beside(i, 19) : away);
        if (seal.state !== was) first = seals.solids();
        const { state, at } = seal;
        const slides = state === 'slide' || state === 'climb';
        if (!slides || Math.hypot(at.x - by[0], at.z - by[2]) < edge) continue;
        wet.push(state);
        expect(first.some(({ x, z, r }) => Math.hypot(at.x - x, at.z - z) <= r)).toBe(true);
        expect(first.some(({ r }) => r > 3)).toBe(false);
      }
      expect(new Set(wet)).toEqual(new Set(['slide', 'climb']));
    });
  });

  it('ducks when something else comes where it looks, and comes up only where there is room', () => {
    let taken = false;
    const crowded = (x: number, z: number, ways?: boolean) => (taken ? 0 : room(x, z, ways));
    const seals = createSeals(places, { room: crowded, random: seeded(3), water: quiet() });
    const seal = sealOf(seals, 0);
    const run = (seconds: number) => {
      for (let time = 0; time < seconds; time += 1 / 30) seals.step(1 / 30, beside(0, 19));
    };
    for (let time = 0; time < 40 && (seal.state !== 'look' || seal.at.y < -1.9); time += 1 / 30) run(1 / 30);
    expect(seal.seen).toBe(true);
    taken = true;
    run(1);
    expect(seal.seen).toBe(false);
    run(20);
    expect(seal.state).toBe('under');
    taken = false;
    run(1);
    expect(seal.state).toBe('look');
  });

  it('stays on its rock while the ship lies in its way, and for a ship on a trip', () => {
    const { seals } = setup();
    for (let time = 0; time < 5; time += 1 / 30) seals.step(1 / 30, beside(0, 6));
    expect(seals.all[0]?.state).toBe('rest');
    for (let time = 0; time < 5; time += 1 / 30) seals.step(1 / 30, { ...beside(0, 18), trip: true });
    expect(seals.all[0]?.state).toBe('rest');
  });

  it('is solid in the water only, and back on its rock at once with motion off', () => {
    const { seals } = setup();
    expect(seals.solids()).toEqual([]);
    for (let time = 0; time < 1.4; time += 1 / 30) seals.step(1 / 30, beside(0, 18));
    expect(seals.solids().length).toBeGreaterThan(0);
    seals.rest();
    expect(seals.solids()).toEqual([]);
    expect(seals.all[0]).toMatchObject({ state: 'rest', seen: true, pitch: 0 });
  });
});
