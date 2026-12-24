import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  OctahedronGeometry,
  SphereGeometry,
  type BufferGeometry,
} from 'three';

import type { Landmark } from '@/lib/content/landmarks';
import type { Vec3 } from '@/lib/scene/layout';
import { DECK } from '@/lib/scene/places';

import type { Paint, Painted } from './landmark-kit';

/**
 * What fills an island around its landmark and its quay (stage-8 #343, ADR 0014 rule 15): low things on the lawn in
 * front, so the landmark stays clear, and tall ones behind the containers. Drawn for an island whose quay is to the
 * right of its front, and mirrored with `side`, in the units of an island of the usual size.
 */

type Spot = readonly [x: number, z: number];
type Size = readonly [w: number, h: number, d: number];
interface How {
  /** How high over the ground. */
  y?: number;
  turn?: number;
  lit?: boolean;
}

/** From the pier to the landmark's door. */
export const PATH: readonly Spot[] = [
  [7, 13],
  [1, 11.3],
  [-4, 6.5],
  [-5.6, -2.2],
];
export const PATH_WIDTH = 1.5;
/** A release goes from the gate to the pier; the gate isn't mirrored, so where its lane comes out depends on the side. */
export const laneOf = (side: number): readonly Spot[] => {
  const gate = -6.5 + 3.6 * side;
  return [
    [gate, -2.3],
    [gate - 0.2, 4],
    [-3, 9.2],
    [2, 11.6],
    [7, 13],
  ];
};
export const LANE_WIDTH = 3;

/** Where something is this share of the way along, and the way it faces there. */
function along(way: readonly Spot[], share: number): { at: Spot; turn: number } {
  const legs = way.slice(1).map((to, i) => {
    const from = way[i] ?? to;
    return { from, to, long: Math.hypot(to[0] - from[0], to[1] - from[1]) };
  });
  let left = share * legs.reduce((sum, leg) => sum + leg.long, 0);
  for (const { from, to, long } of legs) {
    if (left <= long) {
      const at = (i: 0 | 1) => from[i] + ((to[i] - from[i]) * left) / long;
      return { at: [at(0), at(1)], turn: Math.atan2(to[0] - from[0], to[1] - from[1]) };
    }
    left -= long;
  }
  return { at: way.at(-1) ?? [0, 0], turn: 0 };
}

