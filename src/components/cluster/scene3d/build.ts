import {
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { BARGE, CRANE, DECK, PART_FOOT, PARTS } from '@/lib/scene/places';

import { bargeKit, type Barge } from './barges';
import { containerKit, type Smoke } from './containers';
import { buildControlPlane } from './control-plane';
import { flagKit } from './flags';
import { islandKit, type Island } from './islands';
import { buildLights } from './lights';
import { buildSea, type Sea } from './sea';
import { buildShip, type Ship } from './ship';
import { createSweep, type Sweep } from './sweep';

import type { Crane } from './cranes';
import type { Palette } from './palette';
import type { MeshBasicMaterial, Texture, BufferGeometry } from 'three';

/**
 * Builds the static cluster from the shared layout: the sea and the sky (`sea.ts`), the islands
 * (`islands.ts`) with their cranes (`cranes.ts`), the pods (`containers.ts`), the lighthouse island with the
 * control plane's parts (`control-plane.ts`), the gold flags (`flags.ts`), and the visitor's ship (`ship.ts`).
 * Geometries and materials are shared between objects of one kind, and every one of them is freed by `dispose`.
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
  sea: Sea;
  /** Hides the harbor for a pod's room and lights that instead, or brings it back. */
  inside: (room: boolean) => void;
  /** The lighthouse island and its kubelet's hut; its parts are in `components` (#309). */
  controlPlane: Group;
  /** The lighthouse island's ground, which picks as the control plane node. */
  controlPlaneGround: Mesh;
  nodes: Map<string, Group>;
  /** Around each node's yard: hidden until it's selected or focused. */
  outlines: Map<string, Mesh<BufferGeometry, MeshBasicMaterial>>;
  /** Each live node's crane (#308). */
  cranes: Map<string, Crane>;
  /** A kubelet reports, so its hut's light flares; undefined is the control plane's. */
  beat: (node: string | undefined) => void;
  /** Moves what never rests (the waves, the smoke, the huts' lights, the beam, the ring, the flags) on by this many seconds. */
  ambient: (seconds: number) => void;
  /** Sets the scheduler's arrow at this share of its one turn, which a placed pod plays (#309). */
  spinScheduler: (share: number) => void;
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
  /** The visitor's ship, which requests leave from (#310). */
  ship: Ship;
  /** The soft round glow, for a request's light. */
  glow: Texture;
  /** Adds the lighthouse's light to a solid thing's shader (#332), for what loads later. */
  onLand: Sweep['onLand'];
  /** Points the camera must keep in view (platform corners, tops of things). */
  extent: Vec3[];
  dispose: () => void;
}

/** The sun, low in the west, from the middle of what it lights. */
const SUN = new Vector3(-40, 38, 4).normalize();
/** Inside a pod's container, over the left shoulder. */
const SUN_INSIDE = new Vector3(-6, 14, 10).normalize();
/** The tallest thing the sun lights: the lighthouse, taller than the cranes. */
const TALL = Math.max(CRANE.jib + 0.6, PART_FOOT + PARTS['kube-apiserver'].height);

