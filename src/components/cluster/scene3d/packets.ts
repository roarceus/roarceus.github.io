import { Mesh, MeshBasicMaterial, Plane, Raycaster, SphereGeometry, Vector2, Vector3 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';
import type { Clock } from '@/lib/scene/motion';
import {
  HEARTBEAT,
  MAX_IN_FLIGHT,
  packetAt,
  pulseScale,
  totalMs,
  type heartbeats,
  type PacketPlan,
} from '@/lib/scene/packets';

import type { Camera, Object3D, Scene } from 'three';

/**
 * Packets, arrival pulses, and heartbeats in the scene (stage-4 design doc §9, 4c), on the motion clock
 * so the loop draws only while one flies. Every dot shares one sphere and two materials, freed by
 * `dispose`; dots are scene children only while they fly. Routes and timing come from
 * `@/lib/scene/packets`. The caller never sends under reduced motion, and `clear` drops everything
 * when it turns on.
 */

/** Pulse length (the target grows to 1.12 and back). */
const PULSE_MS = 300;
/** Dot sizes, in scene units: a packet, and a heartbeat (smaller and fainter). */
const SIZE = { packet: 0.26, beat: 0.14 };
const BEAT_OPACITY = 0.55;

const linear = (t: number) => t;

/** kubectl's spot: just above the bottom edge of the view, at kubelet height. */
const BOTTOM = { ndc: -0.85, height: 0.6, farthest: 200 };

/**
 * Where kubectl sits for the next packet: the ground under the bottom middle of the current view, the
 * side toward the terminal, wherever the camera is. Undefined when that line never meets the ground.
 */
export function viewBottom(camera: Camera): Vec3 | undefined {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(0, BOTTOM.ndc), camera);
  const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -BOTTOM.height), new Vector3());
  if (!hit || hit.distanceTo(ray.ray.origin) > BOTTOM.farthest) return undefined;
  return [hit.x, hit.y, hit.z];
}

interface Flight {
  mesh: Mesh;
  /** Stops the tween where it is. */
  cancel: () => void;
  /** Ends it now: off the scene, and its target pulses. */
  land: () => void;
}

interface Packets {
  send: (plan: PacketPlan) => void;
  beat: (round: ReturnType<typeof heartbeats>) => void;
  /** Drops every packet, dot, and pulse at once, putting pulsed objects back to their size. */
  clear: () => void;
  /** For the `fixtures` hook: packets sent since the start, and what is in flight now. */
  count: () => { sent: number; flying: number; heartbeats: number; pulses: number };
  dispose: () => void;
}

export function createPackets(
  scene: Scene,
  clock: Clock,
  { color, roots }: { color: string; roots: ReadonlyMap<string, Object3D> },
): Packets {
  const geometry = new SphereGeometry(1, 12, 8);
  const packetMaterial = new MeshBasicMaterial({ color });
  const beatMaterial = new MeshBasicMaterial({ color, transparent: true, opacity: BEAT_OPACITY });
  let flights: Flight[] = [];
  let beats = new Set<Flight>();
  const pulses = new Map<string, () => void>();
  let sent = 0;

  const dot = (material: MeshBasicMaterial, size: number, at: Vec3) => {
    const mesh = new Mesh(geometry, material);
    mesh.scale.setScalar(size);
    mesh.position.set(...at);
    scene.add(mesh);
    return mesh;
  };

  /**
   * Scales the target up and back. It multiplies whatever scale the object has, and if the adapter sets
   * a new one mid-pulse (a selection), the pulse carries on from that one and ends on it exactly.
   */
  const pulse = (key: string | undefined) => {
    const root = key === undefined ? undefined : roots.get(key);
    if (key === undefined || !root) return;
    pulses.get(key)?.();
    let base = root.scale.x;
    let written = base;
    const set = (k: number) => {
      if (root.scale.x !== written) base = root.scale.x;
      written = base * pulseScale(k);
      root.scale.setScalar(written);
    };
    const cancel = clock.add({
      duration: PULSE_MS,
      ease: linear,
      apply: (k) => {
        set(k);
        if (k === 1) pulses.delete(key);
      },
    });
    pulses.set(key, () => {
      cancel();
      set(1);
      pulses.delete(key);
    });
  };

  const beat: Packets['beat'] = (round) => {
    for (const { from, to, delay } of round) {
      const hops = [{ from, to, ms: HEARTBEAT.ms }];
      const total = delay + HEARTBEAT.ms;
      const mesh = dot(beatMaterial, SIZE.beat, from);
      mesh.visible = delay === 0;
      const flight: Flight = {
        mesh,
        cancel: () => undefined,
        land: () => {
          flight.cancel();
          scene.remove(mesh);
          beats.delete(flight);
        },
      };
      flight.cancel = clock.add({
        duration: total,
        ease: linear,
        apply: (k) => {
          const elapsed = k * total - delay;
          mesh.visible = elapsed >= 0;
          mesh.position.set(...packetAt(hops, Math.max(0, elapsed)));
          if (k === 1) flight.land();
        },
      });
      beats.add(flight);
    }
  };

  const send = (plan: PacketPlan) => {
    if (plan.hops.length === 0) return;
    sent++;
    // The oldest finishes at once, so a burst of commands never crowds the scene.
    while (flights.length >= MAX_IN_FLIGHT) flights[0]?.land();
    const total = totalMs(plan.hops);
    const mesh = dot(packetMaterial, SIZE.packet, packetAt(plan.hops, 0));
    const flight: Flight = {
      mesh,
      cancel: () => undefined,
      land: () => {
        flight.cancel();
        scene.remove(mesh);
        flights = flights.filter((other) => other !== flight);
        // The answer is back: the target pulses, and its node's kubelet acks with a heartbeat.
        pulse(plan.arrive);
        if (plan.ack) beat([{ ...plan.ack, delay: 0 }]);
      },
    };
    flight.cancel = clock.add({
      duration: total,
      ease: linear,
      apply: (k) => {
        mesh.position.set(...packetAt(plan.hops, k * total));
        if (k === 1) flight.land();
      },
    });
    flights = [...flights, flight];
  };

  const clear = () => {
    for (const flight of [...flights, ...beats]) {
      flight.cancel();
      scene.remove(flight.mesh);
    }
    flights = [];
    beats = new Set();
    for (const stop of [...pulses.values()]) stop();
  };

  return {
    send,
    beat,
    clear,
    count: () => ({ sent, flying: flights.length, heartbeats: beats.size, pulses: pulses.size }),
    dispose: () => {
      clear();
      geometry.dispose();
      packetMaterial.dispose();
      beatMaterial.dispose();
    },
  };
}
