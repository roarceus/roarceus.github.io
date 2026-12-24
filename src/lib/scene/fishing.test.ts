import { describe, expect, it } from 'vitest';

import { bayOf, seeded } from './bay';
import { createFishing } from './fishing';
import { createHelm, createWaters } from './helm';
import { offHull, type ShipAt } from './hull';
import { LAYOUTS, offOutline, roomOf } from './test-harbor';

const STEP = 1 / 30;

describe.each(LAYOUTS)('the fishing boat, %s', (_, layout) => {
  const bay = bayOf(layout);
  const room = roomOf(layout, bay);
  const away: ShipAt = { at: layout.ship, heading: 0 };

  it('goes back and forth in open water, clear of the ways between docks, and never jumps', () => {
    const boat = createFishing(bay);
    let was = boat.at();
    const angles: number[] = [];
    for (let time = 0; time < 200; time += 0.1) {
      boat.step(0.1, away);
      const now = boat.at();
      expect(Math.hypot(now.x - was.x, now.z - was.z)).toBeLessThan(0.4);
      expect(room(now.x, now.z, true)).toBeGreaterThan(4);
      was = now;
      angles.push(bay.angleOf(now.x, now.z));
    }
    expect(Math.min(...angles)).toBeLessThan(-1.4);
    expect(Math.max(...angles)).toBeGreaterThan(-0.6);
  });

  it('stops for a ship that lies in its way, and goes on once it left', () => {
    const boat = createFishing(bay);
    const { x, z, heading } = boat.at();
    const ship: ShipAt = { at: [x + Math.cos(heading) * 15, 0, z - Math.sin(heading) * 15], heading: 1 };
    for (let time = 0; time < 60; time += STEP) {
      boat.step(STEP, ship);
      for (const c of boat.solids()) expect(offHull(ship, c.x, c.z) - c.r).toBeGreaterThan(0.9);
    }
    const stopped = boat.at();
    for (let time = 0; time < 10; time += STEP) boat.step(STEP, away);
    expect(Math.hypot(boat.at().x - stopped.x, boat.at().z - stopped.z)).toBeGreaterThan(10);
  });

  it('stays where it is while the ship is on a trip', () => {
    const boat = createFishing(bay);
    for (let time = 0; time < 5; time += STEP) boat.step(STEP, away);
    const { x, z } = boat.at();
    for (let time = 0; time < 5; time += STEP) boat.step(STEP, { ...away, trip: true });
    // What a planned way leaves for it.
    expect(Math.hypot(boat.at().x - x, boat.at().z - z)).toBeLessThan(boat.solids()[0]?.slack ?? 0);
  });

  it.each([1, 2, 3, 4, 5, 6])('never pins the ship, nor is sailed through (seed %i)', (seed) => {
    const random = seeded(seed * 311);
    const boat = createFishing(bay);
    const waters = createWaters(layout, () => new Set(), { ...bay, movers: boat.solids });
    const { x, z } = boat.at();
    const helm = createHelm(waters, { at: [x + 20, 0, z + 14], heading: random() * 6 });
    const both = (course?: { x: number; z: number }) => {
      helm.step(STEP * 1000, course);
      boat.step(STEP, helm.pose());
      for (const { x, z, r } of boat.solids())
        expect(offOutline(helm.pose(), [x, 0, z]) - r).toBeGreaterThan(-0.01);
    };
    for (let round = 0; round < 6; round++) {
      // At it from any side, then away from it.
      for (let leg = 0; leg < 6; leg++) {
        const aim = boat.at();
        const [dx, dz] = [
          aim.x + (random() - 0.5) * 12 - helm.pose().at[0],
          aim.z + (random() - 0.5) * 12 - helm.pose().at[2],
        ];
        const far = Math.hypot(dx, dz);
        for (let frame = 0; frame < 25; frame++) both({ x: dx / far, z: dz / far });
      }
      const from = helm.pose().at;
      const { x: bx, z: bz } = boat.at();
      const far = Math.hypot(from[0] - bx, from[2] - bz);
      const out = { x: (from[0] - bx) / far, z: (from[2] - bz) / far };
      for (let frame = 0; frame < 60; frame++) both(out);
      const now = helm.pose().at;
      expect(Math.hypot(now[0] - from[0], now[2] - from[2])).toBeGreaterThan(8);
    }
  });
});
