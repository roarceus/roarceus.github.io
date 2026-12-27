import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Line,
  LineDashedMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import type { Vec3 } from '@/lib/scene/layout';
import { linkAt, ROOM, roomParts, type Part } from '@/lib/scene/room';
import { $liveSnapshot } from '@/lib/state/game';

import { merged, type Part as Piece } from './geometry';

import type { Palette } from './palette';
import type { Object3D } from 'three';

// The room's keyboard list and labels, for the scene to take with the room. (Their module is shared with
// camera.ts, so its code sits in the scene chunk either way.)
export { roomLabels, roomObjects } from '@/lib/scene/room';

/**
 * The inside of a pod's container in 3D (#191, #311), as in the harbor concept: folded walls, a plank floor, and the
 * open door. In the middle is the app box in the pod's phase color, and around it are the ConfigMap's board, the
 * Secret's safe, the Service's life ring, and the barrel with the Events' logbook, each joined to the box by a dashed
 * curve a dot flows along. A lazy chunk: only a step inside loads it.
 */

export type RoomPalette = Pick<
  Palette,
  | 'running'
  | 'completed'
  | 'pending'
  | 'failed'
  | 'cfg'
  | 'sec'
  | 'packet'
  | 'trunk'
  | 'shipLight'
  | 'lighthouseIron'
  | 'lock'
  | 'roomWall'
  | 'roomFrame'
  | 'roomPlank'
  | 'roomPlankDark'
  | 'roomPallet'
  | 'roomBoard'
  | 'roomChalk'
  | 'roomSafe'
  | 'roomSafeDoor'
  | 'roomBand'
  | 'roomLink'
>;

export interface Room {
  group: Group;
  /** The pick roots, keyed `room:<part>`. */
  keys: Map<Object3D, string>;
  /** One per link, flowing to the app box. */
  dots: Mesh[];
  /** Draws the object whose details show larger, and the last one as it was. */
  pick: (part: Part | undefined) => void;
  /** Moves things on by `dt` seconds; true while anything moves (never with reduced motion). */
  step: (dt: number, reduced: boolean) => boolean;
  dispose: () => void;
}

/** The concept's speeds: radians a second, links a second for the dots, and how fast a picked object grows. */
const SPEED = { ring: 0.3, dot: 0.4, grow: 8 };
/** The concept's size of the picked object. */
const PICKED = 1.15;
/** From the door to past what the opening view shows, in any window. */
const LONG = 22;
/** How the walls are folded: a fold's width and depth. */
const FOLD = { width: 0.4, depth: 0.16 };
/** The app box is this much of its phase's color in the light, and glows with this much of it. */
const APP = { lit: 0.8, glow: 0.12 };

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);
const drum = (top: number, bottom: number, height: number, sides: number) =>
  new CylinderGeometry(top, bottom, height, sides);

/** A folded sheet of wall that only shows from the front, so a camera outside looks through it. */
function sheet(width: number): BufferGeometry {
  const folds = Math.round(width / FOLD.width) * 2;
  const geometry = new PlaneGeometry(width, ROOM.height, folds, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const along = i % (folds + 1);
    if (along % 4 > 1) position.setZ(i, FOLD.depth);
  }
  return geometry;
}

/** What fills the rest of the container: crates, drums, and coils of rope along both walls, the way down the middle free. */
function cargo(c: RoomPalette): BufferGeometry {
  const parts: Piece[] = [];
  const crate = (x: number, z: number, size: number, turn = 0, y = 0) => {
    const at = (up: number): Vec3 => [x, 0.05 + y + up * size, z];
    const spin: Vec3 = [0, turn, 0];
    parts.push({ geometry: box(size, size, size), color: c.roomPallet, at: at(0.5), turn: spin });
    for (const up of [0.1, 0.9]) {
      const band = box(size * 1.05, size * 0.14, size * 1.05);
      parts.push({ geometry: band, color: c.trunk, at: at(up), turn: spin });
    }
  };
  const barrel = (x: number, z: number) => {
    parts.push({ geometry: drum(0.75, 0.75, 1.8, 12), color: c.roomBand, at: [x, 0.95, z] });
    for (const y of [0.5, 1.4]) {
      parts.push({ geometry: drum(0.79, 0.79, 0.12, 12), color: c.shipLight, at: [x, y, z] });
    }
  };
  const rope = (x: number, z: number) => {
    for (const [i, radius] of [0.75, 0.7, 0.6].entries()) {
      const coil = new TorusGeometry(radius, 0.17, 6, 14);
      parts.push({
        geometry: coil,
        color: c.shipLight,
        at: [x, 0.22 + i * 0.28, z],
        turn: [Math.PI / 2, 0, 0],
      });
    }
  };
  crate(-5.1, 5.1, 1.9, 0.1);
  crate(-5.2, 5, 1.2, -0.3, 1.95);
  rope(-4.9, 7.4);
  barrel(-5.5, 9.3);
  barrel(-4.3, 10.4);
  crate(-5, 13, 2.2, -0.08);
  rope(5, 5.5);
  crate(5.1, 7.8, 1.8, -0.12);
  crate(5, 10.2, 2.2, 0.06);
  crate(5.1, 10.1, 1.3, 0.4, 2.25);
  barrel(5.4, 12.6);
  barrel(4.4, 13.9);
  return merged(parts);
}

