import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';

import type { Vec3 } from '@/lib/scene/layout';
import type { Clock } from '@/lib/scene/motion';
import { MAX_IN_FLIGHT, packetAt, type heartbeats, type PacketPlan } from '@/lib/scene/packets';

import { shining } from './geometry';
import { gullKit, type GullPalette } from './gull';

import type { Palette } from './palette';
import type { Scene, Texture } from 'three';

/**
 * Packets, pulses, and heartbeats in the scene (ADR 0007), on the motion clocks so the loop draws only
 * while one moves. Requests are dots, and a heartbeat is a gull (`gull.ts`). Dots share a sphere and their materials; a pulse's ring fades, so it has its own.
 * Routes and timing come from `@/lib/scene/packets`. The caller never sends under reduced motion, and
 * `clear` drops everything when it turns on.
 */

/** The concept's request: a small dot in a soft glow (#310). */
const REQUEST = { dot: 0.34, glow: 3.4, opacity: 0.9 };
/** The concept's hex ring: it grows by 6 a second and is gone after 1.2 s. */
const RING = { inner: 1.35, outer: 1.9, ms: 1200, perMs: 6 / 1000 };

const linear = (t: number) => t;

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

/** `idle` runs the heartbeats: they never end, so they draw at an idle rate (ADR 0014, rule 9). */
interface Clocks {
  clock: Clock;
  idle: Clock;
}

export function createPackets(
  scene: Scene,
  { clock, idle }: Clocks,
  colors: Pick<Palette, 'packet' | 'gold'> & GullPalette,
  glow: Texture,
  /** Where replies come back to now: the ship. */
  home: () => Vec3,
): Packets {
  const sphere = new SphereGeometry(REQUEST.dot, 12, 12);
  const ring = new RingGeometry(RING.inner, RING.outer, 6).rotateX(-Math.PI / 2);
  const packet = new MeshBasicMaterial({ color: colors.packet });
  const gulls = gullKit(colors);
  const shine = new SpriteMaterial(shining(glow, colors.packet, REQUEST.opacity));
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

  const dot = () => {
    const mesh = new Mesh(sphere, packet);
    const halo = new Sprite(shine);
    halo.scale.setScalar(REQUEST.glow);
    mesh.add(halo);
    return mesh;
  };
  const circle = (color: string) =>
    new Mesh(ring, new MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: DoubleSide }));
  // Never drawn, only compiled with the rest: the first gull held a frame up for 60 ms (#383).
  const primer = new Group();
  const spare = circle(colors.gold);
  primer.visible = false;
  primer.add(dot(), spare, ...[false, true].map((faint) => gulls.gull(faint, 1, () => [0, 0, 0]).mesh));
  scene.add(primer);

  const fly = ({ hops, after }: PacketPlan['flights'][number], group: Set<Effect>) => {
    const mesh = dot();
    mesh.position.set(...packetAt(hops, 0));
    const ms = hops.reduce((sum, hop) => sum + hop.ms, 0);
    play(mesh, { after, ms }, group, (elapsed) => {
      mesh.position.set(...packetAt(hops, elapsed, home()));
    });
  };

  const pulse = ({ at, after, tone }: PacketPlan['pulses'][number]) => {
    const mesh = circle(colors[tone]);
    const { material } = mesh;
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
        for (const flight of plan.flights) fly(flight, group);
        commands.push(group);
      }
      plan.pulses.forEach(pulse);
    },
    beat: ({ hop, faint }) => {
      const { mesh, fly: flap } = gulls.gull(faint, hop.ms, (elapsed) => packetAt([hop], elapsed));
      play(mesh, { after: 0, ms: hop.ms }, beats, flap);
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
      primer.removeFromParent();
      for (const resource of [sphere, ring, packet, shine, gulls, spare.material]) resource.dispose();
    },
  };
}
