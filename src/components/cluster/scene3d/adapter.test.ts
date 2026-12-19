import { atom } from 'nanostores';
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import type { Selection } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import { emptyGame, type GameState } from '@/lib/game/overlay';

import { connectScene } from './adapter';

import type { SceneObjects } from './build';
import type { Material, Color } from 'three';

const SELECTED = '#0000aa';
const ACCENT = '#0000bb';
const EDGE_SELECTED = '#0000cc';
const COMPONENT_SELECTED = '#0000dd';
const LIT = '#0000ee';
const box = new BoxGeometry(1, 1, 1);
const edges = new EdgesGeometry(box);

/** A fake scene: two nodes (one cordoned), a component, three pods, a marker. */
function fakeScene() {
  const platform = new MeshStandardMaterial({ color: '#111111' });
  const faded = new MeshStandardMaterial({ color: '#111111', transparent: true, opacity: 0.45 });
  const edge = new LineBasicMaterial({ color: '#222222' });
  const dashed = new LineDashedMaterial({ color: '#333333' });
  const node = (cordoned: boolean) => {
    const group = new Group();
    group.add(new Mesh(box, cordoned ? faded : platform), new LineSegments(edges, cordoned ? dashed : edge));
    return group;
  };
  const running = new MeshStandardMaterial({ color: '#00ff00' });
  const podEdge = new LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.6 });
  const pod = () => {
    const mesh = new Mesh(box, running);
    mesh.castShadow = true;
    mesh.add(new LineSegments(edges, podEdge));
    return mesh;
  };
  const glow = new MeshStandardMaterial({ color: '#444444', emissive: '#050505' });
  const objects: Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'> = {
    nodes: new Map([
      ['acme', node(false)],
      ['oldco', node(true)],
    ]),
    components: new Map([['etcd', new Mesh(box, glow)]]),
    pods: new Map([
      ['api', pod()],
      ['web', pod()],
      ['cli', pod()],
    ]),
    markers: new Map([['certificate:cka', new Mesh(box, glow)]]),
  };
  return { objects, materials: { platform, faded, edge, dashed, running, podEdge, glow } };
}

const bodyOf = (mesh: Mesh) => mesh.material as MeshStandardMaterial;
const edgeOf = (parent: Group | Mesh) =>
  (parent.children.find((child) => child instanceof LineSegments) as LineSegments).material as Material;
/** The edge's line material (dashed ones are line materials too). */
const lineOf = (parent: Group | Mesh) => {
  const material = edgeOf(parent);
  if (!(material instanceof LineBasicMaterial)) throw new Error('no line material');
  return material;
};
const hex = (color: Color) => `#${color.getHexString()}`;

const FAILED = '#ff0000';
const PENDING = '#ffaa00';

/** `cli` waits for a node. */
function setup() {
  const { objects, materials } = fakeScene();
  const selection = atom<Selection | undefined>(undefined);
  const filter = atom<{ skill: string } | undefined>(undefined);
  const game = atom<GameState>(emptyGame());
  const invalidate = vi.fn();
  // One material per phase, as the scene's shared pod materials.
  const phases = new Map<PodPhase, MeshStandardMaterial>();
  const podMaterial = vi.fn((_slug: string, phase: PodPhase) => {
    let found = phases.get(phase);
    if (!found) {
      found = new MeshStandardMaterial({ color: phase === 'CrashLoopBackOff' ? FAILED : PENDING });
      phases.set(phase, found);
    }
    return found;
  });
  const link = connectScene(objects, {
    stores: { selection, filter, game },
    podSizes: new Map(),
    podMaterial,
    palette: {
      selected: SELECTED,
      accent: ACCENT,
      edgeSelected: EDGE_SELECTED,
      componentSelected: COMPONENT_SELECTED,
      lit: LIT,
    },
    podNodes: new Map([
      ['api', 'acme'],
      ['web', 'acme'],
      ['cli', undefined],
    ]),
    podSkills: new Map([
      ['api', ['go', 'k8s']],
      ['web', ['react']],
      ['cli', ['rust']],
    ]),
    invalidate,
  });
  const get = (kind: keyof typeof objects, name: string) => {
    const found = objects[kind].get(name);
    if (!found) throw new Error(`no ${kind} ${name}`);
    return found;
  };
  const node = (name: string) => get('nodes', name) as Group;
  const mesh = (kind: 'components' | 'pods' | 'markers', name: string) => get(kind, name) as Mesh;
  return { objects, materials, selection, filter, game, invalidate, link, node, mesh };
}

