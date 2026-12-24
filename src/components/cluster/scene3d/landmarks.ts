import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';

import type { ClusterNode } from '@/lib/content/cluster';
import type { Landmark } from '@/lib/content/landmarks';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { DECK, ISLAND } from '@/lib/scene/places';

import { createKit, readPaint } from './bay-kit';
import { buildGroups, type Groups } from './groups';

import type { SceneObjects } from './build';
import type { Part } from './geometry';
import type { Object3D, WebGLRenderer } from 'three';

/**
 * What each island was (stage-8 #343, ADR 0014 rule 15): a landmark behind its yard, what a quay has around it, the
 * lighthouse's railing, and from above the lines around the kinds. A lazy chunk that loads once the harbor shows, and
 * fades in. Nothing on an island looks like a container, and nothing is red, which means failing.
 */

/** Their tokens are `--scene-<name>` (tokens.css). */
export const LANDMARK_COLORS = [
  'lighthouse-cream',
  'lighthouse-iron',
  'lighthouse-brick',
  'gold',
  'group-line',
  'group-fill',
  'port-dark',
  'port-metal',
  'port-lamp',
  'mark-window',
  'mark-white',
  'mark-steel',
  'mark-cream',
  'campus-brick',
  'campus-brick-dark',
  'campus-slate',
  'campus-wood',
  'campus-bench',
  'campus-board',
  'campus-hand',
  'campus-chalk',
  'gate-wall',
  'gate-lane',
  'gate-line',
  'gate-glass',
  'gate-signal',
  'gate-bar',
  'lab-teal',
  'lab-roof',
  'lab-screen',
  'lab-window',
  'lab-pulse',
  'lab-ring',
  'lab-dot',
  'shop-wall',
  'shop-roof',
  'shop-beam',
  'shop-bench',
  'shop-water',
  'shop-grass',
  'past-stone',
  'past-stone-light',
  'past-stone-dark',
  'past-roof',
  'past-dome',
  'past-palm',
  'past-palm-trunk',
  'past-window',
  'past-lamp',
] as const;
type Paint = (typeof LANDMARK_COLORS)[number];

/** A part painted with a color's name. */
type Painted = Omit<Part, 'color'> & { color: Paint };

interface Drawing {
  solid: Painted[];
  /** Gives its own light. */
  lit: Painted[];
  /** At most one small, slow thing (ADR 0014 rule 15): drawn around `at`, moved on by `step` to where it is by `time`. */
  moving?: {
    at: Vec3;
    solid: Painted[];
    lit: Painted[];
    step: (thing: Object3D, time: number) => void;
  };
}

/** Everything stands on the ground around the island's middle, with the yard in front, at +z. */
const Y = DECK;
/** A box on the ground, or `y` over it. */
const box = (
  color: Paint,
  [x, z]: readonly [number, number],
  [w, h, d]: readonly [number, number, number],
  y = 0,
  turn = 0,
): Painted => ({
  geometry: new BoxGeometry(w, h, d),
  color,
  at: [x, Y + y + h / 2, z],
  turn: [0, turn, 0],
});
const round = (
  color: Paint,
  [x, z]: readonly [number, number],
  [top, bottom, h]: readonly [number, number, number],
  y = 0,
  sides = 10,
): Painted => ({
  geometry: new CylinderGeometry(top, bottom, h, sides),
  color,
  at: [x, Y + y + h / 2, z],
});
const ball = (color: Paint, [x, y, z]: Vec3, r: number): Painted => ({
  geometry: new SphereGeometry(r, 8, 6),
  color,
  at: [x, Y + y, z],
});
/** A round face that looks to the front. */
const disc = (color: Paint, [x, y, z]: Vec3, r: number, sides: number, thick = 0.06): Painted => ({
  geometry: new CylinderGeometry(r, r, thick, sides).rotateX(Math.PI / 2),
  color,
  at: [x, Y + y, z],
});
/** A gable roof along x: a prism of three sides, `h` high from `y`. */
const roof = (
  color: Paint,
  [x, z]: readonly [number, number],
  [w, h, d]: readonly [number, number, number],
  y: number,
): Painted => ({
  // Its triangle is 1.5 high and √3 wide, from half a unit under its middle.
  geometry: new CylinderGeometry(1, 1, w, 3, 1)
    .rotateX(-Math.PI / 2)
    .rotateY(Math.PI / 2)
    .translate(0, 0.5, 0)
    .scale(1, h / 1.5, d / Math.sqrt(3)),
  color,
  at: [x, Y + y, z],
});
const times = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));

