import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
} from 'three';

import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { HULL } from '@/lib/scene/places';
import { createSailor, type Sailor } from '@/lib/scene/sail';

import { fading, merged, shining, turned, type Part } from './geometry';

import type { Palette } from './palette';
import type { Material, Object3D, Texture } from 'three';

/** The visitor's ship (stage-8 #310), a small feeder ship (#331): requests leave from it and come back to it. */

/** Half the hull's width, and the curve of its bow: from here, by this point, to its tip. */
const BOW = { side: HULL.beam / 2, from: 2.6, by: [5, 1.2], steps: 6 } as const;
/** What it leaves behind: this many at most, one every this many ms, from this far back and this high. Each lasts this
 * long in seconds, starts this strong and big, and grows and rises this fast. */
interface Trail {
  count: number;
  every: number;
  from: Vec3;
  life: number;
  opacity: number;
  size: number;
  grow: number;
  rise: number;
}
/** Soft patches of foam, from behind the stern, just over the water. */
const WAKE: Trail = {
  count: 22,
  every: 90,
  from: [-5.4, 0.12, 0],
  life: 1.3,
  opacity: 0.42,
  size: 2.2,
  grow: 4,
  rise: 0,
};
/** With a boost (#329) the foam is this strong and comes this often, this many times as big. */
const RUSH = { every: 60, opacity: 0.75, size: 1.5 };
/** Then the funnel puffs smoke, and the bow comes up by this angle. */
const SMOKE: Trail = {
  count: 18,
  every: 60,
  from: [-3.65, 5.3, 0],
  life: 0.8,
  opacity: 0.3,
  size: 0.32,
  grow: 0.6,
  rise: 2.4,
};
const LIFT = 0.045;
/** The containers on deck: smaller than an island's, low enough for the bridge to see over. */
const CRATE = 1.624;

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

/** How much higher the hull's edge is this far forward. */
const sheer = (x: number) => 1.5 * Math.max(0, (x - 0.5) / (HULL.bow - 0.5)) ** 2;

/** The hull's outline this wide a share and this high, and how much of the bow's rise it takes. */
type Ring = readonly [share: number, height: number, rise: number];

/** The sides between rings, seen from outside, and a deck on the last. Nobody sees the hull from below. */
function loft(rings: readonly Ring[], deck = false): BufferGeometry {
  const points: number[] = [];
  const at = ([x, z]: readonly [number, number], [share, height, rise]: Ring) => [
    // The bow and stern lean out half as much as the sides.
    (x * (1 + share)) / 2,
    height + sheer(x) * rise,
    z * share,
  ];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length] ?? a;
    rings.forEach((top, k) => {
      const low = rings[k - 1];
      if (low)
        points.push(...at(a, low), ...at(a, top), ...at(b, top), ...at(a, low), ...at(b, top), ...at(b, low));
      if (deck && k === rings.length - 1) points.push(0, top[1], 0, ...at(b, top), ...at(a, top));
    });
  });
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
}

const box = (size: Vec3, color: string, at: Vec3): Part => ({
  geometry: new BoxGeometry(...size),
  color,
  at,
});
/** A drum, upright unless its flat side faces out. */
const drum = (radius: number, height: number, color: string, at: Vec3, out = false): Part => ({
  geometry: new CylinderGeometry(radius, radius, height, 10),
  color,
  at,
  turn: [out ? Math.PI / 2 : 0, 0, 0],
});
/** The bridge's windows: wider at the top. */
function leaning(by: number, ...size: Vec3): BufferGeometry {
  const windows = new BoxGeometry(...size);
  const position = windows.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) < 0) continue;
    position.setX(i, position.getX(i) + Math.sign(position.getX(i)) * by);
    position.setZ(i, position.getZ(i) + Math.sign(position.getZ(i)) * by);
  }
  return windows;
}

