import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from 'three';

import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { CRANE, DECK, HUT, LIGHT, POD, REACH } from '@/lib/scene/places';

import { merged, shore, type Part } from './geometry';

import type { Palette } from './palette';

/**
 * The islands (stage-8 #307), as the concept draws them: the shore, the yard, rocks and trees, and on a live
 * one its crane, its pier, and the kubelet's hut. All of that is one mesh. A past island is gray and ringed by
 * buoys, and its kubelet is a dim light on a post.
 */

type Node = SceneLayout['nodes'][number];

export interface Island {
  group: Group;
  /** The scenery: the only mesh with the island's colors. */
  body: Mesh;
  /** Around the yard, for the selection and the keyboard's focus; hidden until one needs it. */
  outline: Mesh<BufferGeometry, MeshBasicMaterial>;
  /** The kubelet reports: its light flares. */
  beat: () => void;
  /** Lets the light fade by this many seconds. */
  ambient: (seconds: number) => void;
}

interface Kit {
  /** `seed` gives each island its own shore. */
  island: (node: Node, seed: number) => Island;
  barge: () => Mesh;
}

/** The concept's rocks and trees: angle, how far out as a share of the radius, and size. */
const ROCKS = [
  [0.2, 1.24, 0.9],
  [-2.2, 1.22, 1.1],
  [2.1, 1.22, 0.8],
  [-1.3, 1.24, 0.7],
] as const;
const TREES = [
  [2.5, 1, 1.2],
  [2.75, 1.03, 0.9],
  [3, 1, 1.35],
  [3.35, 1.03, 1],
  [3.6, 1, 1.25],
  [3.9, 1.02, 0.85],
  [-1.75, 1.03, 0.9],
  [1.75, 1.03, 1],
] as const;
/** A tree this near (in radians) to the pier or the hut would stand in the way. */
const TREE_GAP = 0.2;
/** The lines around a pod's place: size, and how far from its middle. */
const MARK = [
  [4, 0.12, 0, 1.35],
  [4, 0.12, 0, -1.35],
  [0.12, 2.7, 1.95, 0],
  [0.12, 2.7, -1.95, 0],
] as const;
const BUOYS = { count: 10, out: 1.78 };
/** The light's halo at rest, and how much wider a heartbeat makes it, which fades at `fade` a second. */
const HALO = { rest: 2, flare: 3.5, fade: 1.4 };
const PAST_HALO = { rest: 1.4, flare: 1.6, fade: 1.4 };

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);
const pole = (top: number, bottom: number, height: number, sides = 6) =>
  new CylinderGeometry(top, bottom, height, sides);

/** A soft round glow, white in the middle. Made from numbers: a canvas needs a browser. */
function glow(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot((i % size) - 31.5, Math.floor(i / size) - 31.5) / 32;
    const alpha = r < 0.25 ? 1 - 2.4 * r : Math.max(0, (0.4 * (1 - r)) / 0.75);
    data[i * 4 + 3] = Math.round(alpha * 255);
  }
  const texture = new DataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
}

/** Turns a spot around y, as three.js does. */
const turned = ([x, y, z]: Vec3, angle: number): Vec3 => [
  x * Math.cos(angle) + z * Math.sin(angle),
  y,
  z * Math.cos(angle) - x * Math.sin(angle),
];

