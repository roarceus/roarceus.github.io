import { PerspectiveCamera, Vector3 } from 'three';

import { freeArea, type Box, type FreeArea, type Insets } from '@/lib/scene/insets';
import type { Arrangement, Vec3 } from '@/lib/scene/layout';
import { LIGHTHOUSE, PART_FOOT, PARTS, SUNSET } from '@/lib/scene/places';
import { ROOM_FIT, ROOM_VIEW } from '@/lib/scene/room';

import { SKY } from './sea';

import type { View } from './motion';

/**
 * The harbor's camera: low behind the lighthouse at home, with the sunset behind it (#343), its limits, and how close
 * a selection brings it. An upright phone has a wider lens, and looks at the newest island beside the tower.
 */
const FOV: Record<Arrangement, number> = { wide: 42, upright: 54 };
/** How far out from the middle of the free area the room may reach, as a share of its half. */
const MARGIN = 0.95;

/** `up` over what it looks at, whose height is `target`; `aside` of the sunset, or of the newest island. */
const HOME = {
  wide: { back: 60, height: 25, target: 10, aside: 0.07 },
  upright: { back: 66, height: 36, target: 12, aside: -0.28 },
};
/** The lighthouse island, which is all in the picture: its shore, and its top. */
const WHOLE = { radius: LIGHTHOUSE.shore, top: PART_FOOT + PARTS['kube-apiserver'].height + 1 };
/** How far the line around an island's kind is from its middle, past its shore (`groups.ts`). */
const lineOut = (radius: number) => radius * 1.48 + 7;
/** The furthest the camera goes: across the water, short of the shore, and from its target. */
const OUT = { across: 190, most: 520 };
/**
 * From this far out the picture starts to slide to the harbor's middle, and here it's all the way there. An island
 * nearer than this share of that counts as this near: one under the camera or behind it would throw the picture about.
 */
const OVERVIEW = { from: 200, to: 400, near: 0.55 };

/** The lens for a box of `aspect`: past the far side of the sky, from as far out as the camera goes. */
export function setLens(camera: PerspectiveCamera, aspect: number, arrangement: Arrangement = 'wide'): void {
  camera.fov = FOV[arrangement];
  camera.aspect = aspect;
  camera.near = 0.1;
  camera.far = SKY * 1.1 + OUT.most;
  camera.updateProjectionMatrix();
}

/**
 * Home: past the lighthouse to the sunset, or on an upright phone to the newest island. Where the open cards leave too
 * little room for the whole lighthouse island, it's further back along the same line.
 */
export function homeView(
  lighthouse: Vec3,
  newest: Vec3,
  box: Box,
  insets: Insets,
  arrangement: Arrangement,
): View {
  const { back, height, target: at, aside } = HOME[arrangement];
  const [x, , z] = lighthouse;
  const toward = arrangement === 'upright' ? Math.atan2(newest[0] - x, z - newest[2]) : SUNSET;
  const way = new Vector3(Math.sin(toward + aside), 0, -Math.cos(toward + aside));
  const target = new Vector3(x, at, z);
  const offset = new Vector3().setFromCylindricalCoords(back, -toward - aside, height - at);

  const free = freeArea(box, insets);
  const lens = new PerspectiveCamera();
  setLens(lens, box.width / box.height, arrangement);
  const across = new Vector3(-way.z, 0, way.x).multiplyScalar(WHOLE.radius);
  const middle = new Vector3(x, 0, z);
  const edges = [
    new Vector3(x, WHOLE.top, z),
    middle.clone().add(across),
    middle.clone().sub(across),
    middle.clone().addScaledVector(way, -WHOLE.radius),
  ];
  const fits = () => {
    lens.position.copy(target).add(offset);
    lens.lookAt(target);
    lens.updateMatrixWorld();
    return edges.every((edge) => {
      const seen = edge.clone().project(lens);
      return (
        Math.abs(seen.x) * box.width <= free.width * MARGIN &&
        Math.abs(seen.y) * box.height <= free.height * MARGIN
      );
    });
  };
  for (let tries = 0; tries < 60 && !fits(); tries++) offset.multiplyScalar(1.04);
  return { position: target.clone().add(offset), target };
}

/**
 * Where a glide to an island comes from: over the water, on the lighthouse's side, where its front looks. The lighthouse
 * island itself is seen as at home on a desk, against the sunset, with none of its parts behind the tower.
 */