function shell(c: RoomPalette): BufferGeometry {
  const { side, height, door } = ROOM;
  const middle = height / 2;
  const parts: Piece[] = [
    // Over and under the open door.
    { geometry: box(13.4, 0.3, 0.5), color: c.roomFrame, at: [0, height, door + 0.1] },
    { geometry: box(6, 0.12, 0.5), color: c.roomFrame, at: [0, 0.08, door + 0.1] },
    // What the app box stands on.
    { geometry: box(3, 0.35, 3), color: c.roomPallet, at: [0, 0.2, 0] },
  ];
  for (let i = -6; i <= 6; i++) {
    const color = i % 2 ? c.roomPlankDark : c.roomPlank;
    parts.push({ geometry: box(0.94, 0.06, LONG), color, at: [i, 0.02, door + LONG / 2] });
  }
  for (const s of [-1, 1]) {
    parts.push(
      {
        geometry: sheet(LONG),
        color: c.roomWall,
        at: [s * side, middle, door + LONG / 2],
        turn: [0, (-s * Math.PI) / 2, 0],
      },
      { geometry: sheet(3.4), color: c.roomWall, at: [s * 4.9, middle, door] },
      { geometry: box(0.35, height, 0.4), color: c.roomFrame, at: [s * 3.1, middle, door + 0.1] },
    );
    // The doors' lock rods.
    for (const x of [4, 5.2]) {
      parts.push({ geometry: drum(0.05, 0.05, 6.9, 8), color: c.shipLight, at: [s * x, middle, door + 0.3] });
    }
  }
  return merged(parts);
}

/** The app box in grays, which take the phase's color. */
function appBox(): BufferGeometry {
  const parts: Piece[] = [{ geometry: box(2.5, 2.1, 2.5), color: 'white' }];
  for (let i = -3; i <= 3; i++) {
    parts.push({ geometry: box(0.12, 1.8, 2.6), color: 'hsl(0, 0%, 63%)', at: [i * 0.36, 0, 0] });
  }
  return merged(parts);
}

function board(c: RoomPalette): BufferGeometry {
  const parts: Piece[] = [{ geometry: box(2.8, 1.9, 0.14), color: c.roomBoard, at: [0, 0.8, 0.12] }];
  for (const x of [-1, 1]) parts.push({ geometry: box(0.14, 3.2, 0.14), color: c.trunk, at: [x, 0, 0] });
  [1, 1.9, 1.6, 1.3].forEach((width, i) => {
    parts.push({ geometry: box(width, 0.14, 0.04), color: c.roomChalk, at: [-0.4, 1.4 - i * 0.4, 0.22] });
  });
  return merged(parts);
}

const safe = (c: RoomPalette) =>
  merged([
    { geometry: box(2.2, 2.2, 2), color: c.roomSafe },
    { geometry: box(1.8, 1.8, 0.14), color: c.roomSafeDoor, at: [0, 0, 1.03] },
    { geometry: drum(0.42, 0.42, 0.2, 16), color: c.lock, at: [0, 0, 1.15], turn: [Math.PI / 2, 0, 0] },
    { geometry: box(0.9, 0.12, 0.12), color: c.lock, at: [0, 0, 1.3] },
    { geometry: box(0.12, 0.9, 0.12), color: c.lock, at: [0, 0, 1.3] },
  ]);

function lifeRing(c: RoomPalette): BufferGeometry {
  const parts: Piece[] = [{ geometry: new TorusGeometry(1.15, 0.3, 10, 24), color: c.shipLight }];
  for (let i = 0; i < 4; i++) {
    const angle = ((i + 0.5) * Math.PI) / 2;
    const at: Vec3 = [Math.cos(angle) * 1.15, Math.sin(angle) * 1.15, 0];
    parts.push({ geometry: box(0.5, 0.68, 0.68), color: c.roomBand, at, turn: [0, 0, angle] });
  }
  return merged(parts);
}

