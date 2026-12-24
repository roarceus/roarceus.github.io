import { describe, expect, it } from 'vitest';

import {
  bargePath,
  craneAt,
  cranePath,
  craneReach,
  HOOK,
  HOP_MS,
  hopAside,
  OFF_BARGE,
  PARKED,
  type CraneKey,
} from './crane';
import { LIFT_MS } from './lift';
import { CRANE, DECK, POD } from './places';

const yard = { angle: 0.9, reach: 8 };
/** A place on the ground, with the hook on a container there. */
const slot = { angle: -0.4, reach: 11, height: 5 };
/** The top of the hook's travel. */
const UP = CRANE.jib - 1.2;

/** The times at which each leg ends; the first key is only where it starts. */
const ends = ([, ...legs]: CraneKey[]) =>
  legs.reduce<number[]>((all, { ms }) => [...all, (all.at(-1) ?? 0) + ms], []);

describe('cranePath', () => {
  it("takes as long as the concept's lifts, which the game's steps wait for", () => {
    expect(LIFT_MS).toEqual({ out: 1760, in: 1750, barge: 2960 });
    for (const dir of ['in', 'out'] as const) {
      expect(ends(cranePath(dir, PARKED, yard, slot)).at(-1)).toBe(LIFT_MS[dir]);
    }
  });

  it('starts where the hook is, and ends with it up', () => {
    const from = { angle: 2, reach: 6, height: 4 };
    for (const dir of ['in', 'out'] as const) {
      const path = cranePath(dir, from, yard, slot);
      expect(craneAt(path, 0)).toMatchObject(from);
      expect(craneAt(path, LIFT_MS[dir])).toMatchObject({
        ...(dir === 'in' ? { angle: slot.angle, reach: slot.reach } : yard),
        height: UP,
      });
    }
  });

  it('matches its key at the end of every leg', () => {
    for (const dir of ['in', 'out'] as const) {
      const path = cranePath(dir, PARKED, yard, slot);
      ends(path).forEach((end, i) => {
        const { angle, reach, height } = path[i + 1] ?? PARKED;
        expect(craneAt(path, end)).toMatchObject({ angle, reach, height });
      });
    }
  });

  it('never swings the long way round', () => {
    const from = { angle: 3, reach: 8, height: UP };
    const path = cranePath('in', from, { angle: -3, reach: 8 }, slot);
    for (let ms = 0; ms <= (ends(path)[0] ?? 0); ms += 10) {
      // The short way is through pi: never near 0.
      expect(Math.cos(craneAt(path, ms).angle)).toBeLessThan(-0.98);
    }
  });

  it('holds the container from the first touch to its place, going in', () => {
    const path = cranePath('in', PARKED, yard, slot);
    const [swung = 0, , , down = 0, up = 0] = ends(path);
    expect(craneAt(path, swung - 1).carrying).toBe(false);
    for (let ms = swung + 1; ms < down; ms += 10) expect(craneAt(path, ms).carrying).toBe(true);
    for (let ms = down; ms <= up; ms += 10) expect(craneAt(path, ms).carrying).toBe(false);
    // It's down at its place.
    expect(craneAt(path, down)).toMatchObject(slot);
  });

  it('holds it from the hook reaching it until it is gone, going out', () => {
    const path = cranePath('out', PARKED, yard, slot);
    const [, touch = 0, , , gone = 0] = ends(path);
    expect(craneAt(path, touch - 1).carrying).toBe(false);
    expect(craneAt(path, touch)).toMatchObject(slot);
    for (let ms = touch + 1; ms < gone; ms += 10) expect(craneAt(path, ms).carrying).toBe(true);
  });

  it('grows the container at the pier, and shrinks it there', () => {
    const into = cranePath('in', PARKED, yard, slot);
    const [swung = 0, grown = 0] = ends(into);
    expect(craneAt(into, 0).size).toBe(0);
    expect(craneAt(into, swung).size).toBe(0);
    expect(craneAt(into, grown).size).toBe(1);
    expect(craneAt(into, LIFT_MS.in).size).toBe(1);
    const out = cranePath('out', PARKED, yard, slot);
    const before = ends(out).at(-2) ?? 0;
    expect(craneAt(out, 0).size).toBe(1);
    expect(craneAt(out, before).size).toBe(1);
    expect(craneAt(out, LIFT_MS.out).size).toBe(0);
  });
});

