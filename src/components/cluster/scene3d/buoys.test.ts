import { Texture, Vector3, type InstancedMesh, type Points } from 'three';
import { describe, expect, it } from 'vitest';

import { bayOf } from '@/lib/scene/bay';
import type { Vec3 } from '@/lib/scene/layout';
import { HULL } from '@/lib/scene/places';
import { LAYOUTS } from '@/lib/scene/test-harbor';

import { BAY_COLORS, createKit, type BayPaint } from './bay-kit';
import { buildBuoys } from './buoys';

const [, layout] = LAYOUTS[0] ?? [];
if (!layout) throw new Error('missing');
const { lanes } = bayOf(layout);
const paint = Object.fromEntries(BAY_COLORS.map((name) => [name, '#808080'])) as BayPaint;
const buoys = () => buildBuoys(createKit({ paint, glow: new Texture(), onLand: () => undefined }), lanes);
const FAR: Vec3 = [1e4, 0, 1e4];
const lane = lanes[3]?.at ?? FAR;
/** How far a buoy is from the hull's middle line, with the bow along x. */
const offLine = ([x, , z]: Vec3, ship: Vec3) => {
  const along = Math.min(HULL.bow, Math.max(-HULL.stern, x - ship[0]));
  return Math.hypot(x - ship[0] - along, z - ship[2]);
};

describe('the buoys', () => {
  it('stand in their lanes, and bob', () => {
    const { step, at } = buoys();
    for (let i = 0; i < 100; i++) step(0.03, { at: FAR, heading: 0 });
    lanes.forEach((lane, i) => {
      expect(new Vector3(...at(i)).setY(0).distanceTo(new Vector3(...lane.at))).toBeLessThan(0.01);
    });
    const before = at(0)[1];
    step(0.5, { at: FAR, heading: 0 });
    expect(at(0)[1]).not.toBe(before);
  });

  it.each([0, 1 / 60])('give way to the ship, so none goes through the hull (%f s a frame)', (dt) => {
    const { step, at } = buoys();
    for (let x = -14; x < 14; x += 0.4) {
      const ship: Vec3 = [lane[0] + x, 0, lane[2] + 0.4];
      step(dt, { at: ship, heading: 0 });
      expect(offLine(at(3), ship)).toBeGreaterThan(HULL.beam / 2 - 0.1);
    }
  });

  it('swing back to their place once it is gone', () => {
    const { step, at } = buoys();
    step(1 / 60, { at: lane, heading: 0 });
    expect(new Vector3(...at(3)).distanceTo(new Vector3(...lane))).toBeGreaterThan(1.5);
    for (let i = 0; i < 400; i++) step(1 / 60, { at: FAR, heading: 0 });
    expect(new Vector3(...at(3)).setY(0).distanceTo(new Vector3(...lane))).toBeLessThan(0.1);
  });

  it('stand still without motion, all their lamps lit', () => {
    const { step, at, parts } = buoys();
    step(0, { at: FAR, heading: 0 });
    const before = lanes.map((_, i) => at(i));
    step(0, { at: FAR, heading: 1 });
    expect(lanes.map((_, i) => at(i))).toEqual(before);
    const lamps = (parts[1] as Points).geometry.getAttribute('color');
    expect(Math.min(...lamps.array)).toBeGreaterThan(0.05);
  });

  it('draw in two calls, the lamps with their buoys', () => {
    const { step, at, parts } = buoys();
    step(0.1, { at: FAR, heading: 0 });
    expect(parts).toHaveLength(2);
    expect((parts[0] as InstancedMesh).count).toBe(lanes.length);
    const lamps = (parts[1] as Points).geometry.getAttribute('position');
    lanes.forEach((_, i) => {
      expect(Math.abs(lamps.getX(i) - at(i)[0])).toBeLessThan(0.6);
      expect(lamps.getY(i)).toBeGreaterThan(1.5);
    });
  });
});
