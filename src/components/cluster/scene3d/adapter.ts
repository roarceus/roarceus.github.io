import { LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';

import type { PanelTarget, Selection } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import type { GameState } from '@/lib/game/overlay';
import type { Vec3 } from '@/lib/scene/layout';
import { $game } from '@/lib/state/game';
import { $panel } from '@/lib/state/panel';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

import { podMotion } from './pod-motion';

import type { SceneObjects } from './build';
import type { Palette } from './palette';
import type { ReadableAtom } from 'nanostores';
import type { Material } from 'three';

/**
 * The one bridge from the stores to the scene (stage-4 design doc §6), with the concept's looks: a
 * selected node (or a selected pod's node) gets the orange outline around its yard, and a skill filter lights the
 * pods with that skill and fades the rest. The game (#238) recolors a pod by its phase, and a failing one smokes.
 * Where the pods are, the cranes included, is `pod-motion.ts`'s. Only the objects whose look changes move
 * off their shared material, onto variants made here and freed by `stop`. Nothing else touches three.js
 * objects.
 */

/** What the skill filter leaves of the pods without that skill. */
const DIMMED = 0.14;
/** A focused or hovered component or marker glows at this much of the selection's strength. */
const FOCUS_GLOW = 0.4;
/** The game shrinks a pod it takes away to less than this (`steps.ts`); in 3D the crane does that. */
const HERE = 0.5;

type Kind = 'node' | 'component' | 'pod' | 'marker';
/** Selected: the full look. Focused (the keyboard list or a hover): the outline only. */
type Look = 'selected' | 'focused' | undefined;

interface Target {
  kind: Kind;
  body: Mesh;
  /** A pod's outline, or the outline around a node's yard: each only shows while it has a look. */
  edge: LineSegments | Mesh | undefined;
  base: { body: Material; edge: Material | undefined; castShadow: boolean };
  /** The content's own material: `base.body` swaps to a game phase's and back. */
  home: Material;
  /** Meshes on it in the same material, which take its look: the scheduler's arrow, the ring (#309). */
  followers: Mesh[];
}

type Objects = Pick<
  SceneObjects,
  'nodes' | 'outlines' | 'components' | 'pods' | 'markers' | 'cranes' | 'barges' | 'shaft' | 'smoke'
>;

interface Stores {
  selection: ReadableAtom<Selection | undefined>;
  filter: ReadableAtom<{ skill: string } | undefined>;
  /** Defaults to `$game`. */
  game?: ReadableAtom<GameState>;
  /** What the details show; defaults to `$panel`. */
  panel?: ReadableAtom<{ target: PanelTarget } | undefined>;
}

interface Options {
  /** Defaults to `$selection` and `$sceneFilter`. */
  stores?: Stores;
  palette: Pick<Palette, 'accent' | 'edgeSelected' | 'componentSelected' | 'lit'>;
  /** Each pod's node; undefined for one still waiting for a node. */
  podNodes: ReadonlyMap<string, string | undefined>;
  /** Lowercased skills per pod slug, as the map's `data-skills`. */
  podSkills: ReadonlyMap<string, readonly string[]>;
  /**
   * Each pod's own size (the layout's). Not read from the meshes: one that's drawn flat as the scene
   * connects (#242) would stay flat.
   */
  podSizes: ReadonlyMap<string, number>;
  /** The scene's shared material for a pod in a game phase (`buildScene`'s `podMaterial`). */
  podMaterial: (slug: string, phase: PodPhase) => Material;
  invalidate: () => void;
}

export interface SceneLink {
  /** What the scene shows now (`kind:name`), for tests and the `fixtures` hook. */
  state: () => {
    selected: string | undefined;
    focused: string | undefined;
    dimmed: string[];
    lit: string[];
    /** The failing pods, which smoke (#308). */
    smoking: string[];
    /** What the cranes carry now, `in:<slug>` or `out:<slug>`, so e2e can tell they agree with the game. */
    lifting: string[];
    /** The nodes whose barge is up, or on its way. */
    barges: string[];
    /** The award whose flag is orange with its island (#309). */
    award: string | undefined;
  };
  /** Outlines an object (the keyboard list's focus, a pointer hover); undefined clears it. */
  focus: (key: string | undefined) => void;
  /**
   * Draws a game clone (#249) as its pod's copy: its node, skills, and size. A crane brings it,
   * unless it waits on a barge, where it grows, or `arrives` is false (a rebuilt scene, where it was already there).
   */
  add: (slug: string, body: Mesh, cloneOf: string, arrives?: boolean) => void;
  /** The nodes with pods waiting: their barges come up, at once in a rebuilt scene, and the others sink. */
  moor: (nodes: ReadonlySet<string>, atOnce?: boolean) => void;
  /** Moves a clone to `to` (#280), turned by `turn`: up the queue, down a level, or by crane to its node. */
  move: (slug: string, to: Vec3, turn?: number) => void;
  /** Which pod stands on which (`stacks`, #306): the lower one stays down, and a crane that takes it leaves the upper one. */
  stack: (on: ReadonlyMap<string, string>) => void;
  /** Forgets a clone the game removed; the caller takes its mesh out of the scene. */
  remove: (slug: string) => void;
  /** Puts every pod at its height for a frame's time; returns whether one keeps moving. */
  step: (now: number, reduced: boolean) => boolean;
  /** The lifts now, for the sound (`pod-motion.ts`). */
  lifts: () => string[];
  stop: () => void;
}

const edgeOf = (parent: Mesh) =>
  parent.children.find((child): child is LineSegments => child instanceof LineSegments);

const target = (kind: Kind, body: Mesh, edge: LineSegments | Mesh | undefined): Target => ({
  kind,
  body,
  edge,
  base: {
    body: body.material as Material,
    edge: edge?.material as Material | undefined,
    castShadow: body.castShadow,
  },
  home: body.material as Material,
  followers: body.children.filter(
    (child): child is Mesh => child instanceof Mesh && child.material === body.material,
  ),
});

function targets(objects: Objects) {
  const found = new Map<string, Target>();
  const add = (key: string, kind: Kind, body: Mesh | undefined, edge: LineSegments | Mesh | undefined) => {
    if (body) found.set(key, target(kind, body, edge));
  };
  // An island keeps its colors whatever happens, so its outline is all there is to it; the lighthouse island too.
  for (const [name, outline] of objects.outlines) add(`node:${name}`, 'node', outline, outline);
  for (const [name, mesh] of objects.components) add(`component:${name}`, 'component', mesh, undefined);
  for (const [slug, mesh] of objects.pods) add(`pod:${slug}`, 'pod', mesh, edgeOf(mesh));
  for (const [key, mesh] of objects.markers) add(key, 'marker', mesh, undefined);
  return found;
}

export function connectScene(
  objects: Objects,
  {
    stores = { selection: $selection, filter: $sceneFilter },
    palette,
    podNodes,
    podSkills,
    podSizes,
    podMaterial,
    invalidate,
  }: Options,
): SceneLink {
  const all = targets(objects);
  const made = new Map<string, Material>();
  let selected: string | undefined;
  /** The award the details show (#309): its island is what's selected, and its flag turns orange too. */
  let award: string | undefined;
  let focused: string | undefined;
  let dimmed = new Set<string>();
  let lit = new Set<string>();
  let pods: GameState['pods'] = {};
  let waiting: readonly string[] = [];
  /** Each clone's pod, whose node and skills it shares. */
  const origins = new Map<string, string>();
  const own = (slug: string) => origins.get(slug) ?? slug;
  const game = stores.game ?? $game;

  /** A copy of `base` with the selected or focused look, dimmed or lit, made once per base and look. */
  function variant(
    base: Material,
    kind: Kind,
    part: 'body' | 'edge',
    look: Look,
    dim: boolean,
    glow = false,
  ): Material {
    if (look === undefined && !dim && !glow) return base;
    const key = `${base.uuid}/${kind}/${part}/${String(look)}/${String(dim)}/${String(glow)}`;
    let found = made.get(key);
    if (found) return found;
    found = base.clone();
    // A copy leaves this out, and with it the lighthouse's light (#332).
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the same function, so no new program is made
    found.onBeforeCompile = base.onBeforeCompile;
    if (
      look !== undefined &&
      part === 'edge' &&
      (found instanceof LineBasicMaterial || found instanceof MeshBasicMaterial)
    ) {
      // A selected edge is the full orange; a focus outline is the softer accent.
      found.color.set(look === 'selected' ? palette.edgeSelected : palette.accent);
    }
    if (look === 'selected' && part === 'body' && found instanceof MeshStandardMaterial) {
      // A fill, not a glow: orange light on teal adds up to pink, which reads as failing, and on gold to cream.
      if (kind === 'component' || kind === 'marker') {
        // Colored per vertex, as the lighthouse's parts and the flags are: the whole of it, orange (#309).
        found.vertexColors = false;
        found.color.set(palette.componentSelected);
      } else found.emissive.set(palette.accent);
    }
    // Nodes and pods have an outline; components and markers glow a little in their own color.
    if (
      look === 'focused' &&
      part === 'body' &&
      (kind === 'component' || kind === 'marker') &&
      found instanceof MeshStandardMaterial
    ) {
      // Colored per vertex, its own colors are brighter instead (#309).
      if (found.vertexColors) found.color.multiplyScalar(1 + FOCUS_GLOW);
      else {
        found.emissive.copy(found.color);
        found.emissiveIntensity = FOCUS_GLOW;
      }
    }
    if (glow && found instanceof MeshStandardMaterial) {
      found.emissive.set(palette.lit);
      found.opacity = 1;
    }
    if (dim) {
      found.transparent = true;
      found.opacity = DIMMED;
      found.depthWrite = false;
    }
    made.set(key, found);
    return found;
  }

  function paint(key: string): void {
    const target = all.get(key);
    if (!target) return;
    const pod = target.kind === 'pod' ? key.slice('pod:'.length) : undefined;
    // A selected pod shows by its light and its node's outline; the keyboard's focus still outlines it.
    const shown = key === award && selected?.startsWith('node:') === true;
    const on = pod === undefined && (key === selected || key === nodeOf(selected) || shown);
    const look: Look = on ? 'selected' : key === focused ? 'focused' : undefined;
    const dim = pod !== undefined && dimmed.has(pod);
    const glow = pod !== undefined && lit.has(pod);
    if (target.kind === 'node') {
      target.body.visible = look !== undefined;
      if (target.base.edge) target.body.material = variant(target.base.edge, 'node', 'edge', look, false);
      return;
    }
    // A focused pod changes only its edge: its body stays on the shared material.
    const outlined = look === 'focused' && target.kind === 'pod';
    target.body.material = variant(
      target.base.body,
      target.kind,
      'body',
      outlined ? undefined : look,
      dim,
      glow,
    );
    for (const follower of target.followers) follower.material = target.body.material;
    if (target.edge && target.base.edge) {
      target.edge.visible = look !== undefined;
      target.edge.material = variant(target.base.edge, target.kind, 'edge', look, false);
    }
    target.body.castShadow = target.base.castShadow && !dim;
  }

  /** The node a pod runs on; a clone waiting for room has none. */
  const runsOn = (slug: string) => (waiting.includes(slug) ? undefined : podNodes.get(own(slug)));

  const motion = podMotion({
    cranes: objects.cranes,
    barges: objects.barges,
    shaft: objects.shaft,
    nodeOf: runsOn,
  });
  const isHere = (state: GameState, slug: string) => (state.pods[slug]?.size ?? 1) > HERE;
  {
    // A scene rebuilt mid-lift starts with what the game has, not with the lift over again.
    const state = game.get();
    for (const [slug, mesh] of objects.pods) {
      motion.add(slug, mesh, podSizes.get(slug) ?? mesh.scale.x, {
        here: isHere(state, slug),
        barge: undefined,
        comes: false,
      });
    }
  }
  /** The failing pods, in the order of the scene. */
  const failing = () =>
    [...all].filter(([key]) => pods[key.slice('pod:'.length)]?.phase === 'CrashLoopBackOff');

  /** The key of the node a pod key runs on. */
  function nodeOf(key: string | undefined): string | undefined {
    const node = key?.startsWith('pod:') ? runsOn(key.slice('pod:'.length)) : undefined;
    return node === undefined ? undefined : `node:${node}`;
  }

  /** Repaints an object and, for a pod, its node. */
  function repaint(key: string | undefined): void {
    for (const each of [key, nodeOf(key)]) if (each !== undefined) paint(each);
  }

  const select = (value: Selection | undefined) => {
    const key = value ? `${value.kind}:${value.name}` : undefined;
    const next = key !== undefined && all.has(key) ? key : undefined;
    if (next === selected) return;
    const previous = selected;
    selected = next;
    repaint(previous);
    repaint(next);
    repaint(award);
    invalidate();
  };

  const show = (value: { target: PanelTarget } | undefined) => {
    const { target } = value ?? {};
    const next = target?.kind === 'achievement' ? `achievement:${target.name}` : undefined;
    if (next === award) return;
    const previous = award;
    award = next;
    repaint(previous);
    repaint(next);
    invalidate();
  };

  const filter = (value: { skill: string } | undefined) => {
    const next = new Set<string>();
    const nextLit = new Set<string>();
    if (value) {
      for (const slug of new Set([...podSkills.keys(), ...origins.keys()])) {
        (podSkills.get(own(slug))?.includes(value.skill) ? nextLit : next).add(slug);
      }
    }
    const differs = (a: Set<string>, b: Set<string>) =>
      [...a, ...b].filter((slug) => a.has(slug) !== b.has(slug));
    const changed = new Set([...differs(dimmed, next), ...differs(lit, nextLit)]);
    dimmed = next;
    lit = nextLit;
    for (const slug of changed) paint(`pod:${slug}`);
    if (changed.size > 0) invalidate();
  };

  /** A pod takes its game phase's material, or its own once the game lets it go; a crane takes it or brings it. */
  const play = (state: GameState) => {
    pods = state.pods;
    const node = nodeOf(selected);
    waiting = state.waiting ?? [];
    // Before they're painted: one that just broke turns red from the color it still has (#367).
    objects.smoke.show(failing().map(([, { body }]) => body));
    // A selected clone that got its node lights it up.
    if (nodeOf(selected) !== node) repaint(selected);
    for (const [key, target] of all) {
      if (target.kind !== 'pod') continue;
      const slug = key.slice('pod:'.length);
      // A clone scaled away leaves the game a moment before the scene: no crane brings it back.
      const count = state.replicas[own(slug)] ?? 1;
      const gone = origins.has(slug) && Number(slug.slice(slug.lastIndexOf('-r') + 2)) > count;
      if (!gone) motion.go(slug, isHere(state, slug));
      const phase = pods[slug]?.phase;
      const body = phase === undefined ? target.home : podMaterial(own(slug), phase);
      if (body === target.base.body) continue;
      target.base.body = body;
      paint(key);
    }
    // The cranes work in `step`, which the frame loop runs once woken.
    invalidate();
  };

  // All call back at once with the current value, so a remount shows the kept selection.
  const stopSelection = stores.selection.subscribe(select);
  const stopPanel = (stores.panel ?? $panel).subscribe(show);
  const stopFilter = stores.filter.subscribe(filter);
  const stopGame = game.subscribe(play);

  return {
    state: () => ({
      selected,
      focused,
      dimmed: [...dimmed].sort(),
      lit: [...lit].sort(),
      smoking: failing().map(([key]) => key),
      lifting: motion.lifting(),
      barges: [...objects.barges].flatMap(([node, barge]) => (barge.up() ? [node] : [])),
      award: selected?.startsWith('node:') === true ? award : undefined,
    }),
    add: (slug, body, cloneOf, arrives = true) => {
      origins.set(slug, cloneOf);
      const state = game.get();
      const onBarge = state.waiting?.includes(slug) ?? false;
      all.set(`pod:${slug}`, target('pod', body, edgeOf(body)));
      motion.add(slug, body, podSizes.get(cloneOf) ?? body.scale.x, {
        // One that arrives isn't here yet: the game says it is, so a crane brings it.
        here: arrives && !onBarge ? false : isHere(state, slug),
        barge: onBarge ? podNodes.get(cloneOf) : undefined,
        comes: arrives && onBarge,
      });
      // It takes the selection, filter, and phase the stores already hold.
      select(stores.selection.get());
      filter(stores.filter.get());
      play(game.get());
    },
    move: (slug, at, turn = 0) => {
      motion.move(slug, at, turn);
      invalidate();
    },
    moor: (nodes, atOnce) => {
      motion.moor(nodes, atOnce);
      invalidate();
    },
    stack: (on) => {
      motion.stack(on);
      invalidate();
    },
    remove: (slug) => {
      const key = `pod:${slug}`;
      if (!all.delete(key)) return;
      motion.remove(slug);
      if (selected === key) {
        selected = undefined;
        repaint(nodeOf(key));
      }
      if (focused === key) focused = undefined;
      origins.delete(slug);
      dimmed.delete(slug);
      lit.delete(slug);
      objects.smoke.show(failing().map(([, { body }]) => body));
      invalidate();
    },
    focus: (key) => {
      const next = key !== undefined && all.has(key) ? key : undefined;
      if (next === focused) return;
      const previous = focused;
      focused = next;
      if (previous) paint(previous);
      if (next) paint(next);
      invalidate();
    },
    step: (now, reduced) =>
      motion.step(now, reduced, (slug) => ({ selected: selected === `pod:${slug}`, lit: lit.has(slug) })),
    lifts: motion.lifts,
    stop: () => {
      stopSelection();
      stopPanel();
      stopFilter();
      stopGame();
      motion.stop();
      for (const target of all.values()) {
        target.base.body = target.home;
        target.body.material = target.home;
        if (target.edge && target.base.edge) target.edge.material = target.base.edge;
        target.body.castShadow = target.base.castShadow;
        if (target.edge) target.edge.visible = false;
      }
      for (const material of made.values()) material.dispose();
      made.clear();
    },
  };
}
