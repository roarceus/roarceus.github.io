import { describe, expect, it } from 'vitest';

import { bayOf, MOUTH } from './bay';
import { openBay } from './opening';
import { apart, LAYOUTS } from './test-harbor';

const [out, right] = [
  [Math.sin(MOUTH.at), -Math.cos(MOUTH.at)],
  [Math.cos(MOUTH.at), Math.sin(MOUTH.at)],
] as const;

describe.each(LAYOUTS)('the open way out, %s', (_, layout) => {
  const closed = bayOf(layout);
  const bay = openBay(closed);
  const at = (far: number, side = 0) =>
    [bay.middle[0] + out[0] * far + right[0] * side, bay.middle[1] + out[1] * far + right[1] * side] as const;

  it('starts at the last buoys, and only there', () => {
    const last = Math.max(
      ...bay.lanes.filter(({ side }) => side).map((lane) => bay.farOf(lane.at[0], lane.at[2])),
    );
    expect(Math.abs(bay.past(...at(last)))).toBeLessThan(5);
    expect(bay.past(...at(last - 20))).toBeLessThan(0);
    expect(bay.past(...at(last + 50))).toBeGreaterThan(45);
    // Behind the hills there's nothing to be past of.
    const [x, , z] = bay.at(MOUTH.at + 1, last + 80);
    expect(bay.past(x, z)).toBe(-1);
  });

  it('has open water for all ten seconds at full boost', () => {
    for (let far = 0; far < 600; far += 5) expect(bay.room(...at(far)), String(far)).toBeGreaterThan(8);
  });

  it('is the closed bay everywhere else', () => {
    for (let angle = -3.1; angle < 3.1; angle += 0.05) {
      if (Math.abs(angle - MOUTH.at) < MOUTH.half) continue;
      for (const share of [0.4, 0.8, 1.1]) {
        const [x, , z] = bay.at(angle, bay.shore(angle) * share);
        if (closed.room(x, z) > 0) expect(bay.room(x, z)).toBeCloseTo(closed.room(x, z));
        else expect(bay.room(x, z)).toBeLessThanOrEqual(0);
      }
    }
  });

  it('pushes back into the water by the shortest way, on every side', () => {
    for (const side of [-1, 1])
      for (const far of [320, 450, 600]) {
        const [x, z] = at(far, side * (far * Math.tan(MOUTH.half - 0.1) + 4));
        const deep = -bay.room(x, z);
        expect(deep).toBeGreaterThan(0);
        expect(deep).toBeLessThan(5);
        const [wayX, wayZ] = bay.inward(x, z);
        expect(Math.hypot(wayX, wayZ)).toBeCloseTo(1);
        expect(bay.room(x + wayX * deep, z + wayZ * deep)).toBeCloseTo(0);
      }
    const [x, z] = at(700);
    const [wayX, wayZ] = bay.inward(x, z);
    expect(wayX * out[0] + wayZ * out[1]).toBeCloseTo(-1);
  });

  it('has a way in, clear of what is solid', () => {
    for (const spot of bay.way) {
      expect(bay.past(spot[0], spot[2])).toBeLessThan(0);
      for (const { x, z, r } of bay.solids) expect(apart(spot, [x, 0, z])).toBeGreaterThan(r + 8);
    }
  });
});
