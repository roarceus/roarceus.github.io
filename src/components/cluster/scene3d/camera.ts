import { Vector3 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import type { View } from './motion';
import type { PerspectiveCamera } from 'three';

/**
 * The concept's camera (inventory §4): its home view, limits, and how close a selection brings it. The
 * one difference is a narrow box (a portrait tablet), where the home view pulls back until every node
 * shows.
 */
const FOV = 38;
const HOME = { position: new Vector3(-2, 27, 33), target: new Vector3(-2, 0, -2) };
export const HOME_DISTANCE = HOME.position.distanceTo(HOME.target);
/** How far from the box's edge the farthest point may reach, in normalized device coordinates. */
const MARGIN = 0.95;
/** The concept's far plane, at its home distance. */
const FAR = 200;

/** The lens for a box of `aspect` whose home view is `distance` away. */
export function setLens(camera: PerspectiveCamera, aspect: number, distance: number): void {
  camera.fov = FOV;
  camera.aspect = aspect;
  camera.near = 0.1;
  camera.far = (FAR * distance) / HOME_DISTANCE;
  camera.updateProjectionMatrix();
}

/** The home view in a box of `aspect`, at least the concept's distance away. */
export function homeView(extent: readonly Vec3[], aspect: number): View & { distance: number } {
  const back = HOME.position.clone().sub(HOME.target).normalize();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), back).normalize();
  const up = new Vector3().crossVectors(back, right);
  const tanY = Math.tan((FOV * Math.PI) / 360) * MARGIN;
  // What each point needs: its depth toward the camera plus the room its offset takes.
  const needed = extent.map((point) => {
    const at = new Vector3(...point).sub(HOME.target);
    const reach = Math.max(Math.abs(at.dot(up)) / tanY, Math.abs(at.dot(right)) / (tanY * aspect));
    return at.dot(back) + reach;
  });
  const distance = Math.max(HOME_DISTANCE, ...needed);
  return {
    position: HOME.target.clone().addScaledVector(back, distance),
    target: HOME.target.clone(),
    distance,
  };
}

/** The concept's OrbitControls limits; a home view further away than 60 stays in reach. */
export function cameraLimits(distance: number) {
  return { minDistance: 6, maxDistance: Math.max(60, distance), maxPolarAngle: 1.25 };
}

/** How close a glide brings the camera; anything else as a pod. */
const FOCUS: Partial<Record<string, number>> = { node: 24, certificate: 16 };
const FOCUS_OBJECT = 19;
/** The camera ends at least this share of the distance above the object. */
const LEAST_RISE = 0.45;

/** Where a glide to an object ends: looking at it from the camera's current angle. */
export function focusView(position: Vector3, target: Vector3, object: Vector3, kind: string): View {
  const distance = FOCUS[kind] ?? FOCUS_OBJECT;
  const direction = position.clone().sub(target).normalize();
  const end = object.clone().addScaledVector(direction, distance);
  end.y = Math.max(end.y, object.y + distance * LEAST_RISE);
  return { position: end, target: object.clone() };
}
