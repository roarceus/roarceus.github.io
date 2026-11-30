import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';

import { fitCamera } from './camera';

const extent: Vec3[] = [
  [-20, 0, -10],
  [12, 0, -10],
  [-20, 0, 10],
  [12, 0, 10],
  [0, 3, 0],
];

/** The largest |x| and |y| of the extent on screen, in normalized device coordinates. */
function reach(camera: PerspectiveCamera) {
  const projected = extent.map((point) => new Vector3(...point).project(camera));
  return {
    x: Math.max(...projected.map((p) => Math.abs(p.x))),
    y: Math.max(...projected.map((p) => Math.abs(p.y))),
  };
}

describe('fitCamera', () => {
  it.each([
    ['a wide box (1024x700)', 2.2],
    ['a square box', 1],
    ['a tall box', 0.6],
  ])('keeps every point on screen with a margin in %s, and fills it', (_, aspect) => {
    const camera = new PerspectiveCamera();
    fitCamera(camera, extent, aspect);
    const { x, y } = reach(camera);
    expect(Math.max(x, y)).toBeLessThanOrEqual(0.92);
    expect(Math.max(x, y)).toBeGreaterThan(0.85);
    expect(camera.aspect).toBe(aspect);
    expect(camera.fov).toBe(38);
  });

  it("looks from the concept's angle: in front and above, never from the side", () => {
    const camera = new PerspectiveCamera();
    const distance = fitCamera(camera, extent, 2);
    const forward = camera.getWorldDirection(new Vector3());
    expect(forward.x).toBeCloseTo(0);
    expect(forward.y).toBeLessThan(-0.5);
    expect(forward.z).toBeLessThan(-0.5);
    expect(distance).toBeGreaterThan(0);
  });
});
