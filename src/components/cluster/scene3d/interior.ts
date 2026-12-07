import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import { linkCurve, ROOM, roomParts } from '@/lib/scene/room';

import type { Palette } from './palette';
import type { BufferGeometry as Geometry, Object3D } from 'three';

/**
 * The pod interior's room in 3D (#191, concept L395): a hex floor and walls, the container in the pod's
 * phase color, and its ConfigMap, Secret (with a padlock, turning), Service (spinning), and Events, each
 * joined to the container by a dashed curve a dot flows along. A lazy chunk: only a step inside loads it.
 */

export type RoomPalette = Pick<
  Palette,
  | 'running'
  | 'completed'
  | 'pending'
  | 'cfg'
  | 'sec'
  | 'edgeSelected'
  | 'events'
  | 'link'
  | 'roomFloor'
  | 'roomWall'
  | 'lock'
>;

export interface Room {
  group: Group;
  /** The pick roots, keyed `room:<part>`. */
  keys: Map<Object3D, string>;
  /** One per link, flowing to the container. */
  dots: Mesh[];
  /** Moves things on by `dt` seconds; true while anything moves (never with reduced motion). */
  step: (dt: number, reduced: boolean) => boolean;
  dispose: () => void;
}

/** The concept's speeds: radians a second, and links a second for the dots. */
const SPEED = { secret: 0.5, service: 0.7, dot: 0.45 };

export function buildRoom(slug: string, phase: PodPhase, palette: RoomPalette, shadows: boolean): Room {
  const owned = new Set<{ dispose: () => void }>();
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    return resource;
  };
  const group = new Group();
  const keys = new Map<Object3D, string>();
  const solid = (color: string, roughness = 0.45) =>
    own(new MeshStandardMaterial({ color, roughness, metalness: roughness < 0.5 ? 0.1 : 0 }));

  const floor = new Mesh(
    own(new CylinderGeometry(ROOM.radius, ROOM.radius, 0.2, 6)),
    solid(palette.roomFloor, 1),
  );
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  const walls = new LineSegments(
    own(new EdgesGeometry(own(new CylinderGeometry(ROOM.radius, ROOM.radius, ROOM.wall, 6)))),
    own(new LineBasicMaterial({ color: palette.roomWall })),
  );
  walls.position.y = ROOM.wall / 2;
  group.add(floor, walls);

  const container = { Running: palette.running, Pending: palette.pending, Completed: palette.completed }[
    phase
  ];
  const shapes: Record<string, [() => Geometry, string]> = {
    container: [() => new BoxGeometry(ROOM.container, ROOM.container, ROOM.container), container],
    configmap: [() => new BoxGeometry(1.8, 0.25, 2.3), palette.cfg],
    secret: [() => new BoxGeometry(1.4, 1.4, 1.4), palette.sec],
    service: [() => new TorusGeometry(0.9, 0.22, 10, 6), palette.edgeSelected],
    events: [() => new CylinderGeometry(0.8, 0.8, 0.9, 6), palette.events],
  };
  const link = own(new LineDashedMaterial({ color: palette.link, dashSize: 0.3, gapSize: 0.25 }));
  const dotShape = own(new SphereGeometry(0.12, 8, 8));
  const flows: { curve: QuadraticBezierCurve3; dot: Mesh; t: number }[] = [];
  const spinning: Record<string, Mesh> = {};

  roomParts(slug).forEach(({ part, at }, i) => {
    const [shape, color] = shapes[part] ?? [() => new BoxGeometry(), container];
    const mesh = new Mesh(own(shape()), solid(color, part === 'container' ? 0.5 : 0.45));
    mesh.position.set(...at);
    mesh.castShadow = shadows;
    group.add(mesh);
    keys.set(mesh, `room:${part}`);
    spinning[part] = mesh;
    if (part === 'container') return;
    if (part === 'service') mesh.rotation.x = Math.PI / 2;
    if (part === 'secret') {
      const lock = new Mesh(own(new TorusGeometry(0.4, 0.09, 8, 16, Math.PI)), solid(palette.lock, 0.6));
      lock.position.y = 0.8;
      mesh.add(lock);
    }
    const curve = new QuadraticBezierCurve3(...linkCurve(at).map((point) => new Vector3(...point)));
    const line = new Line(own(new BufferGeometry().setFromPoints(curve.getPoints(24))), link);
    line.computeLineDistances();
    // Spread out, so the dots don't move in step.
    const dot = new Mesh(dotShape, own(new MeshBasicMaterial({ color })));
    dot.position.copy(curve.getPoint(i / 4));
    group.add(line, dot);
    flows.push({ curve, dot, t: i / 4 });
  });

  return {
    group,
    keys,
    dots: flows.map(({ dot }) => dot),
    step: (dt, reduced) => {
      for (const flow of flows) flow.dot.visible = !reduced;
      if (reduced) return false;
      if (spinning.secret) spinning.secret.rotation.y += dt * SPEED.secret;
      if (spinning.service) spinning.service.rotation.z += dt * SPEED.service;
      for (const flow of flows) {
        flow.t = (flow.t + dt * SPEED.dot) % 1;
        flow.curve.getPoint(flow.t, flow.dot.position);
      }
      return true;
    },
    dispose: () => {
      for (const resource of owned) resource.dispose();
      owned.clear();
      group.clear();
    },
  };
}
