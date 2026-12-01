import { Vector3 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import type { PerspectiveCamera } from 'three';

/**
 * The home view (design doc §9): the concept's field of view and angle (in front, about 38 degrees
 * above the ground), pulled back just far enough that the whole cluster fits the box. The concept's
 * fixed position was tuned for its own page; ours is fitted, so it holds at any box size.
 */
const FOV = 38;
/** From the target toward the camera: the concept's home view, (0, 27, 35). */
const DIRECTION = new Vector3(0, 27, 35).normalize();
/** How far from the box's edge the farthest point may reach, in normalized device coordinates. */
const MARGIN = 0.9;

/** The ground's footprint of the extent: its x and z ranges. */
function footprint(extent: Vec3[]) {
  const xs = extent.map(([x]) => x);
  const zs = extent.map(([, , z]) => z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Where the home view looks: the middle of the extent, on the ground. */
export function fitTarget(extent: Vec3[]): Vector3 {
  const { minX, maxX, minZ, maxZ } = footprint(extent);
  return new Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
}

/** How far the camera may zoom, as multiples of the fitted distance (design doc §9's clamps). */
const ZOOM = { in: 0.5, out: 1.6 };
/** The steepest the camera may tilt toward the horizon: it never reaches the ground's level. */
const MAX_POLAR = (80 * Math.PI) / 180;

/** OrbitControls limits for a home view `distance` away: never under the ground, never lost. */
export function cameraLimits(distance: number) {
  return { minDistance: distance * ZOOM.in, maxDistance: distance * ZOOM.out, maxPolarAngle: MAX_POLAR };
}

/**
 * Keeps a pan inside the cluster: pulls `target` back into the extent's footprint on the ground and
 * moves `position` by the same amount, so the view's angle and distance hold. Returns whether it moved.
 */
export function boundPan(target: Vector3, position: Vector3, extent: Vec3[]): boolean {
  const { minX, maxX, minZ, maxZ } = footprint(extent);
  const x = Math.min(maxX, Math.max(minX, target.x));
  const z = Math.min(maxZ, Math.max(minZ, target.z));
  const shift = new Vector3(x - target.x, -target.y, z - target.z);
  if (shift.lengthSq() === 0) return false;
  target.add(shift);
  position.add(shift);
  return true;
}

/** Places `camera` to fit `extent` in a box of `aspect` and returns its distance from the target. */
export function fitCamera(camera: PerspectiveCamera, extent: Vec3[], aspect: number): number {
  const target = fitTarget(extent);
  const points = extent.map((point) => new Vector3(...point));
  camera.fov = FOV;
  camera.aspect = aspect;

  const place = (distance: number) => {
    camera.position.copy(target).addScaledVector(DIRECTION, distance);
    camera.near = Math.max(0.1, distance / 100);
    camera.far = distance * 4;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  const fits = (distance: number) => {
    place(distance);
    const probe = new Vector3();
    return points.every((point) => {
      probe.copy(point).project(camera);
      return probe.z < 1 && Math.abs(probe.x) <= MARGIN && Math.abs(probe.y) <= MARGIN;
    });
  };

  // The smallest distance that fits: fitting only gets easier further back.
  let near = 1;
  let far = 1000;
  for (let i = 0; i < 40; i++) {
    const mid = (near + far) / 2;
    if (fits(mid)) far = mid;
    else near = mid;
  }
  place(far);
  return far;
}

/**
 * How close a glide brings the camera (4c), as multiples of the home view's distance: a node keeps its
 * pods in view; a pod, component, or marker comes closer. Both sit inside `cameraLimits`.
 */
const FOCUS = { node: 0.8, object: 0.6 };

/**
 * Where a glide to an object ends: looking at its spot on the ground from the camera's current angle
 * (the visitor's orbit holds), `FOCUS` times the home distance away.
 */
export function focusView(
  position: Vector3,
  target: Vector3,
  center: Vector3,
  homeDistance: number,
  kind: string,
): { position: Vector3; target: Vector3 } {
  const direction = position.clone().sub(target).normalize();
  const focus = new Vector3(center.x, 0, center.z);
  const distance = homeDistance * (kind === 'node' ? FOCUS.node : FOCUS.object);
  return { position: focus.clone().addScaledVector(direction, distance), target: focus };
}
