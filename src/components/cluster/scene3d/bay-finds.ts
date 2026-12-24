import {
  CircleGeometry,
  ConeGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
  Vector2,
} from 'three';

import type { Bay } from '@/lib/scene/bay';
import type { Vec3 } from '@/lib/scene/layout';

import { ball, blend, box, pole, stone, type Kit } from './bay-kit';

import type { Part } from './geometry';

/** What there is to find in the bay (stage-8 #339): a wreck, a cave that glows, a camp, and a bottle. */

/** The wreck's reef: [x, z, size]. */
const REEF = [
  [-7, 4, 2.6],
  [6, 5, 3.1],
  [1, -5.5, 2.2],
  [9, -2, 1.9],
] as const;
/** The bottle's outline, from its bottom up: [radius, height]. */
const GLASS = [
  [0, 0],
  [0.75, 0],
  [0.8, 0.3],
  [0.8, 2.1],
  [0.62, 2.6],
  [0.28, 3],
  [0.27, 3.9],
  [0, 3.9],
] as const;

export function buildFinds(
  { paint, own, fades, solid, wet, mesh, light }: Kit,
  { finds, caveTurn, angleOf }: Bay,
) {
  const group = new Group();
  const [timber, dark] = [paint['bay-timber'], paint['bay-timber-dark']];

  /** A broken hull on its side: ribs, what's left of its planks, the mast with a torn sail, and a bit of deck. */
  const wreck = () => {
    const [x, , z] = finds.wreck.at;
    const parts: Part[] = [];
    for (let i = 0; i < 9; i++) {
      const rib = new TorusGeometry(2.7 * Math.sin(0.5 + (i / 8) * 2.2), 0.2, 5, 10, Math.PI);
      const at: Vec3 = [-7 + i * 1.75, 2.2, 0];
      parts.push({ geometry: rib, color: i % 2 ? timber : dark, at, turn: [Math.PI, Math.PI / 2, 0] });
    }
    for (let row = 0; row < 5; row++)
      for (const side of [-1, 1]) {
        const high = row > 2;
        if (side > 0 && high) continue;
        parts.push({
          geometry: box(high ? 7 : 11.5, 0.42, 0.18),
          color: row % 2 ? timber : blend(timber, dark, 0.5),
          at: [high ? -3 : -0.4, 0.3 + row * 0.52, side * (1.25 + row * 0.33)],
        });
      }
    parts.push(
      { geometry: pole(0.24, 0.34, 11, 7), color: timber, at: [-1.5, 6, 0], turn: [0, 0, 0.12] },
      { geometry: pole(0.14, 0.14, 6), color: timber, at: [-2, 8.6, 0], turn: [Math.PI / 2 - 0.25, 0, 0] },
      { geometry: pole(0.16, 0.26, 6.5), color: timber, at: [8.7, 3.8, 0], turn: [0, 0, -1.05] },
      { geometry: box(4.2, 0.24, 3.4), color: paint['bay-timber-light'], at: [-5.4, 2.7, 0] },
    );
    const hull = mesh(parts);
    hull.position.set(x, 0.1, z);
    hull.rotation.set(0.42, 0.7, 0.13);
    const cloth = own(new PlaneGeometry(4, 4.6, 3, 3));
    const spots = cloth.getAttribute('position');
    for (let i = 0; i < spots.count; i++) spots.setZ(i, 0.5 * Math.sin(spots.getX(i) * 1.1 + spots.getY(i)));
    const sail = new Mesh(cloth, solid({ color: paint['bay-sail'], side: DoubleSide }));
    sail.position.set(-1.9, 6.1, 0.4);
    sail.rotation.y = Math.PI / 2;
    hull.add(sail);
    const reef = REEF.map(([dx, dz, size], i): Part => ({
      geometry: stone(size),
      color: paint[i % 2 ? 'bay-stone-cold' : 'bay-stone'],
      at: [x + dx, -0.3, z + dz],
      turn: [i, i, 1],
    }));
    group.add(hull, mesh(reef, wet));
  };

  /** An arch in a headland, dark inside, with a glow. */
  const cave = () => {
    const place = new Group();
    const [gray, green] = [paint['bay-cave'], paint['bay-cave-green']];
    const hole = (size: number, color: string, z: number) => {
      const half = new Mesh(
        own(new CircleGeometry(size, 20, 0, Math.PI)),
        fades(new MeshBasicMaterial({ color, fog: false })),
      );
      half.position.set(0, -0.6, z);
      return half;
    };
    place.add(
      mesh(
        [
          { geometry: new TorusGeometry(7.2, 3.4, 6, 12, Math.PI), color: gray, at: [0, -0.4, 0] },
          { geometry: stone(7.5), color: green, at: [-9.5, 5, -5], turn: [1, 0, 1] },
          { geometry: stone(8.5), color: paint['bay-cave-dark'], at: [9.5, 5, -6], turn: [2, 1, 0] },
          { geometry: stone(7), color: paint['bay-grass'], at: [0, 12.5, -7], turn: [0, 1, 1] },
          { geometry: stone(2.2), color: gray, at: [-9.5, 0, 5], turn: [0, 1, 2] },
          { geometry: stone(1.7), color: gray, at: [10, 0, 5.5], turn: [1, 2, 0] },
        ],
        wet,
      ),
      hole(7, paint['bay-cave-deep'], -1.4),
      hole(4.6, paint['bay-cave-inside'], -1.3),
      light(paint['bay-cave-glow'], 13, [0, 1.2, 0.5], 0.75),
      light(paint['bay-cave-glow'], [22, 4], [0, 0.2, 7], 0.3, true),
    );
    place.position.set(...finds.cave.at);
    place.rotation.y = caveTurn;
    group.add(place);
  };

  /** A tent, a fire with a log to sit on, and a rowboat pulled up on the sand. */
  const camp = () => {
    const place = new Group();
    const logs = [0, 1, 2].map((i): Part => ({
      geometry: pole(0.17, 0.17, 1.9, 5),
      color: timber,
      at: [1.6, 0.35, 0.5],
      turn: [Math.PI / 2, (i * Math.PI) / 3, 0.25],
    }));
    const boat: Vec3 = [0.35, 0.6, 0];
    place.add(
      mesh([
        {
          geometry: new ConeGeometry(2.9, 3.4, 4),
          color: paint['bay-tent'],
          at: [-3.6, 1.7, -1.5],
          turn: [0, 0.5, 0],
        },
        {
          geometry: new ConeGeometry(1, 1.9, 3),
          color: paint['bay-tent-door'],
          at: [-2.5, 0.95, 0.35],
          turn: [0, 0.2, 0],
        },
        ...logs,
        { geometry: new ConeGeometry(0.5, 1.5, 6), color: paint['bay-flame'], at: [1.6, 1.05, 0.5] },
        {
          geometry: pole(0.3, 0.3, 2.6, 7),
          color: timber,
          at: [3.6, 0.3, -0.6],
          turn: [Math.PI / 2, 0, 0.7],
        },
        { geometry: ball(2.6, 0.75, 1.05), color: paint['bay-boat'], at: [6.8, 0.2, 2.4], turn: boat },
        { geometry: ball(2.2, 0.5, 0.8), color: paint['bay-boat-inside'], at: [6.8, 0.55, 2.5], turn: boat },
      ]),
    );
    place.position.set(finds.camp.at[0], 0.75, finds.camp.at[2]);
    place.rotation.y = -angleOf(finds.camp.at[0], finds.camp.at[2]);
    const fire = light(paint['bay-fire'], 13, [1.6, 1.4, 0.8], 0.9);
    place.add(fire);
    group.add(place);
    return fire;
  };

  const bottle = () => {
    const place = new Group();
    const glass = new MeshStandardMaterial({
      color: paint['bay-glass'],
      emissive: paint['bay-glass-glow'],
      transparent: true,
      opacity: 0.62,
      roughness: 0.15,
      metalness: 0.1,
    });
    place.add(
      new Mesh(
        own(
          new LatheGeometry(
            GLASS.map(([x, y]) => new Vector2(x, y)),
            14,
          ),
        ),
        fades(glass),
      ),
      mesh([
        { geometry: pole(0.22, 0.26, 0.6, 8), color: paint['bay-cork'], at: [0, 4.05, 0] },
        { geometry: pole(0.4, 0.4, 1.7, 9), color: paint['bay-paper'], at: [0, 1.35, 0] },
        { geometry: pole(0.43, 0.43, 0.22, 9), color: paint['bay-ribbon'], at: [0, 1.35, 0] },
      ]),
      light(paint['bay-bottle-glow'], 9, [0, 2, 0], 0.4),
    );
    place.position.set(...finds.bottle.at);
    group.add(place);
    return place;
  };

  wreck();
  cave();
  const fire = camp();
  const floats = bottle();
  const [wreckX, , wreckZ] = finds.wreck.at;
  const lantern = light(paint['bay-lantern'], 7, [wreckX - 4, 2.6, wreckZ + 1], 0.55);
  group.add(lantern);
  return {
    group,
    bottle: floats,
    /** The fire and the lantern flicker, and the bottle floats. */
    step: (time: number) => {
      fire.material.opacity = 0.75 + 0.2 * Math.sin(time * 9) * Math.sin(time * 5.3);
      lantern.material.opacity = 0.4 + 0.2 * Math.sin(time * 1.2);
      floats.position.y = 0.25 * Math.sin(time * 1.2) - 0.75;
      floats.rotation.set(0.5 + 0.12 * Math.sin(time), time * 0.1, 0.35 + 0.12 * Math.sin(time * 0.8));
    },
  };
}
