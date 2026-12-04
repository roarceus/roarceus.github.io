import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';

import { cameraLimits, focusView, HOME_DISTANCE, homeView, setLens } from './camera';

/** About where the concept's platforms end. */
const extent: Vec3[] = [
  [-22, 0, -10],
  [-6, 0, -20],
  [11, 0, -8],
  [12, 0, 10],
  [-14, 0, 8],
];

/** The farthest any point reaches on screen, in normalized device coordinates. */
function reach(aspect: number) {
  const { position, target, distance } = homeView(extent, aspect);
  const camera = new PerspectiveCamera();
  setLens(camera, aspect, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return Math.max(
    ...extent.flatMap((point) => {
      const at = new Vector3(...point).project(camera);
      return [Math.abs(at.x), Math.abs(at.y)];
    }),
  );
}

describe('homeView', () => {
  it.each([
    ['1280x800', 920 / 496],
    ['1024x700', 664 / 346],
    ['2560x1440', 2200 / 1136],
  ])("is the concept's view at %s", (_, aspect) => {
    const { position, target, distance } = homeView(extent, aspect);
    expect(position.distanceTo(new Vector3(-2, 27, 33))).toBeCloseTo(0);
    expect(target.toArray()).toEqual([-2, 0, -2]);
    expect(distance).toBeCloseTo(HOME_DISTANCE);
  });

  it.each([1, 0.65])(
    'pulls back from the same angle when a narrow box (%s) would cut nodes off',
    (aspect) => {
      const { position, target, distance } = homeView(extent, aspect);
      expect(distance).toBeGreaterThan(HOME_DISTANCE);
      const direction = position.clone().sub(target).normalize();
      expect(direction.distanceTo(new Vector3(0, 27, 35).normalize())).toBeCloseTo(0);
      expect(reach(aspect)).toBeLessThanOrEqual(0.96);
      expect(reach(aspect)).toBeGreaterThan(0.9);
    },
  );
});

describe('cameraLimits', () => {
  it("has the concept's limits", () => {
    expect(cameraLimits(HOME_DISTANCE)).toEqual({ minDistance: 6, maxDistance: 60, maxPolarAngle: 1.25 });
  });

  it('always lets the camera reach its home view', () => {
    expect(cameraLimits(80).maxDistance).toBe(80);
  });
});

describe('focusView', () => {
  const position = new Vector3(-2, 27, 33);
  const target = new Vector3(-2, 0, -2);

  it.each([
    ['node', 24],
    ['pod', 19],
    ['component', 19],
    ['certificate', 16],
  ] as const)('looks at a %s from %s away, keeping the angle', (kind, distance) => {
    const object = new Vector3(6, 1, -4);
    const view = focusView(position, target, object, kind);
    expect(view.target.toArray()).toEqual([6, 1, -4]);
    const offset = view.position.clone().sub(view.target);
    expect(offset.length()).toBeCloseTo(distance);
    const direction = position.clone().sub(target).normalize();
    expect(offset.normalize().distanceTo(direction)).toBeCloseTo(0);
  });

  it('stays well above an object seen from low down', () => {
    const view = focusView(new Vector3(0, 2, 30), new Vector3(), new Vector3(4, 0, 0), 'node');
    expect(view.position.y).toBeCloseTo(24 * 0.45);
  });
});
