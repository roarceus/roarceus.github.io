import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from 'three';

import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { BARGE, CRANE, DECK, HUT, ISLAND, LIGHT, POD, QUAY, REACH } from '@/lib/scene/places';

import { craneKit, type Crane } from './cranes';
import { merged, type Part, shining, shore, turned, wander } from './geometry';

import type { Palette } from './palette';

/**
 * The islands (stage-8 #307), as the concept draws them: the shore, the yard, rocks and trees, and on a live
 * one its crane, its pier, and the kubelet's hut. All of that is one mesh, but for the crane's jib and hook. A past island is gray and ringed by
 * buoys, and its kubelet is a dim light on a post.
 */

type Node = SceneLayout['nodes'][number];

export interface Island {
  group: Group;
  /** The scenery, all of it but what the crane moves. */
  body: Mesh;
  /** Around the yard, for the selection and the keyboard's focus; hidden until one needs it. */
  outline: Mesh<BufferGeometry, MeshBasicMaterial>;
  /** A past island has none. */
  crane: Crane | undefined;
  /** The kubelet reports: its light flares. */
  beat: () => void;
  /** Lets the light fade by this many seconds. */
  ambient: (seconds: number) => void;
}

/** A kubelet's light: a bulb with a halo that flares when it reports, then fades. */
interface Lamp {
  objects: Object3D[];
  beat: () => void;
  ambient: (seconds: number) => void;
}

interface Kit {
  /** `seed` gives each island its own shore. */
  island: (node: Node, seed: number) => Island;
  barge: () => Mesh;
  painted: MeshStandardMaterial;
  /** A live kubelet's light at `at` (the lighthouse's, #309). */
  lamp: (at: Vec3, past?: boolean) => Lamp;
  /** The hex around a yard of this radius, `y` high, hidden until it's selected or focused. */
  outline: (radius: number, y: number) => Mesh<BufferGeometry, MeshBasicMaterial>;
  /** A soft round glow, for other lights. */
  glow: DataTexture;
}