function tools(side: number) {
  const parts: { solid: Painted[]; lit: Painted[] } = { solid: [], lit: [] };
  /** Any shape around a spot, `y` over the ground. */
  const put = (color: Paint, [x, z]: Spot, geometry: BufferGeometry, { y = 0, turn = 0, lit }: How = {}) => {
    parts[lit ? 'lit' : 'solid'].push({
      geometry,
      color,
      at: [x * side, DECK + y, z],
      turn: [0, turn * side, 0],
    });
  };
  const box = (color: Paint, at: Spot, [w, h, d]: Size, how: How = {}) => {
    put(color, at, new BoxGeometry(w, h, d), { ...how, y: (how.y ?? 0) + h / 2 });
  };
  const rod = (color: Paint, at: Spot, [top, bottom, h]: Size, y = 0, sides = 6) => {
    put(color, at, new CylinderGeometry(top, bottom, h, sides), { y: y + h / 2 });
  };
  const cone = (color: Paint, at: Spot, [r, h]: Spot, y = 0, sides = 5, lit = false) => {
    put(color, at, new ConeGeometry(r, h, sides), { y: y + h / 2, lit });
  };
  const bulb = (color: Paint, at: Spot, y: number, r: number) => {
    put(color, at, new OctahedronGeometry(r, r < 0.3 ? 0 : 1), { y, lit: true });
  };
  /** The half of a ball that is under its rim, as a boat's hull is. */
  const bowl = (color: Paint, at: Spot, [w, h, d]: Size, y: number, turn: number) => {
    const half = new SphereGeometry(1, 8, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    put(color, at, half.scale(w, h, d), { y, turn });
  };
  /** An oval, flat on the ground. */
  const oval = (color: Paint, at: Spot, [w, h, d]: Size, y: number, turn: number, sides = 12) => {
    put(color, at, new CylinderGeometry(1, 1, h, sides).scale(w, 1, d), { y, turn });
  };
  /** A strip over the ground through all of these spots. */
  const strip = (color: Paint, way: readonly Spot[], width: number, y = 0.03) => {
    way.slice(1).forEach(([x, z], i) => {
      const [fx, fz] = way[i] ?? [x, z];
      const long = Math.hypot(x - fx, z - fz) + width / 2;
      put(color, [(x + fx) / 2, (z + fz) / 2], new BoxGeometry(width, 0.08, long), {
        y,
        turn: Math.atan2(x - fx, z - fz),
      });
    });
  };
  const lamp = (at: Spot) => {
    rod('ground-metal', at, [0.06, 0.1, 2.3], 0, 5);
    bulb('ship-window', at, 2.45, 0.22);
  };
  const bench = (at: Spot, turn: number) => {
    box('shop-bench', at, [2, 0.14, 0.6], { y: 0.4, turn });
    box('past-roof', at, [1.5, 0.4, 0.3], { turn });
  };
  const shrub = (at: Spot, r: number, color: Paint = 'leaf') => {
    put(color, at, r < 0.5 ? new SphereGeometry(r, 5, 3) : new SphereGeometry(r, 6, 4), { y: r * 0.55 });
  };
  return { parts, put, box, rod, cone, bulb, bowl, oval, strip, lamp, bench, shrub };
}
type Tools = ReturnType<typeof tools>;

/** The husky, Northeastern's, on its plinth: it sits and looks to the front. */
function husky({ box, cone }: Tools, [x, z]: Spot) {
  const part = (color: Paint, [dx, y, dz]: Vec3, size: Size, lit = false) => {
    box(color, [x + dx, z + dz], size, { y, lit });
  };
  part('lighthouse-rim', [0, 0, 0], [2, 0.8, 1.5]);
  part('mark-cream', [0, 0.8, 0], [2.2, 0.16, 1.7]);
  part('ground-metal', [0, 0.96, -0.45], [0.8, 0.55, 0.7]);
  part('ground-metal', [0, 1.5, -0.15], [0.7, 0.75, 1]);
  part('tank-band', [0, 0.96, 0.3], [0.5, 1.15, 0.35]);
  part('ground-metal', [0, 2.2, 0.35], [0.72, 0.62, 0.62]);
  part('tank-band', [0, 2.22, 0.72], [0.42, 0.34, 0.4]);
  part('port-dark', [0, 2.42, 0.94], [0.14, 0.12, 0.06]);
  part('tank-band', [0, 1.1, -0.95], [0.24, 0.75, 0.24]);
  for (const dx of [-0.22, 0.22]) {
    cone('ground-metal', [x + dx, z + 0.3], [0.17, 0.42], 2.8, 4);
    part('ground-signal', [dx * 0.7, 2.62, 0.68], [0.09, 0.09, 0.05], true);
  }
}

/** A class in the open air, for the teaching assistantship, the husky, and the library behind the containers. */
function campus(kit: Tools) {
  const { box, rod, lamp, bench, shrub } = kit;
  const turn = 0.25;
  box('trunk', [-10.6, 1.4], [3.4, 2, 0.25], { y: 0.7, turn });
  box('campus-board', [-10.57, 1.55], [3, 1.55, 0.12], { y: 0.92, turn });
  [1.5, 1.1, 0.7].forEach((w, i) => {
    box('campus-chalk', [-10.8, 1.64], [w, 0.09, 0.05], { y: 2.1 - i * 0.35, turn, lit: true });
    box('ground-timber', [-9.9 + i * 0.35, 4 + i * 1.35], [3.4 + i * 0.4, 0.32, 0.55], { turn });
  });
  husky(kit, [-3.9, 10.6]);
  box('ground-library', [5.4, -9.2], [7.4, 3.6, 3.6]);
  box('mark-cream', [5.4, -9.2], [7.7, 0.35, 3.9], { y: 3.6 });
  box('mark-cream', [5.4, -7], [6.8, 0.4, 0.9], { y: 3.4 });
  box('ground-path', [5.4, -6.7], [6.8, 0.2, 1.6]);
  for (let i = 0; i < 5; i++) rod('mark-cream', [2.6 + i * 1.4, -7], [0.18, 0.22, 3.4]);
  for (let i = 0; i < 4; i++)
    box('mark-window', [3.3 + i * 1.4, -7.38], [0.8, 1.7, 0.06], { y: 0.9, lit: true });
  lamp([-6.4, 4.6]);
  lamp([-1.4, 11.8]);
  bench([-7.4, 9.2], 0.5);
  shrub([-7, 0.4], 0.8);
  shrub([-2.6, 0.2], 0.9);
}

/** The gate's lane to the pier, with agents that carry parts along it, the switch that pauses merges, and a radar. */
function gate({ put, box, rod, bulb, strip, shrub }: Tools, side: number) {
  const lane = laneOf(side);
  strip('ground-lane', lane, LANE_WIDTH);
  strip('mark-cream', lane, 0.16, 0.08);
  for (const [share, gear] of [
    [0.19, 'yard-edge'],
    [0.46, 'lab-pulse'],
    [0.69, 'yard-edge'],
  ] as const) {
    const { at, turn } = along(lane, share);
    box('lab-screen', at, [1.05, 0.3, 0.9], { turn });
    box('tank-band', at, [0.9, 0.85, 0.75], { y: 0.3, turn });
    box('mark-white', at, [0.65, 0.5, 0.55], { y: 1.2, turn });
    const face: Spot = [at[0] + Math.sin(turn) * 0.3, at[1] + Math.cos(turn) * 0.3];
    box('ground-signal', face, [0.45, 0.16, 0.06], { y: 1.38, turn, lit: true });
    rod(gear, at, [0.55, 0.55, 0.26], 1.78, 8);
    rod('lab-screen', at, [0.18, 0.18, 0.3], 1.77);
  }
  // A lever, and behind it the sign for pause.
  const [x, z] = side > 0 ? [-9.6, 4.4] : [-5, 2.6];
  box('mark-white', [x, z], [2.6, 0.5, 1.8]);
  box('ground-metal', [x, z], [2.2, 0.7, 1.3], { y: 0.5 });
  put('mark-white', [x + 0.5, z + 0.2], new CylinderGeometry(0.12, 0.12, 1.7, 6).rotateZ(0.5 * side), {
    y: 1.9,
  });
  bulb('bay-flame', [x + 0.1, z + 0.2], 2.7, 0.32);
  box('lab-screen', [x, z - 0.75], [2.4, 1.9, 0.2], { y: 1.2 });
  for (const dx of [-0.35, 0.35])
    box('bay-flame', [x + dx, z - 0.62], [0.32, 1.1, 0.06], { y: 1.6, lit: true });
  box('gate-line', [5.6, -9.2], [3.4, 1.8, 3]);
  rod('tank-band', [5.6, -9.2], [0.35, 0.5, 2.4], 1.8);
  const dish = (flip: 1 | -1) =>
    new SphereGeometry(flip > 0 ? 2.3 : 2.25, 10, 4, 0, Math.PI * 2, 0, 1.05)
      .scale(flip, 1, 1)
      .rotateX(Math.PI + 0.9);
  put('tank-band', [5.6, -9], dish(1), { y: 6.6 });
  put('lab-roof', [5.6, -8.98], dish(-1), { y: 6.62 });
  put('ground-metal', [5.6, -8.4], new CylinderGeometry(0.05, 0.05, 1.8, 5).rotateX(0.9), { y: 5.2 });
  bulb('ground-signal', [5.6, -7.7], 5.8, 0.16);
  for (const at of [
    [1.6, -8.4],
    [9.2, -8.4],
  ] as const) {
    rod('mark-white', at, [0.05, 0.1, 5], 0, 5);
    bulb('ground-signal', at, 5.1, 0.16);
  }
  shrub([-13.2, 3.4], 0.8);
  shrub([-9.6, 8.6], 0.9);
  shrub([-0.4, -1.4], 0.8);
}

/** A garden with a pool in the shape of a heart, for the heart imaging, and tanks for the scans it stored. */
function lab({ put, box, rod, lamp, bench, shrub }: Tools) {
  /** A square on its corner, and a circle on each of its upper sides. */
  const heart = (color: Paint, across: number, y: number, h: number) => {
    const off = across / (2 * Math.SQRT2);
    const [x, z] = [-9.8, 5.4];
    put(color, [x, z], new BoxGeometry(across, h, across), { y: y + h / 2, turn: Math.PI / 4 });
    for (const dx of [-off, off]) rod(color, [x + dx, z - off], [across / 2, across / 2, h], y, 12);
  };
  heart('mark-cream', 4.9, 0, 0.12);
  heart('leaf-light', 4.2, 0.1, 0.45);
  heart('ground-pool', 3.1, 0.54, 0.05);
  bench([-12.6, 8.2], 0.9);
  bench([-5.9, 9.2], -0.6);
  lamp([-6.5, 0.4]);
  lamp([-9.4, 10.2]);
  box('lab-roof', [5.4, -9], [8.6, 0.3, 3.4]);
  for (let i = 0; i < 3; i++) {
    const at: Spot = [2.6 + i * 2.8, -9];
    rod('tank-band', at, [1.2, 1.2, 4.6], 0.3, 10);
    put('mark-white', at, new SphereGeometry(1.2, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2), { y: 4.9 });
    for (const y of [1.2, 3.4])
      put('lab-teal', at, new CylinderGeometry(1.25, 1.25, 0.4, 10, 1, true), { y: y + 0.2 });
    box('ground-pool', [at[0], -7.78], [0.2, 1.3, 0.06], { y: 1.85, lit: true });
  }
  box('port-metal', [5.4, -7.6], [7.6, 0.22, 0.22], { y: 0.9 });
  shrub([-2.9, 1.6], 0.8);
  shrub([-13.6, 1.4], 0.8);
}

/** A boat that is still being built, a campfire, and a greenhouse with its beds behind the containers. */
function workshop({ put, box, rod, cone, bowl, oval, lamp, shrub }: Tools) {
  const [x, z] = [-9.8, 5];
  const turn = 0.5;
  bowl('ground-timber', [x, z], [1.35, 1.5, 3.4], 2, turn);
  oval('trunk', [x, z], [1.2, 0.08, 3.15], 1.96, turn, 8);
  for (const i of [-1, 0, 1]) {
    const seat: Size = [2.3 - Math.abs(i) * 0.5, 0.16, 0.35];
    box('ground-timber-light', [x + i * 0.75, z + i * 1.35], seat, { y: 1.98, turn });
  }
  for (const i of [-1, 1]) box('trunk', [x + i * 0.7, z + i * 1.3], [2.8, 1, 0.3], { turn });
  rod('sand', [x, z], [0.09, 0.12, 3.6], 2);
  box('ground-timber-light', [-12.8, 7.2], [0.7, 0.4, 3], { turn });
  box('ground-timber', [-12.7, 7.2], [0.6, 0.3, 2.6], { y: 0.4, turn: 0.6 });

  const fire: Spot = [-5.4, 10.9];
  rod('boulder', fire, [0.9, 1, 0.22], 0, 8);
  cone('bay-flame', fire, [0.5, 1.2], 0.2, 5, true);
  cone('ship-window', [fire[0], fire[1] + 0.12], [0.28, 0.8], 0.2, 5, true);
  for (const angle of [0.4, 2.2, 3.7, 5.3]) {
    const at: Spot = [fire[0] + Math.sin(angle) * 1.9, fire[1] + Math.cos(angle) * 1.9];
    put('shop-bench', at, new CylinderGeometry(0.28, 0.28, 1.7, 6).rotateZ(Math.PI / 2), {
      y: 0.28,
      turn: angle,
    });
  }
  lamp([-7, 1.6]);
  shrub([-2.4, 0.2], 0.8);

  box('lighthouse-rock', [5.4, -9], [7.2, 0.3, 3.8]);
  box('ground-glass', [5.4, -9], [7, 2.2, 3.6], { y: 0.3 });
  const gable = new CylinderGeometry(1, 1, 7, 3, 1)
    .rotateX(-Math.PI / 2)
    .rotateY(Math.PI / 2)
    .translate(0, 0.5, 0)
    .scale(1, 1.2, 2.1);
  put('campus-chalk', [5.4, -9], gable, { y: 2.5 });
  for (let i = 0; i < 5; i++) box('tank-band', [2 + i * 1.7, -9], [0.14, 2.3, 3.75], { y: 0.3 });
  box('ship-window', [5.4, -7.17], [6.6, 0.5, 0.05], { y: 0.6, lit: true });
  for (let row = 0; row < 3; row++) {
    // Behind the workshop, which is right in front of them with the quay on the left.
    const bed = -11.9 + row * 1.5;
    box('trunk', [-0.6, bed], [2.6, 0.3, 1]);
    for (let i = 0; i < 3; i++) shrub([-1.4 + i * 0.8, bed], 0.38, row % 2 ? 'ground-sprout' : 'grass');
  }
}

/** A cricket ground, a sundial for the analog clock I made, and a tea stall under a tree. */
function college({ put, box, rod, bulb, oval }: Tools) {
  const [x, z] = [-9.6, 5];
  oval('ground-past-field', [x, z], [4, 0.06, 4.8], 0.04, 0.2, 14);
  box('ground-past-straw', [x, z], [1.1, 0.05, 5], { y: 0.08, turn: 0.2 });
  for (const end of [-1, 1])
    for (const i of [-1, 0, 1])
      rod('lighthouse-rim', [x + end * 0.42 + i * 0.18, z + end * 2.1], [0.04, 0.04, 0.9], 0.1, 4);

  const dial: Spot = [-4.6, 10.9];
  rod('past-stone-light', dial, [1.5, 1.6, 0.3], 0, 12);
  put('past-lamp', dial, new BoxGeometry(0.12, 1.3, 1.5).rotateX(-0.7), { y: 0.7 });
  for (let hour = 0; hour < 12; hour++) {
    const angle = (hour * Math.PI) / 6;
    const at: Spot = [dial[0] + Math.sin(angle) * 1.2, dial[1] + Math.cos(angle) * 1.2];
    box('past-stone-dark', at, [0.1, 0.05, hour % 3 ? 0.25 : 0.45], { y: 0.3, turn: angle });
  }

  box('past-palm-trunk', [5.4, -8.6], [3.4, 1.1, 1.6]);
  for (const post of [3.8, 7]) rod('past-palm-trunk', [post, -7.6], [0.07, 0.07, 2.6], 0, 5);
  box('ground-past-straw', [5.4, -8.2], [4, 0.16, 2.6], { y: 2.6 });
  box('past-dome', [5.4, -7], [4, 0.4, 0.1], { y: 2.3 });
  bulb('mark-window', [5.4, -7.6], 2.1, 0.2);
  rod('shop-beam', [9, -8.4], [0.4, 0.7, 3.4]);
  put('past-palm', [9, -8.4], new SphereGeometry(2.4, 7, 5).scale(1, 0.62, 1), { y: 4.4 });
}

/** Rows of seedlings, where the web work began, a pond with a boat beside it, pines, and a wind pump. */
function shed({ put, box, rod, cone, bowl, oval }: Tools, side: number) {
  for (const [x, z, h] of [
    [-12, -4.6, 1.3],
    [-10.6, -7.6, 1],
    [-1.4, -8.4, 1.2],
    [1.2, -10.6, 0.9],
  ] as const) {
    rod('shop-beam', [x, z], [0.14, 0.2, 1], 0, 5);
    cone('past-palm', [x, z], [1.1 * h, 2 * h], 0.8, 6);
    cone('past-grass', [x, z], [0.8 * h, 1.6 * h], 0.8 + h, 6);
  }
  oval('past-shallows', [-4.8, 11.5], [2.5, 0.06, 1.7], 0.05, 0.4);
  bowl('past-palm-trunk', [-7.9, 10.9], [0.6, 0.6, 1.5], 0.6, 0.9);
  oval('campus-hand', [-7.9, 10.9], [0.5, 0.06, 1.35], 0.6, 0.9, 8);
  for (let row = 0; row < 3; row++) {
    const z = 3 + row * 2.1;
    box('past-palm-trunk', [-9, z], [5, 0.25, 0.9]);
    for (let i = 0; i < 4; i++) cone('ground-past-field', [-10.8 + i * 1.2, z], [0.3, 0.5 + i * 0.16], 0.25);
  }
  for (const [dx, dz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const leg = new CylinderGeometry(0.07, 0.1, 6, 4).rotateX(-dz * 0.12).rotateZ(dx * 0.12 * side);
    put('past-sand', [5.4 + dx * 0.55, -8.8 + dz * 0.55], leg, { y: 3 });
  }
  for (let i = 0; i < 6; i++) {
    const blade = new BoxGeometry(0.5, 1.5, 0.06).translate(0, 1, 0).rotateZ((i * Math.PI) / 3);
    put('smoke', [5.4, -8.2], blade, { y: 6.2 });
  }
}

const GROUNDS: Partial<Record<Landmark, (kit: Tools, side: number) => void>> = {
  campus,
  gate,
  lab,
  workshop,
  college,
  shed,
};

/** `side` is the quay's: 1 to the right of the island's front, -1 to its left. */
export function grounds(landmark: Landmark, past: boolean, side: number): Tools['parts'] {
  const kit = tools(side);
  const { parts, box, rod, strip } = kit;
  if (landmark !== 'gate') strip(past ? 'ground-past-path' : 'ground-path', PATH, PATH_WIDTH);
  // Around the quay: floodlights at its back corners, and bollards along its front.
  for (const x of past ? [] : [2.2, 11]) {
    rod('ground-metal', [x, -4.6], [0.09, 0.15, 6.4], 0, 5);
    box('lab-screen', [x, -4.6], [1.3, 0.5, 0.4], { y: 6.3 });
    box('lighthouse-lamp', [x, -4.4], [1.1, 0.34, 0.06], { y: 6.38, lit: true });
  }
  for (const x of landmark === 'gate' ? [6.6, 9.6] : [3.6, 6.6, 9.6])
    rod(past ? 'past-roof' : 'lab-screen', [x, 10.45], [0.2, 0.26, 0.5]);
  GROUNDS[landmark]?.(kit, side);
  return parts;
}
