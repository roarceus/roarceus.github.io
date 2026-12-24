import { BoxGeometry, CylinderGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import type { Part } from './geometry';

/** Me, my booth on `personal`, and what's on its counter (stage-8 #344), for `booth.ts`. */

/** Their tokens are `--scene-booth-<name>` (tokens.css). */
export const BOOTH_COLORS = [
  'badge',
  'book-1',
  'book-2',
  'book-3',
  'book-4',
  'bulb',
  'card',
  'coffee',
  'cork',
  'counter',
  'cream',
  'deck',
  'deck-dark',
  'deck-light',
  'eye',
  'foam',
  'frame',
  'front',
  'front-dark',
  'glasses',
  'hair',
  'ink',
  'iron',
  'lantern',
  'laptop',
  'leaf',
  'mouth',
  'nose',
  'orange',
  'paper',
  'postmark',
  'rope',
  'rope-dark',
  'sandal',
  'screen',
  'scroll',
  'scroll-light',
  'shirt',
  'shorts',
  'skin',
  'sticky',
  'tee',
  'watch',
  'white',
  'wood',
  'wood-dark',
  'writing',
  'sign',
  'sign-text',
] as const;
type Paint = (typeof BOOTH_COLORS)[number];
export type BoothPaint = Record<`booth-${Paint}`, string>;
export type Painted = Omit<Part, 'color'> & { color: Paint };

const box = (color: Paint, [x, y, z]: Vec3, [w, h, d]: Vec3, turn: Vec3 = [0, 0, 0]): Painted => ({
  geometry: new BoxGeometry(w, h, d),
  color,
  at: [x, y, z],
  turn,
});
const egg = (
  color: Paint,
  [x, y, z]: Vec3,
  [w, h, d]: Vec3,
  turn: Vec3 = [0, 0, 0],
  sides = 14,
): Painted => ({
  geometry: new SphereGeometry(1, sides, Math.round(sides * 0.75)).scale(w, h, d),
  color,
  at: [x, y, z],
  turn,
});
const can = (
  color: Paint,
  [x, y, z]: Vec3,
  top: number,
  low: number,
  h: number,
  sides = 10,
  turn: Vec3 = [0, 0, 0],
): Painted => ({
  geometry: new CylinderGeometry(top, low, h, sides),
  color,
  at: [x, y, z],
  turn,
});
const limb = (color: Paint, a: Vec3, b: Vec3, from: number, to: number): Painted => {
  const [p, q] = [new Vector3(...a), new Vector3(...b)];
  const way = q.clone().sub(p);
  const geometry = new CylinderGeometry(to, from, way.length(), 8);
  geometry.applyQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize()),
  );
  const middle = p.add(q).multiplyScalar(0.5);
  return { geometry, color, at: [middle.x, middle.y, middle.z] };
};

