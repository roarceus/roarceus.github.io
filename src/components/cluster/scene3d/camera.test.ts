import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';

import {
  cameraLimits,
  clearMiddle,
  focusView,
  HOME_DISTANCE,
  homeView,
  phoneHome,
  roomViews,
  setLens,
  shiftView,
} from './camera';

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

describe('phoneHome', () => {
  /** About where its two columns end. */
  const columns: Vec3[] = [
    [-9.5, 0, 14.4],
    [9.5, 0, 14.4],
    [-8, 0, -22.2],
    [8.5, 0, -22.8],
  ];

  it.each([
    ['375x667', 375 / 480],
    ['390x844', 390 / 640],
    ['768x1024', 768 / 840],
  ])('fits every node and centers them at %s', (_, aspect) => {
    const { position, target, distance } = phoneHome(columns, aspect, 'upright');
    const camera = new PerspectiveCamera();
    setLens(camera, aspect, distance);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const points = columns.map((point) => new Vector3(...point).project(camera));
    const xs = points.map(({ x }) => x);
    const ys = points.map(({ y }) => y);
    const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    expect(Math.max(right, top)).toBeLessThanOrEqual(0.951);
    expect(Math.max(right, top)).toBeGreaterThan(0.94);
    // Perspective leaves the direction with room to spare slightly off the middle.
    expect(Math.abs(left + right)).toBeLessThan(0.1);
    expect(Math.abs(bottom + top)).toBeLessThan(0.1);
    expect(target.y).toBeCloseTo(0);
    expect(position.distanceTo(target)).toBeCloseTo(distance);
  });

  it('stands the cluster on the right of a phone on its side, clear of my name', () => {
    const aspect = 844 / 280;
    const { position, target, distance } = phoneHome(extent, aspect, 'wide');
    const camera = new PerspectiveCamera();
    setLens(camera, aspect, distance);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const xs = extent.map((point) => new Vector3(...point).project(camera).x);
    expect(Math.max(...xs)).toBeCloseTo(0.85);
    expect(Math.min(...xs)).toBeGreaterThan(-0.6);
  });

  it("comes closer than the concept's view on a phone on its side, from the same angle", () => {
    const { position, target, distance } = phoneHome(extent, 844 / 280, 'wide');
    expect(distance).toBeLessThan(HOME_DISTANCE);
    const direction = position.clone().sub(target).normalize();
    expect(direction.distanceTo(new Vector3(0, 27, 35).normalize())).toBeCloseTo(0);
  });
});

describe('clearMiddle', () => {
  const box = { left: 0, top: 50, width: 400, height: 600 };
  it.each([
    ['nothing over the scene', { left: 400, top: 50, width: 300, height: 600 }, [0, 0]],
    ['a closed window', { left: 0, top: 0, width: 0, height: 0 }, [0, 0]],
    ['a window over the lower half', { left: 8, top: 350, width: 384, height: 292 }, [0, -0.25]],
    ['a window over the right half', { left: 200, top: 58, width: 192, height: 584 }, [-0.25, 0]],
  ] as const)('is the middle of what stays visible with %s', (_, cover, expected) => {
    const { x, y } = clearMiddle(box, cover);
    expect(x).toBeCloseTo(expected[0]);
    expect(y).toBeCloseTo(expected[1]);
  });
});

describe('shiftView', () => {
  it('moves what the camera looks at by a share of the picture, and back', () => {
    const camera = new PerspectiveCamera();
    setLens(camera, 400 / 600, HOME_DISTANCE);
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    shiftView(camera, { x: 0, y: -0.25 }, 400, 600);
    expect(new Vector3().project(camera).y).toBeCloseTo(0.5);
    expect(new Vector3().project(camera).x).toBeCloseTo(0);
    shiftView(camera, { x: -0.25, y: 0 }, 400, 600);
    expect(new Vector3().project(camera).x).toBeCloseTo(-0.5);
    shiftView(camera, { x: 0, y: 0 }, 400, 600);
    expect(new Vector3().project(camera).x).toBeCloseTo(0);
  });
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

  it('steps further back on an upright phone, so the whole node shows around a pod', () => {
    const view = focusView(position, target, new Vector3(), 'pod', 'upright');
    expect(view.position.length()).toBeCloseTo(26);
  });

  it('stays well above an object seen from low down', () => {
    const view = focusView(new Vector3(0, 2, 30), new Vector3(), new Vector3(4, 0, 0), 'node');
    expect(view.position.y).toBeCloseTo(24 * 0.45);
  });
});

describe('roomViews', () => {
  it("steps in to the pod at 3.2, keeping the angle (the concept's dive)", () => {
    const { approach } = roomViews(
      new Vector3(-2, 27, 33),
      new Vector3(-2, 0, -2),
      new Vector3(6, 1, -4),
      1.6,
    );
    expect(approach.target.toArray()).toEqual([6, 1, -4]);
    expect(approach.position.distanceTo(approach.target)).toBeCloseTo(3.2);
  });

  it('then backs out from (0, 3, 4) to (0, 10, 15), looking at the container', () => {
    const { from, to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), 1.6);
    expect(from.position.toArray()).toEqual([0, 3, 4]);
    expect(to.position.toArray()).toEqual([0, 10, 15]);
    expect(from.target.toArray()).toEqual([0, 1.3, 0]);
    expect(to.target.toArray()).toEqual([0, 1.3, 0]);
  });

  it.each([0.5, 0.75])(
    'backs out further in a narrow box (%s), until the whole floor fits across',
    (aspect) => {
      const { to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), aspect);
      const camera = new PerspectiveCamera();
      setLens(camera, aspect, HOME_DISTANCE);
      camera.position.copy(to.position);
      camera.lookAt(to.target);
      camera.updateMatrixWorld();
      const corners = Array.from({ length: 6 }, (_, i) => {
        const angle = (i * Math.PI) / 3;
        return new Vector3(8 * Math.sin(angle), 0, 8 * Math.cos(angle)).project(camera);
      });
      expect(Math.max(...corners.map((corner) => Math.abs(corner.x)))).toBeLessThanOrEqual(0.95);
      // Along the same line as the concept's view.
      const direction = to.position.clone().sub(to.target).normalize();
      expect(direction.distanceTo(new Vector3(0, 8.7, 15).normalize())).toBeCloseTo(0);
    },
  );
});
