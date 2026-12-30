import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';

import { MOUTH, seeded, smoothstep, type Bay } from '@/lib/scene/bay';
import { createBreeze, STREAKS, streakPath, type Breeze } from '@/lib/scene/breeze';
import { cloudAt, CLOUDS, SKY_AT } from '@/lib/scene/clouds';
import type { Vec3 } from '@/lib/scene/layout';

import { readPaint } from './bay-kit';
import { compileInParts } from './parts';

import type { SceneObjects } from './build';
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

/**
 * The air over the harbor (stage-8 #371): the clouds of the dusk sky, and the breeze that crosses now and then. A lazy
 * chunk that the bay loads. `lib/scene/clouds.ts` and `lib/scene/breeze.ts` have the rules. All of it is idle motion.
 */

/** Values of their own, so another time of day can have others. Their tokens are `--scene-<name>` (tokens.css). */
export const AIR_COLORS = [
  'cloud-shade',
  'cloud-pink',
  'cloud-gold',
  'cloud-far',
  'cloud-storm',
  'breeze',
] as const;
export type AirPaint = Record<(typeof AIR_COLORS)[number], string>;

type Blob = readonly [x: number, y: number, wide: number, tall: number, deep: number, detail: 0 | 1];
/** What each shape in `clouds.ts` is made of, and the number its stones are turned by. */
const SHAPES: readonly { seed: number; blobs: readonly Blob[] }[] = [
  {
    seed: 11,
    blobs: [
      [0, 0, 32, 34, 18, 1],
      [-30, 0, 26, 20, 15, 1],
      [32, 0, 28, 24, 16, 1],
      [60, -1, 20, 11, 12, 0],
      [-54, -1, 18, 9, 11, 0],
    ],
  },
  {
    seed: 12,
    blobs: [
      [0, 0, 28, 22, 16, 1],
      [26, 0, 22, 27, 14, 1],
      [-26, -1, 22, 12, 12, 0],
      [48, -1, 17, 11, 11, 0],
    ],
  },
  {
    seed: 5,
    blobs: [
      [0, 0, 70, 2.4, 9, 0],
      [30, 5, 40, 2, 7, 0],
    ],
  },
];
/** Where a heap is cut flat, as a share of a blob's height. */
const BASE = -0.12;
/** A cloud this far around from the sun, in radians, has none of its light. */
const LIT = 1.5;
/** They fade away while the camera rises from here to there, and come in this many seconds. */
const HIGH = { from: 70, to: 120 };
const COMES = 2;

/** How wide the streaks are laid out, on the narrowest screen and what a wide one adds, seen from this far away. */
const REACH = { least: 40, more: 68, far: 62, wide: 1.3 };
/** How a streak looks, and how much later the last one ends than the first. */
const FAINT = 0.55;
const TAIL = 1.55;

interface AirDeps {
  bay: Pick<Bay, 'at'>;
  sea: Pick<SceneObjects['sea'], 'group' | 'sky' | 'storm'>;
  /** Everything on the water, which a pod's room hides. */
  cluster: Pick<Group, 'visible'>;
  camera: Pick<PerspectiveCamera, 'position' | 'aspect'>;
  /** The gold flags, which wave harder in a breeze. */
  markers: ReadonlyMap<string, Pick<Mesh, 'rotation'>>;
  paint: AirPaint;
  /** The turn of the light has the camera (`turn.ts`). */
  turning: () => boolean;
}

export interface Air {
  /** The breeze, for the sound and for e2e, and where the clouds are, in radians from the sun. */
  plan: Breeze & {
    clouds: () => number[];
    /** No breeze starts while it's held: the connection is lost (#341), which outlasts its storm. */
    hold: (on: boolean) => void;
  };
  parts: readonly Object3D[];
  show: () => void;
  /** Moves it on, after the flags have moved: by no seconds without motion. True while a breeze blows. */
  step: (dt: number, look: Vec3) => boolean;
  dispose: () => void;
}

