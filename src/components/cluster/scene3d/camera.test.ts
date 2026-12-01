import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';

import { boundPan, cameraLimits, fitCamera, fitTarget, focusView } from './camera';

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

describe('fitTarget', () => {
  it('looks at the middle of the extent on the ground', () => {
    expect(fitTarget(extent).toArray()).toEqual([-4, 0, 0]);
  });

  it('is where fitCamera points the camera', () => {
    const camera = new PerspectiveCamera();
    const distance = fitCamera(camera, extent, 2);
    const ahead = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), distance);
    expect(ahead.distanceTo(fitTarget(extent))).toBeCloseTo(0, 5);
  });
});

describe('cameraLimits', () => {
  it('lets the camera zoom between half and 1.6 times the fitted distance', () => {
    expect(cameraLimits(40)).toMatchObject({ minDistance: 20, maxDistance: 64 });
  });

  it('keeps the camera above the ground, at most 80 degrees from straight down', () => {
    const { maxPolarAngle } = cameraLimits(40);
    expect(maxPolarAngle).toBeCloseTo((80 * Math.PI) / 180);
    expect(maxPolarAngle).toBeLessThan(Math.PI / 2);
  });

  it('allows the home view', () => {
    const camera = new PerspectiveCamera();
    const distance = fitCamera(camera, extent, 2);
    const { minDistance, maxDistance, maxPolarAngle } = cameraLimits(distance);
    const offset = camera.position.clone().sub(fitTarget(extent));
    const polar = Math.acos(offset.y / offset.length());
    expect(offset.length()).toBeGreaterThanOrEqual(minDistance);
    expect(offset.length()).toBeLessThanOrEqual(maxDistance);
    expect(polar).toBeLessThan(maxPolarAngle);
  });
});

describe('boundPan', () => {
  it('leaves a target inside the cluster alone', () => {
    const target = new Vector3(5, 0, -3);
    const position = new Vector3(5, 20, 20);
    expect(boundPan(target, position, extent)).toBe(false);
    expect(target.toArray()).toEqual([5, 0, -3]);
    expect(position.toArray()).toEqual([5, 20, 20]);
  });

  it('pulls a target panned past the edge back, moving the camera with it so the angle holds', () => {
    const target = new Vector3(30, 2, -25);
    const position = new Vector3(30, 22, -5);
    expect(boundPan(target, position, extent)).toBe(true);
    expect(target.toArray()).toEqual([12, 0, -10]);
    expect(position.toArray()).toEqual([12, 20, 10]);
  });
});

describe('focusView', () => {
  const position = new Vector3(0, 27, 35);
  const target = new Vector3(0, 0, 0);

  it('looks at the object from the same angle, closer in', () => {
    const view = focusView(position, target, new Vector3(6, 2, -4), 40, 'pod');
    expect(view.target.toArray()).toEqual([6, 0, -4]);
    const offset = view.position.clone().sub(view.target);
    expect(offset.length()).toBeCloseTo(40 * 0.6);
    const direction = position.clone().sub(target).normalize();
    expect(offset.clone().normalize().distanceTo(direction)).toBeCloseTo(0);
  });

  it('keeps a node further out than a pod, both inside the zoom limits', () => {
    const node = focusView(position, target, new Vector3(), 40, 'node');
    const pod = focusView(position, target, new Vector3(), 40, 'pod');
    const { minDistance, maxDistance } = cameraLimits(40);
    const distance = (view: { position: Vector3; target: Vector3 }) => view.position.distanceTo(view.target);
    expect(distance(node)).toBeGreaterThan(distance(pod));
    expect(distance(pod)).toBeGreaterThanOrEqual(minDistance);
    expect(distance(node)).toBeLessThanOrEqual(maxDistance);
  });
});
