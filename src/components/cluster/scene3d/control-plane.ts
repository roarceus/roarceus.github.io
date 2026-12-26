import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from 'three';

import type { SceneLayout } from '@/lib/scene/layout';
import { LIGHTHOUSE_HUT } from '@/lib/scene/places';

import { merged, type Part, shining, shore } from './geometry';
import { haze } from './haze';

import type { islandKit } from './islands';
import type { Palette } from './palette';
import type { Sweep } from './sweep';
import type { BufferGeometry } from 'three';

/**
 * The control plane as the concept's lighthouse island (stage-8 #309): the apiserver is the lighthouse, etcd three
 * stacked tanks, the scheduler a signal mast whose arrow spins when a pod is placed, the controller manager a ring
 * that keeps turning (the control loop), and the kubelet a hut like the islands'. Cream and a dark
 * brick, never a failing pod's red (#339). The beam and the ring are idle motion; neither, nor the arrow, casts a shadow.
 */

type ControlPlaneLayout = SceneLayout['controlPlane'];

export interface ControlPlane {
  /** The island at the control plane's place: its ground (which picks as the node), the hut's light, the outline. */
  group: Group;
  ground: Mesh;
  outline: Mesh<BufferGeometry, MeshBasicMaterial>;
  /** Each part, standing on the deck where the layout puts it. */
  parts: Map<string, Mesh>;
  beat: () => void;
  /** Turns the beam and the ring on by this many seconds, and lets the hut's light fade. */
  ambient: (seconds: number) => void;
  /** Puts the hut's light at rest (reduced motion); the beam and the ring stay where they are. */
  rest: () => void;
  /** Sets the scheduler's arrow at this share of one turn: from 0 back to where it pointed at 1. */
  spin: (share: number) => void;
  /** Turns the beam this much of the way to an angle (#362). */
  point: (angle: number, share: number) => void;
}

/**
 * The beam (#332), from the lamp room both ways: this wide at the lamp and at its far end, this many radians down, so it
 * ends at the water, and turning this fast, clockwise from above as lighthouses usually do.
 */
const BEAM = { at: 15.8, near: 0.5, far: 7.5, length: 74, sides: 48, tip: 0.2, start: 0.5, turn: -0.22 };
const BEAM_LOOK = { rim: 2.2, near: 1, far: 0.18, fades: 0.35 };
const BEAM_POWER = 0.6;
/** The lamp room's glass, brighter than white, and its halo. */
const LAMP = { radius: 1.15, height: 2.1, bright: 1.6, halo: 17, haloOpacity: 0.75 };
const RING_TURN = 0.6;

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);
const pole = (top: number, bottom: number, height: number, sides = 6) =>
  new CylinderGeometry(top, bottom, height, sides);