/** The concept's rocks: angle, how far out as a share of the radius, and size. The trees are in the layout. */
const ROCKS = [
  [0.2, 1.24, 0.9],
  [-2.2, 1.22, 1.1],
  [2.1, 1.22, 0.8],
  [-1.3, 1.24, 0.7],
] as const;
/** The lines around a pod's place: size, and how far from its middle. */
const MARK = [
  [4, 0.12, 0, 1.35],
  [4, 0.12, 0, -1.35],
  [0.12, 2.7, 1.95, 0],
  [0.12, 2.7, -1.95, 0],
] as const;
/** The containers' quay, six-sided: its wall, its floor, and the line along its edge, by radius, height, and middle. */
const QUAY_PARTS = [
  [QUAY.out + 0.3, 1.9, -0.9],
  [QUAY.out, 0.16, 0.08],
  [QUAY.out, 0.1, 0.17],
] as const;
/** The lines lie on its floor. */
const MARK_Y = 0.17;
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
  // Smooth up close: the islands' lights are big from their piers.
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function islandKit(
  palette: Palette,
  shadows: boolean,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Kit {
  const painted = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const soft = own(glow());
  const halo = (color: string, opacity: number) => own(new SpriteMaterial(shining(soft, color, opacity)));
  const crane = craneKit(palette, painted, shadows, own);
  const bulb = own(new SphereGeometry(0.2, 8, 8));
  const live = {
    bulb: own(new MeshBasicMaterial({ color: palette.hutLight })),
    halo: halo(palette.hutLight, 0.8),
  };
  const dim = {
    bulb: own(new MeshBasicMaterial({ color: palette.heartbeat })),
    halo: halo(palette.hutLight, 0.3),
  };
  const lamps = own(new PointsMaterial({ ...shining(soft, palette.lamp, 0.8), size: 2.6 }));
  const lampSpots = new Map<string, BufferGeometry>();
  // A hex like the yard: thin, and drawn over the light so the orange stays orange.
  const ring = own(new TorusGeometry(1, 0.018, 6, 6).rotateZ(Math.PI / 6).rotateX(Math.PI / 2));
  const outlined = own(new MeshBasicMaterial({ color: palette.edgeSelected, toneMapped: false }));
  let barge: BufferGeometry | undefined;

  const lamp = (at: Vec3, past = false): Lamp => {
    const look = past ? dim : live;
    const eye = new Mesh(bulb, look.bulb);
    const shine = new Sprite(look.halo);
    // three.js shares it between all sprites and never frees it; freed here, it's uploaded again when needed.
    own(shine.geometry);
    eye.position.set(...at);
    shine.position.set(...at);
    const size = past ? PAST_HALO : HALO;
    let flare = 0;
    const shineOn = () => shine.scale.setScalar(size.rest + flare * size.flare);
    shineOn();
    return {
      objects: [eye, shine],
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
  };

  const outline = (radius: number, y: number, shape: BufferGeometry = ring) => {
    const mesh = new Mesh(shape, outlined);
    mesh.position.y = y;
    mesh.scale.setScalar(radius * 0.98);
    mesh.visible = false;
    return mesh;
  };

  const solid = (geometry: BufferGeometry) => {
    const mesh = new Mesh(geometry, painted);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  };

  /** Along the edge of an island's grass, which wanders as `shore` has it. */
  const edgeOf = (seed: number) =>
    own(wander(new TorusGeometry(1.1, 0.016, 6, 22).rotateX(Math.PI / 2).rotateY(Math.PI / 2), seed));

  /** Shore, rocks, and the yard on its quay. Everything is measured from the middle of the island. */
  const ground = (
    { radius: r, cordoned, position, slots, ground: places, front, side }: Node,
    seed: number,
  ): Part[] => {
    const [shallows, sand, rock, grass, wall, yard, edge, mark, boulder] = cordoned
      ? ([
          palette.pastShallows,
          palette.pastSand,
          palette.pastRock,
          palette.pastGrass,
          palette.pastYardWall,
          palette.pastYard,
          palette.pastYardEdge,
          palette.pastMark,
          palette.pastBoulder,
        ] as const)
      : ([
          palette.shallows,
          palette.sand,
          palette.rock,
          palette.grass,
          palette.yardWall,
          palette.yard,
          palette.yardEdge,
          palette.mark,
          palette.boulder,
        ] as const);
    // A past island is smaller, and so is its quay.
    const s = r / ISLAND;
    // One that grew has a wider quay, no higher, so its containers and their marks still stand on it.
    const high = Math.min(1, s);
    // The pods on a bigger place are bigger, and so are the marks under them.
    const u = (2 * ((slots[0]?.[1] ?? DECK) - DECK)) / POD.size;
    return [
      { geometry: shore(r * 1.4, r * 1.48, 0.12, seed), color: shallows, at: [0, -0.02, 0] },
      { geometry: shore(r * 1.24, r * 1.38, 0.7, seed), color: sand, at: [0, 0.14, 0] },
      { geometry: shore(r * 1.1, r * 1.2, 1.5, seed), color: rock, at: [0, 0.95, 0] },
      { geometry: shore(r * 1.08, r * 1.1, 0.3, seed), color: grass, at: [0, 1.8, 0] },
      ...QUAY_PARTS.map(([out, h, y], i): Part => {
        const [ax, , az] = turned([side * QUAY.x * s, 0, QUAY.z * s], front);
        return {
          geometry:
            i === 2
              ? new TorusGeometry(out * s, h * high, 4, 6).rotateX(Math.PI / 2)
              : new CylinderGeometry(out * s, out * s, h * high, 6).rotateY(Math.PI / 6),
          color: [wall, yard, edge][i] ?? yard,
          at: [ax, DECK + y * high, az],
          turn: [0, front, 0],
        };
      }),
      ...slots.slice(0, places).flatMap(([x, , z]) =>
        MARK.map(([w, d, dx, dz]): Part => {
          const [ax, , az] = turned([dx * u, 0, dz * u], front);
          return {
            geometry: box(w * u, 0.03, d * u),
            color: mark,
            at: [x - position[0] + ax, DECK + MARK_Y, z - position[2] + az],
            turn: [0, front, 0],
          };
        }),
      ),
      ...ROCKS.map(([angle, out, size]): Part => ({
        geometry: new DodecahedronGeometry(size),
        color: boulder,
        at: [Math.sin(angle) * r * out, 0.8, Math.cos(angle) * r * out],
        turn: [angle, angle, 0],
      })),
    ];
  };

  /** A tree `x`, `z` from the middle of its island, turned as it stands round from the front. */
  const tree = (x: number, z: number, scale: number): Part[] => {
    const angle = Math.atan2(x, z);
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

  /** The crane's mast; `cranes.ts` draws the rest. */
  const mast = (x: number, z: number): Part[] => {
    const parts: Part[] = [-0.5, 0.5].map((side) => ({
      geometry: box(0.28, CRANE.jib - 2, 0.28),
      color: palette.craneMast,
      at: [x + side, 2 + (CRANE.jib - 2) / 2, z],
    }));
    for (let y = 3; y < CRANE.jib; y += 1.4) {
      parts.push({ geometry: box(1.2, 0.12, 0.12), color: palette.craneMast, at: [x, y, z] });
    }
    return parts;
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
    glow: soft,
    lamp,
    outline,
    /** Every part of a solid share one material, colored per vertex. */
    painted,
    island: (node, seed) => {
      const { radius: r, cordoned, position, kubelet, crane: stands } = node;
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
        if (stands) parts.push(...mast(stands.at[0] - position[0], stands.at[2] - position[2]));
        const { angle, length } = node.pier ?? {};
        for (const { at, size } of node.trees)
          parts.push(...tree(at[0] - position[0], at[2] - position[2], size));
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
      const reports = lamp(light, cordoned);
      const around = outline(r, 1.97, edgeOf(seed));
      group.add(body, ...reports.objects, around);
      const works = cordoned ? undefined : crane(node);
      if (works) group.add(works.group);
      return { group, body, outline: around, crane: works, beat: reports.beat, ambient: reports.ambient };
    },
    barge: () => {
      barge ??= own(
        merged([
          { geometry: box(BARGE.width, 1.1, BARGE.depth), color: palette.barge, at: [0, 0.4, 0] },
          {
            geometry: box(BARGE.width - 0.6, 0.16, BARGE.depth - 0.6),
            color: palette.bargeDeck,
            at: [0, 1.02, 0],
          },
        ]),
      );
      return solid(barge);
    },
  };
}
