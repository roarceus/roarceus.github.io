import { atom } from 'nanostores';
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import type { PanelTarget, Selection } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import { emptyGame, type GameState } from '@/lib/game/overlay';
import { HOOK, HOP_MS } from '@/lib/scene/crane';
import { LIFT_MS } from '@/lib/scene/lift';
import { BARGE, DECK, POD } from '@/lib/scene/places';

import { connectScene } from './adapter';
import { bargeKit, SURFACE_MS } from './barges';
import { craneKit } from './cranes';
import { TOKENS, type Palette } from './palette';

import type { Material, Color } from 'three';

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
  const node = (cordoned: boolean) => {
    const group = new Group();
    group.add(new Mesh(box, cordoned ? faded : platform));
    return group;
  };
  const ring = new MeshBasicMaterial({ color: EDGE_SELECTED });
  const outline = () => {
    const mesh = new Mesh(box, ring);
    mesh.visible = false;
    return mesh;
  };
  const running = new MeshStandardMaterial({ color: '#00ff00' });
  const podEdge = new LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.6 });
  const pod = () => {
    const mesh = new Mesh(box, running);
    mesh.castShadow = true;
    const edge = new LineSegments(edges, podEdge);
    edge.visible = false;
    mesh.add(edge);
    return mesh;
  };
  const glow = new MeshStandardMaterial({ color: '#444444', emissive: '#050505' });
  const smoke = { group: new Group(), show: vi.fn(), step: vi.fn() };
  const shaft = new Mesh(box);
  shaft.visible = false;
  const objects: Parameters<typeof connectScene>[0] = {
    cranes: new Map(),
    barges: new Map(),
    shaft,
    smoke,
    outlines: new Map([
      ['acme', outline()],
      ['oldco', outline()],
    ]),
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
    markers: new Map([
      ['certificate:cka', new Mesh(box, glow)],
      ['achievement:star', new Mesh(box, glow)],
    ]),
  };
  return { objects, smoke, shaft, materials: { platform, faded, running, podEdge, glow } };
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
const outlinedPod = (mesh: Mesh) =>
  mesh.children.some((child) => child instanceof LineSegments && child.visible);
const hex = (color: Color) => `#${color.getHexString()}`;

const FAILED = '#ff0000';
const PENDING = '#ffaa00';