/** From the sandals up, looking along z: an open camp shirt over a white tee, and shorts. */
export const person = (): Painted[] => [
  ...[-0.17, 0.17].flatMap((x) => [
    box('sandal', [x, 0.04, 0.06], [0.22, 0.07, 0.44]),
    egg('skin', [x, 0.12, 0.07], [0.09, 0.07, 0.19], [0, 0, 0], 8),
    can('skin', [x, 0.36, 0], 0.11, 0.085, 0.5, 8),
    can('shorts', [x, 0.76, 0], 0.2, 0.19, 0.46, 9),
  ]),
  { geometry: new CylinderGeometry(0.4, 0.42, 0.95, 12).scale(1, 1, 0.62), color: 'tee', at: [0, 1.5, 0.02] },
  can('shorts', [0, 1, 0], 0.41, 0.4, 0.14, 12),
  {
    geometry: new CylinderGeometry(0.17, 0.42, 0.17, 12).scale(1, 1, 0.68),
    color: 'tee',
    at: [0, 2.05, 0.02],
  },
  can('skin', [0, 2.15, 0], 0.14, 0.17, 0.26, 12),
  // The shirt: its back, and two open sides with a collar.
  {
    geometry: new CylinderGeometry(0.46, 0.49, 1.06, 14, 1, false, 0.42, Math.PI * 2 - 0.84).scale(
      1,
      1,
      0.68,
    ),
    color: 'shirt',
    at: [0, 1.46, 0],
  },
  {
    geometry: new CylinderGeometry(0.2, 0.46, 0.17, 14, 1, false, 0.5, Math.PI * 2 - 1).scale(1, 1, 0.7),
    color: 'shirt',
    at: [0, 2.07, 0],
  },
  ...[-1, 1].flatMap((side) => [
    box('shirt', [side * 0.25, 1.46, 0.285], [0.15, 1.04, 0.05], [0, side * 0.3, 0]),
    box('leaf', [side * 0.17, 1.98, 0.24], [0.17, 0.22, 0.045], [-0.45, side * 0.35, side * -0.5]),
    // Leaves on the shirt.
    ...(
      [
        [0.27, 1.75, 0.325, 0.5],
        [0.3, 1.42, 0.325, -0.4],
        [0.26, 1.12, 0.34, 0.6],
        [0.42, 1.6, 0.2, 0.2],
        [0.43, 1.22, 0.215, -0.5],
      ] as const
    ).map(([x, y, z, tilt]) =>
      egg('leaf', [side * x, y, z], [0.035, 0.085, 0.022], [0, side * (x > 0.4 ? 1 : 0.3), side * tilt], 6),
    ),
    // Short sleeves; the arms are bare.
    limb('shirt', [side * 0.44, 1.98, 0], side < 0 ? [-0.68, 1.7, 0.07] : [0.58, 1.65, 0.07], 0.16, 0.185),
  ]),
  // The head, with ears and black hair swept up.
  egg('skin', [0, 2.61, 0], [0.365, 0.455, 0.385], [0, 0, 0], 26),
  ...[-1, 1].map((side) => egg('skin', [side * 0.375, 2.6, -0.03], [0.055, 0.1, 0.07], [0, 0, 0], 8)),
  {
    geometry: new TorusGeometry(0.1, 0.019, 5, 10, 2.2).rotateZ(0.47).scale(1, 0.7, 1),
    color: 'mouth',
    at: [0, 2.5, 0.375],
    turn: [0.1, 0, Math.PI],
  },
  egg('nose', [0, 2.6, 0.385], [0.05, 0.085, 0.06], [0, 0, 0], 8),
  egg('hair', [0, 2.87, -0.11], [0.39, 0.25, 0.36], [0, 0, 0], 16),
  egg('hair', [0, 2.72, -0.16], [0.375, 0.32, 0.29], [0, 0, 0], 16),
  ...(
    [
      [-0.27, 2.94, 0.12, 0.09, 0.11, 0.17, 0.35],
      [-0.14, 3.02, 0.16, 0.11, 0.15, 0.18, 0.2],
      [0.02, 3.07, 0.17, 0.12, 0.16, 0.19, -0.15],
      [0.17, 3.04, 0.14, 0.11, 0.15, 0.18, -0.4],
      [0.29, 2.93, 0.07, 0.08, 0.12, 0.17, -0.55],
      [0, 3.06, -0.12, 0.27, 0.1, 0.26, 0],
    ] as const
  ).map(([x, y, z, w, h, d, tilt]) => egg('hair', [x, y, z], [w, h, d], [-0.35, 0, tilt], 8)),
  // Black rectangular glasses.
  ...[-1, 1].flatMap((side) => [
    egg('white', [side * 0.15, 2.68, 0.337], [0.058, 0.036, 0.03], [0, 0, 0], 8),
    egg('eye', [side * 0.15, 2.68, 0.363], [0.034, 0.036, 0.016], [0, 0, 0], 8),
    box('hair', [side * 0.155, 2.815, 0.352], [0.16, 0.03, 0.04], [0, 0, side * -0.08]),
    box('glasses', [side * 0.158, 2.765, 0.4], [0.25, 0.028, 0.03]),
    box('glasses', [side * 0.158, 2.6, 0.4], [0.23, 0.02, 0.03]),
    box('glasses', [side * 0.275, 2.683, 0.395], [0.024, 0.18, 0.03]),
    box('glasses', [side * 0.045, 2.683, 0.405], [0.02, 0.17, 0.03]),
    box('glasses', [side * 0.345, 2.71, 0.19], [0.022, 0.035, 0.42], [0, side * -0.28, 0]),
  ]),
  box('glasses', [0, 2.72, 0.41], [0.08, 0.024, 0.03]),
  // An iced coffee in the left hand, as ever, and the watch.
  limb('skin', [0.5, 1.85, 0], [0.63, 1.42, 0.12], 0.115, 0.1),
  limb('skin', [0.63, 1.42, 0.12], [0.31, 1.53, 0.49], 0.1, 0.07),
  egg('skin', [0.63, 1.42, 0.12], [0.1, 0.1, 0.1], [0, 0, 0], 8),
  can('watch', [0.37, 1.51, 0.42], 0.088, 0.088, 0.07, 10, [1.2, 0, 0.9]),
  egg('skin', [0.24, 1.55, 0.55], [0.1, 0.1, 0.09], [0, 0, 0], 8),
  can('coffee', [0.12, 1.6, 0.6], 0.115, 0.085, 0.27, 12),
  can('foam', [0.12, 1.76, 0.6], 0.12, 0.115, 0.06, 12),
  can('orange', [0.15, 1.9, 0.6], 0.016, 0.016, 0.3, 6, [0, 0, -0.18]),
  limb('skin', [-0.55, 1.83, 0.03], [-0.78, 1.55, 0.12], 0.115, 0.1),
  egg('skin', [-0.78, 1.55, 0.12], [0.1, 0.1, 0.1], [0, 0, 0], 8),
];
/** The other forearm, from its elbow: it waves. */
export const ELBOW: Vec3 = [-0.78, 1.55, 0.12];
export const forearm = (): Painted[] => [
  limb('skin', [0, 0, 0], [-0.11, 0.58, 0.115], 0.1, 0.07),
  egg('skin', [-0.12, 0.62, 0.12], [0.09, 0.11, 0.05], [0, 0, 0.1], 8),
  ...[-0.075, -0.025, 0.025, 0.075].map((x) =>
    limb('skin', [-0.12 + x, 0.68, 0.12], [-0.13 + x * 1.5, 0.83, 0.12], 0.022, 0.02),
  ),
  limb('skin', [-0.05, 0.6, 0.13], [0.03, 0.7, 0.14], 0.024, 0.02),
];

