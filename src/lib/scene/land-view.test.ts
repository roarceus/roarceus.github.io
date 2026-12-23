import { describe, expect, it } from 'vitest';

import { bayOf } from './bay';
import { createLandView, HELM_EYE } from './land-view';
import { LAYOUTS } from './test-harbor';

import type { Vec3 } from './layout';

/** The camera behind a ship: this far, and this many radians over the water. */
const offset = (heading: number, far = 49, rise = 0.19): Vec3 => [
  -Math.cos(heading) * Math.cos(rise) * far,
  Math.sin(rise) * far,
  Math.sin(heading) * Math.cos(rise) * far,
];
const FRAME = 1000 / 60;

describe.each(LAYOUTS)('the view near land, %s', (_, layout) => {
  const bay = bayOf(layout);
  const place = ([x, , z]: Vec3, from: Vec3, { share, up }: { share: number; up: number }): Vec3 => [
    x + from[0] * share,
    HELM_EYE + from[1] * share + up,
    z + from[2] * share,
  ];

  it('stays over the ground everywhere along the shore, and by every rock, however the ship lies', () => {
    const spots: Vec3[] = [];
    for (let angle = -3; angle < 3.2; angle += 0.15) spots.push(bay.at(angle, bay.rim(angle) - 7));
    for (const { x, z, r } of bay.solids)
      for (let i = 0; i < 4; i++)
        spots.push([x + Math.cos(i * 1.6) * (r + 7), 0, z + Math.sin(i * 1.6) * (r + 7)]);
    for (const spot of spots) {
      const view = createLandView(bay.ground);
      for (let heading = 0; heading < 6.4; heading += 0.05) {
        const from = offset(heading);
        const [x, y, z] = place(spot, from, view.step([spot[0], HELM_EYE, spot[2]], from, FRAME, false));
        expect(y).toBeGreaterThan(bay.ground(x, z) + 0.4);
      }
    }
  });

  it('rests at least 2 over the ground', () => {
    for (let angle = -3; angle < 3.2; angle += 0.1) {
      const spot = bay.at(angle, bay.rim(angle) - 7);
      for (let heading = 0; heading < 6.3; heading += 0.3) {
        const from = offset(heading);
        const rest = createLandView(bay.ground).step([spot[0], HELM_EYE, spot[2]], from, FRAME, true);
        const [x, y, z] = place(spot, from, rest);
        expect(y).toBeGreaterThanOrEqual(bay.ground(x, z) + 1.99);
      }
    }
  });

  it('leaves the view alone in open water, and says so', () => {
    const view = createLandView(bay.ground);
    const at = bay.spot(-2, 0.6);
    expect(view.step([at[0], HELM_EYE, at[2]], offset(0.3), FRAME, false)).toEqual({
      share: 1,
      up: 0,
      moves: false,
    });
  });

  it('comes closer in small steps, and goes back once the land is behind it', () => {
    const view = createLandView(bay.ground);
    const angle = 1.8;
    // The bow at the harbor, so the camera is over the shore.
    const spot = bay.at(angle, bay.rim(angle) - 8);
    const inward = Math.atan2(-(bay.middle[1] - spot[2]), bay.middle[0] - spot[0]);
    const target: Vec3 = [spot[0], HELM_EYE, spot[2]];
    let last = 1;
    for (let i = 0; i < 120; i++) {
      const { share } = view.step(target, offset(inward), FRAME, false);
      expect(Math.abs(share - last)).toBeLessThan(0.12);
      last = share;
    }
    expect(last).toBeLessThan(0.9);
    expect(last).toBeGreaterThan(0.4);
    for (let i = 0; i < 400; i++) last = view.step(target, offset(inward + Math.PI), FRAME, false).share;
    expect(last).toBe(1);
  });

  it('never jumps while the ship turns, by the lighthouse, along the shore, or at a rock', () => {
    const [cx, , cz] = layout.controlPlane.position;
    const spots: Vec3[] = [
      ...Array.from({ length: 30 }, (_, i): Vec3 => [
        cx + Math.cos(i) * (15 + i * 1.3),
        0,
        cz + Math.sin(i) * (15 + i * 1.3),
      ]),
      ...Array.from({ length: 30 }, (_, i) => bay.at(i * 0.21 - 3.1, bay.rim(i * 0.21 - 3.1) - 7)),
      ...bay.solids.map(({ x, z, r }, i): Vec3 => [x + Math.cos(i) * (r + 8), 0, z + Math.sin(i) * (r + 8)]),
    ];
    let [most, from] = [0, ''];
    let nearest = Infinity;
    let deepest = -Infinity;
    for (const spot of spots)
      for (const spin of [1.2, -2.4]) {
        const view = createLandView(bay.ground);
        const target: Vec3 = [spot[0], HELM_EYE, spot[2]];
        let last: { share: number; up: number } | undefined;
        for (let i = 0; i < 330; i++) {
          const now = view.step(target, offset((i / 60) * spin), FRAME, false);
          // The first half second it only finds its place.
          const jump = last && i > 30 ? Math.hypot(now.up - last.up, (now.share - last.share) * 49) : 0;
          if (jump > most) [most, from] = [jump, `${spot.join()} at ${String(i)}`];
          last = now;
          const [x, y, z] = place(spot, offset((i / 60) * spin), now);
          const tower = Math.hypot(x - cx, z - cz);
          if (i > 30 && y < 24) nearest = Math.min(nearest, tower);
          if (tower > 5) deepest = Math.max(deepest, bay.ground(x, z) - y);
        }
      }
    // Everywhere else, always over the ground.
    expect(deepest).toBeLessThan(0);
    // The tower itself is 2 wide.
    expect(nearest).toBeGreaterThan(2.5);
    expect(most, from).toBeLessThan(3);
  });

  it('is there at once with reduced motion', () => {
    const angle = 1.8;
    const spot = bay.at(angle, bay.rim(angle) - 8);
    const inward = Math.atan2(-(bay.middle[1] - spot[2]), bay.middle[0] - spot[0]);
    const view = createLandView(bay.ground);
    const target: Vec3 = [spot[0], HELM_EYE, spot[2]];
    const first = view.step(target, offset(inward), FRAME, true);
    expect(first.share).toBeLessThan(0.9);
    expect(view.step(target, offset(inward), FRAME, true)).toEqual({ ...first, moves: false });
  });
});
