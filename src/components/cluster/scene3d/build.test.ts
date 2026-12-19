import { Box3, BufferGeometry, Color, DirectionalLight, LineDashedMaterial, Material, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { PodPhase } from '@/lib/content/cluster';
import type { SceneLayout } from '@/lib/scene/layout';

import { buildScene, pickTier } from './build';

import type { Palette } from './palette';
import type { Mesh, MeshStandardMaterial, Object3D } from 'three';

const palette: Palette = {
  bg: '#000001',
  ground: '#000002',
  grid: '#000003',
  platform: '#000004',
  platformEdge: '#000005',
  controlPlane: '#000006',
  component: '#000007',
  componentGlow: '#000008',
  kubelet: '#000009',
  link: '#00000a',
  running: '#00000b',
  completed: '#00000c',
  pending: '#000013',
  failed: '#000018',
  gold: '#00000d',
  goldGlow: '#00000e',
  cordonedEdge: '#00000f',
  podEdge: '#000010',
  packet: '#000020',
  heartbeat: '#000021',
  lit: '#000022',
  sky: '#000011',
  sun: '#000012',
  selected: '#000014',
  edgeSelected: '#000016',
  componentSelected: '#000017',
  accent: '#000015',
  cfg: '#000030',
  sec: '#000031',
  lock: '#000032',
  events: '#000033',
  roomFloor: '#000034',
  roomWall: '#000035',
};

const layout: SceneLayout = {
  nodes: [
    {
      name: 'acme',
      position: [8, 0, 0],
      radius: 4.2,
      cordoned: false,
      kubelet: [4.6, 2.75, 0],
      slots: [],
      ground: 7,
      pier: undefined,
      barge: { angle: 0.5, at: [30, 0, 4], slots: [] },
    },
    {
      name: 'oldco',
      position: [-18, 0, 0],
      radius: 2.6,
      cordoned: true,
      kubelet: [-16, 0.6, 0],
      slots: [],
      ground: 7,
      pier: undefined,
      barge: undefined,
    },
  ],
  controlPlane: {
    position: [0, 0, 0],
    radius: 4.8,
    kubelet: [-3.5, 0.6, -2],
    components: [
      { name: 'kube-apiserver-control-plane', position: [0, 1.55, 0], shape: 'prism' },
      { name: 'etcd-control-plane', position: [-2.4, 1, -1.3], shape: 'cylinder' },
      { name: 'kube-scheduler-control-plane', position: [2.4, 1.3, -1.3], shape: 'octahedron' },
      { name: 'kube-controller-manager-control-plane', position: [0, 1, 2.5], shape: 'torus' },
    ],
  },
  pods: [
    { slug: 'api', node: 'acme', position: [8, 0.85, 0], size: 1, phase: 'Running', faded: false },
    { slug: 'site', node: 'acme', position: [9.4, 0.85, 0], size: 1, phase: 'Running', faded: false },
    { slug: 'thesis', node: 'oldco', position: [-18, 0.75, 0], size: 0.8, phase: 'Completed', faded: true },
    { slug: 'next', node: undefined, position: [3.6, 3.2, -2.7], size: 1, phase: 'Pending', faded: false },
  ],
  raft: [0, 0, -40],
  waiting: [],
  ship: [0, 0, 0],
  docks: {},
  markers: [
    { kind: 'certificate', id: 'cka', position: [3.3, 1.05, 2.2], node: undefined },
    { kind: 'achievement', id: 'award', position: [6, 0.8, 2], node: 'acme' },
  ],
  labels: [],
};

const hex = (color: string) => new Color(color).getHex();
const standard = (mesh: Mesh) => mesh.material as MeshStandardMaterial;
const pod = (pods: Map<string, Mesh>, slug: string): Mesh => {
  const found = pods.get(slug);
  if (!found) throw new Error(`no pod ${slug}`);
  return found;
};

function all<T>(root: Object3D, test: (o: Object3D) => o is Object3D & T): T[] {
  const found: T[] = [];
  root.traverse((o) => {
    if (test(o)) found.push(o);
  });
  return found;
}

describe('buildScene', () => {
  it('makes one object per node, component, pod, and marker, keyed by name', () => {
    const objects = buildScene(layout, 'high', palette);
    expect([...objects.nodes.keys()]).toEqual(['acme', 'oldco']);
    expect(objects.components.size).toBe(4);
    expect([...objects.pods.keys()]).toEqual(['api', 'site', 'thesis', 'next']);
    expect([...objects.markers.keys()]).toEqual(['certificate:cka', 'achievement:award']);
    expect(objects.pods.get('site')?.position.toArray()).toEqual([9.4, 0.85, 0]);
    expect(objects.nodes.get('oldco')?.position.toArray()).toEqual([-18, 0, 0]);
  });

  it('colors pods by phase and fades the ones on cordoned nodes', () => {
    const { pods } = buildScene(layout, 'high', palette);
    const api = standard(pod(pods, 'api'));
    const thesis = standard(pod(pods, 'thesis'));
    expect(api.color.getHex()).toBe(hex(palette.running));
    expect(api.opacity).toBe(1);
    expect(thesis.color.getHex()).toBe(hex(palette.completed));
    expect(thesis.opacity).toBeLessThan(1);
    expect(thesis.transparent).toBe(true);
    expect(pods.get('thesis')?.scale.x).toBe(0.8);
    expect(standard(pod(pods, 'next')).color.getHex()).toBe(hex(palette.pending));
  });

  it("gives the game's phases the status colors, shared per phase and fade (#238)", () => {
    const { podMaterial } = buildScene(layout, 'high', palette);
    const material = (phase: PodPhase, faded = false) => podMaterial(phase, faded);
    const color = (phase: PodPhase) => material(phase).color.getHex();
    expect(color('CrashLoopBackOff')).toBe(hex(palette.failed));
    expect(color('Terminating')).toBe(hex(palette.failed));
    expect(color('ContainerCreating')).toBe(hex(palette.pending));
    expect(podMaterial('Terminating', false)).toBe(podMaterial('CrashLoopBackOff', false));
    // As on the 2D map (#264): a finished pod on a cordoned node steps back, a failing one shows in full.
    expect(material('Completed', true).opacity).toBe(0.6);
    expect(material('CrashLoopBackOff', true).opacity).toBe(1);
  });

  it('draws a clone (#249) on the shared pod looks, and takes it out again', () => {
    const objects = buildScene(layout, 'high', palette);
    const api = pod(objects.pods, 'api');
    const clone = objects.addPod({
      slug: 'api-r2',
      node: 'acme',
      position: [1, 2, 3],
      size: 0.9,
      phase: 'Running',
      faded: false,
      cloneOf: 'api',
    });
    expect(objects.pods.get('api-r2')).toBe(clone);
    expect(clone.parent).toBe(objects.cluster);
    expect(clone.geometry).toBe(api.geometry);
    expect(clone.material).toBe(api.material);
    expect([clone.position.toArray(), clone.scale.x, clone.children.length]).toEqual([[1, 2, 3], 0.9, 1]);
    objects.removePod('api-r2');
    expect([objects.pods.has('api-r2'), clone.parent]).toEqual([false, null]);
    objects.removePod('api-r2');
  });

  it('fades cordoned nodes and gives them dashed gold edges', () => {
    const { nodes } = buildScene(layout, 'high', palette);
    const edges = (name: string) =>
      all(
        nodes.get(name) as Object3D,
        (o): o is Object3D & { material: Material } => 'isLineSegments' in o,
      ).map((line) => line.material);
    expect(edges('oldco')[0]).toBeInstanceOf(LineDashedMaterial);
    expect((edges('oldco')[0] as LineDashedMaterial).color.getHex()).toBe(hex(palette.cordonedEdge));
    expect(edges('acme')[0]).not.toBeInstanceOf(LineDashedMaterial);
    const body = (name: string) => standard(nodes.get(name)?.children[0] as Mesh);
    expect(body('oldco').opacity).toBeLessThan(1);
    expect(body('acme').opacity).toBe(1);
  });

  it('stands every island on the water, its deck under its pods (#306)', () => {
    const { nodes, controlPlane } = buildScene(layout, 'high', palette);
    for (const group of [controlPlane, ...nodes.values()]) {
      const deck = new Box3().setFromObject(group.children[0] as Mesh);
      expect([deck.min.y, deck.max.y]).toEqual([expect.closeTo(0), expect.closeTo(2.2)]);
    }
  });

  it('moors a barge at every live node and hides it, and shows the raft for a project with no node (#306)', () => {
    const { barges, cluster } = buildScene(layout, 'high', palette);
    const rafts = (group: typeof cluster) => group.children.filter((child) => child.position.z === -40);
    expect([...barges.keys()]).toEqual(['acme']);
    const barge = barges.get('acme');
    expect([barge?.visible, barge?.rotation.y, barge?.position.toArray()]).toEqual([false, 0.5, [30, 0, 4]]);
    expect(rafts(cluster).map((raft) => raft.position.toArray())).toEqual([[0, 0, -40]]);
    const placed = { ...layout, pods: layout.pods.filter((each) => each.node !== undefined) };
    expect(rafts(buildScene(placed, 'high', palette).cluster)).toEqual([]);
  });

  it('turns a clone with its barge (#306)', () => {
    const { addPod } = buildScene(layout, 'high', palette);
    const waiting = { slug: 'w', node: undefined, size: 1, phase: 'Pending' as const, faded: false };
    expect(addPod({ ...waiting, position: [1, 2, 3], turn: 0.5 }).rotation.y).toBe(0.5);
  });

  it('casts shadows over every live island, wherever the layout puts them', () => {
    const { scene } = buildScene(layout, 'high', palette);
    const [sun] = all(scene, (o): o is DirectionalLight => o instanceof DirectionalLight);
    if (!sun) throw new Error('no sun');
    const { camera } = sun.shadow;
    // As the renderer places it.
    camera.position.setFromMatrixPosition(sun.matrixWorld.compose(sun.position, sun.quaternion, sun.scale));
    camera.lookAt(new Vector3().setFromMatrixPosition(sun.target.matrixWorld));
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    for (const [x, y, z] of [
      [8 + 4.2, 4, 0],
      [8, 4, 4.2],
      [-4.8, 4, 0],
      [0, 8, 0],
    ] as const) {
      const at = new Vector3(x, y, z).project(camera);
      expect(Math.max(Math.abs(at.x), Math.abs(at.y), Math.abs(at.z))).toBeLessThan(1);
    }
  });

  it('links only live kubelets to the control plane', () => {
    const { links } = buildScene(layout, 'high', palette);
    expect(links).toHaveLength(1);
  });

  it('gives the control plane a kubelet like the nodes have', () => {
    const { scene } = buildScene(layout, 'high', palette);
    const kubelets = all(scene, (o): o is Mesh => 'isMesh' in o).filter(
      (mesh) => standard(mesh).color.getHex() === hex(palette.kubelet),
    );
    expect(kubelets).toHaveLength(3);
    const own = kubelets.find(
      (mesh) => mesh.getWorldPosition(new Vector3()).distanceTo(new Vector3(-3.5, 0.6, -2)) < 0.01,
    );
    expect(own).toBeDefined();
  });

  it('shares geometries and materials between objects of the same kind', () => {
    const { pods } = buildScene(layout, 'high', palette);
    const [api, site, thesis] = ['api', 'site', 'thesis'].map((slug) => pod(pods, slug));
    expect(api?.geometry).toBe(thesis?.geometry);
    expect(api?.material).toBe(site?.material);
    expect(api?.material).not.toBe(thesis?.material);
  });

  it('casts soft shadows on the high tier and none on the low tier', () => {
    const casts = (tier: 'high' | 'low') =>
      all(buildScene(layout, tier, palette).scene, (o): o is Object3D => o.castShadow).length;
    expect(casts('high')).toBeGreaterThan(0);
    expect(casts('low')).toBe(0);
    const sun = all(
      buildScene(layout, 'high', palette).scene,
      (o): o is DirectionalLight => o instanceof DirectionalLight,
    );
    expect(sun).toHaveLength(1);
  });

  it('frames the whole cluster: every island and barge is in the extent', () => {
    const { extent } = buildScene(layout, 'high', palette);
    const xs = extent.map(([x]) => x);
    // three.js hexes have corners on the z axis, so their x reach is r * sin(60 degrees).
    const reach = Math.sin(Math.PI / 3);
    expect(Math.min(...xs)).toBeLessThanOrEqual(-18 - 2.6 * reach);
    // The barge too, though it only shows once something waits on it.
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(30 + 8.5 * Math.cos(0.5));
    expect(Math.max(...extent.map(([, y]) => y))).toBeGreaterThanOrEqual(3.2);
  });

  it('keeps the cluster in one group a pod room can hide, apart from the ground and the lights', () => {
    const objects = buildScene(layout, 'high', palette);
    expect(objects.cluster.parent).toBe(objects.scene);
    for (const group of [objects.controlPlane, ...objects.nodes.values()])
      expect(group.parent).toBe(objects.cluster);
    for (const mesh of [
      ...objects.pods.values(),
      ...objects.components.values(),
      ...objects.markers.values(),
    ])
      expect(mesh.parent).toBe(objects.cluster);
    for (const link of objects.links) expect(link.parent).toBe(objects.cluster);
    expect(
      objects.scene.children.filter((child) => child !== objects.cluster).map((child) => child.type),
    ).toEqual(['Mesh', 'HemisphereLight', 'DirectionalLight']);
  });

  it('frees every geometry and material on dispose', () => {
    const objects = buildScene(layout, 'high', palette);
    const resources = new Set<BufferGeometry | Material>();
    objects.scene.traverse((o) => {
      if ('geometry' in o && o.geometry instanceof BufferGeometry) resources.add(o.geometry);
      if ('material' in o && o.material instanceof Material) resources.add(o.material);
    });
    expect(resources.size).toBeGreaterThan(10);
    const freed = new Set<unknown>();
    for (const resource of resources) resource.addEventListener('dispose', () => freed.add(resource));
    objects.dispose();
    expect(freed.size).toBe(resources.size);
    expect(objects.scene.children).toHaveLength(0);
  });
});

describe('pickTier', () => {
  it('is high with multisampling and large textures, low otherwise', () => {
    expect(pickTier({ maxSamples: 4, maxTextureSize: 8192 })).toBe('high');
    expect(pickTier({ maxSamples: 0, maxTextureSize: 16384 })).toBe('low');
    expect(pickTier({ maxSamples: 8, maxTextureSize: 4096 })).toBe('low');
  });

  it('is always low on phones', () => {
    expect(pickTier({ maxSamples: 4, maxTextureSize: 8192 }, true)).toBe('low');
  });
});
