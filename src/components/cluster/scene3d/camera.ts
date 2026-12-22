import { PerspectiveCamera, Vector3 } from 'three';

import { freeArea, type Box, type FreeArea, type Insets } from '@/lib/scene/insets';
import type { Arrangement, Vec3 } from '@/lib/scene/layout';
import { ROOM, ROOM_VIEW } from '@/lib/scene/room';

import { SKY } from './sea';

import type { View } from './motion';

/**
 * The concept's camera: its home view, limits, and how close a selection brings it. Two
 * differences: the home view is the closest one that shows every node in what the open cards leave free (ADR 0014),
 * and phones (ADR 0008) look down more steeply on their two long columns.
 */
const FOV = 42;
/** How far out from the middle of the free area the farthest point may reach, as a share of its half. */
const MARGIN = 0.95;
/** How steeply a home view looks down, how far out its points may reach, and whether they stand on the right. */
interface Look {
  pitch: number;
  margin: number;
  right?: boolean;
  /** Pixels to keep free at the bottom. */
  below?: number;
}
/** The concept's angle (its `lean`). The names over the back row need some room. */
const DESK: Look = { pitch: 0.41, margin: 0.9 };
/**
 * On a phone on its side my name is at the top left, so the cluster stands on the right. On an upright one the
 * front islands' names stay above `Pause motion`.
 */
const PHONE: Record<Arrangement, Look> = {
  wide: { pitch: DESK.pitch, margin: 0.85, right: true },
  upright: { pitch: 0.92, margin: MARGIN, below: 52 },
};
/** Past the far side of the sky, from as far out as the camera goes: a little further than home. */
const FAR = { sky: SKY * 1.1, home: 1.5 };

/** The lens for a box of `aspect` whose home view is `distance` away. */
export function setLens(camera: PerspectiveCamera, aspect: number, distance: number): void {
  camera.fov = FOV;
  camera.aspect = aspect;
  camera.near = 0.1;
  camera.far = FAR.sky + FAR.home * distance;
  camera.updateProjectionMatrix();
}

export type Home = View & { distance: number };

/** The closest view that shows every point in the free area, with them in its middle (or on its right). */
function fitHome(
  extent: readonly Vec3[],
  box: Box,
  insets: Insets,
  { pitch, margin, right, below = 0 }: Look,
): Home {
  const free = freeArea(box, insets);
  const back = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
  const up = new Vector3(0, back.z, -back.y);
  // The lens covers the box's height. The free area, slid to its own middle, is a share of that.
  const perPixel = (Math.tan((FOV * Math.PI) / 360) * margin) / box.height;
  const points = extent.map((point) => new Vector3(...point));
  // How far a point may be off the middle grows with its depth, so each side's farthest is what's left
  // after that: the camera is far enough back when both sides fit.
  const along = (axis: Vector3, tan: number, lower = tan) => {
    const high = Math.max(...points.map((point) => point.dot(axis) + point.dot(back) * tan));
    const low = Math.min(...points.map((point) => point.dot(axis) - point.dot(back) * lower));
    return { high, depth: (high - low) / (tan + lower) };
  };
  const tanX = perPixel * free.width;
  const across = along(new Vector3(1, 0, 0), tanX);
  const upward = along(up, perPixel * free.height, perPixel * (free.height - 2 * below));
  const depth = Math.max(across.depth, upward.depth);
  // Where the farthest points of both sides show equally far off the middle (or `lift` higher), halved down to.
  const middle = (axis: Vector3, lift = 0) => {
    const off = points.map((point) => point.dot(axis));
    let [low, high] = [Math.min(...off), Math.max(...off)];
    for (let i = 0; i < 30; i++) {
      const at = (low + high) / 2;
      const shown = points.map((point, j) => ((off[j] ?? 0) - at) / (depth - point.dot(back)));
      if (Math.max(...shown) + Math.min(...shown) > lift) low = at;
      else high = at;
    }
    return (low + high) / 2;
  };
  const x = right ? across.high - depth * tanX : middle(new Vector3(1, 0, 0));
  const position = new Vector3(x, 0, 0)
    .addScaledVector(up, middle(up, 2 * perPixel * below))
    .addScaledVector(back, depth);
  // The camera turns around the spot on the ground it looks at.
  const distance = position.y / back.y;
  return { position, target: position.clone().addScaledVector(back, -distance), distance };
}