/** One cloud, seen from its front only: what faces away or is inside another blob is left out. */
function cloudShape({ seed, blobs }: (typeof SHAPES)[number]): BufferGeometry {
  const random = seeded(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const [a, b, c] = corners;
  const [out, side] = [new Vector3(), new Vector3()];
  for (const blob of blobs) {
    const [x, y, wide, tall, deep, detail] = blob;
    const ball = new IcosahedronGeometry(1, detail).rotateY(random() * 3).rotateZ(random() * 0.5);
    const from = ball.getAttribute('position');
    for (let i = 0; i < from.count; i += 3) {
      corners.forEach((corner, n) => {
        corner.fromBufferAttribute(from, i + n);
        corner.set(corner.x * wide + x, Math.max(BASE, corner.y) * tall + y, corner.z * deep);
      });
      out.copy(b).sub(a).cross(side.copy(c).sub(a));
      const size = out.length();
      if (size < 0.03 || out.z < -0.05 * size) continue;
      side.copy(a).add(b).add(c).divideScalar(3);
      const hidden = blobs.some(
        (other) =>
          other !== blob &&
          ((side.x - other[0]) / other[2]) ** 2 +
            ((side.y - other[1]) / other[3]) ** 2 +
            (side.z / other[4]) ** 2 <
            0.7,
      );
      if (hidden) continue;
      out.divideScalar(size);
      for (const corner of corners) {
        position.push(...corner.toArray());
        normal.push(...out.toArray());
      }
    }
    ball.dispose();
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(position, 3))
    .setAttribute('normal', new Float32BufferAttribute(normal, 3));
}

/** The streaks in one mesh, a unit across. The shader shows a piece of each, and makes it as wide as it's near. */
function streakShape(): BufferGeometry {
  const position: number[] = [];
  const way: number[] = [];
  const spot: number[] = [];
  const index: number[] = [];
  for (const streak of STREAKS) {
    const first = position.length / 3;
    streakPath(streak).forEach(({ x, y, along, head }, i) => {
      const n = first + i * 2;
      if (i > 0) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
      for (const side of [-1, 1]) {
        position.push(x, y, streak.away + 0.06 * Math.sin(along * 3 + streak.away * 100));
        way.push(Math.cos(head), Math.sin(head), 0);
        spot.push(along, side, streak.late, streak.long);
      }
    });
  }
  const shape = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(position, 3))
    .setAttribute('way', new Float32BufferAttribute(way, 3))
    .setAttribute('spot', new Float32BufferAttribute(spot, 4));
  shape.setIndex(index);
  return shape;
}

/** The colors go to the screen as they are, like the sky's. */
const raw = (color: string) => ({ value: new Color(color).convertLinearToSRGB() });