/** `kubectl` across the stern: each letter's dots, 3 wide and 5 high, from the top row down. */
const NAME = [
  '100101110101101',
  '000101101101111',
  '100100111101111',
  '000111111100111',
  '000111100100111',
  '010111010010011',
  '110010010010111',
];
const DOT = 0.11;

const SIDES = [-1, 1];

/** Everything lit by the harbor: the hull, the house and the bridge, the funnel, the mast, and what hangs outside. */
const painted = (orange: string, dark: string, light: string): Part[] => [
  {
    geometry: loft([
      [0.86, -0.5, 0],
      [0.89, 0.5, 0],
    ]),
    color: dark,
  },
  {
    geometry: loft([
      [0.89, 0.5, 0],
      [0.95, 1.6, 1],
    ]),
    color: orange,
  },
  {
    geometry: loft([
      [1.01, 1.6, 1],
      [1.01, 1.9, 1],
      [0.9, 1.9, 1],
      [0.9, 1.5, 0.75],
    ]),
    color: light,
  },
  { geometry: loft([[0.9, 1.5, 0.75]], true), color: dark },
  // The house, with its door, and the bridge over it.
  box([2.5, 1.5, 2.8], light, [-2.75, 2.25, 0]),
  box([0.08, 1.05, 0.6], dark, [-4.02, 2.05, 0.75]),
  box([2.8, 0.16, 3.1], dark, [-2.75, 3.05, 0]),
  box([0.9, 0.16, 3.8], dark, [-2.1, 3.05, 0]),
  box([1.6, 0.6, 2.2], light, [-2.3, 3.4, 0]),
  box([2.15, 0.2, 2.8], orange, [-2.3, 4.48, 0]),
  drum(0.45, 1.9, orange, [-3.65, 4.05, 0]),
  drum(0.48, 0.32, light, [-3.65, 4.4, 0]),
  drum(0.47, 0.3, dark, [-3.65, 5.1, 0]),
  box([0.12, 1.5, 0.12], dark, [-2, 5.3, 0]),
  box([0.08, 0.08, 1.2], dark, [-2, 5.6, 0]),
  // The rail around the stern.
  ...[-1.6, -0.8, 0, 0.8, 1.6].map((z) => box([0.08, 0.6, 0.08], light, [-4.8, 2.15, z])),
  box([0.1, 0.09, 3.3], light, [-4.8, 2.45, 0]),
  ...SIDES.flatMap((side) => [
    box([0.9, 0.09, 0.1], light, [-4.35, 2.45, 1.6 * side]),
    box([0.9, 0.5, 0.1], light, [-2.1, 3.35, 1.85 * side]),
    ...SIDES.map((end) => box([0.16, 0.72, 0.16], light, [-2.3 + 0.84 * end, 4.05, 1.14 * side])),
    ...[-3.6, -1.6, 0.4, 2.2].map((x) => drum(0.34, 0.2, dark, [x, 1.15, 1.82 * side], true)),
    drum(0.3, 0.12, orange, [-1.85, 2.35, 1.42 * side], true),
    drum(0.15, 0.14, light, [-1.85, 2.35, 1.42 * side], true),
    box([0.12, 0.8, 0.12], dark, [4.4, 1.55, 1.16 * side]),
    box([0.6, 0.14, 0.12], dark, [4.4, 1.2, 1.12 * side]),
  ]),
];

/** What shines by itself, so the helm's view from behind has it bright: the windows and the name. */
const lit = (window: string, light: string): Part[] => [
  { geometry: leaning(0.14, 1.6, 0.7, 2.2), color: window, at: [-2.3, 4.05, 0] },
  ...[-0.15, -0.95].map((z) => box([0.08, 0.42, 0.5], window, [-4.02, 2.4, z])),
  ...SIDES.flatMap((side) => [-3.5, -2.7].map((x) => box([0.42, 0.42, 0.08], window, [x, 2.4, 1.4 * side]))),
  ...NAME.flatMap((dots, letter) =>
    Array.from(dots).flatMap((dot, i) =>
      dot === '1'
        ? [
            box([0.2, DOT, DOT], light, [
              -4.8,
              1.35 - Math.floor(i / 3) * DOT,
              (letter * 4 + (i % 3) - 13) * DOT,
            ]),
          ]
        : [],
    ),
  ),
];

