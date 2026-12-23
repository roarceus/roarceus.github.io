/**
 * The container the visitor arrives in (stage-8 #312): one list of faces, drawn as an SVG at the first paint
 * (`cell-drawing.ts`, at build time) and as a mesh in 3D (`scene3d/flight.ts`), so one can take over from the other.
 * Its light is in the colors: a real one would make three.js compile every shader again. Pure: no three.js, no DOM.
 *
 * x runs from the visitor to the doors, y up, z to the right.
 */

export type Point = readonly [x: number, y: number, z: number];
type Corners = readonly [Point, Point, Point, Point];
/** Along which way the lamp's light falls off inside a face: the floor's length, a wall's height, or the ceiling's. */
type Fade = 'floor' | 'wall' | 'ceiling';
export interface Face {
  points: Corners;
  color: string;
  fade?: Fade | undefined;
  alpha?: number | undefined;
  /** Behind the walls' folds, against hairlines between them. */
  behind?: boolean;
}

/** The colors it needs, each a token of the same name (tokens.css). */
export const CELL_COLORS = [
  'dark',
  'under-floor',
  'ceiling',
  'ceiling-beam',
  'wood-1',
  'wood-2',
  'wood-3',
  'wood-4',
  'wood-5',
  'wood-edge',
  'wood-joint',
  'floor-shade',
  'behind-wall',
  'groove',
  'crest',
  'slant',
  'rail',
  'rail-top',
  'rail-ceiling',
  'post',
  'post-side',
  'lintel',
  'lintel-under',
  'sill',
  'door',
  'door-crest',
  'door-slant',
  'door-foot',
  'door-head',
  'door-edge',
  'rubber',
  'rod-shadow',
  'guide',
  'guide-under',
  'keeper',
  'keeper-side',
  'keeper-mouth',
  'locked-rod',
  'locked-handle',
  'locked-hook',
  'open-rod',
  'open-handle',
  'open-hook',
  'shine',
] as const;
export type CellPaint = Record<(typeof CELL_COLORS)[number], string>;

/** Where the visitor stands, how far up they look (radians), and their lens. */
export const EYE: Point = [-1.55, 0.6, 0];
export const PITCH = 0.187;
export const LENS = 64;
/** The doors' plane, and how far from the middle they hang. */
export const DOOR = 1.5;
export const HINGE = 0.93;
/** The locks' rods, from the left: two on each door. */
export const RODS = [-0.63, -0.27, 0.27, 0.63] as const;

