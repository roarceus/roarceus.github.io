import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import type { Vec3 } from '@/lib/scene/layout';
import { linkAt, ROOM, roomParts } from '@/lib/scene/room';

import type { Palette } from './palette';
import type { BufferGeometry as Geometry, Object3D } from 'three';

// The room's keyboard list and labels, for the scene to take with the room. (Their module is shared with
// camera.ts, so its code sits in the scene chunk either way.)
export { roomLabels, roomObjects } from '@/lib/scene/room';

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

  // A game phase (ADR 0011) shows as pending inside: the room is the pod's content, not its health.
  const container =
    phase === 'Running' ? palette.running : phase === 'Completed' ? palette.completed : palette.pending;
  const shapes: Record<string, [() => Geometry, string]> = {
    container: [() => new BoxGeometry(ROOM.container, ROOM.container, ROOM.container), container],
    configmap: [() => new BoxGeometry(1.8, 0.25, 2.3), palette.cfg],
    secret: [() => new BoxGeometry(1.4, 1.4, 1.4), palette.sec],
    service: [() => new TorusGeometry(0.9, 0.22, 10, 6), palette.edgeSelected],
    events: [() => new CylinderGeometry(0.8, 0.8, 0.9, 6), palette.events],
  };
  const link = own(new LineDashedMaterial({ color: palette.link, dashSize: 0.3, gapSize: 0.25 }));
  const dotShape = own(new SphereGeometry(0.12, 8, 8));
  const flows: { at: Vec3; dot: Mesh; t: number }[] = [];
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
    if (part === 'service') {
      mesh.rotation.x = Math.PI / 2;
      // Never drawn, only picked: a click in the ring's middle is a click on the Service.
      const middle = new Mesh(
        own(new CircleGeometry(1.12, 12)),
        own(new MeshBasicMaterial({ side: DoubleSide })),
      );
      middle.visible = false;
      mesh.add(middle);
    }
    if (part === 'secret') {
      const lock = new Mesh(own(new TorusGeometry(0.4, 0.09, 8, 16, Math.PI)), solid(palette.lock, 0.6));
      lock.position.y = 0.8;
      mesh.add(lock);
    }
    const points = Array.from({ length: 25 }, (_, n) => new Vector3(...linkAt(at, n / 24)));
    const line = new Line(own(new BufferGeometry().setFromPoints(points)), link);
    line.computeLineDistances();
    // Spread out, so the dots don't move in step.
    const dot = new Mesh(dotShape, own(new MeshBasicMaterial({ color })));
    dot.position.set(...linkAt(at, i / 4));
    group.add(line, dot);
    flows.push({ at, dot, t: i / 4 });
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
        flow.dot.position.set(...linkAt(flow.at, flow.t));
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