describe('connectScene selection', () => {
  it('selects nothing until something is selected (the about panel)', () => {
    const { node, materials, link } = setup();
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    expect(link.state()).toEqual({
      selected: undefined,
      focused: undefined,
      dimmed: [],
      lit: [],
      rocking: [],
    });
  });

  it('selects a node, and clears it again when the selection clears', () => {
    const { selection, node, materials, link } = setup();
    selection.set({ kind: 'node', name: 'acme' });
    const body = bodyOf(node('acme').children[0] as Mesh);
    expect(hex(body.color)).toBe(SELECTED);
    expect(hex(lineOf(node('acme')).color)).toBe(EDGE_SELECTED);
    selection.set(undefined);
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    expect(link.state().selected).toBeUndefined();
  });

  it("lights the selected pod's node, and leaves the pod its phase color", () => {
    const { selection, mesh, node, materials, invalidate } = setup();
    invalidate.mockClear();
    selection.set({ kind: 'pod', name: 'api' });
    expect(bodyOf(mesh('pods', 'api'))).toBe(materials.running);
    expect(hex(bodyOf(node('acme').children[0] as Mesh).color)).toBe(SELECTED);
    expect(hex(lineOf(node('acme')).color)).toBe(EDGE_SELECTED);
    expect(invalidate).toHaveBeenCalled();
    // Still its node, then one with no node.
    selection.set({ kind: 'pod', name: 'web' });
    expect(hex(bodyOf(node('acme').children[0] as Mesh).color)).toBe(SELECTED);
    selection.set({ kind: 'pod', name: 'cli' });
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    expect(edgeOf(node('acme'))).toBe(materials.edge);
  });

  it('keeps a cordoned node faded and dashed when selected', () => {
    const { selection, node } = setup();
    selection.set({ kind: 'node', name: 'oldco' });
    const body = bodyOf(node('oldco').children[0] as Mesh);
    expect(body.opacity).toBeCloseTo(0.45);
    expect(hex(body.color)).toBe(SELECTED);
    const edge = edgeOf(node('oldco'));
    expect(edge).toBeInstanceOf(LineDashedMaterial);
    expect(hex(lineOf(node('oldco')).color)).toBe(EDGE_SELECTED);
  });

  it('fills a selected component and a selected marker with orange', () => {
    const { selection, mesh, materials } = setup();
    selection.set({ kind: 'component', name: 'etcd' });
    // A fill, not a glow: orange light on teal adds up to pink, and on gold to cream.
    expect(hex(bodyOf(mesh('components', 'etcd')).color)).toBe(COMPONENT_SELECTED);
    expect(bodyOf(mesh('markers', 'certificate:cka'))).toBe(materials.glow);
    selection.set({ kind: 'certificate', name: 'cka' });
    expect(bodyOf(mesh('components', 'etcd'))).toBe(materials.glow);
    expect(hex(bodyOf(mesh('markers', 'certificate:cka')).color)).toBe(COMPONENT_SELECTED);
  });

  it('highlights nothing for home, contact, or an unknown name', () => {
    const { selection, link } = setup();
    for (const value of [
      { kind: 'home', name: 'home' },
      { kind: 'contact', name: 'sohan' },
      { kind: 'pod', name: 'gone' },
    ] as const) {
      selection.set(value);
      expect(link.state().selected).toBeUndefined();
    }
  });
});