const palm = (at: readonly [number, number], h: number): Painted[] => [
  round('past-palm-trunk', at, [0.12, 0.2, h], 0, 5),
  ...times(6, (i): Painted => ({
    geometry: new ConeGeometry(0.32, 2, 4).rotateX(Math.PI / 2 + 0.45).translate(0, -0.25, 1),
    color: 'past-palm',
    at: [at[0], Y + h, at[1]],
    turn: [0, (i * Math.PI) / 3, 0],
  })),
];

/** A brick hall with a clock tower, and a class in the open air. */
const campus = (): Drawing => ({
  solid: [
    box('campus-brick', [-1.4, -7], [9.4, 4.4, 4.2]),
    box('mark-cream', [-1.4, -7], [9.6, 0.35, 4.4]),
    box('mark-cream', [-1.4, -7], [9.7, 0.25, 4.5], 4.3),
    roof('campus-slate', [-1.4, -7], [9.8, 2, 4.9], 4.55),
    box('campus-brick-dark', [4.7, -6.6], [2.7, 8.2, 2.7]),
    box('mark-cream', [4.7, -6.6], [3, 0.3, 3], 8.2),
    box('campus-brick', [4.7, -6.6], [2.1, 1.2, 2.1], 8.5),
    {
      geometry: new ConeGeometry(1.9, 2.4, 4),
      color: 'campus-slate',
      at: [4.7, Y + 10.9, -6.6],
      turn: [0, Math.PI / 4, 0],
    },
    // The class: a board, and rows of benches in front of it.
    box('campus-wood', [-8, -5.3], [3, 1.9, 0.25], 0.8, 0.3),
    box('campus-board', [-7.96, -5.16], [2.6, 1.45, 0.12], 1.02, 0.3),
    ...times(3, (i) => box('campus-bench', [-7.7 + i * 0.3, -3.9 + i * 0.95], [2.9, 0.3, 0.5], 0, 0.3)),
  ],
  lit: [
    ...times(10, (i) =>
      box('mark-window', [-4.9 + (i % 5) * 1.75, -4.83], [0.8, 1.05, 0.08], 0.95 + Math.floor(i / 5) * 1.9),
    ),
    box('mark-window', [4.7, -5.24], [1, 1.9, 0.08], 0.2),
    disc('port-lamp', [4.7, 6.7, -5.2], 0.85, 20, 0.1),
    box('campus-hand', [4.7, -5.12], [0.1, 0.6, 0.04], 6.7),
    box('campus-hand', [4.92, -5.12], [0.5, 0.1, 0.04], 6.65),
    ...times(3, (i) =>
      box('campus-chalk', [-8.2 + i * 0.12, -5.02], [1.5 - i * 0.35, 0.09, 0.06], 2 - i * 0.32, 0.3),
    ),
  ],
});