/** From `a` to `b`, by `k` between 0 and 1. */
function mix(a: string, b: string, k: number): string {
  // The build shortens `#ffffff` to `#fff`.
  const whole = (color: string) => (color.length === 4 ? color.replace(/[^#]/g, '$&$&') : color);
  const channel = (color: string, i: number) => Number.parseInt(whole(color).slice(i, i + 2), 16);
  const share = Math.max(0, Math.min(1, k));
  const at = (i: number) => {
    const from = channel(a, i);
    return Math.round(from + (channel(b, i) - from) * share)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${at(1)}${at(3)}${at(5)}`;
}

function smooth(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** The lamp hangs near the visitor: how much of its light reaches a spot along each kind of face. */
export const light: Record<Fade, (at: number) => number> = {
  floor: (x) => 0.24 + 0.78 / (1 + ((x + 0.45) / 1.25) ** 2),
  wall: (y) => 1 - 0.62 * smooth(0.75, 1.95, y) - 0.3 * (1 - smooth(0.05, 0.6, y)),
  ceiling: (x) => 0.05 + 0.75 / (1 + ((x + 0.1) / 0.55) ** 2),
};
const along = (x: number) => 0.4 + 0.64 / (1 + (x + 0.35) ** 2);

const LENGTH = 1.5;
const [FLOOR, TOP] = [0.05, 1.93];
/** A face lying flat at height `y`, and one standing along the container at `z`. */
const flat = (x: number, X: number, y: number, z: number, Z: number): Corners => [
  [x, y, z],
  [X, y, z],
  [X, y, Z],
  [x, y, Z],
];
const standing = (x: number, X: number, y: number, Y: number, z: number, Z = z): Corners => [
  [x, y, z],
  [X, y, Z],
  [X, Y, Z],
  [x, Y, z],
];
/** A face across the container at `x`. */
const across = (x: number, y: number, Y: number, z: number, Z: number): Corners => [
  [x, y, z],
  [x, y, Z],
  [x, Y, Z],
  [x, Y, z],
];

const PLANKS = 9;
const WOODS = ['wood-1', 'wood-2', 'wood-3', 'wood-4', 'wood-5'] as const;
/** Where each plank ends and the next one begins. */
const JOINTS = [0.35, -0.5, 0.9, -0.1, 0.6, -0.65, 0.15, 0.8, -0.3];

function floorAndCeiling(paint: CellPaint): Face[] {
  const faces: Face[] = [
    { points: flat(-LENGTH, LENGTH, 0.03, -0.96, 0.96), color: paint['under-floor'] },
    { points: flat(-LENGTH, LENGTH, 1.95, -0.96, 0.96), color: paint.ceiling, fade: 'ceiling' },
  ];
  for (const x of [-0.7, -0.15, 0.4, 0.95])
    faces.push({
      points: flat(x, x + 0.09, TOP, -0.9, 0.9),
      color: paint['ceiling-beam'],
      fade: 'ceiling',
    });
  const wide = 1.8 / PLANKS;
  JOINTS.forEach((joint, i) => {
    const z = -0.9 + i * wide;
    // Darker towards the walls, with a lit edge and a dark gap.
    const shade = 1 - 0.34 * ((i - 4) / 4) ** 2;
    const wood = mix(paint.dark, paint[WOODS[(i * 3) % WOODS.length] ?? 'wood-1'], shade);
    const end = z + wide - 0.016;
    faces.push(
      { points: flat(-LENGTH, LENGTH, FLOOR, z, end), color: wood, fade: 'floor' },
      {
        points: flat(-LENGTH, LENGTH, FLOOR + 0.001, z, z + 0.01),
        color: mix(wood, paint['wood-edge'], 0.28),
        fade: 'floor',
      },
      { points: flat(joint, joint + 0.014, FLOOR + 0.002, z, end), color: paint['wood-joint'] },
    );
  });
  return faces;
}

const FOLDS = 12;

/** One long wall, folded as a real container's: in, a slope, and out. The slope back faces away from the visitor. */
function wall(side: -1 | 1, paint: CellPaint): Face[] {
  const faces: Face[] = [
    {
      points: standing(-LENGTH, LENGTH, FLOOR, TOP, side * 0.95),
      color: paint['behind-wall'],
      behind: true,
    },
  ];
  const [far, near] = [side * 0.945, side * 0.885];
  const fold = (x: number, X: number, z: number, Z: number, color: string, wash = 1) => {
    faces.push({
      points: standing(x, X, FLOOR, TOP, z, Z),
      color: mix(paint.dark, color, along((x + X) / 2) * wash),
      fade: 'wall',
    });
  };
  for (let i = 0; i < FOLDS; i++) {
    const x = -LENGTH + (i * 2 * LENGTH) / FOLDS;
    fold(x, x + 0.095, far, far, paint.groove, 0.8);
    fold(x + 0.095, x + 0.135, far, near, paint.slant, 0.62);
    fold(x + 0.135, x + 0.21, near, near, paint.crest);
  }
  // Rails along the floor and the ceiling close the folds off.
  const z = side * 0.872;
  faces.push(
    { points: standing(-LENGTH, LENGTH, FLOOR, 0.15, z), color: paint.rail, fade: 'floor' },
    {
      points: [
        [-LENGTH, 0.15, z],
        [LENGTH, 0.15, z],
        [LENGTH, 0.178, side * 0.884],
        [-LENGTH, 0.178, side * 0.884],
      ],
      color: paint['rail-top'],
      fade: 'floor',
    },
    {
      points: flat(-LENGTH, LENGTH, FLOOR + 0.0015, z, side * 0.82),
      color: paint['floor-shade'],
      alpha: 0.55,
    },
    { points: standing(-LENGTH, LENGTH, 1.84, 1.95, z), color: paint['rail-ceiling'], fade: 'ceiling' },
  );
  return faces;
}

/** The frame the doors hang in. */
function frame(paint: CellPaint): Face[] {
  const [near, far] = [1.42, 1.52];
  return [
    ...([-1, 1] as const).flatMap((side): Face[] => [
      { points: across(near, FLOOR, 1.95, side * 0.86, side * 0.96), color: paint.post, fade: 'wall' },
      { points: standing(near, far, FLOOR, 1.95, side * 0.86), color: paint['post-side'], fade: 'wall' },
    ]),
    { points: across(near, 1.83, 1.95, -0.96, 0.96), color: paint.lintel },
    { points: flat(near, far, 1.83, -0.96, 0.96), color: paint['lintel-under'] },
    { points: flat(near, DOOR, FLOOR + 0.003, -0.9, 0.9), color: paint.sill },
  ];
}

/** One door, with what's fixed to it. `side` is -1 for the left one. */
function door(side: -1 | 1, paint: CellPaint): Face[] {
  const faces: Face[] = [];
  /** Between `z` and `Z` from the middle, `out` (and `Out`) towards the visitor. */
  const slab = (
    [z, Z]: [number, number],
    [y, Y]: [number, number],
    [out, Out]: [number, number],
    color: string,
    rest: Pick<Face, 'fade' | 'alpha'> = { fade: 'wall' },
  ) => {
    faces.push({
      points: [
        [DOOR - out, y, side * z],
        [DOOR - Out, y, side * Z],
        [DOOR - Out, Y, side * Z],
        [DOOR - out, Y, side * z],
      ],
      color,
      ...rest,
    });
  };
  const BACK: [number, number] = [0, 0];
  const FRONT: [number, number] = [0.04, 0.04];
  const EDGE: [number, number] = [0.045, 0.045];
  slab([0.004, 0.9], [FLOOR, 1.86], BACK, mix(paint.dark, paint.door, 0.85));
  for (let i = 0; i < 4; i++) {
    const z = 0.075 + i * 0.205;
    // The lamp is in the middle: the doors darken towards their hinges.
    const lit = (color: string, share = 1) =>
      mix(paint.dark, color, (1.02 - 0.42 * ((z + 0.05) / 0.9) ** 2) * share);
    slab([z, z + 0.035], [0.13, 1.79], [0, 0.04], lit(paint['door-slant'], 0.95));
    slab([z + 0.035, z + 0.115], [0.13, 1.79], FRONT, lit(paint['door-crest']));
    slab([z + 0.115, z + 0.15], [0.13, 1.79], [0.04, 0], lit(paint['door-crest'], 1.16));
  }
  slab([0.004, 0.9], [FLOOR, 0.13], EDGE, paint['door-foot'], {});
  slab([0.004, 0.9], [1.79, 1.86], EDGE, paint['door-head'], {});
  slab([0.018, 0.06], [FLOOR, 1.86], EDGE, paint['door-edge']);
  // The rubber where the two meet.
  slab([0, 0.018], [FLOOR, 1.86], EDGE, paint.rubber, {});
  for (const z of [0.27, 0.63]) {
    // The rod's shadow, thrown outwards, and the guides that hold the rod.
    slab([z + 0.03, z + 0.095], [0.09, 1.83], [0.046, 0.046], paint['rod-shadow'], { alpha: 0.42 });
    for (const y of [0.42, 1.36]) {
      slab([z - 0.05, z + 0.05], [y, y + 0.05], [0.06, 0.06], paint.guide);
      slab([z - 0.05, z + 0.05], [y - 0.018, y], [0.06, 0.06], paint['guide-under'], {});
    }
  }
  return faces;
}

/** Towards the middle of its door's far side: the way a locked rod's arms point. */
const inward = (z: number) => (z < 0 ? 1 : -1);

/** The brackets on the frame, at both ends of each rod, that its hooks sit in. */
function keepers(paint: CellPaint): Face[] {
  return RODS.flatMap((z) => {
    const way = inward(z);
    const block = (from: number, to: number, y: number, Y: number, out: number, color: string): Face => ({
      points: across(DOOR - out, y, Y, z + from * way, z + to * way),
      color,
    });
    return (
      [
        [0.055, 0.17],
        [1.75, 1.73],
      ] as const
    ).flatMap(([y, lip]) => [
      block(0.045, 0.16, y, y + 0.11, 0.09, paint['keeper-mouth']),
      block(0.045, 0.16, lip, lip + 0.02, 0.13, paint.keeper),
      block(0.14, 0.16, y, y + 0.115, 0.13, paint['keeper-side']),
    ]);
  });
}

export interface Cell {
  shell: Face[];
  doors: Record<-1 | 1, Face[]>;
  keepers: Face[];
}

/** Everything but the locks' rods. */
export function cell(paint: CellPaint): Cell {
  return {
    shell: [...floorAndCeiling(paint), ...wall(-1, paint), ...wall(1, paint), ...frame(paint)],
    doors: { [-1]: door(-1, paint), 1: door(1, paint) },
    keepers: keepers(paint),
  };
}

const ROD = 0.024;
/** The rods' own axis, in front of the doors. */
const AXIS = DOOR - 0.095;
/** Where the arms start: the rod's near side. */
export const NEAR_SIDE = AXIS - ROD;
/** How far a handle reaches: short enough that a turned one clears its locked neighbor. */
export const HANDLE = 0.175;
/** How far a lock turns. */
export const TURN = (140 * Math.PI) / 180;
/** How bright each strip of the round rod is, across it. */
const ROUND = [0.42, 0.68, 0.92, 1, 0.8];

/** A lock's rod at `z`: what stays in place, and the four arms that swing with it (a grip, the handle, two hooks). */
export function rod(
  z: number,
  state: 'locked' | 'open',
  paint: CellPaint,
): { fixed: Face[]; arms: Face[][] } {
  const way = inward(z);
  const around = (i: number): [number, number] => {
    const angle = (-1 + (2 * i) / ROUND.length) * (Math.PI / 2);
    return [AXIS - Math.cos(angle) * ROD, z + Math.sin(angle) * ROD * way];
  };
  const fixed = ROUND.map((share, i): Face => {
    const [[x, near], [X, far]] = [around(i), around(i + 1)];
    return {
      points: standing(x, X, 0.06, 1.85, near, far),
      color: mix(paint.dark, paint[`${state}-rod`], share),
      fade: 'wall',
    };
  });
  /** A bar `from` one distance `to` another off the axis, as thick as `thick`. */
  const arm = (from: number, to: number, y: number, Y: number, thick: number, color: string): Face[] => {
    const at = (off: number, out: number, height: number): Point => [NEAR_SIDE - out, height, z + off * way];
    const face = (out: number, high: number): Corners => [
      at(from, out, y),
      at(to, out, y),
      at(to, out, high),
      at(from, out, high),
    ];
    return [
      {
        points: [at(from, 0, Y), at(to, 0, Y), at(to, thick, Y), at(from, thick, Y)],
        color: mix(color, paint.shine, 0.3),
      },
      {
        points: [at(to, 0, y), at(to, thick, y), at(to, thick, Y), at(to, 0, Y)],
        color: mix(paint.dark, color, 0.6),
      },
      { points: face(thick, Y), color: mix(paint.dark, color, 0.93) },
      { points: face(thick + 0.001, y + (Y - y) * 0.28), color: mix(paint.dark, color, 0.68) },
    ];
  };
  const [handle, hook] = [paint[`${state}-handle`], paint[`${state}-hook`]];
  return {
    fixed,
    arms: [
      arm(-0.035, 0.03, 0.79, 0.9, 0.02, hook),
      arm(0.02, HANDLE, 0.815, 0.87, 0.028, handle),
      arm(0, 0.1, 0.085, 0.15, 0.02, hook),
      arm(0, 0.1, 1.755, 1.82, 0.02, hook),
    ],
  };
}

/** An open lock, its arms swung round. */
export function openRod(z: number, paint: CellPaint): Face[] {
  const { fixed, arms } = rod(z, 'open', paint);
  const way = inward(z);
  const [cos, sin] = [Math.cos(TURN), Math.sin(TURN)];
  const swing = ([x, y, at]: Point): Point => {
    const [out, off] = [x - AXIS, (at - z) * way];
    return [AXIS + out * cos - off * sin, y, z + (out * sin + off * cos) * way];
  };
  return [
    ...fixed,
    ...arms.flat().map((face): Face => {
      const [a, b, c, d] = face.points;
      return { ...face, points: [swing(a), swing(b), swing(c), swing(d)] };
    }),
  ];
}

/** A face with a fade is cut into this many strips, so its corners can carry the light. */
const STRIPS = 8;

/** The faces as triangles for 3D: three corners each, with the lamp's light in their colors. */
export function triangles(
  faces: readonly Face[],
  paint: Pick<CellPaint, 'dark'>,
): { at: Point; color: string; alpha: number }[] {
  const between = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  return faces.flatMap(({ points: [a, b, c, d], color, fade, alpha = 1 }) => {
    const strips = fade === undefined ? 1 : STRIPS;
    const corner = (at: Point) => ({
      at,
      alpha,
      color:
        fade === undefined ? color : mix(paint.dark, color, light[fade](fade === 'wall' ? at[1] : at[0])),
    });
    return Array.from({ length: strips }, (_, i) => {
      const [t, u] = [i / strips, (i + 1) / strips];
      const [p, q, r, s] =
        fade === 'wall'
          ? [between(a, d, t), between(b, c, t), between(b, c, u), between(a, d, u)]
          : [between(a, b, t), between(a, b, u), between(d, c, u), between(d, c, t)];
      return [p, q, r, p, r, s].map(corner);
    }).flat();
  });
}
