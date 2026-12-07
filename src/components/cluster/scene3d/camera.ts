import { PerspectiveCamera, Vector3 } from 'three';

import type { Rect } from '@/lib/scene/declutter';
import type { Arrangement, Vec3 } from '@/lib/scene/layout';
import { ROOM, ROOM_VIEW } from '@/lib/scene/room';

import type { View } from './motion';

/**
 * The concept's camera (inventory §4): its home view, limits, and how close a selection brings it. Two
 * differences: in a narrow box the home view pulls back until every node shows, and phones (ADR 0008) have
 * their own home view, which fills the small screen.
 */
const FOV = 38;
const HOME = { position: new Vector3(-2, 27, 33), target: new Vector3(-2, 0, -2) };
export const HOME_DISTANCE = HOME.position.distanceTo(HOME.target);
/** How far from the box's edge the farthest point may reach, in normalized device coordinates. */
const MARGIN = 0.95;
/**
 * A phone's home view. How steeply it looks down: the concept's angle, or steeper on the two long columns. How
 * far out the farthest point may reach: less on a phone on its side, where the back row's names need the room.
 */
const PHONE: Record<Arrangement, { pitch: number; margin: number }> = {
  wide: { pitch: Math.atan2(27, 35), margin: 0.85 },
  upright: { pitch: (52 * Math.PI) / 180, margin: MARGIN },
};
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

type Home = View & { distance: number };

/**
 * A phone's home view: the closest one that shows every point. They're in the middle, or on a phone on its
 * side to the right, since my name is at the top left.
 */
export function phoneHome(extent: readonly Vec3[], aspect: number, arrangement: Arrangement): Home {
  const { pitch, margin } = PHONE[arrangement];
  const back = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
  const up = new Vector3(0, back.z, -back.y);
  const tanY = Math.tan((FOV * Math.PI) / 360) * margin;
  const points = extent.map((point) => new Vector3(...point));
  // How far a point may be off the middle grows with its depth, so each side's farthest is what's left
  // after that: the camera is far enough back when both sides fit, and stands halfway between them.
  const along = (axis: Vector3, tan: number) => {
    const high = Math.max(...points.map((point) => point.dot(axis) + point.dot(back) * tan));
    const low = Math.min(...points.map((point) => point.dot(axis) - point.dot(back) * tan));
    return { high, middle: (high + low) / 2, depth: (high - low) / (2 * tan) };
  };
  const across = along(new Vector3(1, 0, 0), tanY * aspect);
  const upward = along(up, tanY);
  const depth = Math.max(across.depth, upward.depth);
  const x = arrangement === 'wide' ? across.high - depth * tanY * aspect : across.middle;
  const position = new Vector3(x, 0, 0).addScaledVector(up, upward.middle).addScaledVector(back, depth);
  // The camera turns around the spot on the ground it looks at.
  const distance = position.y / back.y;
  return { position, target: position.clone().addScaledVector(back, -distance), distance };
}

/** The home view in a box of `aspect`, at least the concept's distance away. */
export function homeView(extent: readonly Vec3[], aspect: number): Home {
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

/** Where in the picture the camera's target shows, as shares of its size from the middle. */
export interface Shift {
  x: number;
  y: number;
}

/** The middle of what stays visible of the scene's box when a window (the phone's details) covers part of it. */
export function clearMiddle(box: Rect, cover: Rect): Shift {
  const none = { x: 0, y: 0 };
  const bottom = box.top + box.height;
  const right = box.left + box.width;
  if (cover.left >= right || cover.top >= bottom || cover.width === 0) return none;
  const left = Math.max(0, cover.left - box.left) / box.width;
  const above = Math.max(0, cover.top - box.top) / box.height;
  return left > above ? { x: (left - 1) / 2, y: 0 } : { x: 0, y: (above - 1) / 2 };
}

/** Slides the whole picture, so the camera still turns around its target while it shows off the middle. */
export function shiftView(camera: PerspectiveCamera, { x, y }: Shift, width: number, height: number): void {
  camera.setViewOffset(width, height, -x * width, -y * height, width, height);
}

/** The concept's OrbitControls limits; a home view further away than 60 stays in reach. */
export function cameraLimits(distance: number) {
  return { minDistance: 6, maxDistance: Math.max(60, distance), maxPolarAngle: 1.25 };
}

/** How close a glide brings the camera; anything else as a pod. */
const FOCUS: Partial<Record<string, number>> = { node: 24, certificate: 16 };
const FOCUS_OBJECT = 19;
/** On an upright phone even a pod is seen from this far, so its whole node fits the narrow screen. */
const FOCUS_UPRIGHT = 26;
/** The camera ends at least this share of the distance above the object. */
const LEAST_RISE = 0.45;

/** Where a glide to an object ends: looking at it from the camera's current angle. */
export function focusView(
  position: Vector3,
  target: Vector3,
  object: Vector3,
  kind: string,
  arrangement: Arrangement = 'wide',
): View {
  const distance = arrangement === 'upright' ? FOCUS_UPRIGHT : (FOCUS[kind] ?? FOCUS_OBJECT);
  return lookFrom(position, target, object, distance);
}

/** Looking at `object` from `distance` away, along the camera's current angle, and never from too low. */
function lookFrom(position: Vector3, target: Vector3, object: Vector3, distance: number): View {
  const direction = position.clone().sub(target).normalize();
  const end = object.clone().addScaledVector(direction, distance);
  end.y = Math.max(end.y, object.y + distance * LEAST_RISE);
  return { position: end, target: object.clone() };
}

/**
 * A step inside a pod (#191, the concept's dive): in close to the pod, then, in the room, back from just
 * over the container to the concept's view. In a box too narrow for that view it backs out further along
 * the same line, until the whole floor fits across.
 */
export function roomViews(
  position: Vector3,
  target: Vector3,
  pod: Vector3,
  aspect: number,
): { approach: View; from: View; to: View } {
  const look = new Vector3(...ROOM_VIEW.target);
  const to = new Vector3(...ROOM_VIEW.to);
  const lens = new PerspectiveCamera();
  setLens(lens, aspect, HOME_DISTANCE);
  const fits = () => {
    lens.position.copy(to);
    lens.lookAt(look);
    lens.updateMatrixWorld();
    return Array.from({ length: 6 }, (_, i) => (i * Math.PI) / 3).every((angle) => {
      const corner = new Vector3(ROOM.radius * Math.sin(angle), 0, ROOM.radius * Math.cos(angle));
      return Math.abs(corner.project(lens).x) <= MARGIN;
    });
  };
  const step = to.clone().sub(look).normalize().multiplyScalar(0.5);
  for (let tries = 0; tries < 200 && !fits(); tries++) to.add(step);
  return {
    approach: lookFrom(position, target, pod, ROOM_VIEW.approach.distance),
    from: { position: new Vector3(...ROOM_VIEW.from), target: look.clone() },
    to: { position: to, target: look },
  };
}
