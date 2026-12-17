import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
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

import type { Palette } from './palette';

/**
 * Builds the static cluster from the shared layout (stage-4 Task 7, design doc §9): ground and hex
 * grid, node platforms with kubelets, the control plane and its components, pods, and markers. A
 * port of the concept page; geometries and materials are shared between objects of one kind, and
 * every one of them is freed by `dispose`.
 */

type Tier = 'high' | 'low';

/** High gets soft shadows; low, and so every phone, gets none (design doc §10). The frame-time probe comes in 4e. */
export function pickTier(caps: { maxSamples: number; maxTextureSize: number }, phone = false): Tier {
  return !phone && caps.maxSamples >= 4 && caps.maxTextureSize >= 8192 ? 'high' : 'low';
}

export interface SceneObjects {
  scene: Scene;
  /** Everything but the ground and the lights, which a pod's room keeps (#191). */
  cluster: Group;
  /** The control plane's platform and kubelet; its components are in `components`. */
  controlPlane: Group;
  nodes: Map<string, Group>;
  components: Map<string, Mesh>;
  pods: Map<string, Mesh>;
  /** Keyed `certificate:<id>` and `achievement:<id>`, like the map's `data-object`. */
  markers: Map<string, Mesh>;
  /** The shared material for a pod in a phase, faded on a cordoned node (the game's phases too). */
  podMaterial: (phase: PodPhase, faded: boolean) => MeshStandardMaterial;
  /** Draws a pod (a game clone, #249) and adds it to `pods`; `removePod` takes one out again. */
  addPod: (pod: SceneLayout['pods'][number]) => Mesh;
  removePod: (slug: string) => void;
  links: Line[];
  /** Points the camera must keep in view (platform corners, tops of things). */
  extent: Vec3[];
  dispose: () => void;
}

const PLATFORM_HEIGHT = 0.7;
const FADED = 0.45;
/** A cordoned node's finished pods, as on the 2D map: light enough to make out (WCAG 1.4.11, #264). */
const FADED_POD = 0.6;
/** The concept ran on three.js r128's legacy lights; r155 and later need pi times the intensity. */
const LEGACY = Math.PI;
const GRID = { cell: 1.7, dx: 3.4, dz: 2.95, y: -0.58 };

/** The six corners of a three.js hex (a 6-sided cylinder), which sit on the z axis first. */
const corners = (radius: number): [number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = (i * Math.PI) / 3;
    return [radius * Math.sin(angle), radius * Math.cos(angle)];
  });