/** The deck, from the booth's middle: x along the counter, z toward the ship. */
export const deck = (): Painted[] => [
  ...Array.from({ length: 14 }, (_, i) =>
    box(
      i % 3 === 0 ? 'deck-light' : i % 3 === 1 ? 'deck-dark' : 'deck',
      [-3.95 + i * 0.75, -0.08, 0.75],
      [0.71, 0.16, 6.1],
    ),
  ),
  // They end inside the planks: level with them, their tops flickered through.
  ...[-4, 0, 4, 5.8].flatMap((x) =>
    [-1.6, 3.6].map((z) => can('wood-dark', [x, -1.04, z], 0.16, 0.16, 1.92, 7)),
  ),
  ...[-4.1, -1.6, 1].map((x) => can('wood-dark', [x, 0.4, 3.6], 0.1, 0.12, 1, 7)),
  ...[-4.1, -1.6].map((x) => box('rope', [x + 1.25, 0.7, 3.6], [2.4, 0.06, 0.06])),
  can('wood-dark', [-4.1, 0.4, -1.6], 0.1, 0.12, 1, 7),
  box('rope', [-4.1, 0.7, 1], [0.06, 0.06, 5.1]),
];
export const stand = (): Painted[] => [
  box('wood', [0, 0.55, 1.15], [4.9, 1.1, 0.8]),
  ...Array.from({ length: 7 }, (_, i) =>
    box(i % 2 ? 'front-dark' : 'front', [-2.1 + i * 0.7, 0.55, 1.56], [0.68, 1.02, 0.05]),
  ),
  box('counter', [0, 1.15, 1.2], [5.2, 0.12, 1.1]),
  ...[-2.5, 2.5].flatMap((x) => [
    can('wood-dark', [x, 2.15, -0.9], 0.08, 0.09, 4.3, 7),
    can('wood-dark', [x, 1.95, 1.75], 0.08, 0.09, 3.9, 7),
  ]),
  // A striped awning, a little lower in front.
  ...Array.from({ length: 9 }, (_, i) => {
    const x = -2.6 + i * 0.65;
    const color = i % 2 ? 'cream' : 'orange';
    return [
      box(color, [x, 4.12, 0.5], [0.65, 0.08, 3.3], [0.16, 0, 0]),
      box(color, [x, 3.72, 2.13], [0.65, 0.34, 0.06]),
    ];
  }).flat(),
  box('wood-dark', [0, 3.98, 2.2], [2.9, 0.62, 0.1]),
  can('iron', [-2.15, 1.25, 1], 0.13, 0.15, 0.08, 8),
  can('iron', [-2.15, 1.6, 1], 0.04, 0.14, 0.12, 8),
  ...[-0.1, 0.1].flatMap((x) =>
    [-0.1, 0.1].map((z) => can('iron', [-2.15 + x, 1.42, 1 + z], 0.012, 0.012, 0.3, 4)),
  ),
  // A shelf of things behind me: a model ship and books.
  box('wood', [0, 1.9, -1], [4.8, 0.1, 0.5]),
  ...(['book-1', 'book-2', 'book-3', 'book-4'] as const).map((color, i) =>
    box(color, [1.5 + i * 0.19, 2.25, -1], [0.15, 0.6, 0.36]),
  ),
  box('orange', [-1.6, 2.08, -1], [0.9, 0.2, 0.28]),
  box('cream', [-1.75, 2.28, -1], [0.3, 0.24, 0.22]),
  can('iron', [-1.5, 2.45, -1], 0.05, 0.05, 0.4, 6),
  // A life ring on a peg in a post, a coil of rope, and a crate.
  box('wood-dark', [-2.68, 2.46, -0.9], [0.4, 0.07, 0.07]),
  {
    geometry: new TorusGeometry(0.42, 0.13, 7, 16),
    color: 'cream',
    at: [-2.71, 2.2, -0.9],
    turn: [0, Math.PI / 2, 0],
  },
  {
    geometry: new TorusGeometry(0.36, 0.09, 6, 14).rotateX(Math.PI / 2),
    color: 'rope',
    at: [-3.4, 0.1, 2.7],
  },
  {
    geometry: new TorusGeometry(0.3, 0.09, 6, 14).rotateX(Math.PI / 2),
    color: 'rope-dark',
    at: [-3.4, 0.26, 2.7],
  },
  box('frame', [-3.4, 0.5, -0.7], [1, 1, 1], [0, 0.25, 0]),
];
export const lights = (): Painted[] => [
  ...Array.from({ length: 8 }, (_, i) =>
    egg(
      'bulb',
      [-2.3 + i * 0.657, 3.56 - Math.abs(Math.sin(i * 1.3)) * 0.12, 2.1],
      [0.065, 0.08, 0.065],
      [0, 0, 0],
      6,
    ),
  ),
  egg('lantern', [-2.15, 1.42, 1], [0.09, 0.12, 0.09], [0, 0, 0], 8),
];