/** How long the gate stays shut, moves, stays open, and moves back, in seconds. */
const GATE = { stays: 6, moves: 1.6, up: 1.25 };
/** A control tower, and the gate it opens and shuts for releases. */
const gate = (): Drawing => ({
  solid: [
    box('gate-wall', [-3.6, -7], [5.4, 2.4, 4]),
    box('mark-steel', [-3.6, -7], [5.7, 0.25, 4.3], 2.4),
    round('mark-white', [-3.6, -7], [1.15, 1.6, 6.6], 2.4, 12),
    round('mark-steel', [-3.6, -7], [2.5, 1.5, 0.7], 8, 12),
    round('mark-steel', [-3.6, -7], [2.7, 2.7, 0.3], 10.1, 12),
    round('mark-white', [-3.6, -7], [0.06, 0.1, 2], 10.4, 5),
    // The lane, between two posts.
    box('gate-lane', [3.6, -5.6], [3.4, 0.06, 8.4], 0.02),
    ...[-3.2, -5.2, -7.2, -9].map((z) => box('gate-line', [3.6, z], [0.18, 0.04, 0.9], 0.07)),
    box('mark-white', [1.4, -4.6], [0.8, 2.1, 0.8]),
    box('mark-white', [5.9, -4.6], [0.5, 1.5, 0.5]),
    box('mark-steel', [6.9, -7.6], [1.8, 1.9, 2.2]),
  ],
  lit: [
    round('gate-glass', [-3.6, -7], [2.45, 2.3, 1.4], 8.7, 12),
    ...times(3, (i) => box('mark-window', [-5.2 + i * 1.6, -4.96], [0.8, 0.8, 0.08], 0.9)),
    ball('gate-signal', [-3.6, 12.5, -7], 0.2),
    box('gate-signal', [6.9, -6.46], [0.7, 0.6, 0.06], 0.9),
  ],
  moving: {
    at: [1.4, Y + 1.75, -4.1],
    solid: times(5, (i): Painted => ({
      geometry: new BoxGeometry(0.9, 0.28, 0.2),
      color: i % 2 ? 'mark-cream' : 'gate-bar',
      at: [0.45 + i * 0.9, 0, 0],
    })),
    lit: [ball('gate-signal', [4.5, -Y, 0.1], 0.16)],
    step: (bar, time) => {
      const { stays, moves, up } = GATE;
      const t = time % (2 * (stays + moves));
      const open =
        t < stays + moves ? Math.max(0, t - stays) / moves : 1 - Math.max(0, t - 2 * stays - moves) / moves;
      bar.rotation.z = up * open * open * (3 - 2 * open);
    },
  },
});

/** The line on the lab's screen, from its middle. */
const PULSE = [
  [-3, 0],
  [-1.6, 0],
  [-1.2, 0.35],
  [-0.8, 0],
  [-0.4, -0.3],
  [0, 1],
  [0.4, -0.75],
  [0.8, 0],
  [1.4, 0.3],
  [1.8, 0],
  [3, 0],
] as const;
const SCREEN: Vec3 = [-1.8, Y + 5.55, -6.3];
/** An imaging lab with a scanner ring, and a pulse on its screen. */
const lab = (): Drawing => ({
  solid: [
    box('mark-white', [-1.8, -7.4], [9, 3.4, 4.4]),
    box('lab-teal', [-1.8, -7.4], [9.1, 0.45, 4.5], 2.7),
    box('lab-roof', [-1.8, -7.4], [9.3, 0.25, 4.7], 3.4),
    box('lab-screen', [-1.8, -6.6], [7.2, 3, 0.35], 4.1),
    box('port-metal', [-4.4, -6.9], [0.25, 0.6, 0.25], 3.6),
    box('port-metal', [0.8, -6.9], [0.25, 0.6, 0.25], 3.6),
    // The scanner: a ring on a foot, and the table that slides into it.
    {
      geometry: new TorusGeometry(1.7, 0.62, 8, 18),
      color: 'mark-white',
      at: [5.4, Y + 2.45, -5],
      turn: [0, -0.35, 0],
    },
    box('port-metal', [5.4, -5], [2.8, 0.7, 1.7], 0, -0.35),
    box('lab-teal', [4.75, -3.2], [1, 0.22, 4], 1.35, -0.35),
    box('port-metal', [4.4, -2.3], [0.6, 1.35, 0.8], 0, -0.35),
  ],
  lit: [
    ...times(4, (i) => box('lab-window', [-5 + i * 1.7, -5.18], [1.1, 1, 0.08], 1)),
    box('mark-window', [1.7, -5.18], [1, 1.9, 0.08], 0.2),
    {
      geometry: new TorusGeometry(1.2, 0.07, 4, 20),
      color: 'lab-ring',
      at: [5.6, Y + 2.45, -4.45],
      turn: [0, -0.35, 0],
    },
    ...PULSE.slice(1).map(([x, y], i): Painted => {
      const [fx, fy] = PULSE[i] ?? [0, 0];
      return {
        geometry: new BoxGeometry(Math.hypot(x - fx, y - fy) + 0.06, 0.11, 0.05),
        color: 'lab-pulse',
        at: [SCREEN[0] + (x + fx) / 2, SCREEN[1] + (y + fy) / 2, SCREEN[2] - 0.08],
        turn: [0, 0, Math.atan2(y - fy, x - fx)],
      };
    }),
  ],
  moving: {
    at: SCREEN,
    solid: [],
    lit: [{ geometry: new SphereGeometry(0.2, 8, 6), color: 'lab-dot' }],
    step: (dot, time) => {
      const x = ((time * 1.5) % 6) - 3;
      const next = Math.max(
        1,
        PULSE.findIndex(([at]) => at >= x),
      );
      const [ax, ay] = PULSE[next - 1] ?? [0, 0];
      const [bx, by] = PULSE[next] ?? [0, 0];
      dot.position.set(SCREEN[0] + x, SCREEN[1] + ay + ((by - ay) * (x - ax)) / (bx - ax || 1), SCREEN[2]);
    },
  },
});

