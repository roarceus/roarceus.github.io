import {
  BufferGeometry,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';

import { createAnimals, type Animals } from '@/lib/scene/animals';
import type { Bay } from '@/lib/scene/bay';
import { DOLPHIN } from '@/lib/scene/dolphins';
import type { ShipAt } from '@/lib/scene/hull';
import type { SceneLayout } from '@/lib/scene/layout';
import type { Swimmer } from '@/lib/scene/swimmers';
import { SIZE, SPINE } from '@/lib/scene/whale';

import { ball, blend, box, createKit, pole, readPaint } from './bay-kit';
import { SEA_AT, type Sea } from './sea';
import { buildSplashes } from './splash';

import type { SceneObjects } from './build';
import type { Part } from './geometry';
import type { Sweep } from './sweep';
import type { Camera, Object3D, Texture, WebGLRenderer, BufferAttribute } from 'three';

/**
 * What lives in the bay (stage-8 #340): the whale, the seals, the dolphins, and the fishing boat, a lazy chunk that the
 * bay loads. Where they are comes from `lib/scene/animals.ts`; this draws them. None casts a shadow: they're idle motion.
 */

export const ANIMAL_COLORS = [
  'foam',
  'trunk',
  'bulb-glow',
  'bay-window',
  'bay-timber',
  'whale-back',
  'whale-ridge',
  'whale-belly',
  'seal-gray',
  'seal-brown',
  'seal-dark',
  'seal-pale',
  'seal-flipper',
  'animal-eye',
  'dolphin-back',
  'dolphin-belly',
  'fishing-hull',
  'fishing-deck',
  'fishing-cabin',
  'fishing-roof',
  'fishing-lantern',
  'splash-foam',
  'splash-drop',
  'splash-mist',
] as const;
export type AnimalPaint = Record<(typeof ANIMAL_COLORS)[number], string>;

/** Seen from so far away (all of the harbor from above) they're specks: they fade out, as my booth does. */
const FAR = { from: 130, over: 15 };
/** How long they take to fade in, in seconds. */
const FADE = 1.2;
/** Carrying the ship home (#341): its size then, its nose, and how often it leaves rings and breathes. */
const RIDE = { size: 1.5, nose: 9.4, every: 0.34, breath: 3.4 };
/** How wide the water swells over the whale. */
const BULGE = 5.5 * SIZE;
/** Where the whale may come up in the view: how far from its middle, and from the camera, before the haze takes it. */
const VIEW = { across: 0.85, edge: 0.85, least: 60, most: 210 };
/** How high things stand that could hide it: the lighthouse, and an island. It may show between cranes and trees. */
const TALL = { lighthouse: 24, island: 9 };

/** A shape turned around its long side, which points along x; `rows` go from the nose back: how wide, and where. */
const long = (rows: readonly (readonly [number, number])[], around: number) =>
  new LatheGeometry(
    rows.map(([r, x]) => new Vector2(r, x)),
    around,
  ).rotateZ(-Math.PI / 2);

/** The parts of a shape by the height of their faces, so each can have a color of its own. */
function split(geometry: BufferGeometry, colorOf: (x: number, y: number) => string): Part[] {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const faces = new Map<string, number[]>();
  for (let i = 0; i < position.count; i += 3) {
    const corners = [i, i + 1, i + 2];
    const middle = (get: (corner: number) => number) =>
      corners.reduce((sum, corner) => sum + get(corner), 0) / 3;
    const color = colorOf(
      middle((c) => position.getX(c)),
      middle((c) => position.getY(c)),
    );
    const list = faces.get(color) ?? [];
    list.push(...corners.flatMap((c) => [position.getX(c), position.getY(c), position.getZ(c)]));
    faces.set(color, list);
  }
  flat.dispose();
  geometry.dispose();
  return [...faces].map(([color, corners]) => ({
    color,
    geometry: new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3)),
  }));
}

