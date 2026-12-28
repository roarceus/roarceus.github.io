import { describe, expect, it, vi } from 'vitest';

import { createAnimals, type Animals } from './animals';
import { bayOf, seeded } from './bay';
import { createHelm, createWaters } from './helm';
import { createSailor, type Pose } from './sail';
import { apart, finish, LAYOUTS, offOutline, ports, spot } from './test-harbor';
import { SIZE } from './whale';

import type { Circle } from './hull';
import type { SceneLayout, Vec3 } from './layout';

const FRAME = 1000 / 30;
/** As in helm.test.ts: set HELM_SEEDS=30 after changing how something moves. */
const SEEDS = Number(process.env.HELM_SEEDS ?? 2);

const setup = (layout: SceneLayout, seed: number, raft?: () => Circle[]) => {
  const bay = { ...bayOf(layout), ...(raft && { raft }) };
  const random = seeded(seed * 6151 + 11);
  const parts = createAnimals(layout, bay, {
    random,
    water: { ring: vi.fn(), foam: vi.fn(), drop: vi.fn(), splash: vi.fn() },
    blow: vi.fn(),
    sees: () => true,
    inView: () => {
      const [x, , z] = bay.spot(random() * 6.28, random());
      return [x, z];
    },
  });
  const animals = finish(parts);
  const waters = createWaters(layout, () => new Set(), { ...bay, movers: animals.solids });
  return { bay, animals, waters };
};

/** What of an animal, as it's drawn, the hull is in. */
const within = ({ whale, seals, dolphins, boat }: Animals, pose: Pose): string | undefined => {
  const isIn = (x: number, z: number, r: number) => offOutline(pose, [x, 0, z]) < r;
  const { x, z, turn } = whale.line();
  if (
    whale.up() &&
    whale.spine.some(
      (point) =>
        point.y > -1.7 && isIn(x + Math.cos(turn) * point.x * SIZE, z - Math.sin(turn) * point.x * SIZE, 1.9),
    )
  )
    return 'the whale';
  if (
    seals.all.some(
      ({ seen, state, at, size }) => seen && state !== 'rest' && at.y > -2.5 && isIn(at.x, at.z, 0.6 * size),
    )
  )
    return 'a seal';
  if (dolphins.all.some(({ seen, at }) => seen && at.y > -1 && isIn(at.x, at.z, 0.6))) return 'a dolphin';
  if (boat.solids().some((circle) => isIn(circle.x, circle.z, circle.r - 0.05))) return 'the boat';
  return undefined;
};

/** Which of them are in each other, as drawn. */
const crossed = ({ whale, seals, dolphins, boat }: Animals): string | undefined => {
  const { x, z, turn } = whale.line();
  const body = whale.up()
    ? whale.spine
        .filter(({ y }) => y > -1.7)
        .map((point) => [x + Math.cos(turn) * point.x * SIZE, z - Math.sin(turn) * point.x * SIZE] as const)
    : [];
  const off = (ax: number, az: number, r: number) =>
    body.some(([bx, bz]) => Math.hypot(ax - bx, az - bz) < 1.9 + r);
  if (boat.solids().some((c) => off(c.x, c.z, c.r))) return 'the boat in the whale';
  if (
    seals.all.some(({ seen, state, at }) => seen && state === 'look' && at.y > -2.6 && off(at.x, at.z, 0.6))
  )
    return 'a seal in the whale';
  if (dolphins.all.some(({ seen, at }) => seen && at.y > -1 && off(at.x, at.z, 0.6)))
    return 'a dolphin in the whale';
  return undefined;
};