/** What I hand out. Each is its own thing to click. */
export const ITEMS = {
  postcard: () => [
    box('card', [-1.05, 1.225, 1.38], [0.74, 0.03, 0.5], [0, 0.25, 0]),
    box('paper', [-1.02, 1.255, 1.4], [0.74, 0.03, 0.5], [0, 0.08, 0]),
    box('postmark', [-0.76, 1.275, 1.26], [0.13, 0.015, 0.15], [0, 0.08, 0]),
    ...[0, 1, 2].map((i) =>
      box('writing', [-1.2, 1.275, 1.32 + i * 0.09], [0.26, 0.012, 0.018], [0, 0.08, 0]),
    ),
    can('iron', [-0.55, 1.3, 1.4], 0.02, 0.02, 0.5, 6, [Math.PI / 2, 0.4, 0]),
  ],
  resume: () => [
    can('scroll', [0.82, 1.3, 1.42], 0.1, 0.1, 0.85, 10, [0, 0, Math.PI / 2]),
    can('scroll', [0.88, 1.3, 1.17], 0.1, 0.1, 0.85, 10, [0, 0.2, Math.PI / 2]),
    can('scroll-light', [0.85, 1.46, 1.3], 0.1, 0.1, 0.85, 10, [0, 0.08, Math.PI / 2]),
    can('orange', [0.85, 1.46, 1.3], 0.106, 0.106, 0.09, 10, [0, 0.08, Math.PI / 2]),
  ],
  github: () => [
    box('laptop', [1.88, 1.235, 1.3], [0.8, 0.05, 0.55], [0, -0.2, 0]),
    box('laptop', [1.94, 1.5, 1.02], [0.8, 0.54, 0.05], [-0.22, -0.2, 0]),
  ],
  linkedin: () => [
    can('badge', [-1.82, 1.23, 1.45], 0.19, 0.19, 0.05, 14),
    box('white', [-1.82, 1.27, 1.47], [0.22, 0.02, 0.11]),
  ],
  now: () => [
    ...[-0.62, 0.62].map((x) => box('wood-dark', [3.75 + x * 0.94, 1.1, 1.2 + x * 0.34], [0.1, 2.2, 0.1])),
    box('wood-dark', [3.75, 1.65, 1.2], [1.5, 1.2, 0.09], [0, -0.35, 0]),
    box('cork', [3.73, 1.65, 1.245], [1.34, 1.04, 0.06], [0, -0.35, 0]),
    box('paper', [3.42, 1.8, 1.17], [0.46, 0.58, 0.03], [0, -0.35, 0.06]),
    box('screen', [3.97, 1.88, 1.37], [0.42, 0.4, 0.03], [0, -0.35, -0.05]),
    box('sticky', [3.99, 1.38, 1.37], [0.42, 0.34, 0.03], [0, -0.35, 0.08]),
  ],
} satisfies Record<string, () => Painted[]>;
export type Item = keyof typeof ITEMS;
/** The laptop, lit. */
export const screen = (): Painted[] => [
  box('screen', [1.94, 1.5, 1.055], [0.7, 0.43, 0.02], [-0.22, -0.2, 0]),
];