describe('connectScene filter', () => {
  it('dims the pods without the skill to 12%, and only pods', () => {
    const { filter, mesh, node, materials, link } = setup();
    filter.set({ skill: 'go' });
    expect(link.state().dimmed).toEqual(['cli', 'web']);
    const web = bodyOf(mesh('pods', 'web'));
    expect(web.transparent).toBe(true);
    expect(web.opacity).toBeCloseTo(0.12);
    expect(lineOf(mesh('pods', 'web')).opacity).toBeLessThan(0.12);
    expect(mesh('pods', 'web').castShadow).toBe(false);
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    filter.set(undefined);
    expect(link.state().dimmed).toEqual([]);
    expect(bodyOf(mesh('pods', 'web'))).toBe(materials.running);
    expect(mesh('pods', 'web').castShadow).toBe(true);
  });

  it('lights the pods with the skill, and puts them back when the filter clears', () => {
    const { filter, mesh, materials, link } = setup();
    filter.set({ skill: 'go' });
    expect(link.state().lit).toEqual(['api']);
    const api = bodyOf(mesh('pods', 'api'));
    expect(hex(api.emissive)).toBe(LIT);
    expect(api.opacity).toBe(1);
    filter.set(undefined);
    expect(link.state().lit).toEqual([]);
    expect(bodyOf(mesh('pods', 'api'))).toBe(materials.running);
  });
});

describe('connectScene step', () => {
  // The fake pods start at the origin.
  const y = (mesh: Mesh) => mesh.position.y;

  it('lifts the selected pod and the hovered one, and puts them back after', () => {
    const { selection, mesh, link } = setup();
    selection.set({ kind: 'pod', name: 'api' });
    link.focus('pod:web');
    link.step(0, false);
    expect([y(mesh('pods', 'api')), y(mesh('pods', 'web'))]).toEqual([1.5, 0.5]);
    selection.set(undefined);
    link.focus(undefined);
    link.step(16, false);
    expect([y(mesh('pods', 'api')), y(mesh('pods', 'web'))]).toEqual([0, 0]);
  });

  it('keeps moving only while a filter bobs a pod, and never under reduced motion', () => {
    const { filter, selection, link } = setup();
    // Even with a pod that waits for a node.
    expect(link.step(0, false)).toBe(false);
    selection.set({ kind: 'pod', name: 'api' });
    expect(link.step(0, false)).toBe(false);
    filter.set({ skill: 'go' });
    expect(link.step(0, false)).toBe(true);
    expect(link.step(0, true)).toBe(false);
    filter.set(undefined);
    expect(link.step(0, false)).toBe(false);
  });

  it('puts every pod back when stopped', () => {
    const { selection, mesh, link } = setup();
    selection.set({ kind: 'pod', name: 'api' });
    link.step(0, false);
    link.stop();
    expect(y(mesh('pods', 'api'))).toBe(0);
  });
});

