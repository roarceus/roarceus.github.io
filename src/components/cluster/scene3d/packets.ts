import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';

import type { Box, FreeArea } from '@/lib/scene/insets';
import type { Vec3 } from '@/lib/scene/layout';
import type { Clock } from '@/lib/scene/motion';
import { MAX_IN_FLIGHT, packetAt, type heartbeats, type PacketPlan } from '@/lib/scene/packets';

import type { Palette } from './palette';
import type { Camera, Scene } from 'three';

/**
 * Packets, pulses, and heartbeats in the scene (ADR 0007), on the motion clocks so the loop draws only
 * while one moves. Dots share a sphere and their materials; a pulse's ring fades, so it has its own.
 * Routes and timing come from `@/lib/scene/packets`. The caller never sends under reduced motion, and
 * `clear` drops everything when it turns on.
 */

/** The concept's dot. */
const DOT = 0.5;
const FAINT = 0.45;
/** The concept's hex ring: it grows by 6 a second and is gone after 1.2 s. */
const RING = { inner: 1.35, outer: 1.9, ms: 1200, perMs: 6 / 1000 };

const linear = (t: number) => t;

/** kubectl's spot: this far down what the cards leave of the view, at kubelet height. */
const BOTTOM = { down: 0.925, height: 0.6, farthest: 600 };

/**
 * Where kubectl sits for the next packet: the ground under the bottom middle of the part of `box` that stays
 * clear of the cards, the side toward the terminal, wherever the camera is. Undefined when that line never
 * meets the ground.
 */
export function viewBottom(camera: Camera, box: Box, free: FreeArea): Vec3 | undefined {
  const y = free.cy + free.height * (BOTTOM.down - 0.5);
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2((free.cx / box.width) * 2 - 1, 1 - (y / box.height) * 2), camera);
  const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -BOTTOM.height), new Vector3());
  if (!hit || hit.distanceTo(ray.ray.origin) > BOTTOM.farthest) return undefined;
  return [hit.x, hit.y, hit.z];
}

/** One moving thing: off the scene when it ends or is dropped. */
interface Effect {
  drop: () => void;
}

interface Packets {
  send: (plan: PacketPlan) => void;
  beat: (beat: ReturnType<typeof heartbeats>[number]) => void;
  /** Drops every dot and ring at once. */
  clear: () => void;
  /** For the `fixtures` hook: commands that sent packets since the start, and what moves now. */
  count: () => { sent: number; flying: number; heartbeats: number; pulses: number };
  dispose: () => void;
}

/** `idle` runs the heartbeats: they never end, so they draw at the idle rate (ADR 0014, rule 9). */
interface Clocks {
  clock: Clock;
  idle: Clock;
}

export function createPackets(
  scene: Scene,
  { clock, idle }: Clocks,
  colors: Pick<Palette, 'packet' | 'heartbeat' | 'gold'>,
): Packets {
  const sphere = new SphereGeometry(DOT, 12, 12);
  const ring = new RingGeometry(RING.inner, RING.outer, 6).rotateX(-Math.PI / 2);
  const packet = new MeshBasicMaterial({ color: colors.packet });
  const heartbeat = new MeshBasicMaterial({ color: colors.heartbeat });
  const faint = new MeshBasicMaterial({ color: colors.heartbeat, transparent: true, opacity: FAINT });
  /** The dots of each command in flight, oldest first. */
  let commands: Set<Effect>[] = [];
  const beats = new Set<Effect>();
  const pulses = new Set<Effect>();
  let sent = 0;

  /** Shows `mesh` from `after` for `ms`, moved by `apply`, as part of `group`. */
  const play = (
    mesh: Mesh,
    { after, ms }: { after: number; ms: number },
    group: Set<Effect>,
    apply: (elapsed: number) => void,
    ended: () => void = () => undefined,
  ) => {
    mesh.visible = after === 0;
    scene.add(mesh);
    let cancel: () => void = () => undefined;
    const effect: Effect = {
      drop: () => {
        cancel();
        scene.remove(mesh);
        group.delete(effect);
        ended();
      },
    };
    group.add(effect);
    cancel = (group === beats ? idle : clock).add({
      duration: after + ms,
      ease: linear,
      apply: (k) => {
        const elapsed = k * (after + ms) - after;
        mesh.visible = elapsed >= 0;
        if (k === 1) effect.drop();
        else if (elapsed >= 0) apply(elapsed);
      },
    });
  };

  const fly = (
    { hops, after }: PacketPlan['flights'][number],
    material: MeshBasicMaterial,
    group: Set<Effect>,
  ) => {
    const mesh = new Mesh(sphere, material);
    mesh.position.set(...packetAt(hops, 0));
    const ms = hops.reduce((sum, hop) => sum + hop.ms, 0);
    play(mesh, { after, ms }, group, (elapsed) => {
      mesh.position.set(...packetAt(hops, elapsed));
    });
  };

  const pulse = ({ at, after, tone }: PacketPlan['pulses'][number]) => {
    const material = new MeshBasicMaterial({
      color: colors[tone],
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(ring, material);
    mesh.position.set(...at);
    play(
      mesh,
      { after, ms: RING.ms },
      pulses,
      (elapsed) => {
        mesh.scale.setScalar(1 + elapsed * RING.perMs);
        material.opacity = 1 - elapsed / RING.ms;
      },
      () => {
        material.dispose();
      },
    );
  };

  const drop = (group: Set<Effect>) => {
    for (const effect of [...group]) effect.drop();
  };
  const inFlight = () => commands.filter((group) => group.size > 0);

  const clear = () => {
    for (const group of [...commands, beats, pulses]) drop(group);
    commands = [];
  };

  return {
    send: (plan) => {
      if (plan.flights.length > 0) {
        sent++;
        commands = inFlight();
        // The oldest goes, so a burst of commands never crowds the scene.
        while (commands.length >= MAX_IN_FLIGHT) drop(commands.shift() ?? new Set());
        const group = new Set<Effect>();
        for (const flight of plan.flights) fly(flight, packet, group);
        commands.push(group);
      }
      plan.pulses.forEach(pulse);
    },
    beat: ({ hop, faint: isFaint }) => {
      fly({ hops: [hop], after: 0 }, isFaint ? faint : heartbeat, beats);
    },
    clear,
    count: () => ({
      sent,
      flying: inFlight().length,
      heartbeats: beats.size,
      pulses: pulses.size,
    }),
    dispose: () => {
      clear();
      for (const resource of [sphere, ring, packet, heartbeat, faint]) resource.dispose();
    },
  };
}
