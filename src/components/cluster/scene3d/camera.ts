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

/** Places `camera` to fit `extent` in a box of `aspect` and returns its distance from the target. */
export function fitCamera(camera: PerspectiveCamera, extent: Vec3[], aspect: number): number {
  const xs = extent.map(([x]) => x);
  const zs = extent.map(([, , z]) => z);
  const target = new Vector3(
    (Math.min(...xs) + Math.max(...xs)) / 2,
    0,
    (Math.min(...zs) + Math.max(...zs)) / 2,
  );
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