/** The concept's shapes, from each part's foot on the deck. */
function partShapes(palette: Palette): Record<string, { body: Part[]; moving?: Part[] }> {
  const { lighthouseCream: cream, lighthouseBrick: brick, lighthouseIron: iron, hut: whitewash } = palette;
  const stripes = Array.from({ length: 5 }, (_, i): Part => ({
    geometry: pole(2.02 - i * 0.2, 2.22 - i * 0.2, 2.9, 14),
    color: i % 2 === 0 ? cream : brick,
    at: [0, 1.45 + i * 2.9, 0],
  }));
  const tanks = [0, 1, 2].flatMap((i): Part[] => [
    { geometry: pole(2, 2, 1.25, 18), color: palette.component, at: [0, 0.65 + i * 1.5, 0] },
    { geometry: pole(2.12, 2.12, 0.22, 18), color: palette.tankBand, at: [0, 1.38 + i * 1.5, 0] },
  ]);
  const teeth = Array.from({ length: 8 }, (_, i): Part => {
    const angle = (i * Math.PI) / 4;
    return {
      geometry: box(0.5, 0.5, 0.45),
      color: palette.ring,
      at: [Math.cos(angle) * 1.6, Math.sin(angle) * 1.6, 0],
      turn: [0, 0, angle],
    };
  });
  return {
    'kube-apiserver': {
      body: [
        ...stripes,
        { geometry: pole(2.1, 2.1, 0.35, 14), color: iron, at: [0, 14.6, 0] },
        { geometry: new ConeGeometry(1.75, 1.5, 14), color: brick, at: [0, 17.6, 0] },
        { geometry: new SphereGeometry(0.2, 8, 6), color: palette.gold, at: [0, 18.5, 0] },
        { geometry: box(1, 1.9, 0.3), color: iron, at: [0, 0.95, 2.1] },
      ],
    },
    etcd: {
      body: [
        ...tanks,
        { geometry: box(0.5, 4.4, 0.16), color: iron, at: [0, 2.2, 2.1] },
        { geometry: pole(0.5, 0.5, 0.5, 10), color: iron, at: [0.8, 4.7, 0] },
      ],
    },
    'kube-scheduler': {
      body: [
        { geometry: box(2.6, 1.5, 2.6), color: whitewash, at: [0, 0.75, 0] },
        { geometry: box(2.9, 0.22, 2.9), color: brick, at: [0, 1.6, 0] },
        { geometry: pole(0.2, 0.3, 3.6), color: iron, at: [0, 3.4, 0] },
      ],
      // The arrow, which points along x.
      moving: [
        { geometry: box(3.2, 0.3, 0.3), color: palette.arrow },
        {
          geometry: new ConeGeometry(0.65, 1.2, 4),
          color: palette.arrow,
          at: [2, 0, 0],
          turn: [0, 0, -Math.PI / 2],
        },
        { geometry: box(0.9, 0.9, 0.14), color: palette.arrow, at: [-1.5, 0, 0] },
      ],
    },
    'kube-controller-manager': {
      body: [
        { geometry: box(0.4, 2.6, 0.5), color: iron, at: [-1.75, 1.3, 0] },
        { geometry: box(0.4, 2.6, 0.5), color: iron, at: [1.75, 1.3, 0] },
        { geometry: box(4.4, 0.35, 1.6), color: whitewash, at: [0, 0.18, 0] },
      ],
      // The ring, which turns around z.
      moving: [
        { geometry: new TorusGeometry(1.25, 0.26, 8, 20), color: palette.ring },
        ...teeth,
        ...[0, 1].map((i): Part => ({
          geometry: box(2.4, 0.2, 0.2),
          color: palette.tankBand,
          turn: [0, 0, (i * Math.PI) / 2],
        })),
      ],
    },
  };
}

/** Where the arrow and the ring sit on their parts. */
const MOVING_AT = {
  'kube-scheduler': { y: 5.3, name: 'arrow' },
  'kube-controller-manager': { y: 2.5, name: 'ring' },
};

type Own = <T extends { dispose: () => void }>(resource: T) => T;

/** Things that light up but are no part of what a click picks. */
const decor = (object: Mesh | Sprite) => {
  object.raycast = () => undefined;
  object.userData.decor = true;
  return object;
};