const BODY = [
  [0.02, 8.2],
  [0.7, 7.95],
  [1.25, 7.3],
  [1.75, 6.4],
  [2.15, 5.3],
  [2.4, 4],
  [2.58, 2.4],
  [2.55, 0.8],
  [2.4, -0.8],
  [2.1, -2.4],
  [1.7, -4],
  [1.25, -5.6],
  [0.85, -7],
  [0.55, -8.3],
  [0.42, -9.1],
  [0.02, -9.3],
] as const;
/** The edge of one of its flukes, from the middle in front around to the middle behind. */
const FLUKE = [
  [0.5, 0],
  [0.1, 1.2],
  [-0.7, 2.6],
  [-2.4, 4.4],
  [-2.05, 3],
  [-1.75, 1.4],
  [-1.2, 0],
] as const;

/** A humpback, not a log: a pale throat, long flippers, knobs on its head, and wide flukes. */
export function whaleParts(paint: AnimalPaint): Part[] {
  const [back, belly] = [paint['whale-back'], paint['whale-belly']];
  const fluke: number[] = [];
  const [first, ...rest] = FLUKE;
  for (const side of [1, -1])
    for (let i = 0; i < rest.length - 1; i++) {
      const [b, c] = [rest[i] ?? first, rest[i + 1] ?? first];
      for (const high of [0.16, -0.16])
        for (const [x, z] of high * side > 0 ? [first, c, b] : [first, b, c])
          fluke.push(x - 8.7, high * (1 - z / 5.2), z * side);
    }
  return [
    ...split(long(BODY, 18).scale(1, 0.86, 1), (x, y) =>
      y < -0.75 && x > -4 ? belly : y > 1.7 ? paint['whale-ridge'] : back,
    ),
    ...split(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(fluke, 3)), (_x, y) =>
      y < 0 ? belly : back,
    ),
    { geometry: new ConeGeometry(0.75, 1.3, 5), color: back, at: [-2.9, 2.1, 0], turn: [0, 0, 0.75] },
    ...[-1, 1].flatMap((side): Part[] => [
      {
        geometry: ball(1, 0.17, 3),
        color: blend(back, belly, 0.25),
        at: [2.6, -0.7, side * 4.3],
        turn: [side * 0.28, side * 0.5, 0],
      },
      { geometry: ball(0.17), color: paint['animal-eye'], at: [5.6, 0.1, side * 1.98] },
    ]),
    ...Array.from({ length: 6 }, (_, i): Part => ({
      geometry: ball(0.17),
      color: blend(back, belly, 0.35),
      at: [5.6 + i * 0.36, 1.62 - i * 0.2, (i % 2 ? 1 : -1) * 0.5],
    })),
  ];
}

export function sealParts(paint: AnimalPaint, coat: string): Part[] {
  const [pale, dark, eye] = [paint['seal-pale'], paint['seal-flipper'], paint['animal-eye']];
  const flipper = blend(coat, dark, 0.35);
  return [
    { geometry: ball(1.75, 0.62, 0.72), color: coat, at: [-0.2, 0.55, 0], turn: [0, 0, 0.1] },
    { geometry: ball(0.72, 0.76, 0.63), color: blend(coat, pale, 0.18), at: [1.05, 0.88, 0] },
    { geometry: ball(0.51, 0.6, 0.43), color: coat, at: [1.5, 1.42, 0], turn: [0, 0, -0.3] },
    { geometry: ball(0.43), color: coat, at: [1.76, 1.92, 0] },
    { geometry: ball(0.26, 0.19, 0.24), color: blend(coat, pale, 0.55), at: [2.12, 1.82, 0] },
    { geometry: ball(0.09), color: eye, at: [2.36, 1.88, 0] },
    ...[-1, 1].flatMap((side): Part[] => [
      { geometry: ball(0.075), color: eye, at: [2.05, 2.05, 0.27 * side] },
      {
        geometry: ball(0.55, 0.09, 0.25),
        color: flipper,
        at: [0.75, 0.22, 0.85 * side],
        turn: [0.25 * side, 0.7 * side, 0],
      },
      {
        geometry: ball(0.575, 0.08, 0.21),
        color: flipper,
        at: [-2.05, 0.35, 0.3 * side],
        turn: [0, -0.4 * side, -0.25],
      },
    ]),
  ];
}