describe.each(LAYOUTS)('the animals together, %s', (_, layout) => {
  it.each(Array.from({ length: SEEDS }, (_seed, i) => i))(
    'are never sailed through, by hand or on a trip, and never hold the ship (seed %i)',
    (seed) => {
      const { bay, animals, waters } = setup(layout, seed);
      const next = seeded(seed * 2477 + 3);
      const wrong: string[] = [];
      let time = 0;
      const check = (pose: Pose, how: string) => {
        const thing = within(animals, pose);
        if (thing) wrong.push(`${how} at ${(time / 1000).toFixed(1)} s: in ${thing}`);
      };
      for (let run = 0; run < 12; run++) {
        const { x, z } = animals.boat.at();
        // Every third run begins by the fishing boat.
        const start: Vec3 = run % 3 ? bay.spot(next() * 6.28, 0.3 + next() * 0.5) : [x + 18, 0, z + 12];
        const from: Pose = { at: start, heading: next() * 6 };
        // Where no ship gets to: in one of them, or in a rock.
        if (bay.rocks.some(({ at, size }) => offOutline(from, at) < size * 1.25)) continue;
        if (animals.solids().some((c) => offOutline(from, [c.x, 0, c.z]) < c.r + 1)) continue;
        const helm = createHelm(waters, from);
        const both = (course: { x: number; z: number }, boost: boolean) => {
          time += FRAME;
          helm.step(FRAME, course, boost);
          animals.step(FRAME / 1000, helm.pose());
          check(helm.pose(), `steering, run ${String(run)}`);
        };
        for (let leg = 0; leg < 10; leg++) {
          if (leg === 2) animals.whale.call();
          if (leg === 5) animals.dolphins.call();
          // At the nearest of them, half of the time.
          const [near] = animals
            .solids()
            .sort((a, b) => apart(helm.pose().at, [a.x, 0, a.z]) - apart(helm.pose().at, [b.x, 0, b.z]));
          const [hx, , hz] = helm.pose().at;
          const angle = near && leg % 2 ? Math.atan2(near.z - hz, near.x - hx) : next() * 6.28;
          const boost = next() < 0.5;
          for (let at = 0; at < 1000 + next() * 2000; at += FRAME)
            both({ x: Math.cos(angle), z: Math.sin(angle) }, boost);
        }
        // Beside one of them: some way always leads off, though maybe not straight away, where an island can lie.
        const here = helm.pose();
        if (animals.solids().some((c) => offOutline(here, [c.x, 0, c.z]) - c.r < 1)) {
          let most = 0;
          for (let way = 0; way < 8 && most < 3; way++) {
            const angle = (way * Math.PI) / 4;
            for (let i = 0; i < 30; i++) both({ x: Math.cos(angle), z: Math.sin(angle) }, false);
            most = apart(helm.pose().at, here.at);
          }
          if (most < 3) wrong.push(`run ${String(run)}: held`);
        }
        // Then home or to a dock, while they go on.
        const port = ports(layout)[Math.floor(next() * ports(layout).length)];
        const sailor = createSailor(layout);
        sailor.put(helm.pose(), waters.pilot);
        sailor.go(port);
        for (let i = 0, moves = true; moves && i < 1500; i++) {
          time += FRAME;
          moves = sailor.step(FRAME, false);
          const pose = { at: sailor.at(), heading: sailor.heading() };
          animals.step(FRAME / 1000, { ...pose, trip: moves });
          check(pose, `the trip of run ${String(run)}`);
        }
        if (apart(sailor.at(), spot(layout, port))) wrong.push(`run ${String(run)}: ends elsewhere`);
      }
      expect(wrong).toEqual([]);
      expect(time).toBeGreaterThan(60_000);
    },
    60_000,
  );

  it('keep out of each other', () => {
    const wrong = new Map<string, number>();
    let looks = 0;
    let up = 0;
    const { bay, animals } = setup(layout, 1);
    for (let seed = 1; seed < 61; seed++) {
      animals.rest();
      const next = seeded(seed * 53 + 1);
      const rocks = bay.rocks.filter(({ seal }) => seal);
      const { x, z } = animals.boat.at();
      const rock = rocks[seed % rocks.length];
      // By a seal rock, so they watch it, or by the fishing boat, whichever way it lies.
      const angle = next() * 6.28;
      const [byX, byZ] = seed % 4 && rock ? [rock.at[0], rock.at[2]] : [x, z];
      const [atX, atZ] = [byX + Math.cos(angle) * 18, byZ + Math.sin(angle) * 18];
      const heading = next() * 6.28;
      for (let frame = 0; frame < 700; frame++) {
        // Back and forth a little: a ship that sails has the whale beside it.
        const ship = { at: [atX + (frame % 60) / 15, 0, atZ] as Vec3, heading };
        if (!animals.whale.up() && frame > 200 && frame % 10 === 0) animals.whale.call();
        if (frame === 300) animals.dolphins.call();
        animals.step(FRAME / 1000, ship);
        looks += animals.seals.all.filter(({ state }) => state === 'look').length;
        up += Number(animals.whale.up());
        const which = crossed(animals);
        if (which) wrong.set(which, (wrong.get(which) ?? 0) + 1);
      }
    }
    expect([...wrong]).toEqual([]);
    expect(looks).toBeGreaterThan(1000);
    expect(up).toBeGreaterThan(1000);
  }, 60_000);

  it('never come up under the plunger, wherever it drifts (#367)', () => {
    const [mx, , mz] = layout.controlPlane.position;
    // Around the lighthouse, as wide as it ever goes.
    const at = (time: number) => ({ x: mx + Math.cos(time / 90) * 44, z: mz + Math.sin(time / 90) * 44 });
    let [least, up, time] = [Infinity, 0, 0];
    for (let seed = 1; seed <= 6; seed++) {
      const { animals } = setup(layout, seed, () => [{ ...at(time), r: 2.1 }]);
      for (let i = 0; i < 9000; i++) {
        time += 0.1;
        const { x, z } = at(time);
        animals.step(0.1, { at: layout.ship, heading: 0 });
        if (i % 20 === 0) animals.whale.call();
        for (const one of animals.whale.solids()) {
          up++;
          least = Math.min(least, Math.hypot(one.x - x, one.z - z) - one.r - 2.1);
        }
      }
    }
    expect(up).toBeGreaterThan(500);
    expect(least).toBeGreaterThan(0);
  }, 60_000);

  it('go away at once with motion off, and the boat stays, as solid as before', () => {
    const { animals } = setup(layout, 1);
    const ship = { at: layout.ship, heading: 0 };
    animals.step(0.03, ship);
    animals.whale.call();
    animals.dolphins.call();
    expect(animals.step(0.03, ship)).toBe(true);
    animals.rest();
    expect(animals.whale.up()).toBe(false);
    expect(animals.dolphins.all.some(({ seen }) => seen)).toBe(false);
    expect(animals.solids()).toEqual(animals.boat.solids());
    expect(animals.step(0, ship)).toBe(false);
    expect(animals.whale.up()).toBe(false);
  });
});
