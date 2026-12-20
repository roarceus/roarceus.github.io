import {
  Box3,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  Scene,
  TorusGeometry,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { BARGE, CRANE, DECK } from '@/lib/scene/places';

import { bargeKit, type Barge } from './barges';
import { containerKit, type Smoke } from './containers';
import { islandKit, type Island } from './islands';
import { buildSea } from './sea';

import type { Crane } from './cranes';
import type { Palette } from './palette';
import type { MeshBasicMaterial } from 'three';

/**
 * Builds the static cluster from the shared layout: the sea and the sky (`sea.ts`), the islands
 * (`islands.ts`) with their cranes (`cranes.ts`), the pods (`containers.ts`), the control plane and its
 * components, and markers. Geometries and materials are shared between objects of one kind, and
 * every one of them is freed by `dispose`.
 */

type Tier = 'high' | 'low';

/** High gets soft shadows; low, and so every phone, gets none (design doc §10). The frame-time probe comes in 4e. */
export function pickTier(caps: { maxSamples: number; maxTextureSize: number }, phone = false): Tier {
  return !phone && caps.maxSamples >= 4 && caps.maxTextureSize >= 8192 ? 'high' : 'low';
}

export interface SceneObjects {
  scene: Scene;
  /** Everything on the water: a pod's room (#191) hides it, and the sea with the sky. */
  cluster: Group;
  water: Group;
  /** Plain ground, only there inside a pod. */
  floor: Mesh;
  /** Shows what a pod's room stands in, or the harbor again. */
  inside: (room: boolean) => void;
  /** The control plane's platform and kubelet; its components are in `components`. */
  controlPlane: Group;
  nodes: Map<string, Group>;
  /** Around each node's yard: hidden until it's selected or focused. */
  outlines: Map<string, Mesh<BufferGeometry, MeshBasicMaterial>>;
  /** Each live node's crane (#308). */
  cranes: Map<string, Crane>;
  /** A kubelet reports, so its hut's light flares; undefined is the control plane's. */
  beat: (node: string | undefined) => void;
  /** Moves what never rests (the waves, the smoke, the huts' lights) on by this many seconds. */
  ambient: (seconds: number) => void;
  /** Puts the huts' lights at rest (reduced motion); the waves stay where they are. */
  rest: () => void;
  components: Map<string, Mesh>;
  pods: Map<string, Mesh>;
  /** Keyed `certificate:<id>` and `achievement:<id>`, like the map's `data-object`. */
  markers: Map<string, Mesh>;
  /** The shared material for a pod in a phase, grayer on a past island (the game's phases too). */
  podMaterial: (phase: PodPhase, faded: boolean) => MeshStandardMaterial;
  /** The light under a selected pod, hidden until it's raised; and the smoke of the failing ones (#308). */
  shaft: Mesh;
  smoke: Smoke;
  /** Draws a pod (a game clone, #249) and adds it to `pods`; `removePod` takes one out again. */
  addPod: (pod: SceneLayout['pods'][number]) => Mesh;
  removePod: (slug: string) => void;
  /** Where each live node's replicas wait for room (#306): under the water until one does. */
  barges: Map<string, Barge>;
  links: Line[];
  /** Points the camera must keep in view (platform corners, tops of things). */
  extent: Vec3[];
  dispose: () => void;
}

/** The dashed links run just over the decks. */
const LINK_Y = DECK + 0.2;
/** Just under a pod's room. */
const GROUND_Y = -0.12;
/** The sun, low in the west, from the middle of what it lights. */
const SUN = new Vector3(-40, 38, 4).normalize();
/** The tallest things the sun lights are the cranes. */
const TALL = CRANE.jib + 0.6;

export function buildScene(layout: SceneLayout, tier: Tier, palette: Palette): SceneObjects {
  const owned = new Set<{ dispose: () => void }>();
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    return resource;
  };
  const shadows = tier === 'high';
  const scene = new Scene();

  const standard = (color: string, options: { opacity?: number; roughness?: number } = {}) =>
    own(
      new MeshStandardMaterial({
        color,
        roughness: options.roughness ?? 0.85,
        transparent: options.opacity !== undefined,
        opacity: options.opacity ?? 1,
      }),
    );
  const glowing = (color: string, emissive: string, roughness: number, metalness: number) =>
    own(new MeshStandardMaterial({ color, emissive, roughness, metalness }));

  const material = {
    controlPlane: standard(palette.controlPlane),
    edge: own(new LineBasicMaterial({ color: palette.platformEdge })),
    kubelet: standard(palette.kubelet, { roughness: 0.6 }),
    link: own(new LineDashedMaterial({ color: palette.link, dashSize: 1.1, gapSize: 0.9 })),
    component: glowing(palette.component, palette.componentGlow, 0.5, 0),
    gold: glowing(palette.gold, palette.goldGlow, 0.32, 0.45),
    podFocus: own(new LineBasicMaterial({ color: palette.accent })),
  };
  const extent: Vec3[] = [];
  /** As the concept frames an island: some water at the sides, and the name in front. */
  const frame = ([x, , z]: Vec3, radius: number, cordoned: boolean) => {
    extent.push([x - radius * 1.45, 0, z], [x + radius * 1.45, 0, z], [x, 0, z + radius * 1.8]);
    extent.push([x, cordoned ? DECK : 6, z - radius * 1.45]);
  };

  const outermost = Math.max(0, ...layout.nodes.map(({ position: [x, , z] }) => Math.hypot(x, z)));
  const sea = buildSea(palette, outermost, own);
  const floor = new Mesh(own(new CircleGeometry(720, 6)), standard(palette.ground, { roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = GROUND_Y;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(sea.group, floor);

  scene.add(new HemisphereLight(palette.sky, palette.seaLight, 1.55));
  // Owned too: disposing the light frees its shadow map (and the map's depth texture).
  const sun = own(new DirectionalLight(palette.sun, 2.4));
  const { middle, reach } = lit(layout);
  sun.target.position.copy(middle);
  // The target isn't in the scene, so nothing else places it.
  sun.target.updateMatrixWorld();
  sun.position.copy(middle).addScaledVector(SUN, 2 * reach);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008;
    const [left, right, top, bottom] = [-reach, reach, reach, -reach];
    Object.assign(sun.shadow.camera, { left, right, top, bottom, near: 1, far: 4 * reach });
  }
  scene.add(sun);
  const cluster = new Group();
  scene.add(cluster);

  const kit = islandKit(palette, shadows, own);
  const moor = bargeKit(palette, sea.tide, own);
  const addBarge = (at: Vec3, angle: number, framed: boolean) => {
    const barge = moor(at, angle, kit.barge());
    const { group } = barge;
    cluster.add(group);
    if (!framed) return barge;
    for (const along of [-BARGE.width / 2, BARGE.width / 2]) {
      for (const across of [-BARGE.depth / 2, BARGE.depth / 2]) {
        const corner = new Vector3(along, 0, across).applyAxisAngle(group.up, angle).add(group.position);
        extent.push(corner.toArray());
      }
    }
    return barge;
  };

  const [cx, , cz] = layout.controlPlane.position;
  const nodes = new Map<string, Group>();
  const barges = new Map<string, Barge>();
  const islands = new Map<string, Island>();
  const links: Line[] = [];
  layout.nodes.forEach((node, i) => {
    const island = kit.island(node, i * 1.7);
    cluster.add(island.group);
    frame(node.position, node.radius, node.cordoned);
    islands.set(node.name, island);
    nodes.set(node.name, island.group);
    if (node.barge) {
      // Beside its crane it's out past the islands, and mostly under water: the home view doesn't make room for it.
      const { at, angle, inReach } = node.barge;
      barges.set(node.name, addBarge(at, angle, !inReach));
    }
    if (!node.cordoned) {
      const points = [new Vector3(cx, LINK_Y, cz), new Vector3(node.kubelet[0], LINK_Y, node.kubelet[2])];
      const link = new Line(own(new BufferGeometry().setFromPoints(points)), material.link);
      link.computeLineDistances();
      cluster.add(link);
      links.push(link);
    }
  });

  if (layout.pods.some((pod) => pod.node === undefined)) {
    addBarge(layout.raft, 0, true).call(true, true);
  }

  const { controlPlane } = layout;
  const controlPlaneGroup = new Group();
  controlPlaneGroup.position.set(...controlPlane.position);
  const rock = own(new CylinderGeometry(controlPlane.radius, controlPlane.radius, DECK, 6));
  const base = new Mesh(rock, material.controlPlane);
  const rim = new LineSegments(own(new EdgesGeometry(rock)), material.edge);
  const kubelet = new Mesh(own(new CylinderGeometry(0.8, 0.8, 1.1, 6)), material.kubelet);
  base.position.y = DECK / 2;
  rim.position.y = DECK / 2;
  const [kx, ky, kz] = controlPlane.kubelet;
  kubelet.position.set(kx - cx, ky, kz - cz);
  base.castShadow = shadows;
  base.receiveShadow = true;
  kubelet.castShadow = shadows;
  controlPlaneGroup.add(base, rim, kubelet);
  cluster.add(controlPlaneGroup);
  frame(controlPlane.position, controlPlane.radius, false);
  const shapes = {
    prism: () => new CylinderGeometry(2.3, 2.3, 5, 6),
    cylinder: () => new CylinderGeometry(1.5, 1.5, 2.7, 20),
    octahedron: () => new OctahedronGeometry(1.77),
    torus: () => new TorusGeometry(1.35, 0.5, 10, 6),
  };
  const components = new Map<string, Mesh>();
  for (const component of controlPlane.components) {
    const mesh = new Mesh(own(shapes[component.shape]()), material.component);
    mesh.position.set(...component.position);
    if (component.shape === 'torus') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = shadows;
    cluster.add(mesh);
    components.set(component.name, mesh);
    extent.push([component.position[0], component.position[1] + 2.5, component.position[2]]);
  }

  const containers = containerKit(palette, kit.glow, own);
  cluster.add(containers.shaft, containers.smoke.group);
  const pods = new Map<string, Mesh>();
  const addPod = (pod: SceneLayout['pods'][number]) => {
    const mesh = new Mesh(containers.shape, containers.material(pod.phase, pod.faded));
    mesh.position.set(...pod.position);
    mesh.scale.setScalar(pod.size);
    mesh.rotation.y = pod.turn ?? 0;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    const edge = new LineSegments(containers.edges, material.podFocus);
    edge.visible = false;
    mesh.add(edge);
    cluster.add(mesh);
    pods.set(pod.slug, mesh);
    return mesh;
  };
  for (const pod of layout.pods) {
    addPod(pod);
    extent.push([pod.position[0], pod.position[1] + pod.size / 2, pod.position[2]]);
  }

  const coin = own(new CylinderGeometry(1.15, 1.15, 0.3, 6));
  const cone = own(new ConeGeometry(0.72, 1.8, 6));
  const markers = new Map<string, Mesh>();
  for (const marker of layout.markers) {
    const mesh = new Mesh(marker.kind === 'certificate' ? coin : cone, material.gold);
    mesh.position.set(...marker.position);
    if (marker.kind === 'certificate') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = shadows;
    cluster.add(mesh);
    markers.set(`${marker.kind}:${marker.id}`, mesh);
  }

  // The far water fades into the haze; Scene3D sets its range from the camera distance.
  const fog = new Fog(palette.haze);
  scene.fog = fog;
  scene.background = new Color(palette.bg);

  return {
    scene,
    cluster,
    water: sea.group,
    floor,
    inside: (room) => {
      cluster.visible = !room;
      sea.group.visible = !room;
      floor.visible = room;
      // No sky in there: the floor fades into the scene's own color.
      fog.color.set(room ? palette.bg : palette.haze);
    },
    controlPlane: controlPlaneGroup,
    nodes,
    outlines: new Map([...islands].map(([name, { outline }]) => [name, outline])),
    cranes: new Map([...islands].flatMap(([name, { crane }]) => (crane ? [[name, crane]] : []))),
    beat: (node) => {
      islands.get(node ?? '')?.beat();
    },
    ambient: (seconds) => {
      sea.flow(seconds);
      containers.smoke.step(seconds);
      for (const island of islands.values()) island.ambient(seconds);
    },
    rest: () => {
      for (const island of islands.values()) island.ambient(Infinity);
    },
    barges,
    components,
    pods,
    markers,
    podMaterial: containers.material,
    shaft: containers.shaft,
    smoke: containers.smoke,
    addPod,
    removePod: (slug) => {
      const mesh = pods.get(slug);
      if (mesh) cluster.remove(mesh);
      pods.delete(slug);
    },
    links,
    extent,
    dispose: () => {
      for (const resource of owned) resource.dispose();
      owned.clear();
      scene.clear();
    },
  };
}

/** The middle and the reach of what casts shadows: the control plane and the live islands. */
function lit({ controlPlane, nodes }: SceneLayout): { middle: Vector3; reach: number } {
  const islands = [controlPlane, ...nodes.filter((node) => !node.cordoned)];
  const box = new Box3().setFromPoints(islands.map(({ position }) => new Vector3(...position)));
  const middle = box.getCenter(new Vector3());
  const reach = Math.max(
    ...islands.map(({ position, radius }) => middle.distanceTo(new Vector3(...position)) + radius),
  );
  return { middle, reach: reach + TALL };
}
