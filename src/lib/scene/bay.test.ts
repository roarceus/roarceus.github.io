import { describe, expect, it } from 'vitest';

import { bayOf, MOUTH } from './bay';
import { BARGE } from './places';
import { apart, LAYOUTS, WITH_RAFT } from './test-harbor';

import type { Vec3 } from './layout';

/** All the way around, in small steps. */
const AROUND = Array.from({ length: 720 }, (_, i) => (i / 720) * 2 * Math.PI - Math.PI);

describe.each([...LAYOUTS, ...WITH_RAFT])('the bay, %s', (_, layout) => {
  const bay = bayOf(layout);
  const { rocks, finds, lanes, solids } = bay;
  const places = Object.values(finds).map(({ at }) => at);

  it('is the same every time', () => {
    expect(JSON.stringify(bayOf(layout))).toBe(JSON.stringify(bay));
  });

  it('has the whole harbor well inside it', () => {
    const harbor: [Vec3, number][] = [
      ...layout.nodes.map(({ position, radius }): [Vec3, number] => [position, radius * 1.82]),
      ...layout.nodes.flatMap(({ barge, pier }): [Vec3, number][] => [
        ...(barge ? [[barge.at, BARGE.depth] as [Vec3, number]] : []),
        ...(pier ? [[pier.at, pier.length] as [Vec3, number]] : []),
      ]),
      ...Object.values(layout.docks).map((at): [Vec3, number] => [at, 6]),
      [layout.controlPlane.position, 14],
      [layout.ship, 6],
      [layout.raft, 8],
    ];
    for (const [at, radius] of harbor) {
      expect(bay.room(at[0], at[2])).toBeGreaterThan(radius + 60);
      for (const { x, z, r } of solids) expect(apart(at, [x, 0, z])).toBeGreaterThan(radius + r + 8);
    }
  });

  it('keeps its rocks off each other, the finds, the buoys, and the way out', () => {
    expect(rocks.length).toBeGreaterThan(15);
    expect(rocks.filter(({ seal }) => seal)).toHaveLength(4);
    rocks.forEach(({ at, size }, i) => {
      for (const other of rocks.slice(i + 1))
        expect(apart(at, other.at)).toBeGreaterThan(size + other.size + 12);
      for (const place of places) expect(apart(at, place)).toBeGreaterThan(size + 12);
      for (const lane of lanes) expect(apart(at, lane.at)).toBeGreaterThan(size + 6);
      expect(Math.abs(bay.angleOf(at[0], at[2]) - MOUTH.at)).toBeGreaterThan(0.2);
      expect(bay.room(at[0], at[2])).toBeGreaterThan(size);
    });
  });

  it('has a spot in the water by each find, with a buoy lane to it', () => {
    for (const { near } of Object.values(finds)) {
      expect(bay.room(near[0], near[2])).toBeGreaterThan(8);
      expect(Math.min(...lanes.map(({ at }) => apart(at, near)))).toBeLessThan(22);
      for (const { x, z, r } of solids) expect(apart(near, [x, 0, z])).toBeGreaterThan(r + 6);
    }
    for (const { at } of lanes) expect(bay.room(at[0], at[2])).toBeGreaterThan(5);
  });

  it('is water inside the shore and land behind it, all around but for the way out', () => {
    for (const angle of AROUND) {
      const rim = bay.rim(angle);
      const [x, , z] = bay.at(angle, rim);
      expect(bay.room(x, z)).toBeCloseTo(0);
      if (bay.land(angle) < 1) continue;
      const [bx, , bz] = bay.at(angle, bay.shore(angle) + 16);
      expect(bay.ground(bx, bz)).toBeGreaterThan(3);
      const [sx, , sz] = bay.at(angle, rim - 4);
      const stone = solids.some((s) => apart([s.x, 0, s.z], [sx, 0, sz]) < s.r);
      if (!stone) expect(bay.ground(sx, sz)).toBeLessThan(0);
    }
    const [x, , z] = bay.at(MOUTH.at, bay.shore(MOUTH.at) + 40);
    expect(bay.ground(x, z)).toBeLessThan(0);
  });

  it('closes the way out at the last buoys, in the open', () => {
    const last = Math.max(...lanes.filter(({ side }) => side).map(({ at }) => bay.farOf(at[0], at[2])));
    const gate = bay.rim(MOUTH.at);
    expect(gate).toBeGreaterThan(last + 6);
    expect(gate).toBeLessThan(bay.shore(MOUTH.at));
  });

  it('has a shore smooth enough to slide along', () => {
    AROUND.forEach((angle, i) => {
      const [a, b] = [bay.rim(angle), bay.rim(AROUND[i + 1] ?? angle)];
      if (i < AROUND.length - 1) expect(Math.abs(a - b)).toBeLessThan(a * 0.012);
    });
  });

  it('is high ground where something solid stands', () => {
    for (const { x, z, height } of solids) expect(bay.ground(x, z)).toBeGreaterThanOrEqual(height);
    const [x, , z] = layout.controlPlane.position;
    expect(bay.ground(x, z)).toBeGreaterThan(20);
  });
});
