import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';

import { hills, MOUTH, seeded, SLOPE, smoothstep, type Bay } from '@/lib/scene/bay';
import type { Vec3 } from '@/lib/scene/layout';

import { blend, box, pole, stone, type Kit } from './bay-kit';
import { merged, type Part } from './geometry';

import type { Material } from 'three';

/** The shore all around the bay (stage-8 #339): beaches, cliffs, pines, a village, hills behind, and the rocks. */

/** The shore's pieces around the bay, and how many of them are drawn together, if any is in view. */
const PIECES = 380;
const TOGETHER = 95;
/** The two ranges of hills behind: how far back, how high at least and at most more, and how low on the viewer's side. */
const RANGES = [
  { back: 95, least: 14, more: 24, low: 0.75, wave: 1.4, seed: 4, paint: ['bay-hills-low', 'bay-hills-top'] },
  { back: 175, least: 22, more: 34, low: 0.8, wave: 1.1, seed: 9, paint: ['bay-ridge-low', 'bay-ridge-top'] },
] as const;
/** A range's slope, as `SLOPE`. */
const HILL: typeof SLOPE = [
  { out: 0, rise: -4, share: 0 },
  { out: 18, rise: 0, share: 0.55 },
  { out: 38, rise: 0, share: 1 },
  { out: 70, rise: -4, share: 0 },
];
/** In this many woods around the bay: only the ones in view are drawn. */
const TREES = { desk: 620, phone: 280, woods: 10 };
/** From -1 to 1, the same every time. */
const rough = (i: number, row: number) => (Math.sin(i * 12.9898 + row * 78.233) * 43758.5453) % 1;

