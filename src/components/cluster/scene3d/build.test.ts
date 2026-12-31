import {
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  InstancedMesh,
  Material,
  Mesh,
  PerspectiveCamera,
  Points,
  Raycaster,
  Sprite,
  Texture,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';

import type { PodPhase } from '@/lib/content/cluster';
import type { SceneLayout } from '@/lib/scene/layout';
import { finish } from '@/lib/scene/test-harbor';

import { buildScene, pickTier, type SceneObjects } from './build';
import { TOKENS } from './palette';
import { pickable } from './pick';

import type { Palette } from './palette';
import type { MeshStandardMaterial, Object3D, Fog, Vector4 } from 'three';

/** A different color for every part, so a test can tell them apart. */
const palette = Object.fromEntries(
  Object.keys(TOKENS).map((key, i) => [key, `#${(i + 1).toString(16).padStart(6, '0')}`]),
) as Palette;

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
      pier: { angle: -0.9, at: [4, 0, 4], length: 7 },
      barge: { angle: 0.5, at: [30, 0, 4], slots: [], inReach: false },
      crane: { at: [4.6, 0, -1.4], angle: 0 },
      front: 0,
      side: 1,
      trees: [{ at: [8, 2.3, 4], size: 1 }],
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
      crane: undefined,
      front: 0,
      side: 1,
      trees: [],
    },
  ],
  // Out of the islands' way: the lighthouse island is 13.8 across.
  controlPlane: {
    position: [-40, 0, 0],
    radius: 10,
    kubelet: [-45, 5.3, -6.5],
    components: [
      { name: 'kube-apiserver-control-plane', position: [-40, 2.25, -1.6], height: 18.6 },
      { name: 'etcd-control-plane', position: [-46, 2.25, 1.2], height: 5.2 },
      { name: 'kube-scheduler-control-plane', position: [-34, 2.25, 1.2], height: 6.6 },
      {
        name: 'kube-controller-manager-control-plane',
        position: [-40, 2.25, 6],
        height: 4.6,
      },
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
    { kind: 'certificate', id: 'cka', position: [-33.8, 2.25, 5.6], node: undefined, raised: 0.56 },
    { kind: 'achievement', id: 'award', position: [6, 2, 2], node: 'acme', raised: 1 },
  ],
  labels: [],
};