export function buildAir({ bay, sea, cluster, camera, markers, paint, turning }: AirDeps): Air {
  const { storm } = sea;
  const look = {
    shade: raw(paint['cloud-shade']),
    pink: raw(paint['cloud-pink']),
    gold: raw(paint['cloud-gold']),
    far: raw(paint['cloud-far']),
    dark: raw(paint['cloud-storm']),
    /** The sea's own: they go dark in the same frame. */
    storm,
    /** On which side the sun is, how near it is, and how much of the cloud shows. */
    side: { value: 1 },
    near: { value: 1 },
    show: { value: 1 },
  };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: look,
    vertexShader: `varying vec3 face;
void main() {
  face = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: `uniform vec3 shade, pink, gold, far, dark;
uniform float side, near, show, storm;
varying vec3 face;
void main() {
  float light = dot(normalize(face), normalize(vec3(side, .1, .3))) * .5 + .5;
  vec3 color = mix(mix(shade, pink, smoothstep(.12, .55, light)), gold, smoothstep(.52, .9, light));
  color = mix(mix(far, color, .28), color, near);
  gl_FragColor = vec4(mix(color, dark, storm), show);
}`,
  });
  const shapes = SHAPES.map(cloudShape);
  const clouds = new Group();
  let time = 0;
  let shown = 0;
  const all = CLOUDS.map((cloud) => {
    const mesh = new Mesh(shapes[cloud.shape], material);
    mesh.scale.setScalar(cloud.size);
    // Over the sky, and under the sun and its glow.
    mesh.renderOrder = -5;
    const now = { cloud, mesh, ...cloudAt(cloud, 0) };
    // One material for all of them: each sets its own light right before it's drawn.
    mesh.onBeforeRender = () => {
      const right = now.angle < Math.PI;
      look.side.value = right ? -1 : 1;
      look.near.value = Math.max(0, 1 - Math.min(now.angle, 2 * Math.PI - now.angle) / LIT);
      look.show.value = now.show * shown * (1 - smoothstep(HIGH.from, HIGH.to, camera.position.y));
      material.uniformsNeedUpdate = true;
    };
    clouds.add(mesh);
    return now;
  });
  const drift = () => {
    clouds.visible = camera.position.y < HIGH.to;
    for (const now of all) {
      const { cloud, mesh } = now;
      Object.assign(now, cloudAt(cloud, time));
      mesh.position.set(...bay.at(MOUTH.at + now.angle, SKY_AT, cloud.y));
      mesh.lookAt(...bay.at(0, 0, cloud.y));
    }
  };

  const head = { value: 0 };
  const facing = { value: 1 };
  const wisp = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { head, facing, tint: raw(paint.breeze) },
    vertexShader: `attribute vec3 way; attribute vec4 spot;
uniform float head;
varying float faint; varying float across;
void main() {
  // How far behind its tip this is, as a share of the streak.
  float back = (head - spot.z - spot.x) / spot.w;
  faint = step(0., back) * smoothstep(0., .12, back) * (1. - smoothstep(.35, 1., back))
    * smoothstep(0., .12, spot.x) * (1. - smoothstep(.86, 1., spot.x));
  across = spot.y;
  vec4 at = modelViewMatrix * vec4(position, 1.);
  vec3 to = (modelViewMatrix * vec4(way, 0.)).xyz;
  at.xy += normalize(vec2(-to.y, to.x) + 1e-5) * across * (.06 + .15 * faint) * (-at.z / 60.);
  gl_Position = projectionMatrix * at;
}`,
    fragmentShader: `uniform vec3 tint; uniform float facing;
varying float faint; varying float across;
void main() {
  gl_FragColor = vec4(tint, ${FAINT.toFixed(2)} * facing * faint * (1. - across * across * .5));
}`,
  });
  const streaks = new Mesh(streakShape(), wisp);
  streaks.visible = false;
  streaks.frustumCulled = false;
  streaks.renderOrder = 5;
  streaks.raycast = () => undefined;
  // It stays where it started. From the side a curl would be a ring, so it fades for a camera that goes around it: at
  // the helm, or by a drag. Asked right before it's drawn, since the turn of the light has the camera only then.
  streaks.onBeforeRender = (_renderer, _scene, { position: from }) => {
    const [dx, dz] = [streaks.position.x - from.x, streaks.position.z - from.z];
    const { y } = streaks.rotation;
    facing.value = smoothstep(0.6, 0.9, -(dx * Math.sin(y) + dz * Math.cos(y)) / (Math.hypot(dx, dz) || 1));
    wisp.uniformsNeedUpdate = true;
  };

  const breeze = createBreeze();
  let blowing = false;
  let held = false;
  /** Lays them across the view: whatever the camera looks at, from its left to its right. */
  const lay = ([x, y, z]: Vec3) => {
    const [dx, dz] = [x - camera.position.x, z - camera.position.z];
    const near = Math.min(2, Math.max(0.35, Math.hypot(dx, camera.position.y - y, dz) / REACH.far));
    const size = (REACH.least + REACH.more * Math.min(1, camera.aspect / REACH.wide)) * near;
    const flat = Math.hypot(dx, dz) || 1;
    const off = breeze.shift() * size;
    streaks.position.set(x + dx * 0.12 - (dz / flat) * off, y + 3 * near, z + dz * 0.12 + (dx / flat) * off);
    streaks.rotation.y = Math.atan2(-dx, -dz);
    streaks.scale.setScalar(size);
  };
  const wave = (gust: number) => {
    let i = 0;
    for (const { rotation } of markers.values()) {
      rotation.y += gust * (0.45 + 0.4 * Math.sin(time * 11 + i));
      rotation.z = gust * 0.05 * Math.sin(time * 13 + i++);
    }
  };

  return {
    plan: { ...breeze, clouds: () => all.map(({ angle }) => angle), hold: (on) => (held = on) },
    parts: [clouds, streaks],
    show: () => {
      drift();
      sea.sky.add(clouds);
      sea.group.add(streaks);
    },
    step: (dt, at) => {
      time += dt;
      shown = dt === 0 ? 1 : Math.min(1, shown + dt / COMES);
      drift();
      if (dt === 0) breeze.rest();
      else breeze.step(dt, !held && storm.value === 0 && cluster.visible && clouds.visible && !turning());
      const share = breeze.share();
      if (share === undefined) {
        if (blowing)
          for (const { rotation } of markers.values()) rotation.set(0, dt === 0 ? 0 : rotation.y, 0);
        blowing = streaks.visible = false;
        return false;
      }
      if (!blowing) lay(at);
      blowing = streaks.visible = true;
      head.value = share * TAIL;
      wave(breeze.gust());
      return true;
    },
    dispose: () => {
      for (const part of [clouds, streaks]) part.removeFromParent();
      for (const made of [...shapes, material, streaks.geometry, wisp]) made.dispose();
    },
  };
}

/** Builds it for a drawn bay, with its shaders ready. */
export async function raiseAir({
  bay,
  objects: { sea, cluster, markers, scene },
  camera,
  canvas,
  renderer,
}: {
  bay: Pick<Bay, 'at'>;
  objects: Pick<SceneObjects, 'sea' | 'cluster' | 'markers'> & { scene: Scene };
  camera: PerspectiveCamera;
  canvas: Element;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
}): Promise<Air> {
  const air = buildAir({
    bay,
    sea,
    cluster,
    camera,
    markers,
    paint: readPaint(canvas, AIR_COLORS),
    turning: () => document.documentElement.dataset.turn !== undefined,
  });
  await compileInParts(renderer, air.parts, camera, scene);
  return air;
}