/** The desk's home view of a scene `box` with cards over it. */
export const homeView = (extent: readonly Vec3[], box: Box, insets: Insets): Home =>
  fitHome(extent, box, insets, DESK);

/** A phone's home view. */
export const phoneHome = (
  extent: readonly Vec3[],
  box: Box,
  insets: Insets,
  arrangement: Arrangement,
): Home =>
  // The open details window has the button's place.
  fitHome(extent, box, insets, insets.bottom > 0 ? { ...PHONE[arrangement], below: 0 } : PHONE[arrangement]);

/**
 * Slides the whole picture until what the camera looks at shows at (`cx`, `cy`), so the camera still turns
 * around its target while it shows off the middle.
 */
export function shiftView(
  camera: PerspectiveCamera,
  { cx, cy }: Pick<FreeArea, 'cx' | 'cy'>,
  box: Box,
): void {
  const { width, height } = box;
  camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height);
}

/** The concept's OrbitControls limits for a home view `distance` away; a pod's room is smaller. */
export function cameraLimits(distance: number, inside = false) {
  return {
    minDistance: inside ? 6 : 10,
    maxDistance: distance * 1.15,
    maxPolarAngle: inside ? 1.25 : 1.42,
  };
}

/** How close a glide brings the camera; anything else as a pod. */
const FOCUS: Partial<Record<string, number>> = { node: 49, certificate: 32 };
const FOCUS_OBJECT = 39;
/** On an upright phone even a pod is seen from this far, so its whole node fits the narrow screen. */
const FOCUS_UPRIGHT = 53;
export const focusDistance = (kind: string, arrangement: Arrangement): number =>
  arrangement === 'upright' ? FOCUS_UPRIGHT : (FOCUS[kind] ?? FOCUS_OBJECT);
/** How high over the water the camera behind the ship looks from (#329): steeper on an upright phone, to see past it. */
export const helmRise = (arrangement: Arrangement): number => (arrangement === 'upright' ? 0.75 : 0.5);
/** The camera ends at least this share of the distance above the object. */
const LEAST_RISE = 0.35;

/**
 * Where a glide to an object ends: looking at it from the camera's current angle. `share` is how much of the
 * box's height the cards leave free.
 */
export function focusView(
  position: Vector3,
  target: Vector3,
  object: Vector3,
  kind: string,
  arrangement: Arrangement = 'wide',
  share = 1,
): View {
  return lookFrom(position, target, object, focusDistance(kind, arrangement) / share);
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
 * over the container to the concept's view. With cards over the scene, or in a box too narrow for that view, it
 * backs out further along the same line, until the room fits the free `share` of the box.
 */
export function roomViews(
  position: Vector3,
  target: Vector3,
  pod: Vector3,
  aspect: number,
  share = { x: 1, y: 1 },
): { approach: View; from: View; to: View } {
  const look = new Vector3(...ROOM_VIEW.target);
  const to = new Vector3(...ROOM_VIEW.to).sub(look).divideScalar(share.y).add(look);
  const lens = new PerspectiveCamera();
  setLens(lens, aspect, to.length());
  const fits = () => {
    lens.position.copy(to);
    lens.lookAt(look);
    lens.updateMatrixWorld();
    return Array.from({ length: 6 }, (_, i) => (i * Math.PI) / 3).every((angle) => {
      const corner = new Vector3(ROOM.radius * Math.sin(angle), 0, ROOM.radius * Math.cos(angle));
      return Math.abs(corner.project(lens).x) <= MARGIN * share.x;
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
