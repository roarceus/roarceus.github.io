import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { bayOf, seeded } from '@/lib/scene/bay';
import { createDrift, eyeOf, RAFT, type Drift } from '@/lib/scene/drift';
import { createHelm, createWaters } from '@/lib/scene/helm';
import { offHull, type ShipAt } from '@/lib/scene/hull';
import type { Arrangement, Vec3 } from '@/lib/scene/layout';
import { createSailor } from '@/lib/scene/sail';
import { boxes, finish, LAYOUTS, off, offOutline, pairs, ports } from '@/lib/scene/test-harbor';

import { homeView } from './camera';
import { homeLens } from './plunger';

/** The plunger's raft (#367), with the home view as the scene has it. */

const [[, layout]] = LAYOUTS as [(typeof LAYOUTS)[number]];
const middle = layout.controlPlane.position;
const newest = layout.nodes[0]?.position ?? middle;
const berthed: ShipAt = { at: layout.ship, heading: createSailor(layout).heading() };
const SIZES: [string, number, number, Arrangement][] = [
  ['a desk', 1280, 800, 'wide'],
  ['a wide desk', 2560, 1080, 'wide'],
  ['a phone sideways', 844, 390, 'wide'],
  ['a tablet', 768, 1024, 'upright'],
  ['a phone', 390, 844, 'upright'],
  ['the smallest phone', 320, 568, 'upright'],
];

const point = new Vector3();
const launch = (size: (typeof SIZES)[number], seed: number) => {
  const [, width, height, arrangement] = size;
  const [box, insets] = [
    { width, height },
    { top: 0, left: 0, right: 0, bottom: 0 },
  ];
  const lens = homeLens(homeView(middle, newest, box, insets, arrangement), box, insets, arrangement);
  const seen = (x: number, z: number) => {
    point.set(x, 1, z).project(lens);
    return [point.x, point.y] as const;
  };
  // As wide as the plunger's bubble.
  const wide = Math.max(0.098, (192 * Math.tan((lens.fov * Math.PI) / 360)) / height);
  const eye = eyeOf(lens.position, { width, height }, seen, wide / 2);
  const drift = finish(createDrift(layout, arrangement, () => eye, seeded(seed * 7919)));
  return { drift, eye };
};
const STEP = 0.1;
/** Where it is every tenth of a second. */
const watch = (drift: Drift, minutes: number, ship: ShipAt, seen: () => void) => {
  for (let time = 0; time < minutes * 60; time += STEP) {
    drift.step(STEP, ship);
    seen();
  }
};
const onLand = (x: number, z: number) =>
  Math.min(
    Math.hypot(x - middle[0], z - middle[2]) - 13.8,
    ...layout.nodes.map(
      ({ position, radius }) => Math.hypot(x - position[0], z - position[2]) - radius * 1.42,
    ),
    ...boxes(layout).map((box) => off(box, [x, 0, z])),
  ) - RAFT;

describe.each(SIZES)('the raft from home on %s', (...size) => {
  const wide = size[3] === 'wide';
  it.each([1, 2, 3, 4])('goes its way in order, in open water (seed %i)', (seed) => {
    const { drift, eye } = launch(size, seed);
    const order: string[] = [];
    let [passes, hidden, behind, early, shown, count] = [0, 0, false, 0, 0, 0];
    let [land, hull] = [Infinity, Infinity];
    expect(eye.shows(drift.at().x, drift.at().z)).toBe(true);
    expect(eye.behindTower(middle, drift.at().x, drift.at().z)).toBe(false);
    watch(drift, 25, berthed, () => {
      const { x, z } = drift.at();
      if (order.at(-1) !== drift.stretch()) order.push(drift.stretch());
      land = Math.min(land, onLand(x, z));
      hull = Math.min(hull, offOutline(berthed, [x, 0, z]) - RAFT);
      if (order.length > (wide ? 3 : 2)) return;
      count++;
      if (eye.shows(x, z)) shown++;
      const now = eye.behindTower(middle, x, z);
      if (now && !behind) passes++;
      behind = now;
      if (now) hidden += STEP;
      if (eye.inFront(middle, x, z) && !order.includes('front')) early += STEP;
    });
    expect(order.slice(0, wide ? 4 : 3)).toEqual(
      wide ? ['left', 'right', 'front', 'left'] : ['left', 'front', 'left'],
    );
    expect(land).toBeGreaterThan(0.3);
    expect(hull).toBeGreaterThan(0.5);
    // Upright, the front is where it goes next anyway.
    if (wide) expect(early).toBe(0);
    // Upright, its bubble only brushes the tower's side.
    if (wide) expect(passes).toBe(1);
    expect(hidden).toBeLessThan(wide ? 125 : 90);
    expect(shown / count).toBeGreaterThan(wide ? 0.7 : 0.45);
  });
});

