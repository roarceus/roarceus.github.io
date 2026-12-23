import { BoxGeometry, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import { merged } from './geometry';

import type { Palette } from './palette';

/**
 * A heartbeat's gull (#311): it carries a kubelet's message to the apiserver, green as the node is healthy. It's calm
 * on purpose, as it never ends: small, no glow, and mostly gliding.
 */

export type GullPalette = Pick<Palette, 'shipLight' | 'gold' | 'hutLight' | 'lighthouseIron'>;

/** How faint a cordoned node's is. */
const FAINT = 0.45;
/** Wings at rest, how far they beat, and the milliseconds a beat takes, over a turn. */
const WINGS = { rest: 0.16, beat: 0.5, ms: 95 };
/** How far ahead it looks, in milliseconds. */
const AHEAD = 60;

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

export function gullKit(c: GullPalette) {
  const look = { vertexColors: true, roughness: 0.8 };
  const plumage = new MeshStandardMaterial(look);
  const faded = new MeshStandardMaterial({ ...look, transparent: true, opacity: FAINT });
  // Its beak is to +z, where `lookAt` points it, and the message hangs under it.
  const body = merged([
    { geometry: new SphereGeometry(0.34, 6, 5).scale(0.85, 0.8, 1.9), color: c.shipLight },
    { geometry: new SphereGeometry(0.24, 6, 5), color: c.shipLight, at: [0, 0.16, 0.66] },
    { geometry: box(0.09, 0.08, 0.26), color: c.gold, at: [0, 0.12, 0.96] },
    { geometry: box(0.42, 0.05, 0.4), color: c.shipLight, at: [0, 0.05, -0.74] },
    { geometry: box(0.62, 0.42, 0.1), color: c.hutLight, at: [0, -0.46, 0.3] },
  ]);
  // From the shoulder out, to a dark tip.
  const wing = merged([
    { geometry: box(0.95, 0.07, 0.56), color: c.shipLight, at: [0.55, 0, 0] },
    { geometry: box(0.75, 0.06, 0.4), color: c.shipLight, at: [1.3, 0.05, -0.08], turn: [0, 0.22, 0.12] },
    {
      geometry: box(0.34, 0.06, 0.26),
      color: c.lighthouseIron,
      at: [1.78, 0.11, -0.19],
      turn: [0, 0.3, 0.12],
    },
  ]);

  return {
    /** A gull, and what flies it: `at` is where it is after so many milliseconds of `ms`. */
    gull: (faint: boolean, ms: number, at: (elapsed: number) => Vec3) => {
      const paint = faint ? faded : plumage;
      const mesh = new Mesh(body, paint);
      const wings = [new Mesh(wing, paint), new Mesh(wing, paint)] as const;
      // The other side's, mirrored.
      wings[1].rotation.y = Math.PI;
      wings[1].scale.z = -1;
      mesh.add(...wings);
      const fly = (elapsed: number) => {
        const k = elapsed / ms;
        mesh.position.set(...at(elapsed));
        mesh.lookAt(new Vector3(...at(elapsed + AHEAD)));
        // It comes out of the hut and goes into the lamp, never quite to nothing.
        mesh.scale.setScalar(Math.min(1, 0.05 + 8 * Math.min(k, 1 - k)));
        // It beats its wings to climb, then glides.
        const effort = Math.max(0, Math.min(1, (0.5 - k) * 5));
        const lift = WINGS.rest + effort * WINGS.beat * Math.sin(elapsed / WINGS.ms);
        for (const { rotation } of wings) rotation.z = lift;
      };
      return { mesh, fly };
    },
    dispose: () => {
      for (const resource of [plumage, faded, body, wing]) resource.dispose();
    },
  };
}