export function buildScene(layout: SceneLayout, tier: Tier, palette: Palette): SceneObjects {
  const owned = new Set<{ dispose: () => void }>();
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    return resource;
  };
  const shadows = tier === 'high';
  const scene = new Scene();
  scene.background = new Color(palette.bg);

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
    platform: standard(palette.platform),
    platformFaded: standard(palette.platform, { opacity: FADED }),
    controlPlane: standard(palette.controlPlane),
    edge: own(new LineBasicMaterial({ color: palette.platformEdge })),
    edgeCordoned: own(new LineDashedMaterial({ color: palette.cordonedEdge, dashSize: 0.4, gapSize: 0.3 })),
    kubelet: standard(palette.kubelet, { roughness: 0.6 }),
    kubeletFaded: standard(palette.kubelet, { roughness: 0.6, opacity: 0.5 }),
    link: own(new LineDashedMaterial({ color: palette.link, dashSize: 0.5, gapSize: 0.4 })),
    component: glowing(palette.component, palette.componentGlow, 0.5, 0),
    gold: glowing(palette.gold, palette.goldGlow, 0.32, 0.45),
    podEdge: own(new LineBasicMaterial({ color: palette.podEdge, transparent: true, opacity: 0.6 })),
  };
  const podMaterials = new Map<string, MeshStandardMaterial>();
  // The concept's status colors; the game's phases share them (stage-6 design §5).
  const phaseColor: Record<PodPhase, string> = {
    Running: palette.running,
    Pending: palette.pending,
    ContainerCreating: palette.pending,
    Completed: palette.completed,
    Terminating: palette.failed,
    CrashLoopBackOff: palette.failed,
  };
  const podMaterial = (phase: PodPhase, faded: boolean) => {
    const color = phaseColor[phase];
    const key = `${color}/${String(faded)}`;
    let found = podMaterials.get(key);
    if (!found) {
      found = standard(color, {
        roughness: 0.55,
        ...(faded && phase === 'Completed' ? { opacity: FADED_POD } : {}),
      });
      podMaterials.set(key, found);
    }
    return found;
  };

  const hexes = new Map<number, { body: CylinderGeometry; edges: EdgesGeometry }>();
  const hex = (radius: number) => {
    let found = hexes.get(radius);
    if (!found) {
      const body = own(new CylinderGeometry(radius, radius, PLATFORM_HEIGHT, 6));
      found = { body, edges: own(new EdgesGeometry(body)) };
      hexes.set(radius, found);
    }
    return found;
  };
  const extent: Vec3[] = [];

  /** A hex platform: body, then edges; cordoned ones are faded with dashed gold edges. */
  function platform(at: Vec3, radius: number, cordoned: boolean, body = material.platform) {
    const geometry = hex(radius);
    const group = new Group();
    group.position.set(...at);
    const mesh = new Mesh(geometry.body, cordoned ? material.platformFaded : body);
    mesh.castShadow = shadows && !cordoned;
    mesh.receiveShadow = true;
    const edge = new LineSegments(geometry.edges, cordoned ? material.edgeCordoned : material.edge);
    if (cordoned) edge.computeLineDistances();
    group.add(mesh, edge);
    for (const [x, z] of corners(radius)) {
      extent.push([at[0] + x, -PLATFORM_HEIGHT / 2, at[2] + z], [at[0] + x, PLATFORM_HEIGHT / 2, at[2] + z]);
    }
    cluster.add(group);
    return group;
  }

  // Ground and its faint hex grid (one merged line mesh, not one per cell).
  // Wide enough that the fog, which moves out with the camera, always hides its edge.
  const ground = new Mesh(own(new CircleGeometry(240, 6)), standard(palette.ground, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  // Lights: the concept's sky and sun.
  scene.add(new HemisphereLight(palette.sky, palette.bg, 0.7 * LEGACY));
  // Owned too: disposing the light frees its shadow map (and the map's depth texture).
  const sun = own(new DirectionalLight(palette.sun, 0.85 * LEGACY));
  sun.position.set(-12, 26, 14);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 });
  }
  scene.add(sun);
  // Everything but the ground and the lights: a pod's room (#191) hides it.
  const cluster = new Group();
  scene.add(cluster);

  const kubeletShape = own(new CylinderGeometry(0.35, 0.35, 0.5, 6));
  /** `at` is relative to its platform. */
  const addKubelet = (group: Group, at: Vec3, cordoned: boolean) => {
    const kubelet = new Mesh(kubeletShape, cordoned ? material.kubeletFaded : material.kubelet);
    kubelet.position.set(...at);
    kubelet.castShadow = shadows && !cordoned;
    group.add(kubelet);
  };

  const nodes = new Map<string, Group>();
  const links: Line[] = [];
  for (const node of layout.nodes) {
    const group = platform(node.position, node.radius, node.cordoned);
    const [x, y, z] = node.kubelet;
    addKubelet(group, [x - node.position[0], y, z - node.position[2]], node.cordoned);
    nodes.set(node.name, group);
    if (!node.cordoned) {
      const points = [new Vector3(0, 0.45, 0), new Vector3(node.kubelet[0], 0.45, node.kubelet[2])];
      const link = new Line(own(new BufferGeometry().setFromPoints(points)), material.link);
      link.computeLineDistances();
      cluster.add(link);
      links.push(link);
    }
  }

  const { controlPlane } = layout;
  const controlPlaneGroup = platform(
    controlPlane.position,
    controlPlane.radius,
    false,
    material.controlPlane,
  );
  addKubelet(controlPlaneGroup, controlPlane.kubelet, false);
  const shapes = {
    prism: () => new CylinderGeometry(1.1, 1.1, 2.4, 6),
    cylinder: () => new CylinderGeometry(0.72, 0.72, 1.3, 20),
    octahedron: () => new OctahedronGeometry(0.85),
    torus: () => new TorusGeometry(0.65, 0.24, 10, 6),
  };
  const components = new Map<string, Mesh>();
  for (const component of controlPlane.components) {
    const mesh = new Mesh(own(shapes[component.shape]()), material.component);
    mesh.position.set(...component.position);
    if (component.shape === 'torus') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = shadows;
    cluster.add(mesh);
    components.set(component.name, mesh);
    extent.push([component.position[0], component.position[1] + 1.2, component.position[2]]);
  }

  const podGeometry = own(new BoxGeometry(1, 1, 1));
  const podEdges = own(new EdgesGeometry(podGeometry));
  const pods = new Map<string, Mesh>();
  const addPod = (pod: SceneLayout['pods'][number]) => {
    const mesh = new Mesh(podGeometry, podMaterial(pod.phase, pod.faded));
    mesh.position.set(...pod.position);
    mesh.scale.setScalar(pod.size);
    mesh.castShadow = shadows && !pod.faded;
    mesh.add(new LineSegments(podEdges, material.podEdge));
    cluster.add(mesh);
    pods.set(pod.slug, mesh);
    return mesh;
  };
  for (const pod of layout.pods) {
    addPod(pod);
    extent.push([pod.position[0], pod.position[1] + pod.size / 2, pod.position[2]]);
  }

  const coin = own(new CylinderGeometry(0.55, 0.55, 0.14, 6));
  const cone = own(new ConeGeometry(0.32, 0.8, 6));
  const markers = new Map<string, Mesh>();
  for (const marker of layout.markers) {
    const mesh = new Mesh(marker.kind === 'certificate' ? coin : cone, material.gold);
    mesh.position.set(...marker.position);
    if (marker.kind === 'certificate') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = shadows;
    cluster.add(mesh);
    markers.set(`${marker.kind}:${marker.id}`, mesh);
  }

  cluster.add(grid(extent, own(new LineBasicMaterial({ color: palette.grid })), own));
  // Fog fades the ground's far edge; Scene3D sets its range from the camera distance.
  scene.fog = new Fog(palette.bg, 48, 90);

  return {
    scene,
    cluster,
    controlPlane: controlPlaneGroup,
    nodes,
    components,
    pods,
    markers,
    podMaterial,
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

/** Hex cells on the ground out past the cluster's reach, as one set of line segments. */
function grid(
  extent: Vec3[],
  lines: LineBasicMaterial,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): LineSegments {
  const reach = Math.max(30, ...extent.map(([x, , z]) => Math.hypot(x, z) + 4));
  const steps = Math.ceil(reach / GRID.dz) + 1;
  const outline = corners(GRID.cell);
  const positions: number[] = [];
  for (let q = -2 * steps; q <= 2 * steps; q++) {
    for (let r = -steps; r <= steps; r++) {
      const x = GRID.dx * (q + r / 2);
      const z = GRID.dz * r;
      if (Math.hypot(x, z) > reach) continue;
      outline.forEach(([ax, az], i) => {
        const [bx, bz] = outline[(i + 1) % 6] ?? [ax, az];
        positions.push(x + ax, GRID.y, z + az, x + bx, GRID.y, z + bz);
      });
    }
  }
  const geometry = own(new BufferGeometry());
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new LineSegments(geometry, lines);
}