describe('connectScene focus', () => {
  it('outlines a focused pod', () => {
    const { mesh, link, invalidate, materials } = setup();
    const api = mesh('pods', 'api');
    invalidate.mockClear();
    link.focus('pod:api');
    expect(hex(lineOf(api).color)).toBe(ACCENT);
    expect(lineOf(api).opacity).toBe(1);
    expect(bodyOf(api)).toBe(materials.running);
    expect(invalidate).toHaveBeenCalledOnce();
    expect(link.state().focused).toBe('pod:api');
  });

  it('outlines a focused node without recoloring its platform', () => {
    const { node, link, materials } = setup();
    link.focus('node:acme');
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    expect(hex(lineOf(node('acme')).color)).toBe(ACCENT);
  });

  it('gives focused components and markers a soft glow in their own color', () => {
    const { mesh, link, selection } = setup();
    link.focus('component:etcd');
    const focused = bodyOf(mesh('components', 'etcd'));
    expect(hex(focused.emissive)).toBe(hex(focused.color));
    selection.set({ kind: 'component', name: 'etcd' });
    expect(bodyOf(mesh('components', 'etcd')).emissiveIntensity).toBeGreaterThan(focused.emissiveIntensity);
  });

  it('keeps the selected look when the selected object takes focus', () => {
    const { selection, mesh, link } = setup();
    selection.set({ kind: 'component', name: 'etcd' });
    const selected = bodyOf(mesh('components', 'etcd'));
    link.focus('component:etcd');
    expect(bodyOf(mesh('components', 'etcd'))).toBe(selected);
  });

  it('moves focus and clears it', () => {
    const { mesh, link, materials } = setup();
    link.focus('pod:api');
    link.focus('pod:web');
    expect(edgeOf(mesh('pods', 'api'))).toBe(materials.podEdge);
    expect(hex(lineOf(mesh('pods', 'web')).color)).toBe(ACCENT);
    link.focus(undefined);
    expect(edgeOf(mesh('pods', 'web'))).toBe(materials.podEdge);
    expect(link.state().focused).toBeUndefined();
  });

  it('ignores unknown keys and repeats', () => {
    const { link, invalidate } = setup();
    link.focus('pod:api');
    invalidate.mockClear();
    link.focus('pod:api');
    link.focus('pod:missing');
    expect(link.state().focused).toBeUndefined();
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('puts the focused object back on its shared material when stopped', () => {
    const { mesh, link, materials } = setup();
    link.focus('pod:api');
    link.stop();
    expect(edgeOf(mesh('pods', 'api'))).toBe(materials.podEdge);
  });
});

describe('connectScene cleanup', () => {
  it('stops following the stores and puts every shared material back', () => {
    const { filter, selection, mesh, materials, invalidate, link } = setup();
    selection.set({ kind: 'pod', name: 'api' });
    filter.set({ skill: 'react' });
    link.stop();
    invalidate.mockClear();
    selection.set({ kind: 'pod', name: 'web' });
    filter.set({ skill: 'go' });
    expect(invalidate).not.toHaveBeenCalled();
    for (const name of ['api', 'web', 'cli']) {
      expect(bodyOf(mesh('pods', name))).toBe(materials.running);
      expect(edgeOf(mesh('pods', name))).toBe(materials.podEdge);
    }
  });

  it('frees the materials it made', () => {
    const { selection, mesh, link } = setup();
    selection.set({ kind: 'component', name: 'etcd' });
    const made = bodyOf(mesh('components', 'etcd'));
    const dispose = vi.spyOn(made, 'dispose');
    link.stop();
    expect(dispose).toHaveBeenCalled();
  });
});

describe('connectScene game state (#238)', () => {
  const crash = (slug: string, size = 1): GameState => ({
    pods: { [slug]: { phase: 'CrashLoopBackOff', size } },
    replicas: {},
  });

  it("paints a pod in its game phase, and back in the content's once the game resets", () => {
    const { game, mesh, materials, invalidate } = setup();
    invalidate.mockClear();
    game.set(crash('api'));
    expect(hex(bodyOf(mesh('pods', 'api')).color)).toBe(FAILED);
    expect(mesh('pods', 'web').material).toBe(materials.running);
    expect(invalidate).toHaveBeenCalled();
    game.set(emptyGame());
    expect(mesh('pods', 'api').material).toBe(materials.running);
  });

  it('keeps a skill filter dimming a pod that changes phase', () => {
    const { game, filter, mesh } = setup();
    filter.set({ skill: 'react' });
    game.set(crash('api'));
    const body = bodyOf(mesh('pods', 'api'));
    expect(hex(body.color)).toBe(FAILED);
    expect(body.opacity).toBeCloseTo(0.12);
  });

  it("eases a pod toward its size at the concept's rate, and lands it at once under reduced motion", () => {
    const { game, mesh, link } = setup();
    const api = mesh('pods', 'api');
    game.set(crash('api', 0.05));
    link.step(0, false);
    expect(api.scale.x).toBe(1);
    // A 50 ms frame (the concept's longest): 0.05 * 6 of the way there; a long pause counts as one.
    expect(link.step(50, false)).toBe(true);
    expect(api.scale.x).toBeCloseTo(1 - 0.95 * 0.3);
    link.step(5050, false);
    expect(api.scale.x).toBeCloseTo(0.715 - 0.665 * 0.3);
    for (let now = 5100; now < 8000; now += 50) link.step(now, false);
    expect(api.scale.x).toBeCloseTo(0.05);
    game.set(crash('api', 1));
    link.step(8050, true);
    expect(api.scale.x).toBe(1);
  });

  it('keeps every pod at its own size when it connects mid-boot, while the pods are still flat', () => {
    // The boot (boot.ts) grows each pod from 0 to its size; the scene connects before it does.
    const { objects } = fakeScene();
    for (const mesh of objects.pods.values()) mesh.scale.setScalar(0);
    const link = connectScene(objects, {
      stores: { selection: atom(), filter: atom(), game: atom(emptyGame()) },
      palette: {
        selected: SELECTED,
        accent: ACCENT,
        edgeSelected: EDGE_SELECTED,
        componentSelected: ACCENT,
        lit: LIT,
      },
      podNodes: new Map([['api', 'acme']]),
      podSkills: new Map(),
      podSizes: new Map([
        ['api', 1],
        ['web', 0.8],
      ]),
      podMaterial: () => new MeshStandardMaterial(),
      invalidate: vi.fn(),
    });
    // The boot ends: every pod has its size again. A click wakes the loop, and nothing may shrink.
    const api = objects.pods.get('api');
    const web = objects.pods.get('web');
    api?.scale.setScalar(1);
    web?.scale.setScalar(0.8);
    link.step(0, false);
    link.step(16, false);
    expect([api?.scale.x, web?.scale.x]).toEqual([1, 0.8]);
    link.stop();
    expect([api?.scale.x, web?.scale.x]).toEqual([1, 0.8]);
  });

  it('starts a fresh time step when the loop wakes from sleep', () => {
    const { game, mesh, link } = setup();
    const api = mesh('pods', 'api');
    // Terminating doesn't rock, so the loop can sleep once the pod has shrunk.
    const going = (size: number): GameState => ({
      pods: { api: { phase: 'Terminating', size } },
      replicas: {},
    });
    game.set(going(0.05));
    let now = 0;
    while (link.step(now, false) && now < 10_000) now += 50;
    expect(now).toBeLessThan(10_000);
    expect(api.scale.x).toBeCloseTo(0.05);
    game.set(going(1));
    // Woken a minute later: the first frame measures no time, so the pod starts growing from here.
    link.step(60_000, false);
    expect(api.scale.x).toBeCloseTo(0.05);
    link.step(60_050, false);
    expect(api.scale.x).toBeCloseTo(0.05 + 0.95 * 0.3);
  });

  it('rocks a crashing pod only while motion is allowed, and stops when it heals', () => {
    const { game, mesh, link } = setup();
    const api = mesh('pods', 'api');
    game.set(crash('api'));
    link.step(400, false);
    expect(api.rotation.z).toBeCloseTo(Math.sin(400 / 90) * 0.12);
    expect(link.state().rocking).toEqual(['pod:api']);
    link.step(400, true);
    expect(api.rotation.z).toBe(0);
    expect(link.state().rocking).toEqual([]);
    game.set(emptyGame());
    link.step(800, false);
    expect(api.rotation.z).toBe(0);
  });

  it('keeps the frame loop running while a pod shakes or eases, and only then', () => {
    const { game, link } = setup();
    expect(link.step(0, false)).toBe(false);
    game.set(crash('web'));
    expect(link.step(16, false)).toBe(true);
    expect(link.step(32, true)).toBe(false);
    game.set({ pods: { web: { phase: 'Terminating', size: 0.05 } }, replicas: {} });
    expect(link.step(48, false)).toBe(true);
    for (let now = 100; now < 3000; now += 50) link.step(now, false);
    expect(link.step(3000, false)).toBe(false);
  });

  it('puts the size, the tilt, and the content phase back when stopped', () => {
    const { game, mesh, link, materials } = setup();
    const api = mesh('pods', 'api');
    game.set(crash('api', 0.05));
    link.step(0, false);
    link.step(500, false);
    link.stop();
    expect([api.scale.x, api.rotation.z]).toEqual([1, 0]);
    expect(api.material).toBe(materials.running);
    game.set(emptyGame());
  });
});

describe('connectScene clones (#249)', () => {
  const clone = (link: ReturnType<typeof setup>['link'], slug = 'api-r2') => {
    const mesh = new Mesh(box, new MeshStandardMaterial({ color: '#00ff00' }));
    mesh.add(new LineSegments(edges, new LineBasicMaterial({ color: '#000000' })));
    link.add(slug, mesh, 'api');
    return mesh;
  };
  const creating: GameState = {
    pods: { 'api-r2': { phase: 'ContainerCreating', size: 1 } },
    replicas: { api: 2 },
  };

  it('grows a clone in from nothing in its game phase, and at once under reduced motion', () => {
    const { game, link } = setup();
    game.set(creating);
    const grown = clone(link);
    expect(hex(bodyOf(grown).color)).toBe(PENDING);
    link.step(0, false);
    expect(grown.scale.x).toBe(0);
    expect(link.step(50, false)).toBe(true);
    expect(grown.scale.x).toBeCloseTo(0.3);
    const other = clone(link, 'api-r3');
    link.step(100, true);
    expect([grown.scale.x, other.scale.x]).toEqual([1, 1]);
  });

  it('draws a clone at its size at once when the scene is rebuilt, so it never grows in twice', () => {
    const { link } = setup();
    const mesh = new Mesh(box, new MeshStandardMaterial());
    link.add('api-r2', mesh, 'api', false);
    link.step(0, false);
    expect(mesh.scale.x).toBe(1);
  });

  it("selects and dims a clone as its pod: its pod's node and skills", () => {
    const { selection, filter, link, node, materials } = setup();
    const grown = clone(link);
    selection.set({ kind: 'pod', name: 'api-r2' });
    expect(link.state().selected).toBe('pod:api-r2');
    expect(hex(bodyOf(node('acme').children[0] as Mesh).color)).toBe(SELECTED);
    filter.set({ skill: 'react' });
    expect(link.state().dimmed).toContain('api-r2');
    filter.set({ skill: 'go' });
    expect(link.state().lit).toContain('api-r2');
    expect(bodyOf(grown)).not.toBe(materials.running);
  });

  it('forgets a removed clone: its selection, focus, and filter go with it', () => {
    const { selection, filter, link, invalidate } = setup();
    clone(link);
    selection.set({ kind: 'pod', name: 'api-r2' });
    filter.set({ skill: 'react' });
    link.focus('pod:api-r2');
    invalidate.mockClear();
    link.remove('api-r2');
    expect(link.state()).toMatchObject({ selected: undefined, focused: undefined });
    expect(link.state().dimmed).not.toContain('api-r2');
    expect(invalidate).toHaveBeenCalled();
    link.focus('pod:api-r2');
    expect(link.state().focused).toBeUndefined();
    link.remove('nothing');
  });

  it('selects a clone that comes after its selection was made', () => {
    const { selection, link } = setup();
    selection.set({ kind: 'pod', name: 'api-r2' });
    clone(link);
    expect(link.state().selected).toBe('pod:api-r2');
  });

  it('slides a clone to a new place, and puts it there at once under reduced motion (#280)', () => {
    const { link } = setup();
    const mesh = clone(link);
    link.step(0, true);
    link.move('api-r2', [10, 2, -4]);
    link.step(50, false);
    expect(link.step(100, false)).toBe(true);
    expect(mesh.position.x).toBeGreaterThan(0);
    expect(mesh.position.x).toBeLessThan(10);
    for (let now = 150; now < 4000; now += 50) link.step(now, false);
    expect(mesh.position.toArray()).toEqual([10, 2, -4]);
    expect(link.step(4050, false)).toBe(false);
    link.move('api-r2', [0, 1, 0]);
    link.step(4100, true);
    expect(mesh.position.toArray()).toEqual([0, 1, 0]);
    link.move('nothing', [0, 0, 0]);
  });

  it("leaves a waiting clone still, and its pod's node unlit while it's selected (#280)", () => {
    const { game, selection, link, node } = setup();
    const bare = bodyOf(node('acme').children[0] as Mesh);
    game.set({ pods: {}, replicas: { api: 2 }, waiting: ['api-r2'] });
    clone(link);
    selection.set({ kind: 'pod', name: 'api-r2' });
    expect(bodyOf(node('acme').children[0] as Mesh)).toBe(bare);
    for (let now = 0; now < 3000; now += 50) link.step(now, false);
    // Its barge holds it up, so the scene can stop drawing.
    expect(link.step(3000, false)).toBe(false);
    // Placed: its node lights up as for any selected pod.
    game.set({ pods: {}, replicas: { api: 2 }, waiting: [] });
    expect(hex(bodyOf(node('acme').children[0] as Mesh).color)).toBe(SELECTED);
  });

  it('turns a clone from the barge to its island as it slides, by the shorter way for a cube (#306)', () => {
    const { link } = setup();
    const mesh = clone(link);
    mesh.rotation.y = 2.6;
    link.step(0, true);
    link.move('api-r2', [10, 2, -4], 0);
    link.step(50, false);
    // A cube looks the same every quarter turn, so it never has more than an eighth to go.
    expect(Math.abs(mesh.rotation.y)).toBeLessThanOrEqual(Math.PI / 4);
    for (let now = 100; now < 4000; now += 50) link.step(now, false);
    expect(mesh.rotation.y).toBe(0);
  });
});

describe('connectScene stacks (#306)', () => {
  /** `web` stands on `api`. */
  const stacked = () => {
    const all = setup();
    all.mesh('pods', 'web').position.y = 1;
    const { selection, filter, game } = all;
    const link = connectScene(all.objects, {
      stores: { selection, filter, game },
      podSizes: new Map(),
      podMaterial: () => all.materials.running,
      palette: {
        selected: SELECTED,
        accent: ACCENT,
        edgeSelected: EDGE_SELECTED,
        componentSelected: COMPONENT_SELECTED,
        lit: LIT,
      },
      podNodes: new Map(),
      podSkills: new Map([['api', ['go']]]),
      invalidate: all.invalidate,
    });
    link.stack(new Map([['web', 'api']]));
    link.step(0, false);
    return { ...all, link, api: all.mesh('pods', 'api'), web: all.mesh('pods', 'web') };
  };

  it('keeps a pod with one on top down, and lifts the one on top', () => {
    const { selection, filter, link, api, web } = stacked();
    selection.set({ kind: 'pod', name: 'api' });
    filter.set({ skill: 'go' });
    link.focus('pod:api');
    expect(link.step(16, false)).toBe(false);
    expect([api.position.y, web.position.y]).toEqual([0, 1]);
    selection.set({ kind: 'pod', name: 'web' });
    link.step(32, false);
    expect([api.position.y, web.position.y]).toEqual([0, 2.5]);
  });

  it('sinks the pod on top as the one under it shrinks, and lifts it again as that grows back', () => {
    const { game, link, api, web } = stacked();
    game.set({ pods: { api: { phase: 'Terminating', size: 0.05 } }, replicas: {} });
    for (let now = 50; now < 3000; now += 50) {
      link.step(now, false);
      // Both are 1 high. The lower one shrinks toward the deck, and the other stands right on it.
      expect(api.position.y - api.scale.x / 2).toBeCloseTo(-0.5);
      expect(web.position.y - 0.5).toBeCloseTo(api.position.y + api.scale.x / 2);
    }
    expect(web.position.y).toBeCloseTo(0.05);
    game.set(emptyGame());
    link.step(3050, true);
    expect([api.position.y, web.position.y]).toEqual([0, 1]);
  });

  it('brings the one on top down from where it sank to, once the other is gone', () => {
    const { game, link, web } = stacked();
    game.set({ pods: { api: { phase: 'Terminating', size: 0 } }, replicas: {} });
    for (let now = 50; now < 3000; now += 50) link.step(now, false);
    expect(web.position.y).toBeCloseTo(0);
    link.remove('api');
    link.move('web', [0, 0, 0]);
    link.stack(new Map());
    link.step(3050, false);
    expect(web.position.y).toBeCloseTo(0);
  });
});