/** A workshop, and on its bench a model of this harbor. */
const workshop = (): Drawing => ({
  solid: [
    box('shop-wall', [-2.4, -7.2], [7, 3.4, 4.6]),
    roof('shop-roof', [-2.4, -7.2], [7.8, 2.6, 5.6], 3.4),
    box('shop-beam', [-4.6, -8], [0.9, 6.4, 0.9]),
    box('shop-beam', [-2.4, -4.85], [7.2, 0.25, 0.2], 2.6),
    // The bench, with water, four islands, and a lighthouse.
    box('shop-bench', [4.4, -4.6], [5, 0.25, 3.6], 1.1),
    ...times(4, (i) => box('shop-beam', [i % 2 ? 6.6 : 2.2, i < 2 ? -6.1 : -3.1], [0.25, 1.1, 0.25])),
    box('shop-water', [4.4, -4.6], [4.5, 0.1, 3.1], 1.35),
    ...(
      [
        [3, -5.4],
        [5.8, -5.3],
        [3, -3.8],
        [5.9, -3.9],
      ] as const
    ).map((at) => round('shop-grass', at, [0.42, 0.5, 0.2], 1.45, 6)),
    box('lab-ring', [3, -5.4], [0.36, 0.2, 0.22], 1.65),
    box('gate-bar', [5.8, -5.3], [0.36, 0.2, 0.22], 1.65),
    box('campus-chalk', [5.9, -3.9], [0.36, 0.2, 0.22], 1.65),
    round('lighthouse-cream', [4.4, -4.6], [0.14, 0.24, 1.2], 1.4, 8),
    round('lighthouse-brick', [4.4, -4.6], [0.19, 0.19, 0.24], 1.9, 8),
    box('shop-beam', [6.4, -8], [1.5, 1.5, 1.5]),
    box('shop-bench', [6.1, -7.8], [1, 1, 1], 1.5, 0.4),
  ],
  lit: [
    box('mark-window', [-3.6, -4.86], [2.6, 1.6, 0.08], 0.8),
    box('mark-window', [-0.4, -4.86], [1.3, 2.3, 0.08], 0.1),
    ball('port-lamp', [4.4, 2.75, -4.6], 0.2),
    ...times(7, (i) =>
      ball('mark-window', [1.2 + i * 0.95, 3.5 - Math.sin((i * Math.PI) / 6) * 0.7, -5 + i * 0.1], 0.12),
    ),
  ],
});