export function islandAngle(lighthouse: Vec3, island = lighthouse): View {
  if (island === lighthouse) {
    const { back, height, target, aside } = HOME.wide;
    const at = new Vector3(lighthouse[0], target, lighthouse[2]);
    const away = new Vector3().setFromCylindricalCoords(back, -SUNSET - aside, height - target);
    return { position: away.add(at), target: at };
  }
  const target = new Vector3(island[0], 4, island[2]);
  const toward = Math.atan2(lighthouse[0] - island[0], lighthouse[2] - island[2]);
  return { position: new Vector3().setFromCylindricalCoords(60, toward, 22).add(target), target };
}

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

/** The camera as it is at home, for what must show there wherever the real one is: the plunger's raft (#367). */
export function homeLens(
  lighthouse: Vec3,
  newest: Vec3,
  box: Box,
  insets: Insets,
  arrangement: Arrangement,
): PerspectiveCamera {
  const { position, target } = homeView(lighthouse, newest, box, insets, arrangement);
  const lens = new PerspectiveCamera();
  setLens(lens, box.width / box.height, arrangement);
  shiftView(lens, freeArea(box, insets), box);
  lens.position.copy(position);
  lens.lookAt(target);
  lens.updateMatrixWorld();
  return lens;
}

/** How far out the camera goes from an angle: all the way from above, and short of the shore from low down. */
export const farthest = (polar: number): number =>
  Math.min(OUT.most, OUT.across / Math.max(0.1, Math.sin(polar)));

const EYE = new PerspectiveCamera();
const SEEN = new Vector3();
/**
 * How far the picture slides, in pixels, so that from far out the whole harbor is in the middle of what the header and
 * the cards leave free: the past islands are far on one side of the lighthouse, which the camera turns around (#343).
 */
export function overviewSlide(
  camera: PerspectiveCamera,
  distance: number,
  islands: readonly { position: Vec3; radius: number }[],
  box: Box,
): { x: number; y: number } {
  const share = Math.min(1, (distance - OVERVIEW.from) / (OVERVIEW.to - OVERVIEW.from));
  if (share <= 0) return { x: 0, y: 0 };
  // The same view without its slide, on each move of the camera: always the same two objects.
  Object.assign(EYE, { fov: camera.fov, aspect: box.width / box.height, near: camera.near, far: camera.far });
  EYE.updateProjectionMatrix();
  EYE.position.copy(camera.position);
  EYE.quaternion.copy(camera.quaternion);
  EYE.updateMatrixWorld();
  const wide = box.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
  const least = distance * OVERVIEW.near;
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { position, radius } of islands)
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      SEEN.set(
        position[0] + Math.sin(angle) * lineOut(radius),
        0,
        position[2] + Math.cos(angle) * lineOut(radius),
      ).applyMatrix4(EYE.matrixWorldInverse);
      const scale = wide / Math.max(-SEEN.z, least);
      const [x, y] = [SEEN.x * scale, -SEEN.y * scale];
      [left, right, top, bottom] = [
        Math.min(left, x),
        Math.max(right, x),
        Math.min(top, y),
        Math.max(bottom, y),
      ];
    }
  // From the middle of the picture, which is already in the middle of what's free.
  return { x: (-share * (left + right)) / 2, y: (-share * (top + bottom)) / 2 };
}

/** OrbitControls' limits: around the harbor, or in a pod's room, which is seen from `room` away and smaller. */
export function cameraLimits(room?: number) {
  return room === undefined
    ? { minDistance: 10, maxDistance: OUT.across, maxPolarAngle: 1.42 }
    : { minDistance: 6, maxDistance: room * 1.5, maxPolarAngle: 1.3 };
}

/** What stands on the lighthouse island, which is seen from closer on a phone. */
const AT_LIGHTHOUSE = ['control-plane', 'component', 'certificate'];
/** How close a glide brings the camera; anything else as a pod. */
const FOCUS: Partial<Record<string, number>> = { node: 62, 'control-plane': 62, certificate: 32 };
const FOCUS_OBJECT = 39;
/**
 * On an upright phone even a pod is seen from far enough for its whole island to fit the narrow screen. The lighthouse
 * island is smaller, and closer up every part of it is big enough to tap (#309).
 */