describe('bargePath', () => {
  const deck = { angle: 2.4, reach: 12, height: 3.4, turn: -1.96 };
  const path = bargePath(PARKED, deck, slot);

  it("takes as long as the game's steps wait for it, and ends as any other lift", () => {
    expect(ends(path).at(-1)).toBe(LIFT_MS.barge);
    for (const ms of [0, 100, 300, 600, 700]) {
      const { turn: _, ...at } = craneAt(path, LIFT_MS.barge - ms);
      const { turn: __, ...other } = craneAt(cranePath('in', PARKED, yard, slot), LIFT_MS.in - ms);
      expect(at).toEqual(other);
    }
  });

  it('takes the container from the deck, whole, and never drags it', () => {
    expect(craneAt(path, OFF_BARGE.grip - 1).carrying).toBe(false);
    expect(craneAt(path, OFF_BARGE.grip)).toMatchObject({ ...deck, size: 1, carrying: true });
    for (let ms = OFF_BARGE.grip; ms <= OFF_BARGE.clear; ms += 10) {
      expect(craneAt(path, ms)).toMatchObject({ angle: deck.angle, reach: deck.reach, turn: deck.turn });
    }
    expect(craneAt(path, OFF_BARGE.clear).height).toBe(UP);
    for (let ms = 0; ms <= LIFT_MS.barge; ms += 10) expect(craneAt(path, ms).size).toBe(1);
  });

  it('turns it straight on the way', () => {
    expect(craneAt(path, 2260).turn).toBe(0);
  });
});

describe('craneReach', () => {
  it('aims the jib at a spot, no further than it goes', () => {
    const at = craneReach({ x: -8, z: -3 }, 2, -3);
    expect([at.angle, at.reach]).toEqual([expect.closeTo(0), expect.closeTo(10)]);
    // Around y as three.js turns things: a spot nearer the viewer is a turn the other way.
    expect(craneReach({ x: 0, z: 0 }, 0, 5).angle).toBeCloseTo(-Math.PI / 2);
    expect(craneReach({ x: 0, z: 0 }, 40, 0).reach).toBe(CRANE.reach);
  });
});

describe('hopAside', () => {
  it('lands on the ground once the one under it has gone', () => {
    expect(hopAside('out', 0)).toEqual({ rise: 1, aside: 0 });
    expect(hopAside('out', LIFT_MS.out)).toEqual({ rise: 0, aside: 0 });
  });

  it('is back on top after the new one is down', () => {
    expect(hopAside('in', 0)).toEqual({ rise: 0, aside: 0 });
    expect(hopAside('in', LIFT_MS.in).rise).toBeGreaterThan(1);
    expect(hopAside('in', HOP_MS.in)).toEqual({ rise: 1, aside: 0 });
    // The game waits this much longer than the lift before the pod is Running.
    expect(HOP_MS.in).toBeLessThanOrEqual(LIFT_MS.in + 350);
    expect(HOP_MS.out).toBeLessThanOrEqual(LIFT_MS.out);
  });

  it('never goes through the container, the hook, or the containers in front', () => {
    // Containers are 2.24 high and deep and 2.32 apart in height; the hook is 0.9 deep.
    const [size, level, deck] = [2.24, POD.size, DECK];
    const hooked = { angle: 0, reach: 9, height: deck + HOOK };
    for (const dir of ['out', 'in'] as const) {
      const path = cranePath(dir, PARKED, yard, hooked);
      for (let ms = 0; ms <= HOP_MS[dir]; ms += 5) {
        const at = craneAt(path, ms);
        const { rise, aside } = hopAside(dir, ms);
        const [bottom, top] = [deck + rise * level, deck + rise * level + size];
        const about = `${dir} at ${String(ms)}`;
        // Whatever is in the lower one's column: the cable over it goes all the way up.
        if (Math.abs(at.angle - hooked.angle) < 0.2) {
          const under = at.carrying ? at.height - HOOK : at.height;
          if (top > under + 0.05) expect(aside, about).toBeGreaterThan(at.carrying ? size : 1.5);
        }
        // One stands two high in front, a row further (3.9): beside it, stay over it.
        if (aside + size > POD.deep) expect(bottom, about).toBeGreaterThanOrEqual(deck + 2 * level - 0.01);
      }
    }
  });
});