/** An old college with arches and a dome, under palms. */
const college = (): Drawing => ({
  solid: [
    box('past-stone', [0, -7], [11, 3.6, 3.4]),
    box('past-stone-light', [0, -7], [11.4, 0.3, 3.8], 3.6),
    box('past-stone', [0, -6.8], [3.4, 5.4, 3.8]),
    round('past-stone', [0, -6.8], [1.5, 1.5, 0.8], 5.4, 12),
    {
      geometry: new SphereGeometry(1.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      color: 'past-dome',
      at: [0, Y + 6.2, -6.8],
    },
    round('past-stone-light', [0, -6.8], [0.05, 0.12, 1.1], 7.7, 5),
    ...[-4.7, -3.3, -2.1, 2.1, 3.3, 4.7].flatMap((x) => [
      box('past-stone-dark', [x, -5.27], [0.8, 1.7, 0.06], 0.2),
      disc('past-stone-dark', [x, 1.9, -5.27], 0.4, 12),
    ]),
    ...palm([-7.4, -4.6], 4.6),
    ...palm([7.3, -5.4], 5.2),
    ...palm([-6.6, -8.4], 5.6),
  ],
  lit: [
    box('past-window', [0, -4.87], [1.1, 2, 0.06], 0.2),
    ...[-4.1, 4.1].map((x) => box('past-window', [x, -5.27], [0.5, 0.6, 0.06], 2.6)),
  ],
});

/** A shed with one lamp. */
const shed = (): Drawing => ({
  solid: [
    box('past-stone', [0, -6], [4.6, 2.5, 3.2]),
    roof('past-roof', [0, -6], [5.2, 1.6, 3.9], 2.5),
    box('past-stone-dark', [0.9, -4.38], [1.1, 1.8, 0.06]),
    round('past-roof', [-3.4, -4.6], [0.08, 0.12, 3.2], 0, 5),
  ],
  lit: [ball('past-lamp', [-3.4, 3.3, -4.6], 0.28)],
});

/** For a job that picked none: the harbor's office. */
const office = (): Drawing => ({
  solid: [box('gate-wall', [0, -6.5], [6, 3, 3.6]), box('mark-steel', [0, -6.5], [6.3, 0.25, 3.9], 3)],
  lit: times(3, (i) => box('mark-window', [-1.8 + i * 1.8, -4.68], [0.9, 0.9, 0.06], 1.1)),
});

const DRAWINGS: Record<Landmark, () => Drawing> = { campus, gate, lab, workshop, college, shed, office };

/** Around the quay, whose wall and floor are in the scene (`islands.ts`): fenders, bollards, and two floodlights. */
const port = (past: boolean): Drawing => ({
  solid: [
    ...times(5, (i) => box('port-dark', [-9 + i * 4.5, 9.4], [0.7, 1.3, 0.35], -1.7)),
    ...times(5, (i) => round('port-dark', [-7.4 + i * 4.5, 8.7], [0.2, 0.26, 0.5], 0.15, 6)),
    ...(past ? [] : [-10.2, 10.2]).flatMap((x) => [
      round('port-metal', [x, 8], [0.09, 0.15, 6.4], 0, 5),
      box('port-dark', [x, 7.9], [1.3, 0.5, 0.4], 6.3),
    ]),
  ],
  lit: (past ? [] : [-10.2, 10.2]).map((x) => box('port-lamp', [x, 8.12], [1.1, 0.34, 0.06], 6.38)),
});

/** The lighthouse's gallery and lamp room, in its own units: a railing, the window's bars, and a gold ring over them. */
const gallery = (): Painted[] => {
  const ring = (color: Paint, r: number, tube: number, y: number): Painted => ({
    geometry: new TorusGeometry(r, tube, 4, 16).rotateX(Math.PI / 2),
    color,
    at: [0, y, 0],
  });
  const around = (count: number, r: number, y: number, make: () => Omit<Painted, 'at' | 'turn'>) =>
    times(count, (i): Painted => {
      const angle = (i * 2 * Math.PI) / count;
      return { ...make(), at: [Math.sin(angle) * r, y, Math.cos(angle) * r], turn: [0, angle, 0] };
    });
  return [
    ...around(12, 2.02, 15.3, () => ({
      geometry: new CylinderGeometry(0.045, 0.045, 1.1, 5),
      color: 'lighthouse-cream',
    })),
    ring('lighthouse-cream', 2.02, 0.06, 15.85),
    ring('lighthouse-cream', 2.02, 0.04, 15.35),
    ...around(8, 1.2, 15.8, () => ({ geometry: new BoxGeometry(0.1, 2.1, 0.1), color: 'lighthouse-iron' })),
    ring('lighthouse-iron', 1.2, 0.06, 15.8),
    ring('gold', 1.74, 0.08, 16.86),
  ];
};

export type LandmarkPaint = Record<Paint, string>;

export interface Landmarks {
  /** From above, the lines around the kinds, and where their tags go. */
  groups: Groups;
  /** What it adds, for its shaders to be made before it shows. */
  parts: readonly Object3D[];
  show: () => void;
  /** How much of it shows, from 0 to 1. */
  fade: (share: number) => void;
  /** Moves the gate and the pulse on by this many seconds, none under reduced motion. */
  step: (dt: number) => void;
  dispose: () => void;
}

type Harbor = Pick<SceneObjects, 'nodes' | 'components' | 'cluster' | 'glow' | 'onLand'>;

export function buildLandmarks(
  layout: SceneLayout,
  nodes: readonly Pick<ClusterNode, 'name' | 'role' | 'landmark'>[],
  objects: Harbor,
  paint: LandmarkPaint,
  shadows: boolean,
): Landmarks {
  const kit = createKit({ paint, glow: objects.glow, onLand: objects.onLand });
  const solid = kit.solid({ vertexColors: true, roughness: 0.75 });
  const lit = kit.fades(new MeshBasicMaterial({ vertexColors: true }));
  const add = (to: Object3D, parts: readonly Painted[], own: typeof solid | typeof lit = solid) => {
    if (parts.length === 0) return;
    const mesh = kit.mesh(
      parts.map((part) => ({ ...part, color: paint[part.color] })),
      own,
    );
    mesh.castShadow = mesh.receiveShadow = shadows && own === solid;
    // A click never goes through it to what's behind (`pick.ts`).
    mesh.userData.solid = true;
    to.add(mesh);
    return mesh;
  };
  const steps: ((time: number) => void)[] = [];
  const places: [parent: Object3D | undefined, part: Object3D][] = [];
  const picked = new Map(nodes.map(({ name, landmark }) => [name, landmark]));
  for (const { name, cordoned, radius, front } of layout.nodes) {
    const { solid: own, lit: lights, moving } = DRAWINGS[picked.get(name) ?? 'office']();
    const quay = port(cordoned);
    const group = new Group();
    add(group, [...quay.solid, ...own]);
    add(group, [...quay.lit, ...lights], lit);
    if (moving) {
      const thing = new Group();
      thing.position.set(...moving.at);
      const bar = add(thing, moving.solid);
      // The shadows are drawn only when something of the harbor's moves, so its own would lag behind.
      if (bar) bar.castShadow = false;
      add(thing, moving.lit, lit);
      group.add(thing);
      steps.push((time) => {
        moving.step(thing, time);
      });
    }
    // A past island is smaller, and all on it shrinks to its ground.
    const scale = radius / ISLAND;
    group.scale.setScalar(scale);
    group.position.y = DECK * (1 - scale);
    group.rotation.y = front;
    places.push([objects.nodes.get(name), group]);
  }

  const room = new Group();
  const railing = add(room, gallery());
  // The lighthouse picks and is measured by what the scene has of it.
  if (railing) {
    railing.raycast = () => undefined;
    railing.userData.decor = true;
  }
  places.push([objects.components.get('kube-apiserver-control-plane'), room]);

  const groups = buildGroups(
    layout,
    nodes,
    { line: paint['group-line'], fill: paint['group-fill'] },
    kit.own,
  );
  places.push([objects.cluster, groups.group]);

  let time = 0;
  const step = (dt: number) => {
    time += dt;
    for (const move of steps) move(time);
  };
  step(0);
  return {
    groups,
    parts: places.map(([, part]) => part),
    show: () => {
      for (const [parent, part] of places) parent?.add(part);
    },
    fade: (share) => {
      kit.shown.value = share;
    },
    step,
    dispose: () => {
      for (const [, part] of places) part.removeFromParent();
      kit.dispose();
    },
  };
}

/** Draws them for a harbor that shows, with their shaders ready. */
export async function raiseLandmarks({
  layout,
  nodes,
  objects,
  renderer,
  camera,
  canvas,
  shadows,
}: {
  layout: SceneLayout;
  nodes: readonly ClusterNode[];
  objects: Harbor & Pick<SceneObjects, 'scene'>;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
  camera: Parameters<WebGLRenderer['compileAsync']>[1];
  canvas: Element;
  shadows: boolean;
}): Promise<Landmarks> {
  const built = buildLandmarks(layout, nodes, objects, readPaint(canvas, LANDMARK_COLORS), shadows);
  try {
    await Promise.all(built.parts.map((part) => renderer.compileAsync(part, camera, objects.scene)));
  } catch (error) {
    built.dispose();
    throw error;
  }
  return built;
}
