import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  type MeshStandardMaterial,
} from 'three';

import { MOUTH, seeded, type Bay } from '@/lib/scene/bay';

import { type BayPaint, type Kit } from './bay-kit';
import { SEA_AT, type Sea } from './sea';

/** The sun in the bay's opening, the first stars, banks of fog, and the sea out to the horizon (stage-8 #339). */

/**
 * The wide sea: how far it overlaps the harbor's, how much lower it is, how many cells go around, and how many outward
 * up to where, the last ones long: out there its waves are too small to see.
 */
const WIDE = { over: 9, y: -0.3, around: 152, near: { to: 460, cells: 14 }, to: 900, cells: 19 };
/** Further than this from the sea's middle, the sea and the sky come along with the view. */
const FOLLOW = 85;
const STARS = { count: 420, far: 570 };

export function buildSky({ paint, own, fades, halo, light }: Kit, bay: Bay, sea: Sea) {
  /** What goes with the sky. */
  const sky = new Group();
  const way = (far: number, y: number) => bay.at(MOUTH.at, far, y);

  const disc = fades(
    new MeshBasicMaterial({ color: paint['bay-sun'], fog: false, toneMapped: false, transparent: true }),
  );
  const sun = new Mesh(own(new CircleGeometry(34, 48)), disc);
  sun.position.set(...way(535, 1));
  sun.lookAt(...bay.at(0, 0, 1));
  // Its glow behind it, or the sun turns yellow, and both behind the hills.
  sun.renderOrder = -1;
  const flares = [
    light(paint['bay-flare'], [470, 150], way(470, 8), 0.5, true),
    light(paint['bay-flare-near'], [260, 110], way(465, 6), 0.45, true),
  ];
  for (const flare of flares) flare.renderOrder = -2;
  const path = new Mesh(
    own(new PlaneGeometry(58, 330).rotateX(-Math.PI / 2)),
    fades(
      new MeshBasicMaterial({
        map: halo,
        color: paint['bay-sun-path'],
        transparent: true,
        opacity: 0.6,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    ),
  );
  path.position.set(...way(265, 0.25));
  path.rotation.y = -MOUTH.at;

  const random = seeded(23);
  const spots = Array.from({ length: STARS.count }, () => {
    const [angle, up] = [random() * 2 * Math.PI, 0.14 + random() * 1.3];
    const flat = STARS.far * Math.cos(up);
    return [flat * Math.sin(angle), STARS.far * Math.sin(up), flat * Math.cos(angle)];
  });
  const stars = new Points(
    own(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(spots.flat(), 3))),
    fades(
      new PointsMaterial({
        color: paint['bay-star'],
        size: 1.7,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.75,
        fog: false,
      }),
    ),
  );
  sky.add(sun, ...flares, path, stars);
  const shining = [disc, ...flares.map(({ material }) => material), path.material, stars.material];
  const full = shining.map(({ opacity }) => opacity);

  const banks: { bank: Sprite; x: number; phase: number }[] = [];
  const fog = (
    angle: number,
    far: number,
    y: number,
    [wide, tall]: [number, number],
    opacity: number,
    color: keyof BayPaint,
  ) => {
    const bank = new Sprite(
      fades(
        new SpriteMaterial({
          map: halo,
          color: paint[color],
          opacity,
          transparent: true,
          depthWrite: false,
          fog: false,
        }),
      ),
    );
    bank.scale.set(wide, tall, 1);
    bank.position.set(...bay.at(angle, far, y));
    banks.push({ bank, x: bank.position.x, phase: random() * 6 });
  };
  for (let i = 0; i < 15; i++) {
    const angle = MOUTH.at + ((i % 8) / 7 - 0.5) * 0.95;
    const far = bay.shore(angle) * (1.03 + 0.07 * (i % 3));
    fog(angle, far, 2.5 + (i % 3) * 2, [95, 11], 0.24, i % 2 ? 'bay-fog-warm' : 'bay-fog-dim');
  }
  for (let i = 0; i < 12; i++) {
    const angle = 0.15 + i * 0.5;
    if (bay.land(angle) >= 0.9) fog(angle, bay.shore(angle) + 4, 2.5, [80, 9], 0.2, 'bay-fog');
  }

  // The harbor's sea ends where the camera at home stops seeing it. This one has the same waves, in bigger steps.
  const water = sea.water.material as MeshStandardMaterial;
  const waves = fades(water.clone(), (shader) => {
    water.onBeforeCompile(shader as never, undefined as never);
  });
  const wide = new Group();
  const inner = sea.radius - WIDE.over;
  const reach = (row: number) =>
    row < WIDE.near.cells
      ? inner + ((WIDE.near.to - inner) * row) / WIDE.near.cells
      : WIDE.near.to + ((WIDE.to - WIDE.near.to) * (row - WIDE.near.cells)) / (WIDE.cells - WIDE.near.cells);
  // In pieces: only the ones in view are drawn.
  for (let i = 0; i < 4; i++) {
    const ring = new RingGeometry(
      1,
      1 + WIDE.cells,
      WIDE.around / 4,
      WIDE.cells,
      (i * Math.PI) / 2,
      Math.PI / 2,
    );
    const position = ring.getAttribute('position');
    for (let n = 0; n < position.count; n++) {
      const [x, y] = [position.getX(n), position.getY(n)];
      const row = Math.hypot(x, y);
      const out = reach(Math.round(row - 1)) / row;
      position.setXY(n, x * out, y * out);
    }
    wide.add(new Mesh(own(ring.rotateX(-Math.PI / 2)), waves));
  }
  wide.position.y = WIDE.y;

  const put = (x: number, z: number) => {
    sea.drift.value.set(x, 0, z);
    for (const part of [sea.sky, sky]) part.position.set(x, 0, z);
    sea.water.position.set(SEA_AT[0] + x, SEA_AT[1], SEA_AT[2] + z);
  };
  return {
    sky,
    wide,
    banks: banks.map(({ bank }) => bank),
    /** Keeps the sea under a view that goes far, by whole cells, so its waves stay where they are. */
    follow: (x: number, z: number) => {
      const [dx, dz] = [x - SEA_AT[0], z - SEA_AT[2]];
      const far = Math.hypot(dx, dz);
      const share = far > FOLLOW ? (far - FOLLOW) / far : 0;
      const whole = (off: number) => Math.round((off * share) / sea.cell) * sea.cell;
      put(whole(dx), whole(dz));
    },
    /** How much of the sun and the stars shows: bad weather hides them (#341). */
    dim: (share: number) => {
      shining.forEach((material, i) => {
        material.opacity = (full[i] ?? 1) * share;
      });
    },
    /** The fog drifts. */
    step: (time: number) => {
      for (const { bank, x, phase } of banks) bank.position.x = x + 6 * Math.sin(time * 0.07 + phase);
    },
    /** The harbor's own sea and sky are where they were. */
    reset: () => {
      put(0, 0);
    },
  };
}