export function islandKit(
  palette: Palette,
  shadows: boolean,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Kit {
  const painted = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const soft = own(glow());
  const halo = (color: string, opacity: number) =>
    own(
      new SpriteMaterial({
        map: soft,
        color,
        transparent: true,
        opacity,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
  const bulb = own(new SphereGeometry(0.2, 8, 8));
  const live = {
    bulb: own(new MeshBasicMaterial({ color: palette.hutLight })),
    halo: halo(palette.hutLight, 0.8),
  };
  const dim = {
    bulb: own(new MeshBasicMaterial({ color: palette.heartbeat })),
    halo: halo(palette.hutLight, 0.3),
  };
  const lamps = own(
    new PointsMaterial({
      map: soft,
      color: palette.lamp,
      size: 2.6,
      transparent: true,
      opacity: 0.8,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const lampSpots = new Map<string, BufferGeometry>();
  // A hex like the yard: thin, and drawn over the light so the orange stays orange.
  const ring = own(new TorusGeometry(1, 0.018, 6, 6).rotateZ(Math.PI / 6).rotateX(Math.PI / 2));
  const outlined = own(new MeshBasicMaterial({ color: palette.edgeSelected, toneMapped: false }));
  let barge: BufferGeometry | undefined;

  const solid = (geometry: BufferGeometry) => {
    const mesh = new Mesh(geometry, painted);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  };

  /** Shore, rocks, and yard. Everything is measured from the middle of the island. */
  const ground = ({ radius: r, cordoned, position, slots, ground: places }: Node, seed: number): Part[] => {
    const [shallows, sand, rock, grass, rim, yard, mark, boulder] = cordoned
      ? ([
          palette.pastShallows,
          palette.pastSand,
          palette.pastRock,
          palette.pastGrass,
          palette.pastYardRim,
          palette.pastYard,
          palette.pastMark,
          palette.pastBoulder,
        ] as const)
      : ([
          palette.shallows,
          palette.sand,
          palette.rock,
          palette.grass,
          palette.yardRim,
          palette.yard,
          palette.mark,
          palette.boulder,
        ] as const);
    // The pods on a bigger place are bigger, and so are the marks under them.
    const u = (2 * ((slots[0]?.[1] ?? DECK) - DECK)) / POD.size;
    return [
      { geometry: shore(r * 1.4, r * 1.48, 0.12, seed), color: shallows, at: [0, -0.02, 0] },
      { geometry: shore(r * 1.24, r * 1.38, 0.7, seed), color: sand, at: [0, 0.14, 0] },
      { geometry: shore(r * 1.1, r * 1.2, 1.5, seed), color: rock, at: [0, 0.95, 0] },
      { geometry: shore(r * 1.08, r * 1.1, 0.3, seed), color: grass, at: [0, 1.8, 0] },
      { geometry: pole(r * 0.97, r * 0.97, 0.3), color: rim, at: [0, 2.02, 0] },
      { geometry: pole(r * 0.91, r * 0.91, 0.32), color: yard, at: [0, 2.03, 0] },
      ...slots.slice(0, places).flatMap(([x, , z]) =>
        MARK.map(([w, d, dx, dz]): Part => ({
          geometry: box(w * u, 0.03, d * u),
          color: mark,
          at: [x - position[0] + dx * u, DECK + 0.01, z - position[2] + dz * u],
        })),
      ),
      ...ROCKS.map(([angle, out, size]): Part => ({
        geometry: new DodecahedronGeometry(size),
        color: boulder,
        at: [Math.sin(angle) * r * out, 0.8, Math.cos(angle) * r * out],
        turn: [angle, angle, 0],
      })),
    ];
  };

  const tree = (angle: number, reach: number, scale: number): Part[] => {
    const [x, z] = [Math.sin(angle) * reach, Math.cos(angle) * reach];
    return [
      { geometry: pole(0.14, 0.2, 1.1, 5), color: palette.trunk, at: [x, 2.3, z], scale },
      {
        geometry: new ConeGeometry(0.95, 1.9, 6),
        color: palette.leaf,
        at: [x, 2 + 1.5 * scale, z],
        turn: [0, angle, 0],
        scale,
      },
      {
        geometry: new ConeGeometry(0.7, 1.5, 6),
        color: palette.leafLight,
        at: [x, 2 + 2.5 * scale, z],
        turn: [0, angle * 2, 0],
        scale,
      },
    ];
  };

  /** Parked, its jib over the yard. */
  const crane = (r: number): Part[] => {
    const { jib, hook } = CRANE;
    const [x, z] = [r * CRANE.x, r * CRANE.z];
    const mast: Part[] = [-0.5, 0.5].map((side) => ({
      geometry: box(0.28, jib - 2, 0.28),
      color: palette.craneMast,
      at: [x + side, 2 + (jib - 2) / 2, z],
    }));
    for (let y = 3; y < jib; y += 1.4) {
      mast.push({ geometry: box(1.2, 0.12, 0.12), color: palette.craneMast, at: [x, y, z] });
    }
    return [
      ...mast,
      { geometry: box(15.4, 0.42, 0.5), color: palette.crane, at: [x + 6.2, jib, z] },
      { geometry: box(1.4, 1.2, 1.4), color: palette.craneCab, at: [x, jib - 0.9, z] },
      { geometry: box(1.6, 1, 1), color: palette.craneWeight, at: [x - 1.6, jib - 0.3, z] },
      {
        geometry: box(0.07, hook.drop, 0.07),
        color: palette.craneCable,
        at: [x + hook.out, jib - hook.drop / 2, z],
      },
      { geometry: box(1.4, 0.18, 0.9), color: palette.craneCable, at: [x + hook.out, jib - hook.drop, z] },
    ];
  };

  const pier = (r: number, angle: number, length: number): Part[] => {
    const from = REACH.pierFrom(r);
    const part = (geometry: BufferGeometry, color: string, at: Vec3, turn = 0): Part => ({
      geometry,
      color,
      at: turned(at, angle),
      turn: [0, angle + turn, 0],
    });
    const out = r * HUT.out;
    return [
      part(box(2.1, 0.22, length), palette.wood, [0, 1.15, from + length / 2]),
      ...[0, 1, 2, 3].flatMap((i) =>
        [-0.95, 0.95].map((side) =>
          part(pole(0.13, 0.13, 2.4), palette.trunk, [side, 0.5, r * 1.22 + i * length * 0.29]),
        ),
      ),
      part(box(2, 1.7, 1.8), palette.hut, [HUT.aside, 2.1, out]),
      part(new ConeGeometry(1.8, 1.1, 4), palette.hutRoof, [HUT.aside, 3.5, out], Math.PI / 4),
      part(box(0.6, 1.05, 0.1), palette.hutDoor, [HUT.aside, 1.8, out + 0.92]),
    ];
  };

  const buoys = (r: number): Part[] =>
    Array.from({ length: BUOYS.count }, (_, i) => {
      const angle = (i * 2 * Math.PI) / BUOYS.count;
      return {
        geometry: new ConeGeometry(0.62, 1.3, 8),
        color: palette.buoy,
        at: [Math.sin(angle) * r * BUOYS.out, 0.5, Math.cos(angle) * r * BUOYS.out],
      };
    });

  return {
    island: (node, seed) => {
      const { radius: r, cordoned, position, kubelet } = node;
      const group = new Group();
      group.position.set(...position);
      const light: Vec3 = [kubelet[0] - position[0], LIGHT, kubelet[2] - position[2]];
      const parts = ground(node, seed);
      if (cordoned) {
        const height = LIGHT - 0.2 - DECK;
        parts.push(...buoys(r), {
          geometry: pole(0.1, 0.14, height),
          color: palette.pastMark,
          at: [light[0], DECK + height / 2, light[2]],
        });
      } else {
        parts.push(...crane(r));
        const { angle, length } = node.pier ?? {};
        const hut = Math.atan2(light[0], light[2]);
        const inTheWay = (at: number) =>
          [...(angle === undefined ? [] : [angle]), hut].some(
            (taken) => Math.cos(at - taken) > Math.cos(TREE_GAP),
          );
        for (const [at, out, size] of TREES) if (!inTheWay(at)) parts.push(...tree(at, r * out, size));
        if (angle !== undefined && length !== undefined) {
          parts.push(...pier(r, angle, length));
          const key = `${String(r)}/${String(angle)}`;
          let spots = lampSpots.get(key);
          if (!spots) {
            spots = own(new BufferGeometry());
            const end = REACH.pierFrom(r) + length - 0.4;
            const ends = [-0.95, 0.95].flatMap((side) => turned([side, 2, end], angle));
            spots.setAttribute('position', new Float32BufferAttribute(ends, 3));
            lampSpots.set(key, spots);
          }
          group.add(new Points(spots, lamps));
        }
      }
      const body = solid(own(merged(parts)));
      const look = cordoned ? dim : live;
      const eye = new Mesh(bulb, look.bulb);
      const shine = new Sprite(look.halo);
      // three.js shares it between all sprites and never frees it; freed here, it's uploaded again when needed.
      own(shine.geometry);
      eye.position.set(...light);
      shine.position.set(...light);
      const size = cordoned ? PAST_HALO : HALO;
      let flare = 0;
      const shineOn = () => shine.scale.setScalar(size.rest + flare * size.flare);
      shineOn();
      const outline = new Mesh(ring, outlined);
      outline.position.y = DECK + 0.1;
      outline.scale.setScalar(r * 0.98);
      outline.visible = false;
      group.add(body, eye, shine, outline);
      return {
        group,
        body,
        outline,
        beat: () => {
          flare = 1;
          shineOn();
        },
        ambient: (seconds) => {
          if (flare === 0) return;
          flare = Math.max(0, flare - seconds * size.fade);
          shineOn();
        },
      };
    },
    barge: () => {
      barge ??= own(
        merged([
          { geometry: box(17, 1.1, 6.4), color: palette.barge, at: [0, 0.4, 0] },
          { geometry: box(16.4, 0.16, 5.8), color: palette.bargeDeck, at: [0, 1.02, 0] },
        ]),
      );
      return solid(barge);
    },
  };
}