const barrel = (c: RoomPalette) =>
  merged([
    { geometry: drum(0.85, 0.95, 1.5, 12), color: c.roomPlankDark },
    { geometry: drum(0.98, 0.98, 0.16, 12), color: c.lighthouseIron, at: [0, 0.4, 0] },
    // The logbook, on its cover.
    { geometry: box(1.2, 0.1, 0.9), color: c.lighthouseIron, at: [0, 0.82, 0], turn: [0, 0.25, 0] },
    { geometry: box(1.1, 0.12, 0.8), color: c.shipLight, at: [0, 0.9, 0.02], turn: [0, 0.25, 0] },
  ]);

export function buildRoom(slug: string, palette: RoomPalette, shadows: boolean): Room {
  const owned = new Set<{ dispose: () => void }>();
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    return resource;
  };
  const group = new Group();
  const keys = new Map<Object3D, string>();
  const painted = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const room = new Mesh(own(shell(palette)), painted);
  room.name = 'shell';
  room.receiveShadow = true;
  const load = new Mesh(own(cargo(palette)), painted);
  load.name = 'cargo';
  load.castShadow = shadows;
  load.receiveShadow = true;
  group.add(room, load);

  // The color the pod has outside (`containers.ts`), and it follows the game as that does (#362).
  const colors: Record<PodPhase, string> = {
    Running: palette.running,
    Pending: palette.pending,
    ContainerCreating: palette.pending,
    Completed: palette.completed,
    Terminating: palette.failed,
    CrashLoopBackOff: palette.failed,
  };
  const hue = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  own({
    dispose: $liveSnapshot.subscribe((live) => {
      const pod = live?.projects.find((project) => project.slug === slug);
      hue.color.set(colors[pod?.phase ?? 'Running']);
      hue.emissive.copy(hue.color).multiplyScalar(APP.glow);
      hue.color.multiplyScalar(APP.lit);
    }),
  });

  /** Each resource's shape, how it's turned to the camera, and its dot's color. */
  const things = {
    configmap: { shape: board(palette), turn: 0.5, dot: palette.cfg },
    secret: { shape: safe(palette), turn: -0.45, dot: palette.sec },
    service: { shape: lifeRing(palette), turn: 0, dot: palette.packet },
    events: { shape: barrel(palette), turn: 0, dot: palette.shipLight },
  };
  const link = own(new LineDashedMaterial({ color: palette.roomLink, dashSize: 0.3, gapSize: 0.22 }));
  const dotShape = own(new SphereGeometry(0.13, 8, 8));
  const flows: { at: Vec3; dot: Mesh; t: number }[] = [];
  let ring: Mesh | undefined;
  let picked: Mesh | undefined;
  /** Each object, how high its middle is, and how far under that it stands: the ring hangs, so nowhere. */
  const objects = new Map<Part, { mesh: Mesh; y: number; foot: number }>();

  roomParts(slug).forEach(({ part, at }, i) => {
    const thing = part === 'container' ? undefined : things[part];
    const mesh = new Mesh(own(thing?.shape ?? appBox()), thing ? painted : hue);
    mesh.position.set(...at);
    mesh.rotation.y = thing?.turn ?? 0;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    keys.set(mesh, `room:${part}`);
    mesh.geometry.computeBoundingBox();
    const foot = part === 'service' ? 0 : -(mesh.geometry.boundingBox?.min.y ?? 0);
    objects.set(part, { mesh, y: at[1], foot });
    if (!thing) return;
    if (part === 'service') {
      ring = mesh;
      // Never drawn, only picked: a click in the ring's middle is a click on the Service.
      const middle = new Mesh(
        own(new CircleGeometry(1.2, 12)),
        own(new MeshBasicMaterial({ side: DoubleSide, visible: false })),
      );
      mesh.add(middle);
    }
    const points = Array.from({ length: 31 }, (_, n) => new Vector3(...linkAt(at, n / 30)));
    const line = new Line(own(new BufferGeometry().setFromPoints(points)), link);
    line.computeLineDistances();
    // Spread out, so the dots don't move in step.
    const dot = new Mesh(dotShape, own(new MeshBasicMaterial({ color: thing.dot })));
    dot.position.set(...linkAt(at, i / 4));
    group.add(line, dot);
    flows.push({ at, dot, t: i / 4 });
  });

  return {
    group,
    keys,
    dots: flows.map(({ dot }) => dot),
    pick: (part) => {
      picked = part && objects.get(part)?.mesh;
    },
    step: (dt, reduced) => {
      for (const { mesh, y, foot } of objects.values()) {
        const size = mesh === picked ? PICKED : 1;
        mesh.scale.setScalar(
          reduced ? size : mesh.scale.x + (size - mesh.scale.x) * Math.min(1, dt * SPEED.grow),
        );
        // Up from the floor, never through it.
        mesh.position.y = y + (mesh.scale.y - 1) * foot;
      }
      for (const flow of flows) flow.dot.visible = !reduced;
      if (reduced) return false;
      if (ring) ring.rotation.z += dt * SPEED.ring;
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