/** `cli` waits for a node. */
function setup(change?: (objects: Parameters<typeof connectScene>[0]) => void) {
  const { objects, materials, smoke, shaft } = fakeScene();
  change?.(objects);
  const selection = atom<Selection | undefined>(undefined);
  const filter = atom<{ skill: string } | undefined>(undefined);
  const game = atom<GameState>(emptyGame());
  const panel = atom<{ target: PanelTarget } | undefined>(undefined);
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
    stores: { selection, filter, game, panel },
    podSizes: new Map(),
    podMaterial,
    palette: {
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
  const get = (kind: 'nodes' | 'components' | 'pods' | 'markers', name: string) => {
    const found = objects[kind].get(name);
    if (!found) throw new Error(`no ${kind} ${name}`);
    return found;
  };
  const node = (name: string) => get('nodes', name) as Group;
  /** The color of the hex around a node's yard, while it shows. */
  const outlined = (name: string) => {
    const ring = objects.outlines.get(name);
    return ring?.visible ? hex(ring.material.color) : undefined;
  };
  const mesh = (kind: 'components' | 'pods' | 'markers', name: string) => get(kind, name) as Mesh;
  return {
    objects,
    materials,
    smoke,
    shaft,
    panel,
    selection,
    filter,
    game,
    invalidate,
    link,
    node,
    outlined,
    mesh,
  };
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
      smoking: [],
      lifting: [],
      barges: [],
    });
  });

  it('outlines the lighthouse island when the control plane node is selected (#309)', () => {
    const lighthouse = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: EDGE_SELECTED }));
    lighthouse.visible = false;
    const { selection } = setup((objects) => {
      objects.outlines.set('control-plane', lighthouse);
    });
    selection.set({ kind: 'node', name: 'control-plane' });
    expect(lighthouse.visible).toBe(true);
    selection.set(undefined);
    expect(lighthouse.visible).toBe(false);
  });

  it('fills a selected part colored per vertex all orange, its arrow too, and brightens it on focus (#309)', () => {
    const painted = new MeshStandardMaterial({ vertexColors: true });
    const part = new Mesh(new BoxGeometry(1, 1, 1), painted);
    const arrow = new Mesh(new BoxGeometry(1, 1, 1), painted);
    part.add(arrow);
    const { selection, link } = setup((objects) => {
      objects.components.set('kube-scheduler', part);
    });
    selection.set({ kind: 'component', name: 'kube-scheduler' });
    const selected = bodyOf(part);
    expect([selected.vertexColors, hex(selected.color)]).toEqual([false, COMPONENT_SELECTED]);
    expect(arrow.material).toBe(selected);
    selection.set(undefined);
    expect([part.material, arrow.material]).toEqual([painted, painted]);
    link.focus('component:kube-scheduler');
    expect(bodyOf(part).vertexColors).toBe(true);
    expect(bodyOf(part).color.r).toBeGreaterThan(1);
    expect(arrow.material).toBe(part.material);
  });

  it("keeps the lighthouse's light on a part that's selected (#332)", () => {
    const painted = new MeshStandardMaterial({ vertexColors: true });
    const light = vi.fn();
    painted.onBeforeCompile = light;
    const part = new Mesh(new BoxGeometry(1, 1, 1), painted);
    const { selection } = setup((objects) => {
      objects.components.set('kube-scheduler', part);
    });
    selection.set({ kind: 'component', name: 'kube-scheduler' });
    expect(part.material).not.toBe(painted);
    bodyOf(part).onBeforeCompile({} as never, {} as never);
    expect(light).toHaveBeenCalledOnce();
  });

  it('outlines a selected node, past or not, and leaves its ground as it is (#307)', () => {
    const { selection, node, outlined, materials, link } = setup();
    expect([outlined('acme'), outlined('oldco')]).toEqual([undefined, undefined]);
    selection.set({ kind: 'node', name: 'acme' });
    expect([outlined('acme'), outlined('oldco')]).toEqual([EDGE_SELECTED, undefined]);
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    selection.set({ kind: 'node', name: 'oldco' });
    expect([outlined('acme'), outlined('oldco')]).toEqual([undefined, EDGE_SELECTED]);
    expect((node('oldco').children[0] as Mesh).material).toBe(materials.faded);
    selection.set(undefined);
    expect([outlined('acme'), outlined('oldco')]).toEqual([undefined, undefined]);
    expect(link.state().selected).toBeUndefined();
  });

  it("outlines the selected pod's node, and leaves the pod its phase color", () => {
    const { selection, mesh, outlined, materials, invalidate } = setup();
    invalidate.mockClear();
    selection.set({ kind: 'pod', name: 'api' });
    expect(bodyOf(mesh('pods', 'api'))).toBe(materials.running);
    expect(outlined('acme')).toBe(EDGE_SELECTED);
    expect(invalidate).toHaveBeenCalled();
    // Still its node, then one with no node.
    selection.set({ kind: 'pod', name: 'web' });
    expect(outlined('acme')).toBe(EDGE_SELECTED);
    selection.set({ kind: 'pod', name: 'cli' });
    expect(outlined('acme')).toBeUndefined();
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

  it("fills an award's flag orange while the details show it, its island selected (#309)", () => {
    const { selection, panel, mesh, materials, outlined, link } = setup();
    // `describe achievement star` shows the award and selects the island where I earned it.
    panel.set({ target: { kind: 'achievement', name: 'star' } });
    selection.set({ kind: 'node', name: 'acme' });
    expect(hex(bodyOf(mesh('markers', 'achievement:star')).color)).toBe(COMPONENT_SELECTED);
    expect(outlined('acme')).toBe(EDGE_SELECTED);
    expect(link.state().award).toBe('achievement:star');
    // Another view of the same island: the flag is gold again.
    panel.set({ target: { kind: 'node', name: 'acme' } });
    expect(bodyOf(mesh('markers', 'achievement:star'))).toBe(materials.glow);
    // Nothing selected (Esc): neither.
    panel.set({ target: { kind: 'achievement', name: 'star' } });
    selection.set(undefined);
    expect(bodyOf(mesh('markers', 'achievement:star'))).toBe(materials.glow);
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
  it('dims the pods without the skill to 14%, and only pods', () => {
    const { filter, mesh, node, materials, link } = setup();
    filter.set({ skill: 'go' });
    expect(link.state().dimmed).toEqual(['cli', 'web']);
    const web = bodyOf(mesh('pods', 'web'));
    expect(web.transparent).toBe(true);
    expect(web.opacity).toBeCloseTo(0.14);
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

  /** Long enough for a raised pod to settle. */
  const settle = (link: ReturnType<typeof setup>['link'], from = 0, reduced = false) => {
    for (let now = from; now < from + 3000; now += 50) link.step(now, reduced);
  };

  it('raises the selected pod on its light, eased, and lets it down after', () => {
    const { selection, mesh, link, shaft } = setup();
    const api = mesh('pods', 'api');
    selection.set({ kind: 'pod', name: 'api' });
    link.step(0, false);
    expect(link.step(50, false)).toBe(true);
    // The concept's rate: 8 a second.
    expect(y(api)).toBeCloseTo(1.5 * 0.4);
    settle(link, 100);
    expect([y(api), shaft.visible]).toEqual([1.5, true]);
    // From the bottom of where it stands to the bottom of where it hangs.
    expect([shaft.position.y, shaft.scale.y]).toEqual([-0.5, 1.5]);
    expect(link.step(3200, false)).toBe(false);
    selection.set(undefined);
    settle(link, 4000);
    expect([y(api), shaft.visible]).toEqual([0, false]);
  });

  it('only outlines a hovered pod', () => {
    const { mesh, link } = setup();
    link.focus('pod:web');
    settle(link);
    expect(y(mesh('pods', 'web'))).toBe(0);
  });

  it('raises at once under reduced motion', () => {
    const { selection, mesh, link, shaft } = setup();
    selection.set({ kind: 'pod', name: 'api' });
    expect(link.step(0, true)).toBe(false);
    expect([y(mesh('pods', 'api')), shaft.visible]).toEqual([1.5, true]);
  });

  it('puts every pod back when stopped', () => {
    const { selection, mesh, link } = setup();
    selection.set({ kind: 'pod', name: 'api' });
    link.step(0, true);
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
    expect([outlinedPod(api), outlinedPod(mesh('pods', 'web'))]).toEqual([true, false]);
    expect(bodyOf(api)).toBe(materials.running);
    expect(invalidate).toHaveBeenCalledOnce();
    expect(link.state().focused).toBe('pod:api');
  });

  it('outlines a focused node without recoloring its platform', () => {
    const { node, link, outlined, materials, selection } = setup();
    link.focus('node:acme');
    expect((node('acme').children[0] as Mesh).material).toBe(materials.platform);
    expect(outlined('acme')).toBe(ACCENT);
    selection.set({ kind: 'node', name: 'acme' });
    expect(outlined('acme')).toBe(EDGE_SELECTED);
    link.focus(undefined);
    selection.set(undefined);
    expect(outlined('acme')).toBeUndefined();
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
    expect(body.opacity).toBeCloseTo(0.14);
  });

  it('takes a pod away and brings it back at once where no crane can', () => {
    const { game, mesh, link } = setup();
    const api = mesh('pods', 'api');
    const going = (size: number): GameState => ({
      pods: { api: { phase: 'Terminating', size } },
      replicas: {},
    });
    game.set(going(0.05));
    link.step(0, false);
    expect([api.visible, api.scale.x]).toEqual([false, 1]);
    game.set(going(1));
    link.step(16, false);
    expect(api.visible).toBe(true);
  });

  it('keeps every pod at its own size when it connects while they are drawn flat', () => {
    const { objects } = fakeScene();
    for (const mesh of objects.pods.values()) mesh.scale.setScalar(0);
    const link = connectScene(objects, {
      stores: { selection: atom(), filter: atom(), game: atom(emptyGame()) },
      palette: {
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
    // Every pod has its size again. A click wakes the loop, and nothing may shrink.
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
    const { selection, mesh, link } = setup();
    const api = mesh('pods', 'api');
    link.step(0, false);
    selection.set({ kind: 'pod', name: 'api' });
    // Woken a minute later: the first frame measures no time, so the pod starts rising from here.
    link.step(60_000, false);
    expect(api.position.y).toBe(0);
    link.step(60_050, false);
    expect(api.position.y).toBeCloseTo(1.5 * 0.4);
  });

  it('smokes from the failing pods, still or not, until they heal (#308)', () => {
    const { game, mesh, link, smoke } = setup();
    expect(smoke.show).toHaveBeenLastCalledWith([]);
    game.set(crash('api'));
    expect(smoke.show).toHaveBeenLastCalledWith([mesh('pods', 'api')]);
    expect(link.state().smoking).toEqual(['pod:api']);
    // The smoke is idle motion: the pod itself stays put.
    expect(link.step(0, false)).toBe(false);
    expect(mesh('pods', 'api').rotation.z).toBe(0);
    game.set(emptyGame());
    expect(smoke.show).toHaveBeenLastCalledWith([]);
    expect(link.state().smoking).toEqual([]);
  });

  it('puts the place and the content phase back when stopped', () => {
    const { game, mesh, link, materials } = setup();
    const api = mesh('pods', 'api');
    game.set(crash('api', 0.05));
    link.step(0, false);
    link.stop();
    expect([api.visible, api.position.y]).toEqual([true, 0]);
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

  it('shows a clone at once, in its game phase, where no crane can lift it', () => {
    const { game, link } = setup();
    game.set(creating);
    const added = clone(link);
    expect(hex(bodyOf(added).color)).toBe(PENDING);
    link.step(0, false);
    expect([added.visible, added.scale.x]).toEqual([true, 1]);
  });

  it("selects and dims a clone as its pod: its pod's node and skills", () => {
    const { selection, filter, link, outlined, materials } = setup();
    const grown = clone(link);
    selection.set({ kind: 'pod', name: 'api-r2' });
    expect(link.state().selected).toBe('pod:api-r2');
    expect(outlined('acme')).toBe(EDGE_SELECTED);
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

  it("moves a clone to a new place with the concept's hop, at once under reduced motion (#280)", () => {
    const { link } = setup();
    const mesh = clone(link);
    link.step(0, true);
    link.move('api-r2', [10, 2, -4]);
    link.step(50, false);
    expect(link.step(50 + 260, false)).toBe(true);
    // Halfway, and up in the air.
    expect(mesh.position.x).toBeCloseTo(5);
    expect(mesh.position.y).toBeCloseTo(1 + 2.4);
    link.step(50 + 520, false);
    expect(mesh.position.toArray()).toEqual([10, 2, -4]);
    expect(link.step(600, false)).toBe(false);
    link.move('api-r2', [0, 1, 0]);
    link.step(650, true);
    expect(mesh.position.toArray()).toEqual([0, 1, 0]);
    link.move('nothing', [0, 0, 0]);
  });

  it("leaves a waiting clone still, and its pod's node unlit while it's selected (#280)", () => {
    const { game, selection, link, outlined } = setup();
    game.set({ pods: {}, replicas: { api: 2 }, waiting: ['api-r2'] });
    clone(link);
    selection.set({ kind: 'pod', name: 'api-r2' });
    expect(outlined('acme')).toBeUndefined();
    for (let now = 0; now < 3000; now += 50) link.step(now, false);
    // Its barge holds it up, so the scene can stop drawing.
    expect(link.step(3000, false)).toBe(false);
    // Placed: its node lights up as for any selected pod.
    game.set({ pods: {}, replicas: { api: 2 }, waiting: [] });
    expect(outlined('acme')).toBe(EDGE_SELECTED);
  });

  it('slides a waiting clone up the barge without a hop (#306)', () => {
    const { game, link } = setup();
    game.set({ pods: {}, replicas: { api: 2 }, waiting: ['api-r2'] });
    const mesh = clone(link);
    link.step(0, true);
    link.move('api-r2', [4, 0, 0], 2.6);
    link.step(50, false);
    link.step(50 + 260, false);
    expect([mesh.position.x, mesh.position.y]).toEqual([expect.closeTo(2), 0]);
    link.step(600, false);
    expect(mesh.rotation.y).toBe(2.6);
  });
});

/** `acme` stands at the origin with a crane; `api` and `web` stand there at a pod's own size. */
function harbor() {
  const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#101010'])) as Palette;
  const all = setup((objects) => {
    const crane = craneKit(
      palette,
      new MeshStandardMaterial(),
      true,
      (resource) => resource,
    )({
      name: 'acme',
      position: [0, 0, 0],
      radius: 9.5,
      cordoned: false,
      kubelet: [0, 0, 0],
      slots: [],
      ground: 7,
      pier: { angle: 0.95, at: [0, 0, 0], length: 7 },
      barge: undefined,
      crane: { at: [-7.6, 0, -3.23], angle: 0 },
      front: 0,
      side: 1,
      trees: [],
    });
    objects.cranes.set('acme', crane);
    objects.barges.set(
      'acme',
      bargeKit(palette, { value: 0 }, (resource) => resource)([0, 0, -20], 2.6, new Mesh()),
    );
    objects.pods.get('api')?.position.set(...API);
    objects.pods.get('web')?.position.set(...WEB);
    for (const mesh of objects.pods.values()) mesh.scale.setScalar(POD.size);
  });
  const crane = all.objects.cranes.get('acme');
  const barge = all.objects.barges.get('acme');
  if (!crane || !barge) throw new Error('no crane or barge');
  let now = 0;
  return {
    ...all,
    crane,
    barge,
    api: all.mesh('pods', 'api'),
    web: all.mesh('pods', 'web'),
    /** Draws a frame every 16 ms for this long, as the browser would. */
    run: (ms: number, each?: (into: number) => void, reduced = false) => {
      const from = now;
      for (; now <= from + ms; now += 16) {
        all.link.step(now, reduced);
        each?.(now - from);
      }
    },
  };
}
const API = [0, DECK + POD.size / 2, 0] as const;
/** On top of `api`. */
const WEB = [0, 6.376, 0] as const;
const phase = (slug: string, size: number): GameState => ({
  pods: { [slug]: { phase: size === 1 ? 'ContainerCreating' : 'Terminating', size } },
  replicas: {},
});
const round = (mesh: Mesh) => mesh.position.toArray().map((value) => Math.round(value * 1000) / 1000);

describe('connectScene cranes (#308)', () => {
  it('lifts a pod out to the pier, in step with the game, and sets the new one down', () => {
    const { game, link, api, crane, run } = harbor();
    game.set(phase('api', 0.05));
    expect([link.state().lifting, link.lifts()]).toEqual([['out:api'], ['out:api']]);
    run(700);
    const hook = crane.pose();
    // It hangs on the hook now.
    run(500);
    expect(crane.pose().height).toBeGreaterThan(hook.height);
    expect(api.visible).toBe(true);
    expect(api.position.y).toBeCloseTo(crane.pose().height - HOOK + POD.size / 2);
    const { x, z } = crane.under(crane.pose());
    expect([api.position.x, api.position.z]).toEqual([expect.closeTo(x, 0), expect.closeTo(z, 0)]);
    run(LIFT_MS.out - 1200 + 40);
    expect([api.visible, link.state().lifting]).toEqual([false, []]);
    expect(link.step(10_000, false)).toBe(false);

    game.set(phase('api', 1));
    expect(link.state().lifting).toEqual(['in:api']);
    run(200);
    expect(api.visible).toBe(false);
    run(250);
    expect(api.visible).toBe(true);
    expect(api.scale.x).toBeLessThan(POD.size);
    run(LIFT_MS.in);
    expect([api.visible, api.scale.x, round(api)]).toEqual([true, POD.size, [...API]]);
    expect(link.state().lifting).toEqual([]);
  });

  it('never jumps, from the first touch to the place', () => {
    const { game, api, run } = harbor();
    for (const size of [0.05, 1]) {
      game.set(phase('api', size));
      let last: number[] | undefined;
      run(LIFT_MS.out + 100, () => {
        const at = api.position.toArray();
        if (last && api.visible) {
          expect(Math.hypot(...at.map((value, i) => value - (last?.[i] ?? 0)))).toBeLessThan(POD.size * 0.52);
        }
        last = api.visible ? at : undefined;
      });
    }
  });

  it('keeps a container in line with its yard while the crane has it (#343)', () => {
    for (const size of [0.05, 1]) {
      const { game, link, api, run } = harbor();
      link.move('api', [...API], 0.7);
      run(700);
      game.set(phase('api', size));
      run(LIFT_MS.out + 600, () => {
        if (api.visible) expect(api.rotation.y).toBeCloseTo(0.7);
      });
    }
  });

  it('steps aside to the front of its own yard, whichever way that faces (#343)', () => {
    const { game, link, web, run } = harbor();
    link.move('web', [...WEB], Math.PI / 2);
    link.stack(new Map([['web', 'api']]));
    run(700);
    game.set(phase('api', 0.05));
    let [furthest, astray] = [0, 0];
    run(LIFT_MS.out + 50, () => {
      furthest = Math.max(furthest, web.position.x);
      astray = Math.max(astray, Math.abs(web.position.z));
    });
    expect(furthest).toBeGreaterThan(2);
    expect(astray).toBeLessThan(0.01);
  });

  it('picks a raised pod up from its place, and raises it again after', () => {
    const { game, selection, api, run } = harbor();
    selection.set({ kind: 'pod', name: 'api' });
    run(2000);
    expect(api.position.y).toBeCloseTo(API[1] + 1.5);
    game.set(phase('api', 0.05));
    run(690);
    expect(api.position.y).toBeCloseTo(API[1], 1);
    run(LIFT_MS.out);
    game.set(phase('api', 1));
    run(LIFT_MS.in + 2000);
    expect(api.position.y).toBeCloseTo(API[1] + 1.5);
  });

  it('makes the pod on top hop out of the way, down to the ground, and back on top of the new one', () => {
    const { game, link, api, web, run } = harbor();
    link.stack(new Map([['web', 'api']]));
    run(50);
    expect([round(api), round(web)]).toEqual([[...API], [...WEB]]);
    game.set(phase('api', 0.05));
    let furthest = 0;
    run(LIFT_MS.out + 50, () => (furthest = Math.max(furthest, web.position.z)));
    expect(furthest).toBeGreaterThan(2);
    // Never left floating: it's on the ground, and stays there while the place is empty.
    expect([api.visible, round(web)]).toEqual([false, [...API]]);
    run(3000);
    expect(round(web)).toEqual([...API]);
    game.set(phase('api', 1));
    run(HOP_MS.in + 50);
    expect([round(api), round(web)]).toEqual([[...API], [...WEB]]);
  });

  it('keeps the one on top on the ground once the other is gone for good', () => {
    const { game, link, web, run } = harbor();
    link.stack(new Map([['web', 'api']]));
    game.set(phase('api', 0.05));
    run(LIFT_MS.out + 50);
    link.remove('api');
    link.move('web', [...API]);
    link.stack(new Map());
    run(16);
    // It's there already, so it doesn't hop.
    expect(round(web)).toEqual([...API]);
    run(1000);
    expect(round(web)).toEqual([...API]);
  });

  it.each([100, 700, 900, 1200, 1700])('lands everything when a lift is cut short after %i ms', (ms) => {
    const cut = (how: (all: ReturnType<typeof harbor>) => void) => {
      const all = harbor();
      all.link.stack(new Map([['web', 'api']]));
      all.game.set(phase('api', 0.05));
      all.run(ms);
      how(all);
      return [all.api.visible, round(all.api), round(all.web)];
    };
    const home = [true, [...API], [...WEB]];
    // Reduced motion, mid-lift, then the rest of the game's steps at once.
    expect(
      cut(({ game, link }) => {
        link.step(5000, true);
        game.set(phase('api', 1));
        link.step(5016, true);
      }),
    ).toEqual(home);
    // The game resets: the crane brings it back.
    expect(
      cut(({ game, run }) => {
        game.set(emptyGame());
        run(3000);
      }),
    ).toEqual(home);
    // Another lift on the island: a pod can't hang in the air while the crane is elsewhere.
    expect(
      cut(({ game, run }) => {
        game.set({
          pods: { api: { phase: 'ContainerCreating', size: 1 }, web: { phase: 'Terminating', size: 0.05 } },
          replicas: {},
        });
        run(20);
        game.set(emptyGame());
        run(3000);
      }),
    ).toEqual(home);
    expect(
      cut(({ link }) => {
        link.stop();
      }),
    ).toEqual(home);
  });

  it('leaves the crane by the pier when a clone is scaled away, as the game drops it first', () => {
    const { game, link, crane, run } = harbor();
    const body = new Mesh(box, new MeshStandardMaterial());
    body.position.set(POD.across, API[1], 0);
    game.set({ pods: {}, replicas: { api: 2 } });
    link.add('api-r2', body, 'api', false);
    game.set({ pods: { 'api-r2': { phase: 'Terminating', size: 0.05 } }, replicas: { api: 2 } });
    run(LIFT_MS.out + 50);
    const parked = crane.pose();
    expect(parked).toMatchObject(crane.yard);
    // The order of a scale down: the game forgets it, then the scene.
    game.set({ pods: {}, replicas: { api: 1 } });
    expect(link.state().lifting).toEqual([]);
    link.remove('api-r2');
    expect(crane.pose()).toEqual(parked);
  });

  it('leaves the crane alone when a waiting clone is scaled away from the barge', () => {
    const { game, link, crane, run } = harbor();
    game.set({ pods: {}, replicas: { api: 2 }, waiting: ['api-r2'] });
    link.add('api-r2', new Mesh(box, new MeshStandardMaterial()), 'api');
    game.set({
      pods: { 'api-r2': { phase: 'Terminating', size: 0.05 } },
      replicas: { api: 2 },
      waiting: ['api-r2'],
    });
    run(600);
    const before = crane.pose();
    game.set({ pods: {}, replicas: { api: 1 }, waiting: [] });
    link.remove('api-r2');
    expect(crane.pose()).toEqual(before);
  });

  it("doesn't leave a container in the air when its way back cuts its way out short", () => {
    const { game, api, run } = harbor();
    game.set(phase('api', 0.05));
    run(1200);
    expect(api.visible).toBe(true);
    game.set(phase('api', 1));
    run(100);
    // The hook is on its way to the pier, so nothing can hang where it was.
    expect(api.visible).toBe(false);
    run(LIFT_MS.in);
    expect([api.visible, round(api)]).toEqual([true, [...API]]);
  });

  it('lets a container finish its hop before the crane takes it', () => {
    const { game, link, api, run } = harbor();
    run(16);
    link.move('api', [POD.across, API[1], 0]);
    game.set(phase('api', 0.05));
    let last = 0;
    run(660, () => {
      expect(api.position.x - last).toBeLessThan(1);
      last = api.position.x;
    });
    expect(round(api)).toEqual([POD.across, API[1], 0]);
    run(LIFT_MS.out);
    expect(api.visible).toBe(false);
  });

  it('has the hook up when its pod is removed mid-lift', () => {
    const { game, link, crane, run } = harbor();
    game.set(phase('api', 0.05));
    run(680);
    const low = crane.pose().height;
    link.remove('api');
    expect(link.state().lifting).toEqual([]);
    expect(crane.pose().height).toBeGreaterThan(low);
  });

  it('brings a clone in by crane, and one that a rebuilt scene already had at once', () => {
    const { game, link, run } = harbor();
    const body = () => {
      const mesh = new Mesh(box, new MeshStandardMaterial());
      mesh.position.set(POD.across, API[1], 0);
      return mesh;
    };
    game.set({ pods: {}, replicas: { api: 3 } });
    const [brought, kept] = [body(), body()];
    link.add('api-r2', kept, 'api', false);
    expect(link.state().lifting).toEqual([]);
    link.add('api-r3', brought, 'api');
    expect(link.state().lifting).toEqual(['in:api-r3']);
    run(100);
    expect([kept.visible, brought.visible]).toEqual([true, false]);
    run(LIFT_MS.in);
    expect([brought.visible, round(brought)]).toEqual([true, [POD.across, API[1], 0]]);
  });

  it("leaves a scene rebuilt mid-lift with what the game says, and doesn't lift it again", () => {
    const { objects } = fakeScene();
    const game = atom<GameState>(phase('api', 0.05));
    const link = connectScene(objects, {
      stores: { selection: atom(), filter: atom(), game },
      palette: { accent: ACCENT, edgeSelected: EDGE_SELECTED, componentSelected: ACCENT, lit: LIT },
      podNodes: new Map([['api', 'acme']]),
      podSkills: new Map(),
      podSizes: new Map(),
      podMaterial: () => new MeshStandardMaterial(),
      invalidate: vi.fn(),
    });
    link.step(0, false);
    expect([link.state().lifting, objects.pods.get('api')?.visible]).toEqual([[], false]);
  });

  it('takes a waiting clone from its barge to its place by crane (#280)', () => {
    const { game, link, run } = harbor();
    game.set({ pods: {}, replicas: { api: 2 }, waiting: ['api-r2'] });
    const mesh = new Mesh(box, new MeshStandardMaterial());
    mesh.position.set(0, 2.26, -20);
    mesh.rotation.y = 2.6;
    link.moor(new Set(['acme']), true);
    link.add('api-r2', mesh, 'api');
    run(100);
    // Nothing lifts it: it stands on the barge.
    expect([mesh.visible, link.state().lifting]).toEqual([true, []]);
    game.set({ pods: {}, replicas: { api: 2 }, waiting: [] });
    link.move('api-r2', [POD.across, API[1], 0], 0);
    run(100);
    // It shrinks off its barge while the hook swings to the pier.
    expect([mesh.visible, mesh.position.z, link.state().lifting]).toEqual([true, -20, ['in:api-r2']]);
    expect(mesh.scale.x).toBeLessThan(POD.size);
    run(LIFT_MS.in);
    expect([round(mesh), mesh.rotation.y]).toEqual([[POD.across, API[1], 0], 0]);
  });

  it('raises the pods a filter matches, and they stay still', () => {
    const { filter, api, web, run, link } = harbor();
    filter.set({ skill: 'go' });
    run(3000);
    expect([api.position.y, web.position.y]).toEqual([API[1] + 0.7, WEB[1]]);
    expect(link.step(4000, false)).toBe(false);
  });

  describe('the barge', () => {
    const DECK_Y = BARGE.deck + POD.size / 2;
    const queue = (waiting: string[], count = 2): GameState => ({
      pods: {},
      replicas: { api: count },
      waiting,
    });
    /** `api-r2` waits on a barge that was called for it. */
    const waits = (atOnce = false) => {
      const all = harbor();
      const body = new Mesh(box, new MeshStandardMaterial());
      body.position.set(0, DECK_Y, -20);
      body.scale.setScalar(POD.size);
      all.game.set(queue(['api-r2']));
      all.link.moor(new Set(['acme']), atOnce);
      all.link.add('api-r2', body, 'api', !atOnce);
      return { ...all, body };
    };

    it('comes up empty, and then what waits on it grows on its deck', () => {
      const { link, barge, body, run } = waits();
      run(SURFACE_MS - 100, () => {
        expect(body.visible).toBe(false);
      });
      expect(barge.y()).toBeLessThan(0);
      run(400);
      expect(barge.y()).toBe(0);
      expect(body.visible).toBe(true);
      expect(body.scale.x).toBeLessThan(POD.size);
      // It stands on the deck all the while.
      expect(body.position.y - body.scale.x / 2).toBeCloseTo(DECK_Y - POD.size / 2);
      run(500);
      expect([body.position.y, body.scale.x, link.state().barges]).toEqual([DECK_Y, POD.size, ['acme']]);
      run(2000);
      expect(link.step(20_000, false)).toBe(false);
    });

    /** `api-r3` waits behind `api-r2`, at `x` on the deck. */
    const second = (all: ReturnType<typeof waits>, x: number, arrives = false) => {
      const next = new Mesh(box, new MeshStandardMaterial());
      next.position.set(x, DECK_Y, -20);
      next.scale.setScalar(POD.size);
      all.game.set(queue(['api-r2', 'api-r3'], 3));
      all.link.add('api-r3', next, 'api', arrives);
      return next;
    };

    it('grows one that joins a barge that is up', () => {
      const all = waits(true);
      const next = second(all, 4, true);
      all.run(0);
      expect(next.visible).toBe(false);
      all.run(250);
      expect([next.visible, next.scale.x < POD.size, all.body.scale.x]).toEqual([true, true, POD.size]);
      all.run(300);
      expect(next.scale.x).toBe(POD.size);
    });

    it.each([true, false])(
      'moves the next one up only once its place is empty (lifted from the deck: %s)',
      (overBarge) => {
        const all = waits(true);
        const { game, link, crane, body, run } = all;
        Object.assign(crane, { overBarge });
        const next = second(all, 4);
        run(50);
        game.set(queue(['api-r3'], 3));
        link.move('api-r2', [POD.across, API[1], 0]);
        link.move('api-r3', [0, DECK_Y, -20]);
        run(LIFT_MS.barge, () => {
          if (!body.visible) return;
          // Never in each other: apart on the deck, or one well over the other.
          const [a, b] = [body.position, next.position];
          const flat = Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
          if (flat < POD.size - 0.1) expect(Math.abs(a.y - b.y)).toBeGreaterThan(POD.size - 0.1);
        });
        run(600);
        expect(round(next)).toEqual([0, DECK_Y, -20]);
      },
    );

    it('turns a container from how the barge lies to how its yard does, the short way (#343)', () => {
      const { game, link, crane, body, run } = waits(true);
      Object.assign(crane, { overBarge: true });
      const [berth, yard] = [2.6, -2.9];
      link.move('api-r2', [0, DECK_Y, -20], berth);
      run(600);
      game.set(queue([]));
      link.move('api-r2', [POD.across, API[1], 0], yard);
      const turns: number[] = [];
      run(LIFT_MS.barge + 600, () => turns.push(body.rotation.y));
      const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      expect(off(turns[0] ?? 0, berth)).toBeLessThan(0.01);
      expect(off(turns.at(-1) ?? 0, yard)).toBeLessThan(0.01);
      // Never further from either end than they are from each other.
      for (const turn of turns)
        expect(off(turn, berth) + off(turn, yard)).toBeLessThan(off(berth, yard) + 0.01);
    });

    it('hops over the others to the front row', () => {
      const all = waits(true);
      const next = second(all, -6);
      all.link.move('api-r3', [6, DECK_Y, -22.8]);
      let highest = 0;
      all.run(600, () => (highest = Math.max(highest, next.position.y)));
      expect(highest).toBeGreaterThan(DECK_Y + POD.size);
      expect(round(next)).toEqual([6, DECK_Y, -22.8]);
    });

    it('takes its time after the scene stood still', () => {
      const { link, barge } = harbor();
      link.step(1000, false);
      link.step(3000, false);
      link.moor(new Set(['acme']));
      link.step(60_000, false);
      link.step(60_016, false);
      expect(barge.y()).toBeLessThan(-4);
    });

    it('is up at once in a rebuilt scene', () => {
      const { barge, body, run } = waits(true);
      run(0);
      expect([barge.y(), body.position.y]).toEqual([0, DECK_Y]);
    });

    it('waits for its last container to leave, then sinks', () => {
      const { game, link, barge, body, run } = waits(true);
      game.set(queue([]));
      link.moor(new Set());
      link.move('api-r2', [POD.across, API[1], 0]);
      run(280);
      expect([barge.y(), body.position.z]).toEqual([0, -20]);
      run(300);
      expect(barge.y()).toBeLessThan(0);
      run(LIFT_MS.in + 2000);
      expect([barge.group.visible, round(body), body.scale.x]).toEqual([
        false,
        [POD.across, API[1], 0],
        POD.size,
      ]);
    });

    it('is lifted from the deck to its place where the crane reaches the barge', () => {
      const { game, link, barge, crane, body, run } = waits(true);
      Object.assign(crane, { overBarge: true });
      // In reach of its mast.
      const deck = crane.under({ angle: 2.2, reach: 11 });
      body.position.set(deck.x, DECK_Y, deck.z);
      body.rotation.y = -1.96;
      link.remove('api-r2');
      link.add('api-r2', body, 'api', false);
      game.set(queue([]));
      link.moor(new Set());
      link.move('api-r2', [POD.across, API[1], 0]);
      run(600);
      // The hook is on its way down: the container still stands there, all of it.
      expect([body.visible, body.scale.x, body.position.y, body.rotation.y]).toEqual([
        true,
        POD.size,
        DECK_Y,
        -1.96,
      ]);
      let last: number[] | undefined;
      let highest = 0;
      // The sound of this one is longer.
      expect([link.state().lifting, link.lifts()]).toEqual([['in:api-r2'], ['barge:api-r2']]);
      run(400, () => {
        expect(barge.y()).toBe(0);
      });
      run(LIFT_MS.barge - 1000 + 40, () => {
        const at = body.position.toArray();
        if (last) expect(Math.hypot(...at.map((v, i) => v - (last?.[i] ?? 0)))).toBeLessThan(1.4);
        expect([body.visible, body.scale.x]).toEqual([true, POD.size]);
        last = at;
        highest = Math.max(highest, at[1]);
      });
      expect(highest).toBeGreaterThan(9);
      // Nothing is left on the barge, so it's on its way down.
      expect(barge.y()).toBeLessThan(-0.5);
      expect([round(body), body.rotation.y, link.state().lifting]).toEqual([[POD.across, API[1], 0], 0, []]);
    });

    it('lets one that is scaled away shrink first', () => {
      const { game, link, barge, body, run } = waits(true);
      game.set({ ...queue(['api-r2']), pods: { 'api-r2': { phase: 'Terminating', size: 0.05 } } });
      run(250);
      expect([body.visible, body.scale.x < POD.size]).toEqual([true, true]);
      run(350);
      expect([body.visible, barge.y()]).toEqual([false, 0]);
      game.set(queue([], 1));
      link.moor(new Set());
      link.remove('api-r2');
      run(SURFACE_MS + 2000);
      expect(barge.group.visible).toBe(false);
    });

    it('lands everything at once under reduced motion', () => {
      const { game, link, barge, body, run } = waits();
      run(100);
      run(0, undefined, true);
      run(16, undefined, true);
      expect([barge.y(), body.position.y]).toEqual([0, DECK_Y]);
      game.set(queue([]));
      link.moor(new Set());
      link.move('api-r2', [POD.across, API[1], 0]);
      run(32, undefined, true);
      expect([barge.group.visible, body.visible, round(body)]).toEqual([
        false,
        true,
        [POD.across, API[1], 0],
      ]);
    });
  });

  it('leaves matched pods on a past island where they are', () => {
    const { objects, filter, run, link } = harbor();
    const past = new Mesh(box, new MeshStandardMaterial());
    // `api` shares the skill; here its node's crane is gone.
    objects.cranes.clear();
    link.add('old', past, 'api', false);
    filter.set({ skill: 'go' });
    run(1000);
    expect(link.state().lit).toContain('old');
    expect(past.position.y).toBe(0);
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

  it('keeps a pod with one on top down, and raises the one on top', () => {
    const { selection, filter, link, api, web } = stacked();
    selection.set({ kind: 'pod', name: 'api' });
    filter.set({ skill: 'go' });
    link.focus('pod:api');
    expect(link.step(16, true)).toBe(false);
    expect([api.position.y, web.position.y]).toEqual([0, 1]);
    selection.set({ kind: 'pod', name: 'web' });
    link.step(32, true);
    expect([api.position.y, web.position.y]).toEqual([0, 2.5]);
  });

  it('puts the one on top on the ground while the other is gone, with no crane too', () => {
    const { game, link, api, web } = stacked();
    game.set({ pods: { api: { phase: 'Terminating', size: 0.05 } }, replicas: {} });
    link.step(50, true);
    expect([api.visible, web.position.y]).toEqual([false, 0]);
    game.set(emptyGame());
    link.step(100, true);
    expect([api.visible, api.position.y, web.position.y]).toEqual([true, 0, 1]);
  });
});