const FOCUS_UPRIGHT = { island: 62, lighthouse: 48 };
const focusDistance = (kind: string, arrangement: Arrangement): number =>
  arrangement === 'upright'
    ? FOCUS_UPRIGHT[AT_LIGHTHOUSE.includes(kind) ? 'lighthouse' : 'island']
    : (FOCUS[kind] ?? FOCUS_OBJECT);
/** How far behind the ship the camera is at the helm, and where the whale leaves it (#341). */
export const HELM_AWAY = 35;
/** How high over the water the camera behind the ship looks from (#329): low, to see the shore and the sunset (#339). */
export const helmRise = (arrangement: Arrangement): number => (arrangement === 'upright' ? 0.26 : 0.19);
/** The camera ends at least this share of the distance above the object. */
const LEAST_RISE = 0.35;
/** Higher over the lighthouse island on a phone, where its parts would stand in front of each other. */
const RISE_UPRIGHT = 0.55;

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
  const least = arrangement === 'upright' && AT_LIGHTHOUSE.includes(kind) ? RISE_UPRIGHT : LEAST_RISE;
  return lookFrom(position, target, object, focusDistance(kind, arrangement) / share, least);
}

/**
 * My booth's island on an upright phone (#354): along its pier, which points at `pier`, to a spot between the island's
 * middle and the booth, so both are in the picture. Higher up than elsewhere, or the booth would cover the pods.
 */
export function boothSideView(island: Vector3, pier: number): View {
  const target = new Vector3().setFromCylindricalCoords(5.7, pier - 0.27, 0).add(island);
  return standOff(target, 70, 0.42, pier);
}

/**
 * Where a glide ends when a game command acts on a pod (#362): its whole island, with the crane, between the pod and the
 * island's middle, and nearer the pod the less room there is. `share` is how much of the box's width the cards leave free.
 */
export function actView({ position, target }: View, pod: Vector3, [x, , z]: Vec3, share: number): View {
  const at = pod.clone().lerp(new Vector3(x, pod.y, z), Math.min(0.6, share * 1.5));
  return lookFrom(position, target, at, Math.min(70, Math.max(56, 26 / share)));
}

/** Looking at `object` from `distance` away, along the camera's current angle, and never from too low. */
function lookFrom(
  position: Vector3,
  target: Vector3,
  object: Vector3,
  distance: number,
  least = LEAST_RISE,
): View {
  const { x, y, z } = position.clone().sub(target).normalize();
  return standOff(object, distance, Math.max(least, y), Math.atan2(x, z));
}

/** Looking at `object` from `distance` away however high that is: `rise` is the share of it that's up, and `angle` the way. */
function standOff(object: Vector3, distance: number, rise: number, angle: number): View {
  const position = new Vector3().setFromSphericalCoords(distance, Math.acos(rise), angle).add(object);
  return { position, target: object.clone() };
}

/**
 * A step inside a pod (#191, the concept's dive): in close to the pod, then, in its container, back from just
 * over the app box to the concept's view. With cards over the scene, or in a box too narrow for that view, it
 * backs out further along the same line, until the room fits the free `share` of the box.
 */
export function roomViews(
  position: Vector3,
  target: Vector3,
  pod: Vector3,
  aspect: number,
  share = { x: 1, y: 1 },
  arrangement: Arrangement = 'wide',
): { approach: View; from: View; to: View } {
  const look = new Vector3(...ROOM_VIEW.target);
  const to = new Vector3(...ROOM_VIEW.to).sub(look).divideScalar(share.y).add(look);
  const lens = new PerspectiveCamera();
  setLens(lens, aspect, arrangement);
  const fits = () => {
    lens.position.copy(to);
    lens.lookAt(look);
    lens.updateMatrixWorld();
    // The room is the same to both sides.
    const corner = new Vector3(ROOM_FIT.side, 0, ROOM_FIT.front).project(lens);
    return Math.abs(corner.x) <= MARGIN * share.x;
  };
  const step = to.clone().sub(look).normalize().multiplyScalar(0.5);
  for (let tries = 0; tries < 200 && !fits(); tries++) to.add(step);
  return {
    approach: lookFrom(position, target, pod, ROOM_VIEW.approach.distance),
    from: { position: new Vector3(...ROOM_VIEW.from), target: look.clone() },
    to: { position: to, target: look },
  };
}
