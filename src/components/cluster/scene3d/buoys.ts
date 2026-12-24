import { Euler, InstancedMesh, Matrix4, Quaternion, Vector2, Vector3, type Object3D } from 'three';

import type { Bay } from '@/lib/scene/bay';
import type { ShipAt } from '@/lib/scene/hull';
import type { Vec3 } from '@/lib/scene/layout';
import { HULL } from '@/lib/scene/places';

import { ball, pole, type Kit } from './bay-kit';
import { merged } from './geometry';

/**
 * The lit buoys that lead through the bay (stage-8 #339). The ship pushes them aside, so none goes through its hull,
 * and they swing back. Two draws for all of them: the buoys and their lamps.
 */

const SIZE = 0.72;
/** How high the lamp is, and how wide its glow. */
const LAMP = { y: 3.05 * SIZE, glow: 4.3 };
/** The room a buoy keeps to the hull's middle line. */
const KEEP = HULL.beam / 2 + 0.95;
/** The spring that holds it, a second: how hard it pulls, and how soon it's at rest. */
const SPRING = { pull: 5, rest: 1.5 };
/** How fast a push leaves it, and how far it leans then. */
const PUSH = { speed: 6, by: 14 };
/** A bump splashes this much, at most once in so many seconds (#340). */
const SPLASH = { power: 0.22, every: 0.8 };
const LEAN = { most: 0.8, by: 0.13 };
/** A flash runs along each lane: its rounds a second, how much later the next buoy is, and its least light. */
const FLASH = { rate: 0.42, later: 0.16, least: 0.12 };

export function buildBuoys(
  { paint, own, dry, lights }: Pick<Kit, 'paint' | 'own' | 'dry' | 'lights'>,
  lanes: Bay['lanes'],
) {
  const [yellow, white] = [paint['bay-buoy'], paint['bay-buoy-band']];
  const shape = own(
    merged([
      { geometry: pole(1.15, 0.8, 1.1, 10), color: yellow, at: [0, 0.3, 0] },
      { geometry: pole(1.2, 1.2, 0.22, 10), color: white, at: [0, 0.75, 0] },
      { geometry: pole(0.32, 0.62, 2, 8), color: yellow, at: [0, 1.85, 0] },
      { geometry: pole(0.47, 0.52, 0.45, 8), color: white, at: [0, 1.75, 0] },
      { geometry: ball(0.3), color: paint['bay-window'], at: [0, 3.05, 0] },
    ]),
  );
  const bodies = own(new InstancedMesh(shape, dry, lanes.length));
  bodies.frustumCulled = false;
  const lamps = lights(
    lanes.map(({ at, side }) => ({
      at,
      color: paint[side === 'starboard' ? 'bay-lamp-starboard' : 'bay-lamp-port'],
    })),
    LAMP.glow,
  );
  const [spots, colors] = [lamps.geometry.getAttribute('position'), lamps.geometry.getAttribute('color')];
  const full = Float32Array.from(colors.array);
  const buoys = lanes.map(({ at: [x, , z], phase }) => ({
    home: new Vector2(x, z),
    phase,
    off: new Vector2(),
    speed: new Vector2(),
    at: new Vector3(x, 0, z),
    dry: 0,
  }));
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const size = new Vector3(SIZE, SIZE, SIZE);
  const lean = (speed: number) => Math.max(-LEAN.most, Math.min(LEAN.most, speed * LEAN.by));
  let time = 0;

  return {
    parts: [bodies, lamps] as Object3D[],
    /** Where one is now. */
    at: (i: number): Vec3 => buoys[i]?.at.toArray() ?? [0, 0, 0],
    /** Moves them on; no time at all (reduced motion) only keeps them out of the ship. */
    step: (dt: number, ship: ShipAt, splash?: (x: number, z: number, power: number) => void) => {
      time += dt;
      const [bowX, bowZ] = [Math.cos(ship.heading), -Math.sin(ship.heading)];
      buoys.forEach((buoy, i) => {
        const { home, off, speed, phase } = buoy;
        buoy.dry -= dt;
        if (dt) {
          speed.addScaledVector(off, -SPRING.pull * dt).multiplyScalar(Math.exp(-SPRING.rest * dt));
          off.addScaledVector(speed, dt);
        } else {
          off.set(0, 0);
          speed.set(0, 0);
        }
        // From the nearest point of the hull's middle line.
        const [x, z] = [home.x + off.x - ship.at[0], home.y + off.y - ship.at[2]];
        const along = Math.max(-HULL.stern, Math.min(HULL.bow, x * bowX + z * bowZ));
        const [dx, dz] = [x - along * bowX, z - along * bowZ];
        const far = Math.hypot(dx, dz);
        if (far < KEEP) {
          // Right on the line it goes to starboard.
          const [outX, outZ] = far > 0.01 ? [dx / far, dz / far] : [-bowZ, bowX];
          const push = KEEP - far;
          off.x += outX * push;
          off.y += outZ * push;
          if (dt) {
            const kick = Math.min(PUSH.speed, push * PUSH.by);
            speed.set(outX * kick, outZ * kick);
            if (splash && buoy.dry <= 0) {
              buoy.dry = SPLASH.every;
              splash(home.x + off.x, home.y + off.y, SPLASH.power);
            }
          }
        }
        const { at } = buoy;
        at.set(home.x + off.x, 0.18 * Math.sin(time * 1.3 + phase * 3), home.y + off.y);
        const [tipX, tipZ] = [
          0.1 * Math.sin(time * 1.1 + phase) + lean(speed.y),
          0.1 * Math.sin(time * 0.9 + phase * 2) - lean(speed.x),
        ];
        turn.setFromEuler(new Euler(tipX, 0, tipZ));
        bodies.setMatrixAt(i, matrix.compose(at, turn, size));
        spots.setXYZ(i, at.x - Math.sin(tipZ) * LAMP.y, at.y + LAMP.y, at.z + Math.sin(tipX) * LAMP.y);
        const round = (((time * FLASH.rate - phase * FLASH.later) % 1) + 1) % 1;
        const bright = dt ? FLASH.least + (1 - FLASH.least) * Math.max(0, 1 - Math.abs(round - 0.5) * 6) : 1;
        for (let c = 0; c < 3; c++) colors.array[i * 3 + c] = (full[i * 3 + c] ?? 0) * bright;
      });
      bodies.instanceMatrix.needsUpdate = spots.needsUpdate = colors.needsUpdate = true;
    },
  };
}