/** Patches that fade one by one, in one draw. */
function trail(
  { count, from, life, opacity, size, grow, rise }: Trail,
  shape: BufferGeometry,
  material: Material,
  own: <T extends { dispose: () => void }>(resource: T) => T,
) {
  const fade = new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
  own(shape).setAttribute('fade', fade);
  const mesh = own(new InstancedMesh(shape, fading(own(material)), count));
  // It follows the ship, so three.js's idea of where it is would be wrong.
  mesh.frustumCulled = false;
  mesh.visible = false;
  const spots = Array.from({ length: count }, () => ({ at: from, age: Infinity, strong: 0, big: 0 }));
  const matrix = new Matrix4();
  let next = 0;
  return {
    mesh,
    add: ({ position, rotation }: Group, strong = opacity, big = 1) => {
      const [x, y, z] = turned(from, rotation.y);
      spots[next] = { at: [position.x + x, y, position.z + z], age: 0, strong, big };
      next = (next + 1) % count;
    },
    /** Moves it on; true while some is left. */
    step: (seconds: number) => {
      mesh.visible = false;
      spots.forEach((spot, i) => {
        spot.age += seconds;
        const alive = spot.age < life;
        if (alive) mesh.visible = true;
        fade.setX(i, alive ? spot.strong * (1 - spot.age / life) : 0);
        const scale = alive ? (size + spot.age * grow) * spot.big : 0;
        const [x, y, z] = spot.at;
        mesh.setMatrixAt(
          i,
          matrix.makeScale(scale, scale, scale).setPosition(x, alive ? y + spot.age * rise : y, z),
        );
      });
      fade.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
      return mesh.visible;
    },
  };
}

export interface Ship extends Pick<Sailor, 'go' | 'at' | 'heading' | 'put' | 'mind'> {
  /** The ship, at its place on the water, and the foam behind it. */
  group: Group;
  /** What rocks on the water inside it: the arrival's container stands on it (#312). */
  hull: Group;
  /** What shines on it, which fails in bad weather (#341). */
  lamps: readonly Object3D[];
  wake: InstancedMesh;
  /** From the funnel, while it boosts. */
  smoke: InstancedMesh;
  /** It boosts, or no longer: a stronger wake, smoke, and the bow up. */
  rush: (on: boolean) => void;
  /** Sails on by this many ms; true while the ship moves or what it leaves still fades. */
  step: (ms: number, reduced: boolean) => boolean;
  /** Rocks it on the waves. */
  ambient: (seconds: number) => void;
}