export function dolphinParts(paint: AnimalPaint): Part[] {
  const [back, belly] = [paint['dolphin-back'], paint['dolphin-belly']];
  const body = [
    [0.02, 2.5],
    [0.13, 2.4],
    [0.17, 1.95],
    [0.42, 1.6],
    [0.6, 0.6],
    [0.55, -0.4],
    [0.3, -1.6],
    [0.1, -2.4],
    [0.02, -2.5],
  ] as const;
  return [
    ...split(long(body, 12), (_x, y) => (y < -0.16 ? belly : back)),
    {
      geometry: new ConeGeometry(0.34, 0.85, 4).scale(1, 1, 0.3),
      color: back,
      at: [-0.25, 0.78, 0],
      turn: [0, 0, 0.55],
    },
    { geometry: ball(0.275, 0.065, 0.85), color: back, at: [-2.45, 0, 0] },
    { geometry: ball(0.24, 0.06, 0.84), color: back, at: [0.75, -0.3, 0] },
  ];
}

export function boatParts(paint: AnimalPaint): Part[] {
  const wood = paint['bay-timber'];
  return [
    { geometry: ball(3.5, 1.25, 1.35), color: paint['fishing-hull'], at: [0, 0.35, 0] },
    { geometry: box(5.6, 0.2, 2), color: paint['fishing-deck'], at: [0, 1.15, 0] },
    { geometry: box(1.7, 1.6, 1.5), color: paint['fishing-cabin'], at: [-0.9, 2, 0] },
    { geometry: box(2.1, 0.2, 1.9), color: paint['fishing-roof'], at: [-0.9, 2.9, 0] },
    { geometry: box(0.1, 0.6, 0.9), color: paint['bay-window'], at: [0, 2.2, 0] },
    { geometry: pole(0.08, 0.1, 4, 5), color: wood, at: [1, 3, 0] },
    { geometry: pole(0.05, 0.05, 3.6, 5), color: wood, at: [2.3, 3.4, 0], turn: [0, 0, -0.9] },
  ];
}

interface AnimalDeps {
  layout: SceneLayout;
  bay: Bay;
  sea: Pick<Sea, 'bulge'>;
  cluster: Group;
  camera: Camera;
  paint: AnimalPaint;
  /** The harbor's soft round glow. */
  glow: Texture;
  onLand: Sweep['onLand'];
  random?: () => number;
}

export interface AnimalScene {
  plan: Animals;
  parts: readonly Object3D[];
  show: () => void;
  /** Moves them on by this many seconds; true while one is up, or water flies. `away` is how far out the camera is. */
  step: (dt: number, ship: ShipAt, away: number) => boolean;
  /** Motion is off: the whale and the dolphins are gone at once, and the seals lie on their rocks. */
  rest: () => void;
  splash: (x: number, z: number, power: number) => void;
  /**
   * The whale under the ship (#341), `up` from 0, under water, to 1; without a ship it's gone. The next `step` draws it.
   * This is a ride, not one of its visits: those keep off the ship.
   */
  carry: (ship?: ShipAt, up?: number) => void;
  dispose: () => void;
}