export function buildScene(layout: SceneLayout, tier: Tier, palette: Palette): SceneObjects {
  const owned = new Set<{ dispose: () => void }>();
  const sweep = createSweep(palette.beam);
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    // The lighthouse's beam lights everything solid in the harbor (#332). The sea adds it to its waves' shader.
    if (resource instanceof MeshStandardMaterial && !resource.transparent)
      resource.onBeforeCompile = (shader) => {
        sweep.onLand(shader);
      };
    return resource;
  };
  const shadows = tier === 'high';
  const scene = new Scene();

  const material = {
    podFocus: own(new LineBasicMaterial({ color: palette.accent })),
  };
  const extent: Vec3[] = [];
  /** As the concept frames an island: some water at the sides, and the name in front. */
  const frame = ([x, , z]: Vec3, radius: number, cordoned: boolean) => {
    extent.push([x - radius * 1.45, 0, z], [x + radius * 1.45, 0, z], [x, 0, z + radius * 1.8]);
    extent.push([x, cordoned ? DECK : 6, z - radius * 1.45]);
  };

  const outermost = Math.max(0, ...layout.nodes.map(({ position: [x, , z] }) => Math.hypot(x, z)));
  const sea = buildSea(palette, outermost, sweep.onWater, own);
  // Never drawn, only compiled with the rest: a selected part of the lighthouse uses the same program, so that one is
  // ready before the first click on it.
  const primer = new Mesh(own(new CircleGeometry(1, 3)), own(new MeshStandardMaterial({ roughness: 1 })));
  primer.receiveShadow = true;
  primer.visible = false;
  scene.add(sea.group, primer);

  scene.add(new HemisphereLight(palette.sky, palette.seaLight, 1.55));
  // Owned too: disposing the light frees its shadow map (and the map's depth texture).
  const sun = own(new DirectionalLight(palette.sun, 2.4));
  const { middle, reach } = lit(layout);
  sun.target.position.copy(middle);
  // The target isn't in the scene, so nothing else places it.
  sun.target.updateMatrixWorld();
  const shineFrom = (way: Vector3) => sun.position.copy(middle).addScaledVector(way, 2 * reach);
  shineFrom(SUN);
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

  const nodes = new Map<string, Group>();
  const barges = new Map<string, Barge>();
  const islands = new Map<string, Island>();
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
  });

  if (layout.pods.some((pod) => pod.node === undefined)) {
    addBarge(layout.raft, 0, true).call(true, true);
  }

  const { controlPlane } = layout;
  const lighthouse = buildControlPlane(controlPlane, kit, palette, shadows, sweep, own);
  cluster.add(lighthouse.group, ...lighthouse.parts.values());
  frame(controlPlane.position, controlPlane.radius, false);
  const components = lighthouse.parts;
  for (const { position, height } of controlPlane.components) {
    extent.push([position[0], position[1] + height, position[2]]);
  }

  const containers = containerKit(palette, kit.glow, own);
  cluster.add(containers.shaft, containers.smoke.group);
  const ship = buildShip(layout, kit, containers.shape, palette, shadows, own);
  cluster.add(ship.group, ship.wake, ship.smoke, buildLights(layout, kit.glow, palette, own));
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

  const flags = flagKit(palette, own);
  const markers = new Map<string, Mesh>();
  for (const marker of layout.markers) {
    const mesh = flags.flag(marker);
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
    sea,
    inside: (room) => {
      cluster.visible = !room;
      sea.group.visible = !room;
      if (room) sweep.lamp.w = 0;
      shineFrom(room ? SUN_INSIDE : SUN);
      // No sky in there: what's past the room is the scene's own color.
      fog.color.set(room ? palette.bg : palette.haze);
    },
    controlPlane: lighthouse.group,
    controlPlaneGround: lighthouse.ground,
    nodes,
    outlines: new Map([
      ...[...islands].map(([name, { outline }]) => [name, outline] as const),
      ['control-plane', lighthouse.outline] as const,
    ]),
    cranes: new Map([...islands].flatMap(([name, { crane }]) => (crane ? [[name, crane]] : []))),
    beat: (node) => {
      if (node === undefined) lighthouse.beat();
      else islands.get(node)?.beat();
    },
    ambient: (seconds) => {
      sea.flow(seconds);
      containers.smoke.step(seconds);
      for (const island of islands.values()) island.ambient(seconds);
      lighthouse.ambient(seconds);
      // A pod's room is out of the beam.
      if (!cluster.visible) sweep.lamp.w = 0;
      flags.ambient(seconds);
      ship.ambient(seconds);
    },
    spinScheduler: lighthouse.spin,
    rest: () => {
      for (const island of islands.values()) island.ambient(Infinity);
      lighthouse.rest();
    },
    ship,
    glow: kit.glow,
    onLand: sweep.onLand,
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
