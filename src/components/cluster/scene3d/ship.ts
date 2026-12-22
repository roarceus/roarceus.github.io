import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';

import type { SceneLayout } from '@/lib/scene/layout';
import { HULL, POD } from '@/lib/scene/places';
import { createSailor, type Sailor } from '@/lib/scene/sail';

import { fading, merged, shining, turned } from './geometry';

import type { Palette } from './palette';
import type { Texture } from 'three';

/** The visitor's ship (stage-8 #310), as the concept draws it: requests leave from it and come back to it. */

/** Half the hull's width, and the curve of its bow: from here, by this point, to its tip. */
const BOW = { side: HULL.beam / 2, from: 2.6, by: [5, 1.2], steps: 6 } as const;
/** Soft patches of foam: how many, one every this many ms, from behind the stern, just over the water. */
const WAKE = { patches: 22, every: 90, stern: -5.4, y: 0.12 };
/** A patch in seconds: how long it lasts, how strong it starts, how big it is, and how fast it grows. */
const PATCH = { life: 1.3, opacity: 0.42, size: 2.2, grow: 4 };
/** With a boost (#329): patches come this often, and are this strong and this many times as big. */
const RUSH = { every: 60, opacity: 0.75, size: 1.5 };
/** The container on deck is the concept's: 1.12 times that is a pod. */
const CRATE = POD.size / 1.12;

/** The hull seen from above, from the stern around the bow and back. */
const outline = (() => {
  const side = Array.from({ length: BOW.steps + 1 }, (_, i): [number, number] => {
    const t = i / BOW.steps;
    const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2];
    return [a * BOW.from + b * BOW.by[0] + c * HULL.bow, a * BOW.side + b * BOW.by[1]];
  });
  const stern: [number, number] = [-HULL.stern, BOW.side];
  const right = [stern, ...side];
  return [...right.map(([x, z]) => [x, -z] as const), ...right.slice(0, -1).reverse()];
})();

/** One layer of the hull: its sides and its deck. Nobody sees it from below. */
function layer(height: number, share: number): BufferGeometry {
  const points: number[] = [];
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length] ?? [ax, az];
    const [x, z, u, v] = [ax * share, az * share, bx * share, bz * share];
    points.push(x, 0, z, x, height, z, u, height, v, x, 0, z, u, height, v, u, 0, v);
    points.push(0, height, 0, u, height, v, x, height, z);
  });
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
}

export interface Ship extends Pick<Sailor, 'go' | 'at' | 'heading' | 'put'> {
  /** The ship, at its place on the water, and the foam behind it. */
  group: Group;
  wake: InstancedMesh;
  /** It boosts, or no longer: a stronger wake. */
  rush: (on: boolean) => void;
  /** Sails on by this many ms; true while the ship moves or its wake still fades. */
  step: (ms: number, reduced: boolean) => boolean;
  /** Rocks it on the waves. */
  ambient: (seconds: number) => void;
}