/** In parts, since all of it at once holds up a frame. */
export function* buildLand(kit: Kit, bay: Bay, phone: boolean) {
  const { paint, own, fades, solid, dry, wet, mesh, lights } = kit;
  const group = new Group();
  const random = seeded(11);

  /** A strip of land along the whole shore, open at the way out. */
  const strip = function* (
    name: string,
    back: number,
    slope: typeof SLOPE,
    tall: (angle: number) => number,
    wild: number,
    color: (row: number, height: number, angle: number) => string,
    material: Material,
  ): Generator<undefined, void> {
    const corner = (i: number, row: number): Vec3 => {
      const angle = (i / PIECES) * 2 * Math.PI;
      const { out, rise, share } = slope[row] ?? { out: 0, rise: 0, share: 0 };
      const on = bay.land(angle);
      // The last piece meets the first.
      const off = wild * rough(i % PIECES, row);
      const far = bay.shore(angle) + back + out + (row > 1 ? off * 3 : 0);
      const height = rise + share * tall(angle) * (1 + (row > 2 ? 0.22 * off : 0));
      return bay.at(angle, far, on < 0.04 ? -6 : height * on - 3 * (1 - on));
    };
    const tint = new Color();
    for (let first = 0; first < PIECES; first += TOGETHER) {
      const [positions, colors]: [number[], number[]] = [[], []];
      for (let i = first; i < first + TOGETHER; i++) {
        const angle = (i / PIECES) * 2 * Math.PI;
        if (bay.land(angle) < 0.02) continue;
        for (let row = 0; row < slope.length - 1; row++) {
          const [a, b, c, d] = [
            corner(i, row),
            corner(i + 1, row),
            corner(i + 1, row + 1),
            corner(i, row + 1),
          ];
          for (const [p, q, r] of [
            [a, b, c],
            [a, c, d],
          ] as const) {
            positions.push(...p, ...q, ...r);
            tint.set(color(row, (p[1] + r[1]) / 2, angle));
            for (let n = 0; n < 3; n++) colors.push(...tint.toArray());
          }
        }
      }
      const geometry = own(new BufferGeometry());
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      const land = new Mesh(geometry, material);
      land.name = name;
      group.add(land);
      yield;
    }
  };
  const vary = (angle: number, row: number) => (Math.sin(angle * 190 + row * 5) + 1) / 2;
  yield* strip(
    'land',
    0,
    SLOPE,
    bay.tall,
    1,
    (row, _, angle) => {
      if (row < 2) return paint['bay-sand'];
      return row < 4
        ? blend(paint['bay-cliff'], paint['bay-cliff-dark'], vary(angle, row) * 0.5)
        : blend(paint['bay-grass'], paint['bay-grass-dark'], vary(angle, row) * 0.45);
    },
    solid({ vertexColors: true, roughness: 0.95, side: DoubleSide }),
  );
  // Behind it two ranges in the dusk, one lighter than the other. No haze on them: their colors have it.
  const far = fades(new MeshBasicMaterial({ vertexColors: true, fog: false, side: DoubleSide }));
  for (const { back, least, more, low, wave, seed, paint: ends } of RANGES) {
    const [from, to] = [paint[ends[0]], paint[ends[1]]];
    const tall = (angle: number) => {
      const off = Math.abs(Math.atan2(Math.sin(angle - MOUTH.at), Math.cos(angle - MOUTH.at)));
      const ends = 0.12 + 0.88 * smoothstep(MOUTH.half, MOUTH.half + 0.75, off);
      return (
        (least + more * hills(angle * wave, seed)) * (1 - low * bay.front(angle)) * bay.land(angle) * ends
      );
    };
    yield* strip(
      'hills',
      back,
      HILL,
      tall,
      0.8,
      (_, height) => blend(from, to, Math.min(1, Math.max(0, height / 34))),
      far,
    );
  }

  const woods: Matrix4[][] = Array.from({ length: TREES.woods }, () => []);
  let planted = 0;
  const upright = new Vector3(0, 1, 0);
  for (let i = 0; i < 6000 && planted < (phone ? TREES.phone : TREES.desk); i++) {
    const angle = random() * 2 * Math.PI;
    // In woods, with clearings between them.
    if (bay.land(angle) < 0.75 || Math.sin(angle * 9 + 2) + Math.sin(angle * 21) < -0.4) continue;
    const [x, , z] = bay.at(angle, bay.shore(angle) + 13 + random() * 30);
    const size = 0.8 + random() * 0.9;
    planted++;
    woods[Math.floor((angle / 2 / Math.PI) * TREES.woods)]?.push(
      new Matrix4().compose(
        new Vector3(x, bay.ground(x, z) - 0.8, z),
        new Quaternion().setFromAxisAngle(upright, random() * 6),
        new Vector3(size, size, size),
      ),
    );
  }
  const pine = own(
    merged([
      { geometry: new CylinderGeometry(0.22, 0.3, 1.4, 5, 1, true), color: paint.trunk, at: [0, 0.7, 0] },
      { geometry: new ConeGeometry(1.5, 2.6, 6), color: paint['bay-pine'], at: [0, 2.3, 0] },
      { geometry: new ConeGeometry(1.1, 2.2, 6), color: paint['bay-pine-top'], at: [0, 3.7, 0] },
    ]),
  );
  for (const places of woods) {
    const wood = own(new InstancedMesh(pine, dry, places.length));
    places.forEach((place, i) => {
      wood.setMatrixAt(i, place);
    });
    group.add(wood);
  }
  yield;

  // The village's windows are lit toward the harbor.
  const homes: Part[] = [];
  const windows: { at: Vec3; color: string; bright: number }[] = [];
  bay.homes.forEach(({ at: [x, y, z], angle, turn }, i) => {
    const [inX, inZ] = [-Math.sin(angle), Math.cos(angle)];
    homes.push(
      {
        geometry: box(3.4, 5, 3),
        color: paint[i % 2 ? 'bay-wall' : 'bay-wall-dark'],
        at: [x, y + 1, z],
        turn: [0, turn, 0],
      },
      {
        geometry: new ConeGeometry(2.9, 1.9, 4),
        color: paint[i % 3 ? 'bay-roof' : 'bay-roof-red'],
        at: [x, y + 4.4, z],
        turn: [0, turn + Math.PI / 4, 0],
      },
      {
        geometry: box(0.9, 1, 0.9),
        color: paint['bay-window'],
        at: [x + inX * 1.5, y + 1.9, z + inZ * 1.5],
        turn: [0, turn, 0],
      },
    );
    windows.push({ at: [x + inX * 2.2, y + 2, z + inZ * 2.2], color: paint['bulb-glow'], bright: 0.55 });
  });
  const village = mesh(homes);
  village.name = 'village';
  group.add(village, lights(windows, 5.5));
  yield;

  // Rocks and sea stacks, each with a pale rim of foam; the seals' are flat.
  const [stones, foam]: [Part[], Part[]] = [[], []];
  bay.rocks.forEach(({ at: [x, , z], size, seal }, i) => {
    const tone = (share: number) =>
      blend(paint['bay-stone'], paint[i % 3 ? 'bay-stone-cold' : 'bay-stone-warm'], share);
    if (seal) {
      const flat = pole(size * 0.85, size * 1.2, 1.9, 9);
      stones.push(
        { geometry: flat, color: tone(0.3), at: [x, 0, z], turn: [0, i, 0.05] },
        {
          geometry: stone(size * 0.42),
          color: tone(0.7),
          at: [x - size * 0.75, 0.5, z - size * 0.6],
          turn: [i, 1, 0],
        },
      );
    } else {
      const stack = pole(size * 0.35, size * 0.75, size * 1.7);
      stones.push(
        { geometry: stone(size), color: tone(0.2), at: [x, size * 0.12, z], turn: [i, i * 2, 0] },
        {
          geometry: stack,
          color: tone(0.6),
          at: [x + size * 0.2, size * 0.65, z],
          turn: [0.08, i, 0.1],
        },
        {
          geometry: stone(size * 0.5),
          color: tone(0.9),
          at: [x + size * 1.15, 0, z + size * 0.5],
          turn: [1, i, 2],
        },
      );
    }
    const ring = new RingGeometry(size * 1.05, size * 1.4, 18).rotateX(-Math.PI / 2);
    foam.push({ geometry: ring, color: paint.foam, at: [x, 0.02, z] });
  });
  const surf = mesh(
    foam,
    fades(new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false })),
  );
  group.add(mesh(stones, wet), surf);

  return {
    group,
    /** Moves the foam with the waves. */
    step: (time: number) => {
      surf.position.y = 0.05 + 0.06 * Math.sin(time * 1.2);
    },
  };
}