describe('how the raft moves', () => {
  it('is super slow, turns only in curves, and never jumps', () => {
    const { drift } = launch(SIZES[0] ?? raise(), 3);
    let was = drift.at();
    let [heading, turn] = [NaN, NaN];
    watch(drift, 15, berthed, () => {
      const now = drift.at();
      const [dx, dz] = [now.x - was.x, now.z - was.z];
      expect(Math.hypot(dx, dz)).toBeLessThan(0.31 * STEP);
      if (Math.hypot(dx, dz) > 0.01 * STEP) {
        const next = Math.atan2(dx, dz);
        const turned = Math.atan2(Math.sin(next - heading), Math.cos(next - heading)) / STEP;
        // Radians a second, and how fast that changes.
        if (!Number.isNaN(heading)) expect(Math.abs(turned)).toBeLessThan(0.14);
        if (!Number.isNaN(turn)) expect(Math.abs(turned - turn)).toBeLessThan(0.02);
        [heading, turn] = [next, turned];
      }
      was = now;
    });
  });

  it('stays where it is with motion off', () => {
    const { drift } = launch(SIZES[0] ?? raise(), 1);
    const was = drift.at();
    for (let i = 0; i < 100; i++) drift.step(0, berthed);
    expect(drift.at()).toEqual(was);
  });

  it('starts somewhere else on every visit, always on the left', () => {
    const starts = [1, 2, 3, 4, 5].map((seed) => launch(SIZES[0] ?? raise(), seed).drift);
    expect(new Set(starts.map((drift) => JSON.stringify(drift.at()))).size).toBe(5);
    for (const drift of starts) expect(drift.stretch()).toBe('left');
  });
});

describe('the raft and the ship', () => {
  const desk = SIZES[0] ?? raise();
  /** The raft's places through a whole round. */
  const places = (() => {
    const { drift } = launch(desk, 2);
    const seen: { x: number; z: number }[] = [];
    let i = 0;
    watch(drift, 17, berthed, () => {
      if (i++ % 850 === 0) seen.push(drift.at());
    });
    return seen;
  })();

  it.each(places)('sails around it on every trip, while it is at $x, $z', ({ x, z }) => {
    let least = Infinity;
    for (const { from, to } of pairs(layout)) {
      const sailor = createSailor(layout);
      sailor.go(from, true);
      sailor.mind(() => [{ x, z, r: RAFT }]);
      sailor.go(to);
      while (sailor.step(1000 / 60, false)) {
        const pose = { at: sailor.at(), heading: sailor.heading() };
        least = Math.min(least, offOutline(pose, [x, 0, z]) - RAFT);
      }
    }
    expect(least).toBeGreaterThan(0.2);
  });

  it('waits while the ship is on a trip', () => {
    const { drift } = launch(desk, 1);
    watch(drift, 0.2, berthed, () => undefined);
    const was = drift.at();
    watch(drift, 0.1, { ...berthed, trip: true }, () => undefined);
    expect(Math.hypot(drift.at().x - was.x, drift.at().z - was.z)).toBeLessThan(0.1);
  });

  it.each([1, 2, 3, 4, 5, 6])('goes around it wherever it lies, and never through (seed %i)', (seed) => {
    const { drift } = launch(desk, seed);
    // Right on its way there, across it.
    const way: { x: number; z: number }[] = [];
    watch(launch(desk, seed).drift, 9, berthed, () => undefined);
    const twin = launch(desk, seed).drift;
    watch(twin, 9, berthed, () => way.push(twin.at()));
    const stop = way.at(-1) ?? raise();
    const ship: ShipAt = { at: [stop.x, 0, stop.z], heading: seed };
    let least = Infinity;
    const order = new Set<string>();
    watch(drift, 40, ship, () => {
      const { x, z } = drift.at();
      least = Math.min(least, offHull(ship, x, z) - RAFT);
      order.add(drift.stretch());
    });
    expect(least).toBeGreaterThan(0.3);
    expect(order.has('right')).toBe(true);
  });

  it.each([1, 2, 3, 4, 5, 6])('stops the ship at its side, never pins it, and rocks (seed %i)', (seed) => {
    const random = seeded(seed * 311);
    const { drift } = launch(desk, seed);
    const waters = createWaters(layout, () => new Set(), { ...bayOf(layout), movers: drift.solids });
    const { x, z } = drift.at();
    const helm = createHelm(waters, { at: [x - 16, 0, z + 8], heading: random() * 6 });
    let stirred = 0;
    const both = (course: { x: number; z: number }) => {
      helm.step(1000 / 30, course);
      drift.step(1 / 30, helm.pose());
      const at = drift.at();
      expect(offOutline(helm.pose(), [at.x, 0, at.z]) - RAFT).toBeGreaterThan(-0.01);
      stirred = Math.max(stirred, drift.stir());
    };
    for (let round = 0; round < 4; round++) {
      for (let leg = 0; leg < 6; leg++) {
        const [aim, { at }] = [drift.at(), helm.pose()];
        const [dx, dz] = [aim.x + (random() - 0.5) * 6 - at[0], aim.z + (random() - 0.5) * 6 - at[2]];
        const far = Math.hypot(dx, dz);
        for (let frame = 0; frame < 25; frame++) both({ x: dx / far, z: dz / far });
      }
      const from = helm.pose().at;
      const aim = drift.at();
      const far = Math.hypot(from[0] - aim.x, from[2] - aim.z);
      for (let frame = 0; frame < 60; frame++)
        both({ x: (from[0] - aim.x) / far, z: (from[2] - aim.z) / far });
      const now = helm.pose().at;
      expect(Math.hypot(now[0] - from[0], now[2] - from[2])).toBeGreaterThan(6);
    }
    expect(stirred).toBeGreaterThan(0.9);
    watch(drift, 0.3, berthed, () => undefined);
    expect(drift.stir()).toBeLessThan(0.05);
  });

  it('keeps clear of every dock', () => {
    const spots = ports(layout).map((port): Vec3 => (port ? layout.docks[port] : undefined) ?? layout.ship);
    for (const { x, z } of places)
      for (const at of spots) expect(Math.hypot(x - at[0], z - at[2])).toBeGreaterThan(8);
  });
});

function raise(): never {
  throw new Error('nothing there');
}