/** In parts: whoever builds them can let the page breathe between them. */
export function* buildAnimals({
  layout,
  bay,
  sea,
  cluster,
  camera,
  paint,
  glow,
  onLand,
  random = Math.random,
}: AnimalDeps): Generator<undefined, AnimalScene> {
  const kit = createKit({ paint, glow, onLand });
  const sleek = kit.solid({ vertexColors: true, roughness: 0.38, metalness: 0.08 });
  const water = buildSplashes({ paint, soft: kit.halo, own: kit.own, random });

  const whale = kit.mesh(whaleParts(paint), sleek);
  // It bends far from where its shape was made.
  whale.frustumCulled = false;
  whale.scale.setScalar(SIZE);
  const skin = whale.geometry.getAttribute('position') as BufferAttribute;
  const straight = Float32Array.from(skin.array);
  yield;
  const shapes = [paint['seal-gray'], paint['seal-brown'], paint['seal-dark']].map((coat) =>
    kit.mesh(sealParts(paint, coat), sleek),
  );
  const dolphin = kit.mesh(dolphinParts(paint), sleek);
  const boat = new Group();
  const lantern = kit.light(paint['fishing-lantern'], 8, [1, 5, 0], 1);
  boat.add(kit.mesh(boatParts(paint)), lantern);
  yield;

  const { nodes, controlPlane } = layout;
  const tall = [
    { at: controlPlane.position, radius: 6, high: TALL.lighthouse },
    ...nodes.map(({ position: at, radius }) => ({ at, radius: radius * 1.25, high: TALL.island })),
  ];
  const ray = new Raycaster();
  const spot = new Vector2();
  const place = new Vector3();
  const plan = yield* createAnimals(layout, bay, {
    random,
    water,
    blow: water.blow,
    inView: () => {
      // By how far, not by where on the screen: nearly all of that is water close by, where the ship sails.
      ray.setFromCamera(spot.set((random() * 2 - 1) * VIEW.across, 0), camera);
      const { origin, direction } = ray.ray;
      const far = VIEW.least + random() * (VIEW.most - VIEW.least);
      const flat = Math.hypot(direction.x, direction.z) || 1;
      return [origin.x + (direction.x / flat) * far, origin.z + (direction.z / flat) * far];
    },
    sees: (x, z) => {
      const seen = place.set(x, 0, z).project(camera);
      if (Math.max(Math.abs(seen.x), Math.abs(seen.y)) > VIEW.edge || seen.z > 1) return false;
      const { x: fromX, y: high, z: fromZ } = camera.position;
      const [dx, dz] = [x - fromX, z - fromZ];
      const flat = dx ** 2 + dz ** 2 || 1;
      return tall.every(({ at, radius, high: top }) => {
        const share = Math.min(1, Math.max(0, ((at[0] - fromX) * dx + (at[2] - fromZ) * dz) / flat));
        const off = Math.hypot(fromX + dx * share - at[0], fromZ + dz * share - at[2]);
        return off > radius || high * (1 - share) > top;
      });
    },
  });

  const seals = plan.seals.all.map((seal, i) => {
    const shape = shapes[i % shapes.length] ?? dolphin;
    const mesh = new Mesh(shape.geometry, sleek);
    mesh.scale.setScalar(seal.size);
    return mesh;
  });
  const pod = plan.dolphins.all.map(() => {
    const mesh = new Mesh(dolphin.geometry, sleek);
    mesh.scale.setScalar(DOLPHIN);
    return mesh;
  });
  /** Everything that swims, in one group, so that all of it can be hidden at once. */
  const group = new Group();
  group.add(whale, ...seals, ...pod, boat, ...water.parts);

  const put = (mesh: Object3D, { at, yaw, pitch, seen }: Swimmer) => {
    mesh.visible = seen;
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.set(0, yaw, pitch, 'YXZ');
  };
  const bend = () => {
    const { spine } = plan.whale;
    for (let i = 0; i < skin.count; i++) {
      const [x = 0, y = 0] = [straight[i * 3], straight[i * 3 + 1]];
      const back = (SPINE.nose - x) / SPINE.apart;
      const at = Math.max(0, Math.min(spine.length - 2, Math.floor(back)));
      const [a, b] = [spine[at], spine[at + 1]];
      if (!a || !b) continue;
      const share = back - at;
      const angle = a.a + (b.a - a.a) * share;
      skin.setXY(
        i,
        a.x + (b.x - a.x) * share - Math.sin(angle) * y,
        a.y + (b.y - a.y) * share + Math.cos(angle) * y,
      );
    }
    skin.needsUpdate = true;
  };
  let time = 0;
  let raised = 0;
  let ride: { ship: ShipAt; up: number } | undefined;
  let ripple = 0;
  /** Its whole back just under the water, with the ship on it. */
  const carries = (dt: number) => {
    if (!ride) return;
    const { ship, up } = ride;
    const { spine } = plan.whale;
    const back = (x: number) => -0.35 - (1 - up) * 7 + 0.16 * Math.sin(x * 0.4 + time);
    spine.forEach((point, i) => {
      point.x = RIDE.nose - i * SPINE.apart;
      point.y = back(point.x);
      point.a = Math.atan(back(point.x + 0.5) - back(point.x - 0.5));
    });
    whale.visible = true;
    whale.scale.setScalar(RIDE.size);
    whale.position.set(ship.at[0], 0, ship.at[2]);
    whale.rotation.y = ship.heading;
    bend();
    const [x, , z] = ship.at;
    const [cos, sin] = [Math.cos(ship.heading), -Math.sin(ship.heading)];
    const spotOf = (far: number): [number, number] => [x + cos * far * RIDE.size, z + sin * far * RIDE.size];
    ripple -= dt;
    if (ripple <= 0 && up > 0.3) {
      ripple = RIDE.every;
      for (const far of [RIDE.nose, -9]) water.ring(...spotOf(far), 2, 8, 2.3, 0.4);
      water.foam(...spotOf(random() * 16 - 8), 0.8, 2.4, 1.8, 0.4);
    }
    const breath = time % RIDE.breath;
    if (breath < 0.75 && up > 0.6) {
      const [holeX, holeZ] = spotOf(RIDE.nose - 1.5);
      water.blow(holeX, 2.6, holeZ, ship.heading, breath / 0.75, dt);
    }
  };
  const draw = () => {
    plan.seals.all.forEach((seal, i) => {
      const mesh = seals[i];
      if (mesh) put(mesh, seal);
    });
    plan.dolphins.all.forEach((one, i) => {
      const mesh = pod[i];
      if (mesh) put(mesh, one);
    });
    const { x, z, heading } = plan.boat.at();
    boat.position.set(x, 0.12 * Math.sin(time * 1.1), z);
    boat.rotation.set(0.04 * Math.sin(time), heading, 0.03 * Math.sin(time * 1.4), 'YXZ');
    whale.visible = plan.whale.up();
    const swell = plan.whale.swell();
    sea.bulge.value.set(swell.x - SEA_AT[0], swell.z - SEA_AT[2], swell.high, BULGE);
    if (!whale.visible) return;
    const line = plan.whale.line();
    whale.position.set(line.x, 0, line.z);
    whale.rotation.y = line.turn;
    bend();
  };
  draw();

  const see = (away: number) => {
    const shown = raised * (1 - Math.min(1, Math.max(0, (away - FAR.from) / FAR.over)));
    kit.shown.value = shown;
    group.visible = shown > 0;
    return shown;
  };
  return {
    plan,
    parts: [group],
    show: () => {
      see(0);
      cluster.add(group);
    },
    step: (dt, ship, away) => {
      raised = Math.min(1, raised + dt / FADE);
      const shown = see(away);
      // Inside a pod there's no harbor to see.
      if (dt <= 0 || !cluster.visible) return false;
      time += dt;
      const busy = plan.step(dt, ship);
      draw();
      carries(dt);
      const wet = water.step(dt, shown, camera.quaternion);
      return shown > 0 && (busy || wet || ride !== undefined);
    },
    rest: () => {
      raised = 1;
      plan.rest();
      water.clear();
      draw();
    },
    splash: water.splash,
    carry: (ship, up = 1) => {
      if (ship && !ride) plan.rest();
      if (!ship) whale.scale.setScalar(SIZE);
      ride = ship && { ship, up };
    },
    dispose: () => {
      group.removeFromParent();
      sea.bulge.value.z = 0;
      kit.dispose();
    },
  };
}

/** Builds them with their shaders ready, as `raiseBay` does. */
export async function raiseAnimals({
  objects: { sea, cluster, glow, onLand, scene },
  renderer,
  camera,
  canvas,
  layout,
  bay,
}: {
  layout: SceneLayout;
  bay: Bay;
  objects: Pick<SceneObjects, 'sea' | 'cluster' | 'glow' | 'onLand' | 'scene'>;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
  camera: Camera;
  canvas: Element;
}): Promise<AnimalScene> {
  const paint = readPaint(canvas, ANIMAL_COLORS);
  const parts = buildAnimals({ layout, bay, sea, cluster, camera, paint, glow, onLand });
  let part = parts.next();
  while (!part.done) {
    // A frame may come in between.
    await new Promise((resolve) => setTimeout(resolve));
    part = parts.next();
  }
  const built = part.value;
  await Promise.all(built.parts.map((each) => renderer.compileAsync(each, camera, scene)));
  return built;
}