/** `container` is the shape of a pod's. */
export function buildShip(
  layout: SceneLayout,
  kit: { painted: MeshStandardMaterial; glow: Texture },
  container: BufferGeometry,
  palette: Pick<
    Palette,
    | 'ship'
    | 'shipDark'
    | 'shipLight'
    | 'shipWindow'
    | 'shipCrate'
    | 'lamp'
    | 'wake'
    | 'shipPort'
    | 'shipStarboard'
  >,
  shadows: boolean,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Ship {
  const { glow } = kit;
  const { ship: orange, shipDark: dark, shipLight: light } = palette;
  const body = new Mesh(own(merged(painted(orange, dark, light))), kit.painted);
  const shine = new Mesh(
    own(merged(lit(palette.shipWindow, light))),
    own(new MeshBasicMaterial({ vertexColors: true })),
  );
  const crates = own(
    new InstancedMesh(container, own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), 2),
  );
  [palette.shipCrate, light].forEach((color, i) => {
    crates.setMatrixAt(
      i,
      new Matrix4().makeScale(CRATE, CRATE, CRATE).setPosition(2.05 - i * 2.4, 1.5 + CRATE / 2, 0),
    );
    crates.setColorAt(i, new Color(color));
  });
  for (const mesh of [body, shine, crates]) mesh.castShadow = shadows;
  // Red to port, green to starboard, and white on the mast.
  const lights = new Points(
    own(
      new BufferGeometry()
        .setAttribute(
          'position',
          new Float32BufferAttribute([-2.1, 3.7, -1.85, -2.1, 3.7, 1.85, -2, 6.1, 0], 3),
        )
        .setAttribute(
          'color',
          new Float32BufferAttribute(
            [palette.shipPort, palette.shipStarboard, light].flatMap((color) => new Color(color).toArray()),
            3,
          ),
        ),
    ),
    own(new PointsMaterial({ ...shining(glow, light, 1), size: 2, vertexColors: true })),
  );
  const cabin = new Sprite(own(new SpriteMaterial(shining(glow, palette.lamp, 0.35))));
  cabin.scale.setScalar(4);
  cabin.position.set(-2, 3.6, 0);
  /** Rocks inside the group, so the ship's place stays the sailor's. */
  const hull = new Group();
  hull.add(body, shine, crates, lights, cabin);
  const group = new Group();
  group.add(hull);

  const foam = trail(
    WAKE,
    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: glow, color: palette.wake, transparent: true, depthWrite: false }),
    own,
  );
  const smoke = trail(
    SMOKE,
    new IcosahedronGeometry(1, 0),
    new MeshStandardMaterial({
      color: palette.wake,
      flatShading: true,
      transparent: true,
      depthWrite: false,
    }),
    own,
  );
  /** Since the last patch of foam and the last puff, in ms. */
  let [foamed, puffed] = [0, 0];
  let rushing = false;
  let lift = 0;
  let sway = 0;

  const sailor = createSailor(layout);
  const place = () => {
    group.position.set(...sailor.at());
    group.rotation.y = sailor.heading();
  };
  place();

  const tilt = () => {
    hull.rotation.z = sway + lift;
  };
  const clear = () => {
    foam.step(Infinity);
    smoke.step(Infinity);
    lift = 0;
    tilt();
  };

  let time = 0;
  return {
    group,
    hull,
    lamps: [lights, cabin],
    wake: foam.mesh,
    smoke: smoke.mesh,
    at: sailor.at,
    heading: sailor.heading,
    put: sailor.put,
    mind: sailor.mind,
    go: (port, atOnce = false) => {
      sailor.go(port, atOnce);
      if (!atOnce) return;
      place();
      clear();
    },
    rush: (on) => {
      rushing = on;
    },
    step: (ms, reduced) => {
      const sailing = sailor.step(ms, reduced);
      place();
      foamed += ms;
      puffed += ms;
      if (reduced) {
        clear();
        return sailing;
      }
      if (sailing && foamed > (rushing ? RUSH : WAKE).every) {
        foamed = 0;
        if (rushing) foam.add(group, RUSH.opacity, RUSH.size);
        else foam.add(group);
      }
      if (sailing && rushing && puffed > SMOKE.every) {
        puffed = 0;
        smoke.add(group);
      }
      const up = sailing && rushing ? LIFT : 0;
      lift = up + (lift - up) * Math.exp(-ms / 250);
      if (Math.abs(lift - up) < 0.0005) lift = up;
      tilt();
      const fades = [foam, smoke].map(({ mesh, step }) => (mesh.visible || sailing) && step(ms / 1000));
      return sailing || fades.includes(true) || lift !== up;
    },
    ambient: (seconds) => {
      time += seconds;
      hull.position.y = Math.sin(time * 1.2) * 0.12;
      sway = Math.sin(time * 0.9) * 0.012;
      tilt();
    },
  };
}
