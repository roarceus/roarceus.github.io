import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';

import { DOORS_S, FLIGHT_S } from '@/lib/scene/arrival';
import {
  cell,
  CELL_COLORS,
  DOOR,
  EYE,
  HINGE,
  LENS,
  openRod,
  PITCH,
  RODS,
  triangles,
  type CellPaint,
  type Face,
} from '@/lib/scene/cell';
import type { Box, FreeArea } from '@/lib/scene/insets';

import { shiftView } from './camera';

import type { View } from './motion';

/**
 * The end of the arrival (stage-8 #312): the doors of the visitor's container open and the camera flies out over the
 * harbor to the home view. Its own chunk, loaded on a first visit only. The container is a child of the ship's hull, so
 * it rocks with it. Its materials are unlit, since its light is in its colors: no other shader changes.
 */

/** Where it stands on the ship, over the deck's cargo and its bow, and how big it is there. */
const ON_DECK = { x: 2.05, y: 3.08, scale: 0.784 };
/** How far the doors turn. */
const OPEN = 1.95;
/** The way out, in the container's own units: just out of the doors, then up and back to home in one line (#343). */
const WAY_OUT = [
  [2.6, 1, 0],
  [4.6, 4.8, 0],
  [1, 12, 0],
] as const;
/** Past the last of them, this share of the way home, which keeps the line straight. */
const SHARE = 0.45;
/** From this share of the flight on the camera is well out of the container, which goes. */
const GONE = 0.42;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** A smooth curve through the points. Our own: three.js classes used here would count in the scene's chunk. */
function through(points: readonly Vector3[], share: number): Vector3 {
  const last = points.length - 1;
  const part = Math.min(last - 1, Math.floor(share * last));
  const t = share * last - part;
  const at = (i: number) => points[i] ?? new Vector3();
  const [b, c] = [at(part), at(part + 1)];
  // Past either end, as far as the last step went.
  const a = part > 0 ? at(part - 1) : b.clone().multiplyScalar(2).sub(c);
  const d = part + 2 <= last ? at(part + 2) : c.clone().multiplyScalar(2).sub(b);
  const along = (k: 'x' | 'y' | 'z') =>
    0.5 *
    (2 * b[k] +
      (c[k] - a[k]) * t +
      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t ** 2 +
      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
  return new Vector3(along('x'), along('y'), along('z'));
}

/** Reads the container's colors from the tokens. */
export function readCellPaint(el: Element): CellPaint {
  const style = getComputedStyle(el);
  return Object.fromEntries(
    CELL_COLORS.map((name) => [name, style.getPropertyValue(`--scene-cell-${name}`).trim()]),
  ) as CellPaint;
}

interface FlightDeps {
  /** What rocks on the water: the container stands on it. */
  hull: Group;
  camera: PerspectiveCamera;
  paint: CellPaint;
  /** The home view now, and where the middle of its picture is. */
  home: () => View & { middle: Pick<FreeArea, 'cx' | 'cy'> };
  box: () => Box;
}

export interface Flight {
  /** Puts the doors and the camera where they are `seconds` after the last lock opened; false once it's home. */
  step: (seconds: number) => boolean;
  dispose: () => void;
}

export function buildFlight({ hull, camera, paint, home, box }: FlightDeps): Flight {
  const lens = camera.fov;
  const material = (seeThrough: boolean) =>
    new MeshBasicMaterial({
      vertexColors: true,
      side: DoubleSide,
      toneMapped: false,
      fog: false,
      transparent: seeThrough,
      depthWrite: !seeThrough,
    });
  const materials = { solid: material(false), shade: material(true) };
  const container = new Group();
  container.position.set(ON_DECK.x, ON_DECK.y, 0);
  container.scale.setScalar(ON_DECK.scale);

  /** The faces around the point they turn about. */
  const part = (faces: readonly Face[], x = 0, z = 0): Group => {
    const group = new Group();
    group.position.set(x, 0, z);
    const paintOf = new Color();
    for (const kind of ['solid', 'shade'] as const) {
      const corners = triangles(
        faces.filter(({ alpha }) => (alpha === undefined) === (kind === 'solid')),
        paint,
      );
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'position',
        new Float32BufferAttribute(
          corners.flatMap(({ at }) => [at[0] - x, at[1], at[2] - z]),
          3,
        ),
      );
      geometry.setAttribute(
        'color',
        new Float32BufferAttribute(
          corners.flatMap(({ color, alpha }) => {
            const { r, g, b } = paintOf.set(color);
            return [r, g, b, alpha];
          }),
          4,
        ),
      );
      group.add(new Mesh(geometry, materials[kind]));
    }
    container.add(group);
    return group;
  };
  const { shell, doors, keepers } = cell(paint);
  part([...shell, ...keepers]);
  const door = (side: -1 | 1) =>
    part(
      [...doors[side], ...RODS.filter((z) => Math.sign(z) === side).flatMap((z) => openRod(z, paint))],
      DOOR,
      side * HINGE,
    );
  const leaves = [door(-1), door(1)] as const;
  hull.add(container);

  const at = (x: number, y: number, z: number) => container.localToWorld(new Vector3(x, y, z));
  return {
    step: (seconds) => {
      container.updateWorldMatrix(true, false);
      const open = OPEN * ease(clamp(seconds / DOORS_S));
      leaves[0].rotation.y = open;
      leaves[1].rotation.y = -open;
      const share = ease(clamp((seconds - DOORS_S) / FLIGHT_S));
      container.visible = share <= GONE;
      const { position, target, middle } = home();
      camera.position.copy(
        through(
          [
            at(...EYE),
            ...WAY_OUT.map(([x, y, z]) => at(x, y, z)),
            at(...WAY_OUT[2]).lerp(position, SHARE),
            position,
          ],
          share,
        ),
      );
      // From the way the container looks to the way home does, evenly.
      const ahead = at(EYE[0] + 8 * Math.cos(PITCH), EYE[1] + 8 * Math.sin(PITCH), 0)
        .sub(at(...EYE))
        .normalize();
      ahead.lerp(target.clone().sub(position).normalize(), share);
      camera.lookAt(ahead.multiplyScalar(50).add(camera.position));
      camera.fov = LENS + (lens - LENS) * Math.min(1, share * 1.6);
      // From the middle of the box, as the page's picture has it, to the middle of what the cards leave free.
      const { width, height } = box();
      shiftView(
        camera,
        {
          cx: width / 2 + (middle.cx - width / 2) * share,
          cy: height / 2 + (middle.cy - height / 2) * share,
        },
        { width, height },
      );
      camera.updateMatrixWorld();
      return seconds < DOORS_S + FLIGHT_S;
    },
    dispose: () => {
      container.removeFromParent();
      container.traverse((object) => {
        if (object instanceof Mesh) (object.geometry as BufferGeometry).dispose();
      });
      materials.solid.dispose();
      materials.shade.dispose();
    },
  };
}