const hex = (color: string) => new Color(color).getHex();
/** Glows and outlines have no light to take, but every material here has a color. */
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
    const objects = finish(buildScene(layout, 'high', palette));
    expect([...objects.nodes.keys()]).toEqual(['acme', 'oldco']);
    expect(objects.components.size).toBe(4);
    expect([...objects.pods.keys()]).toEqual(['api', 'site', 'thesis', 'next']);
    expect([...objects.markers.keys()]).toEqual(['certificate:cka', 'achievement:award']);
    expect(objects.pods.get('site')?.position.toArray()).toEqual([9.4, 0.85, 0]);
    expect(objects.nodes.get('oldco')?.position.toArray()).toEqual([-18, 0, 0]);
  });

  it('colors pods by phase, and grayer on a past island', () => {
    const { pods } = finish(buildScene(layout, 'high', palette));
    const api = standard(pod(pods, 'api'));
    const thesis = standard(pod(pods, 'thesis'));
    expect(api.color.getHex()).toBe(hex(palette.running));
    expect(api.opacity).toBe(1);
    expect(thesis.color.getHex()).not.toBe(hex(palette.completed));
    expect(thesis.opacity).toBe(1);
    expect(pods.get('thesis')?.scale.x).toBe(0.8);
    expect(standard(pod(pods, 'next')).color.getHex()).toBe(hex(palette.pending));
  });

  it("gives the game's phases the status colors, shared per phase (#238)", () => {
    const { podMaterial } = finish(buildScene(layout, 'high', palette));
    const material = (phase: PodPhase, faded = false) => podMaterial(phase, faded);
    const color = (phase: PodPhase) => material(phase).color.getHex();
    expect(color('CrashLoopBackOff')).toBe(hex(palette.failed));
    expect(color('Terminating')).toBe(hex(palette.failed));
    expect(color('ContainerCreating')).toBe(hex(palette.pending));
    expect(podMaterial('Terminating', false)).toBe(podMaterial('CrashLoopBackOff', false));
    expect(material('Completed', true)).not.toBe(material('Completed'));
  });

  it('draws a clone (#249) on the shared pod looks, and takes it out again', () => {
    const objects = finish(buildScene(layout, 'high', palette));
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
    // Before a frame is drawn: until then it would pick as if it stood in the middle of the scene (#400).
    expect(new Vector3().setFromMatrixPosition(clone.matrixWorld).toArray()).toEqual([1, 2, 3]);
    expect(clone.geometry).toBe(api.geometry);
    expect(clone.material).toBe(api.material);
    expect([clone.position.toArray(), clone.scale.x, clone.children.length]).toEqual([[1, 2, 3], 0.9, 1]);
    objects.removePod('api-r2');
    expect([objects.pods.has('api-r2'), clone.parent]).toEqual([false, null]);
    objects.removePod('api-r2');
  });

  it('stands the control plane on the water, its deck under its parts (#306)', () => {
    const { controlPlane, components } = finish(buildScene(layout, 'high', palette));
    const ground = controlPlane.children[0] as Mesh;
    expect(new Box3().setFromObject(ground).min.y).toBeLessThan(0);
    // The yard's top is the deck the parts stand on.
    const position = ground.geometry.getAttribute('position');
    const color = ground.geometry.getAttribute('color');
    let yard = -Infinity;
    for (let i = 0; i < position.count; i++) {
      if (new Color(color.getX(i), color.getY(i), color.getZ(i)).getHex() === hex(palette.lighthouseYard)) {
        yard = Math.max(yard, position.getY(i));
      }
    }
    expect(yard).toBeCloseTo(2.28);
    for (const part of components.values()) expect(part.position.y).toBe(2.25);
  });

  /** The colors of a mesh's vertices, as hex. */
  const paints = (mesh: Mesh | undefined) => {
    const found = new Set<number>();
    const color = mesh?.geometry.getAttribute('color');
    if (!color) return found;
    for (let i = 0; i < color.count; i++)
      found.add(new Color(color.getX(i), color.getY(i), color.getZ(i)).getHex());
    return found;
  };

  it('paints the lighthouse in cream and dark brick stripes, never the red of a failing pod (#309, #339)', () => {
    const { components } = finish(buildScene(layout, 'high', palette));
    const tower = paints(components.get('kube-apiserver-control-plane'));
    expect(tower.has(hex(palette.lighthouseCream))).toBe(true);
    expect(tower.has(hex(palette.lighthouseBrick))).toBe(true);
    for (const red of [palette.failed, palette.buoy]) expect(tower.has(hex(red))).toBe(false);
    // The teal of the tanks is the old parts' color (#307).
    expect(paints(components.get('etcd-control-plane')).has(hex(palette.component))).toBe(true);
  });

  /** How far the beam, the ring, and the arrow are turned. */
  const turned = (objects: SceneObjects) => {
    const angle = (name: string, axis: 'y' | 'z') => objects.scene.getObjectByName(name)?.rotation[axis];
    return { beam: angle('beam', 'y'), ring: angle('ring', 'z'), arrow: angle('arrow', 'y') };
  };

  it("turns the lighthouse's beam and the controller manager's ring as idle motion, and stops them at rest", () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const before = turned(objects);
    objects.ambient(1);
    const after = turned(objects);
    // Clockwise from above, as lighthouses usually turn.
    expect(after.beam).toBeLessThan(before.beam ?? 0);
    expect(after.ring).toBeDefined();
    expect(after.ring).not.toBeCloseTo(before.ring ?? 0);
    objects.ambient(0);
    expect(turned(objects)).toEqual(after);
    // None casts a shadow (#307: idle motion never moves one).
    for (const name of ['beam', 'ring', 'arrow']) {
      const casting: string[] = [];
      objects.scene.getObjectByName(name)?.traverse((o) => {
        if (o.castShadow) casting.push(o.type);
      });
      expect(casting).toEqual([]);
    }
  });

  it('points the beam where the turn of the light wants it, and goes on from there (#362)', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const beam = objects.scene.getObjectByName('beam');
    const off = (angle: number) => Math.abs(Math.sin((beam?.rotation.y ?? NaN) - angle));
    objects.pointBeam(2, 0.5);
    expect(off(2)).toBeGreaterThan(0.1);
    objects.pointBeam(2, 1);
    expect(off(2)).toBeCloseTo(0, 5);
    objects.ambient(0.1);
    expect(off(2)).toBeGreaterThan(0);
    expect(off(2)).toBeLessThan(0.1);
  });

  /** The beam's two sides, one mesh each. */
  const sides = (objects: SceneObjects) =>
    all(objects.scene.getObjectByName('beam') ?? objects.scene, (o): o is Mesh => o instanceof Mesh);

  it('starts the beam narrow at the lamp and widens it outward, both ways and a little down (#332)', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    objects.scene.updateMatrixWorld(true);
    const lamp = objects.scene.getObjectByName('beam')?.getWorldPosition(new Vector3()) ?? new Vector3();
    const ends = sides(objects).map((side) => {
      const position = side.geometry.getAttribute('position');
      const points = Array.from({ length: position.count }, (_, i) =>
        side.localToWorld(new Vector3().fromBufferAttribute(position, i)).sub(lamp),
      );
      const near = points.filter((point) => point.length() < 10);
      const far = points.filter((point) => point.length() >= 10);
      const middle = (of: Vector3[]) =>
        of.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(of.length);
      const width = (of: Vector3[]) => Math.max(...of.map((point) => point.distanceTo(middle(of))));
      expect(width(near)).toBeLessThan(1);
      expect(width(far)).toBeGreaterThan(5);
      return middle(far);
    });
    expect(ends).toHaveLength(2);
    const [one, other] = ends as [Vector3, Vector3];
    for (const end of ends) expect(end.y).toBeLessThan(-8);
    expect(one.x).toBeCloseTo(-other.x);
    expect(one.z).toBeCloseTo(-other.z);
  });

  /** What three.js would compile for this material: its shader once ours has added to it. */
  const compiled = (material: MeshStandardMaterial) => {
    const shader = {
      uniforms: {} as Record<string, { value: Vector3 & Vector4 }>,
      vertexShader: '',
      fragmentShader: 'void main() {\n#include <opaque_fragment>\n}',
    };
    material.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };
  const seaOf = (objects: SceneObjects) => standard(objects.water.children[1] as Mesh);

  it('lights the sea, the islands, the containers, the flags, and the ship as the beam passes (#332)', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const lit = all(
      objects.scene,
      (o): o is Mesh => o instanceof Mesh && (o.material as Material).type === 'MeshStandardMaterial',
    ).filter((mesh) => !standard(mesh).transparent);
    expect(lit.length).toBeGreaterThan(8);
    for (const mesh of lit) expect(compiled(standard(mesh)).fragmentShader).toContain('sweepLamp');
    // A phase the game brings later, too.
    expect(compiled(objects.podMaterial('CrashLoopBackOff', false)).fragmentShader).toContain('sweepLamp');
  });

  it("keeps its light out of a pod's room, and gives it back after (#332)", () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const lamp = compiled(standard(objects.controlPlaneGround)).uniforms.sweepLamp?.value;
    expect(lamp?.w).toBe(1);
    objects.inside(true);
    expect(lamp?.w).toBe(0);
    objects.ambient(1);
    expect(lamp?.w).toBe(0);
    objects.inside(false);
    objects.ambient(0);
    expect(lamp?.w).toBe(1);
  });

  it('lights where the beam points, and only as much as the lighthouse stands (#332)', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const { sweepLamp: from, sweepWay: way } = compiled(seaOf(objects)).uniforms;
    const beam = objects.scene.getObjectByName('beam');
    const pointing = () => {
      objects.scene.updateMatrixWorld(true);
      const [side] = sides(objects);
      const position = side?.geometry.getAttribute('position');
      const end = new Vector3();
      for (let i = 0; i < (position?.count ?? 0); i++)
        end.add(new Vector3().fromBufferAttribute(position as never, i));
      return side?.localToWorld(end.normalize()).sub(beam?.getWorldPosition(new Vector3()) ?? end);
    };
    for (const seconds of [0, 1, 4]) {
      objects.ambient(seconds);
      // Either side: the light goes both ways.
      const to = pointing();
      expect(Math.abs((to?.x ?? 0) * (way?.value.x ?? 0) + (to?.z ?? 0) * (way?.value.z ?? 0))).toBeCloseTo(
        Math.hypot(to?.x ?? 0, to?.z ?? 0) ** 2,
      );
      expect(way?.value.y).toBeCloseTo(to?.y ?? 0);
    }
    const lamp = beam?.getWorldPosition(new Vector3());
    expect(from?.value.x).toBeCloseTo(lamp?.x ?? 0);
    expect(from?.value.y).toBeCloseTo(lamp?.y ?? 0);
    expect(from?.value.w).toBe(1);
    // A lighthouse drawn at nothing gives no light.
    objects.components.get('kube-apiserver-control-plane')?.scale.setScalar(0);
    objects.ambient(0);
    expect(from?.value.w).toBe(0);
  });

  it("spins the scheduler's arrow once around, and back where it pointed (#309)", () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const start = turned(objects).arrow ?? 0;
    objects.spinScheduler(0.5);
    expect(turned(objects).arrow).toBeCloseTo(start + Math.PI);
    objects.spinScheduler(1);
    expect(turned(objects).arrow).toBeCloseTo(start);
    objects.ambient(1);
    expect(turned(objects).arrow).toBeCloseTo(start);
  });

  it('flies a flag at the top of its pole, or at 0.56 of it while in progress (#309)', () => {
    const { markers } = finish(buildScene(layout, 'high', palette));
    /** The pennant's tip: its point furthest out from the pole, halfway up it. */
    const tip = (key: string) => {
      const position = markers.get(key)?.geometry.getAttribute('position');
      let at = { x: -Infinity, y: 0 };
      for (let i = 0; i < (position?.count ?? 0); i++) {
        const x = position?.getX(i) ?? 0;
        if (x > at.x) at = { x, y: position?.getY(i) ?? 0 };
      }
      return at.y;
    };
    expect(tip('achievement:award')).toBeCloseTo(5.4 - 1.2 + 0.55);
    expect(tip('certificate:cka')).toBeCloseTo(5.4 * 0.56 - 1.2 + 0.55);
  });

  it('gives its node when any part of an island is picked, its crane too (#307)', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const keys = pickable(objects);
    objects.scene.updateMatrixWorld(true);
    const under = (x: number, z: number) => {
      const ray = new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0));
      ray.camera = new PerspectiveCamera();
      const hit = ray.intersectObjects([...keys.keys()], true).find(({ object }) => object instanceof Mesh);
      for (let object = hit?.object ?? null; object; object = object.parent) {
        const key = keys.get(object);
        if (key !== undefined) return key;
      }
      return undefined;
    };
    const [r, angle] = [4.2, -0.9];
    const out = (reach: number, x = 0) => [
      8 + x * Math.cos(angle) + reach * Math.sin(angle),
      reach * Math.cos(angle) - x * Math.sin(angle),
    ];
    for (const [x = 0, z = 0] of [
      // The jib, the crane's mast, the shore behind, the hut, and the end of the pier.
      [8 - 0.8 * r + 12, -0.34 * r],
      [8 - 0.8 * r, -0.34 * r],
      [8, -1.2 * r],
      out(r * 1.06, 3),
      out(r * 1.14 + 6),
    ])
      expect(under(x, z)).toBe('node:acme');
    expect(under(-18, 1.78 * 2.6)).toBe('node:oldco');
    expect(under(8, 60)).toBeUndefined();
  });

  it("lights a node's hut when its kubelet reports, and lets it fade with the waves (#307)", () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const halo = all(objects.nodes.get('acme') as Object3D, (o): o is Sprite => o instanceof Sprite)[0];
    const rest = halo?.scale.x ?? 0;
    objects.beat('acme');
    expect(halo?.scale.x).toBeGreaterThan(rest);
    objects.ambient(5);
    expect(halo?.scale.x).toBeCloseTo(rest);
    objects.beat('acme');
    objects.rest();
    expect(halo?.scale.x).toBeCloseTo(rest);
    // The control plane's own hut (#309).
    const own = all(objects.controlPlane, (o): o is Sprite => o instanceof Sprite).find(
      (sprite) => sprite.position.distanceTo(new Vector3(-5, 5.3, -6.5)) < 0.01,
    );
    const resting = own?.scale.x ?? 0;
    objects.beat(undefined);
    expect(own?.scale.x).toBeGreaterThan(resting);
  });

  it('swaps the harbor for the dark inside a pod, and back (#307, #311)', () => {
    const { scene, cluster, water, inside } = finish(buildScene(layout, 'high', palette));
    expect(water.parent).toBe(scene);
    const seen = () => [cluster.visible, water.visible];
    expect(seen()).toEqual([true, true]);
    const fog = () => (scene.fog as Fog).color.getHex();
    expect(fog()).toBe(hex(palette.haze));
    inside(true);
    expect(seen()).toEqual([false, false]);
    expect((scene.background as Color).getHex()).toBe(hex(palette.bg));
    expect(fog()).toBe(hex(palette.bg));
    inside(false);
    expect(seen()).toEqual([true, true]);
    expect(fog()).toBe(hex(palette.haze));
  });

  it('lights a pod from over the left shoulder, and the harbor from the west again after (#311)', () => {
    const { scene, inside } = finish(buildScene(layout, 'high', palette));
    const sun = scene.children.find((child): child is DirectionalLight => child instanceof DirectionalLight);
    if (!sun) throw new Error('no sun');
    const from = () => sun.position.clone().sub(sun.target.position).normalize();
    const west = from();
    inside(true);
    expect(from().distanceTo(new Vector3(-6, 14, 10).normalize())).toBeCloseTo(0);
    inside(false);
    expect(from().distanceTo(west)).toBeCloseTo(0);
  });

  it('moors a barge at every live node and hides it, and shows the raft for a project with no node (#306)', () => {
    const { barges, cluster } = finish(buildScene(layout, 'high', palette));
    const rafts = (group: typeof cluster) => group.children.filter((child) => child.position.z === -40);
    expect([...barges.keys()]).toEqual(['acme']);
    const barge = barges.get('acme');
    const { visible, rotation, position } = barge?.group ?? {};
    expect([visible, rotation?.y, position?.toArray()]).toEqual([false, 0.5, [30, 0, 4]]);
    expect(rafts(cluster).map((raft) => [raft.visible, raft.position.toArray()])).toEqual([
      [true, [0, 0, -40]],
    ]);
    const placed = { ...layout, pods: layout.pods.filter((each) => each.node !== undefined) };
    expect(rafts(finish(buildScene(placed, 'high', palette)).cluster)).toEqual([]);
  });

  it('turns a clone with its barge (#306)', () => {
    const { addPod } = finish(buildScene(layout, 'high', palette));
    const waiting = { slug: 'w', node: undefined, size: 1, phase: 'Pending' as const, faded: false };
    expect(addPod({ ...waiting, position: [1, 2, 3], turn: 0.5 }).rotation.y).toBe(0.5);
  });

  it('casts shadows over every live island, wherever the layout puts them', () => {
    const { scene } = finish(buildScene(layout, 'high', palette));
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

  it('puts the ship at its berth and moves it with the idle motion, on the water with the rest (#310)', () => {
    const { ship, cluster, ambient } = finish(buildScene(layout, 'high', palette));
    for (const object of [ship.group, ship.wake]) expect(object.parent).toBe(cluster);
    // The strings of lights: one group with the bulbs and their glow.
    const strings = cluster.children.filter(
      ({ children: [bulbs, glow] }) => bulbs instanceof InstancedMesh && glow instanceof Points,
    );
    expect(strings).toHaveLength(1);
    expect(ship.group.position.toArray()).toEqual(layout.ship);
    const hull = ship.group.children[0];
    ambient(1);
    expect(hull?.position.y).not.toBe(0);
  });

  it("picks the lighthouse island's ground as the control plane node, and its parts as themselves (#309)", () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const keys = pickable(objects);
    objects.scene.updateMatrixWorld(true);
    const under = (x: number, z: number) => {
      const ray = new Raycaster(new Vector3(x - 40, 50, z), new Vector3(0, -1, 0));
      ray.camera = new PerspectiveCamera();
      const hit = ray.intersectObjects([...keys.keys()], true).find(({ object }) => object instanceof Mesh);
      for (let object = hit?.object ?? null; object; object = object.parent) {
        const key = keys.get(object);
        if (key !== undefined) return key;
      }
      return undefined;
    };
    expect(under(3, -6)).toBe('node:control-plane');
    expect(under(0, -1.6)).toBe('component:kube-apiserver-control-plane');
    expect(under(6, 1.2)).toBe('component:kube-scheduler-control-plane');
    expect(under(-6, 1.2)).toBe('component:etcd-control-plane');
    expect(objects.outlines.has('control-plane')).toBe(true);
  });

  it('shares geometries and materials between objects of the same kind', () => {
    const { pods } = finish(buildScene(layout, 'high', palette));
    const [api, site, thesis] = ['api', 'site', 'thesis'].map((slug) => pod(pods, slug));
    expect(api?.geometry).toBe(thesis?.geometry);
    expect(api?.material).toBe(site?.material);
    expect(api?.material).not.toBe(thesis?.material);
  });

  it('casts soft shadows on the high tier and none on the low tier', () => {
    const casts = (tier: 'high' | 'low') =>
      all(finish(buildScene(layout, tier, palette)).scene, (o): o is Object3D => o.castShadow).length;
    expect(casts('high')).toBeGreaterThan(0);
    expect(casts('low')).toBe(0);
    const sun = all(
      finish(buildScene(layout, 'high', palette)).scene,
      (o): o is DirectionalLight => o instanceof DirectionalLight,
    );
    expect(sun).toHaveLength(1);
  });

  it('keeps the cluster in one group a pod room can hide, apart from the sea, the floor, and the lights', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    expect(objects.cluster.parent).toBe(objects.scene);
    for (const group of [objects.controlPlane, ...objects.nodes.values()])
      expect(group.parent).toBe(objects.cluster);
    for (const mesh of [
      ...objects.pods.values(),
      ...objects.components.values(),
      ...objects.markers.values(),
    ])
      expect(mesh.parent).toBe(objects.cluster);
    expect(
      objects.scene.children.filter((child) => child !== objects.cluster).map((child) => child.type),
    ).toEqual(['Group', 'Mesh', 'HemisphereLight', 'DirectionalLight']);
  });

  it('frees every geometry and material on dispose', () => {
    const objects = finish(buildScene(layout, 'high', palette));
    const resources = new Set<BufferGeometry | Material | Texture>();
    objects.scene.traverse((o) => {
      if ('geometry' in o && o.geometry instanceof BufferGeometry) resources.add(o.geometry);
      if ('material' in o && o.material instanceof Material) {
        resources.add(o.material);
        if ('map' in o.material && o.material.map instanceof Texture) resources.add(o.material.map);
      }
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