export function buildControlPlane(
  layout: ControlPlaneLayout,
  kit: ReturnType<typeof islandKit>,
  palette: Palette,
  shadows: boolean,
  sweep: Pick<Sweep, 'lamp' | 'way'>,
  own: Own,
): ControlPlane {
  const [cx, , cz] = layout.position;
  const group = new Group();
  group.position.set(...layout.position);
  const { painted } = kit;
  const solid = (parts: Part[]) => {
    const mesh = new Mesh(own(merged(parts)), painted);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  };

  const [hx, hz] = LIGHTHOUSE_HUT.at;
  const deck = 2.28;
  const ground = solid([
    { geometry: shore(13.2, 13.8, 0.12, 4), color: palette.shallows, at: [0, -0.02, 0] },
    { geometry: shore(11, 12.3, 2.4, 4), color: palette.lighthouseRock, at: [0, 0.9, 0] },
    { geometry: pole(10, 10, 0.3), color: palette.lighthouseRim, at: [0, 2.1, 0] },
    { geometry: pole(9.5, 9.5, 0.32), color: palette.lighthouseYard, at: [0, 2.12, 0] },
    // The kubelet's hut, as the islands' (#307), on the deck.
    { geometry: box(2, 1.7, 1.8), color: palette.hut, at: [hx, deck + 0.85, hz] },
    {
      geometry: new ConeGeometry(1.8, 1.1, 4),
      color: palette.hutRoof,
      at: [hx, deck + 2.25, hz],
      turn: [0, Math.PI / 4, 0],
    },
    { geometry: box(0.6, 1.05, 0.1), color: palette.hutDoor, at: [hx, deck + 0.55, hz + 0.92] },
  ]);
  const lamp = kit.lamp([layout.kubelet[0] - cx, layout.kubelet[1], layout.kubelet[2] - cz]);
  const outline = kit.outline(10, deck + 0.1);
  group.add(ground, ...lamp.objects, outline);

  const shapes = partShapes(palette);
  const parts = new Map<string, Mesh>();
  const moving = new Map<string, Mesh>();
  for (const { name, position } of layout.components) {
    const short = name.replace(/-control-plane$/, '');
    const shape = shapes[short];
    if (!shape) continue;
    const mesh = solid(shape.body);
    mesh.position.set(...position);
    parts.set(name, mesh);
    const at = MOVING_AT[short as keyof typeof MOVING_AT] as { y: number; name: string } | undefined;
    if (shape.moving && at) {
      const turning = new Mesh(own(merged(shape.moving)), painted);
      turning.name = at.name;
      turning.position.y = at.y;
      turning.receiveShadow = true;
      mesh.add(turning);
      moving.set(at.name, turning);
    }
  }

  // The lamp room: its glass, its halo, and the beam, on the lighthouse, so they rise with it.
  const tower = parts.get('kube-apiserver-control-plane');
  const lit = own(new MeshBasicMaterial({ color: palette.lighthouseLamp }));
  lit.color.multiplyScalar(LAMP.bright);
  const glass = decor(new Mesh(own(pole(LAMP.radius, LAMP.radius, LAMP.height, 12)), lit));
  glass.position.y = BEAM.at;
  const halo = decor(new Sprite(own(new SpriteMaterial(shining(kit.glow, palette.beam, LAMP.haloOpacity)))));
  own(halo.geometry);
  halo.position.set(0, BEAM.at, 0.5);
  halo.scale.setScalar(LAMP.halo);
  const cone = own(
    new CylinderGeometry(BEAM.near, BEAM.far, BEAM.length, BEAM.sides, 1, true)
      .translate(0, -BEAM.length / 2, 0)
      .rotateZ(Math.PI / 2 - BEAM.tip),
  );
  const air = own(haze(palette.beam, BEAM_LOOK, BEAM_POWER));
  const beam = new Group();
  for (const turn of [0, Math.PI]) {
    const side = decor(new Mesh(cone, air));
    side.rotation.y = turn;
    beam.add(side);
  }
  beam.name = 'beam';
  beam.position.y = BEAM.at;
  tower?.add(glass, halo, beam);
  /** Where the beam started from: the turn of the light (#362) leaves it somewhere else. */
  let start: number = BEAM.start;
  /** Turns the beam, and the light it throws, to where they are after `time`. */
  const aim = () => {
    const angle = (beam.rotation.y = start + time * BEAM.turn);
    const flat = Math.cos(BEAM.tip);
    sweep.way.set(Math.cos(angle) * flat, -Math.sin(BEAM.tip), -Math.sin(angle) * flat);
    if (!tower) return;
    // Its light goes with its place and its size.
    const { x, y, z } = tower.position;
    sweep.lamp.set(x, y + BEAM.at * tower.scale.y, z, tower.scale.y);
  };

  const ring = moving.get('ring');
  const arrow = moving.get('arrow');
  let time = 0;
  aim();
  return {
    group,
    ground,
    outline,
    parts,
    beat: lamp.beat,
    ambient: (seconds) => {
      lamp.ambient(seconds);
      time += seconds;
      aim();
      if (ring) ring.rotation.z = time * RING_TURN;
    },
    rest: () => {
      lamp.ambient(Infinity);
    },
    point: (angle, share) => {
      // It shines both ways, so half a turn is the most it's off by.
      const off = angle - beam.rotation.y;
      start += (off - Math.PI * Math.round(off / Math.PI)) * share;
      aim();
    },
    spin: (share) => {
      if (arrow) arrow.rotation.y = share >= 1 ? 0 : share * 2 * Math.PI;
    },
  };
}