/** `container` is the shape of a pod's. */
export function buildShip(
  layout: SceneLayout,
  { painted, glow }: { painted: MeshStandardMaterial; glow: Texture },
  container: BufferGeometry,
  palette: Pick<Palette, 'ship' | 'shipDark' | 'shipLight' | 'shipWindow' | 'shipCrate' | 'lamp' | 'wake'>,
  shadows: boolean,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Ship {
  const { ship: orange, shipDark: dark, shipLight: light } = palette;
  const body = new Mesh(
    own(
      merged([
        { geometry: layer(0.8, 0.94), color: dark, at: [0, -0.5, 0] },
        { geometry: layer(1.4, 1), color: orange, at: [0, 0.2, 0] },
        { geometry: layer(0.2, 1.02), color: light, at: [0, 1.6, 0] },
        { geometry: new BoxGeometry(2, 2.4, 2.6), color: light, at: [-3.2, 3, 0] },
        { geometry: new BoxGeometry(2.15, 0.65, 2.75), color: palette.shipWindow, at: [-3.2, 3.6, 0] },
        { geometry: new BoxGeometry(2.4, 0.2, 3), color: dark, at: [-3.2, 4.3, 0] },
        { geometry: new CylinderGeometry(0.35, 0.4, 1.3, 10), color: orange, at: [-3.8, 5, 0] },
      ]),
    ),
    painted,
  );
  const crate = new Mesh(
    container,
    own(new MeshStandardMaterial({ vertexColors: true, color: palette.shipCrate, roughness: 0.6 })),
  );
  crate.scale.setScalar(CRATE);
  crate.position.set(1, 1.8 + CRATE / 2, 0);
  for (const mesh of [body, crate]) mesh.castShadow = shadows;
  const cabin = new Sprite(own(new SpriteMaterial(shining(glow, palette.lamp, 0.35))));
  cabin.scale.setScalar(4);
  cabin.position.set(-2, 3.6, 0);
  /** Rocks inside the group, so the ship's place stays the sailor's. */
  const hull = new Group();
  hull.add(body, crate, cabin);
  const group = new Group();
  group.add(hull);

  const patch = own(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const fade = new InstancedBufferAttribute(new Float32Array(WAKE.patches), 1).setUsage(DynamicDrawUsage);
  patch.setAttribute('fade', fade);
  const foam = own(
    new MeshBasicMaterial({ map: glow, color: palette.wake, transparent: true, depthWrite: false }),
  );
  const wake = own(new InstancedMesh(patch, fading(foam), WAKE.patches));
  // It follows the ship, so three.js's idea of where it is would be wrong.
  wake.frustumCulled = false;
  wake.visible = false;
  const patches = Array.from({ length: WAKE.patches }, () => ({ x: 0, z: 0, age: Infinity, rush: false }));
  const matrix = new Matrix4();
  let since = 0;
  let rushing = false;
  let next = 0;

  const sailor = createSailor(layout);
  const place = () => {
    group.position.set(...sailor.at());
    group.rotation.y = sailor.heading();
  };
  place();

  /** Moves the foam on; true while some is left. */
  const spread = (seconds: number) => {
    let left = false;
    patches.forEach((spot, i) => {
      spot.age += seconds;
      const alive = spot.age < PATCH.life;
      left ||= alive;
      fade.setX(i, alive ? (spot.rush ? RUSH : PATCH).opacity * (1 - spot.age / PATCH.life) : 0);
      const size = alive ? (PATCH.size + spot.age * PATCH.grow) * (spot.rush ? RUSH.size : 1) : 0;
      wake.setMatrixAt(i, matrix.makeScale(size, 1, size).setPosition(spot.x, WAKE.y, spot.z));
    });
    fade.needsUpdate = true;
    wake.instanceMatrix.needsUpdate = true;
    wake.visible = left;
    return left;
  };

  let time = 0;
  return {
    group,
    wake,
    at: sailor.at,
    heading: sailor.heading,
    put: sailor.put,
    go: (port, atOnce = false) => {
      sailor.go(port, atOnce);
      if (!atOnce) return;
      place();
      spread(Infinity);
    },
    rush: (on) => {
      rushing = on;
    },
    step: (ms, reduced) => {
      const sailing = sailor.step(ms, reduced);
      place();
      since += ms;
      if (sailing && since > (rushing ? RUSH : WAKE).every) {
        since = 0;
        const { x, z } = group.position;
        const [backX, , backZ] = turned([WAKE.stern, 0, 0], group.rotation.y);
        patches[next] = { x: x + backX, z: z + backZ, age: 0, rush: rushing };
        next = (next + 1) % WAKE.patches;
      }
      if (!sailing && !wake.visible) return false;
      return spread(reduced ? Infinity : ms / 1000) || sailing;
    },
    ambient: (seconds) => {
      time += seconds;
      hull.position.y = Math.sin(time * 1.2) * 0.12;
      hull.rotation.z = Math.sin(time * 0.9) * 0.012;
    },
  };
}
