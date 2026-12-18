import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { freeArea, type Box, type Insets } from '@/lib/scene/insets';
import type { Vec3 } from '@/lib/scene/layout';

import {
  cameraLimits,
  focusView,
  HOME_DISTANCE,
  homeView,
  phoneHome,
  roomViews,
  setLens,
  shiftView,
  type Home,
} from './camera';

/** About where the concept's platforms end. */
const extent: Vec3[] = [
  [-22, 0, -10],
  [-6, 0, -20],
  [11, 0, -8],
  [12, 0, 10],
  [-14, 0, 8],
];

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** About where the phone's two columns end. */
const columns: Vec3[] = [
  [-9.5, 0, 14.4],
  [9.5, 0, 14.4],
  [-8, 0, -22.2],
  [8.5, 0, -22.8],
];

/** Where `points` land on screen, in pixels, with the picture slid to the free area. */
function pixels(points: readonly Vec3[], view: Home, box: Box, insets: Insets) {
  const camera = new PerspectiveCamera();
  setLens(camera, box.width / box.height, view.distance);
  camera.position.copy(view.position);
  camera.lookAt(view.target);
  shiftView(camera, freeArea(box, insets), box);
  camera.updateMatrixWorld();
  const at = points.map((point) => new Vector3(...point).project(camera));
  const xs = at.map(({ x }) => ((x + 1) / 2) * box.width);
  const ys = at.map(({ y }) => ((1 - y) / 2) * box.height);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

const DOCK = 182;
const DOCK_OPEN = 314;
const DETAILS = 396;

describe('homeView', () => {
  it.each([
    ['1024x700, all folded', { width: 1024, height: 643 }, { ...NONE, bottom: DOCK }],
    ['1024x700, all open', { width: 1024, height: 643 }, { ...NONE, right: DETAILS, bottom: DOCK_OPEN }],
    ['1280x800, all folded', { width: 1280, height: 743 }, { ...NONE, bottom: DOCK }],
    ['1280x800, details open', { width: 1280, height: 743 }, { ...NONE, right: DETAILS, bottom: DOCK }],
    ['2560x1440, details open', { width: 2560, height: 1383 }, { ...NONE, right: 444, bottom: 130 }],
  ])('puts every point in the free area, centered, at %s', (_, box, insets) => {
    const view = homeView(extent, box, insets);
    const free = freeArea(box, insets);
    const { left, right, top, bottom } = pixels(extent, view, box, insets);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(free.width);
    expect(bottom).toBeLessThanOrEqual(free.height);
    // It fills one direction, and perspective leaves the other slightly off the middle.
    expect(Math.max((right - left) / free.width, (bottom - top) / free.height)).toBeGreaterThan(0.85);
    expect(Math.abs((left + right) / 2 - free.cx) / free.width).toBeLessThan(0.05);
    expect(Math.abs((top + bottom) / 2 - free.cy) / free.height).toBeLessThan(0.05);
  });

  it("keeps the concept's angle, and turns around the spot on the ground it looks at", () => {
    const { position, target, distance } = homeView(extent, { width: 1280, height: 743 }, NONE);
    expect(target.y).toBeCloseTo(0);
    expect(position.distanceTo(target)).toBeCloseTo(distance);
    const direction = position.clone().sub(target).normalize();
    expect(direction.distanceTo(new Vector3(0, 27, 35).normalize())).toBeCloseTo(0);
  });
});

describe('phoneHome', () => {
  it.each([
    ['320x568', { width: 320, height: 394 }, NONE],
    ['320x568 with the window open', { width: 320, height: 394 }, { ...NONE, bottom: 235 }],
    ['375x812', { width: 375, height: 638 }, NONE],
    ['375x812 with the window open', { width: 375, height: 638 }, { ...NONE, bottom: 348 }],
    ['768x1024', { width: 768, height: 850 }, NONE],
  ])('fits every node and centers them at %s', (_, box, insets) => {
    const view = phoneHome(columns, box, insets, 'upright');
    const free = freeArea(box, insets);
    const { left, right, top, bottom } = pixels(columns, view, box, insets);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(free.width);
    expect(bottom).toBeLessThanOrEqual(free.height);
    expect(Math.abs((left + right) / 2 - free.cx) / free.width).toBeLessThan(0.05);
    expect(Math.abs((top + bottom) / 2 - free.cy) / free.height).toBeLessThan(0.05);
  });

  it.each([
    ['', NONE],
    [' with the window over the right half', { ...NONE, right: 414 }],
  ])('stands the cluster on the right at 812x375%s, clear of my name', (_, insets) => {
    const box = { width: 812, height: 258 };
    const view = phoneHome(extent, box, insets, 'wide');
    const free = freeArea(box, insets);
    const { left, right, top, bottom } = pixels(extent, view, box, insets);
    expect(right / free.width).toBeGreaterThan(0.9);
    expect(right).toBeLessThanOrEqual(free.width);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(free.height);
  });

  it("comes closer than the concept's view on a phone on its side, from the same angle", () => {
    const { position, target, distance } = phoneHome(extent, { width: 844, height: 280 }, NONE, 'wide');
    expect(distance).toBeLessThan(HOME_DISTANCE);
    const direction = position.clone().sub(target).normalize();
    expect(direction.distanceTo(new Vector3(0, 27, 35).normalize())).toBeCloseTo(0);
  });
});

describe('shiftView', () => {
  it('puts what the camera looks at in the middle of the free area, and back', () => {
    const box = { width: 400, height: 600 };
    const camera = new PerspectiveCamera();
    setLens(camera, 400 / 600, HOME_DISTANCE);
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    shiftView(camera, { cx: 200, cy: 150 }, box);
    expect(new Vector3().project(camera).y).toBeCloseTo(0.5);
    expect(new Vector3().project(camera).x).toBeCloseTo(0);
    shiftView(camera, { cx: 100, cy: 300 }, box);
    expect(new Vector3().project(camera).x).toBeCloseTo(-0.5);
    shiftView(camera, { cx: 200, cy: 300 }, box);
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

  it('steps back by what the cards cover, so an object fills as much of the free area as ever', () => {
    const view = focusView(position, target, new Vector3(), 'pod', 'wide', 0.5);
    expect(view.position.length()).toBeCloseTo(38);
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

  it('backs out until the room fits what the cards leave free', () => {
    const { to } = roomViews(new Vector3(), new Vector3(0, 0, -1), new Vector3(), 1.6, { x: 0.5, y: 0.5 });
    expect(to.position.distanceTo(to.target)).toBeCloseTo(2 * Math.hypot(8.7, 15));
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
