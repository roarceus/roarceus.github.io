import { LineBasicMaterial, LineSegments, MeshBasicMaterial, MeshStandardMaterial } from 'three';

import type { Selection } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import type { GameState } from '@/lib/game/overlay';
import type { Vec3 } from '@/lib/scene/layout';
import { podBobs, podOffset } from '@/lib/scene/motion';
import { $game } from '@/lib/state/game';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

import type { SceneObjects } from './build';
import type { Palette } from './palette';
import type { ReadableAtom } from 'nanostores';
import type { Material, Mesh } from 'three';

/**
 * The one bridge from the stores to the scene (stage-4 design doc §6), with the concept's looks: a
 * selected node (or a selected pod's node) gets the orange outline around its yard, a selected pod lifts, and a skill
 * filter lights the pods with that skill and fades the rest. The game (#238) recolors a pod by its phase,
 * eases it toward its size, and rocks a crashing one, as the concept does. Only the objects whose look changes move
 * off their shared material, onto variants made here and freed by `stop`. Nothing else touches three.js
 * objects.
 */

/** What the skill filter leaves of the pods without that skill. */
const DIMMED = 0.12;
/** A focused or hovered component or marker glows at this much of the selection's strength. */
const FOCUS_GLOW = 0.4;
/** The concept's easing: a pod covers `dt * 6` of the way to its size each frame (inventory §4). */
const EASE = 6;
/** A crashing pod rocks `sin(now / 90) * 0.12` radians on z, as the concept's does. */
const ROCK = { period: 90, angle: 0.12 };
/** Close enough to its size to stop easing. */
const SETTLED = 0.001;
const QUARTER = Math.PI / 2;

type Kind = 'node' | 'component' | 'pod' | 'marker';
/** Selected: the full look. Focused (the keyboard list or a hover): the outline only. */
type Look = 'selected' | 'focused' | undefined;

interface Target {
  kind: Kind;
  body: Mesh;
  /** A pod's edges, or the outline around a node's yard, which only shows while it has a look. */
  edge: LineSegments | Mesh | undefined;
  base: { body: Material; edge: Material | undefined; castShadow: boolean; y: number; scale: number };
  /** The content's own material: `base.body` swaps to a game phase's and back. */
  home: Material;
  /** A pod's size now, eased toward the game's, as a share of its own scale. */
  size: number;
  /** Where a clone slides to (#280) and how far it turns on the way, until it's there. */
  to?: { at: Vec3; turn: number } | undefined;
  /** How far it has sunk, as the pod under it shrank (#306). */
  sunk: number;
}

interface Stores {
  selection: ReadableAtom<Selection | undefined>;
  filter: ReadableAtom<{ skill: string } | undefined>;
  /** Defaults to `$game`. */
  game?: ReadableAtom<GameState>;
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
   * Each pod's own size (the layout's). Not read from the meshes: the boot connects the scene while it
   * holds every pod flat, so their scale then is 0.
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
    /** Pods the crash shake tilts now, so e2e can tell it stops with reduced motion (#154). */
    rocking: string[];
  };
  /** Outlines an object (the keyboard list's focus, a pointer hover); undefined clears it. */
  focus: (key: string | undefined) => void;
  /**
   * Draws a game clone (#249) as its pod's copy: its node, skills, and size. It grows in from nothing,
   * unless `grow` is false (a rebuilt scene, where it was already there).
   */
  add: (slug: string, body: Mesh, cloneOf: string, grow?: boolean) => void;
  /** Slides a clone to `to` (#280), turned by `turn`: up the queue, from it to its node, or down a level. */
  move: (slug: string, to: Vec3, turn?: number) => void;
  /** Which pod stands on which (`stacks`, #306): the lower one stays down, and the upper one on top of it. */
  stack: (on: ReadonlyMap<string, string>) => void;
  /** Forgets a clone the game removed; the caller takes its mesh out of the scene. */
  remove: (slug: string) => void;
  /** Puts every pod at its height for a frame's time; returns whether one keeps moving. */
  step: (now: number, reduced: boolean) => boolean;
  stop: () => void;
}

const edgeOf = (parent: Mesh) =>
  parent.children.find((child): child is LineSegments => child instanceof LineSegments);

const target = (
  kind: Kind,
  body: Mesh,
  edge: LineSegments | Mesh | undefined,
  scale = body.scale.x,
): Target => ({
  kind,
  body,
  edge,
  base: {
    body: body.material as Material,
    edge: edge?.material as Material | undefined,
    castShadow: body.castShadow,
    y: body.position.y,
    scale,
  },
  home: body.material as Material,
  size: 1,
  sunk: 0,
});

function targets(
  objects: Pick<SceneObjects, 'nodes' | 'outlines' | 'components' | 'pods' | 'markers'>,
  podSizes: ReadonlyMap<string, number>,
) {
  const found = new Map<string, Target>();
  const add = (key: string, kind: Kind, body: Mesh | undefined, edge: LineSegments | Mesh | undefined) => {
    const size = kind === 'pod' ? podSizes.get(key.slice('pod:'.length)) : undefined;
    if (body) found.set(key, target(kind, body, edge, size));
  };
  // An island keeps its colors whatever happens, so its outline is all there is to it.
  for (const name of objects.nodes.keys()) {
    const outline = objects.outlines.get(name);
    add(`node:${name}`, 'node', outline, outline);
  }
  for (const [name, mesh] of objects.components) add(`component:${name}`, 'component', mesh, undefined);
  for (const [slug, mesh] of objects.pods) add(`pod:${slug}`, 'pod', mesh, edgeOf(mesh));
  for (const [key, mesh] of objects.markers) add(key, 'marker', mesh, undefined);
  return found;
}

export function connectScene(
  objects: Pick<SceneObjects, 'nodes' | 'outlines' | 'components' | 'pods' | 'markers'>,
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
  const all = targets(objects, podSizes);
  const made = new Map<string, Material>();
  let selected: string | undefined;
  let focused: string | undefined;
  let dimmed = new Set<string>();
  let lit = new Set<string>();
  let pods: GameState['pods'] = {};
  let waiting: readonly string[] = [];
  let last: number | undefined;
  let stacked: ReadonlyMap<string, string> = new Map();
  let covered = new Set<string>();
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
    if (
      look !== undefined &&
      part === 'edge' &&
      (found instanceof LineBasicMaterial || found instanceof MeshBasicMaterial)
    ) {
      // A selected edge is the full orange; a focus outline is the softer accent.
      found.color.set(look === 'selected' ? palette.edgeSelected : palette.accent);
      if (kind === 'pod') found.opacity = 1;
    }
    if (look === 'selected' && part === 'body' && found instanceof MeshStandardMaterial) {
      // A fill, not a glow: orange light on teal adds up to pink, which reads as failing, and on gold to cream.
      if (kind === 'component' || kind === 'marker') found.color.set(palette.componentSelected);
      else found.emissive.set(palette.accent);
    }
    // Nodes and pods have an outline; components and markers glow a little in their own color.
    if (
      look === 'focused' &&
      part === 'body' &&
      (kind === 'component' || kind === 'marker') &&
      found instanceof MeshStandardMaterial
    ) {
      found.emissive.copy(found.color);
      found.emissiveIntensity = FOCUS_GLOW;
    }
    if (glow && found instanceof MeshStandardMaterial) {
      found.emissive.set(palette.lit);
      found.opacity = 1;
    }
    if (dim) {
      found.transparent = true;
      found.opacity = part === 'body' ? DIMMED : found.opacity * DIMMED;
      found.depthWrite = false;
    }
    made.set(key, found);
    return found;
  }

  function paint(key: string): void {
    const target = all.get(key);
    if (!target) return;
    const pod = target.kind === 'pod' ? key.slice('pod:'.length) : undefined;
    // A selected pod shows by its lift and its node's color; the keyboard's focus still outlines it.
    const on = pod === undefined && (key === selected || key === nodeOf(selected));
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
    if (target.edge && target.base.edge) {
      target.edge.material = variant(target.base.edge, target.kind, 'edge', look, dim);
    }
    target.body.castShadow = target.base.castShadow && !dim;
  }

  /** The node a pod runs on; a clone waiting for room has none. */
  const runsOn = (slug: string) => (waiting.includes(slug) ? undefined : podNodes.get(own(slug)));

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

  /** A pod takes its game phase's material, or its own once the game lets it go. */
  const play = (state: GameState) => {
    pods = state.pods;
    const node = nodeOf(selected);
    waiting = state.waiting ?? [];
    // A selected clone that got its node lights it up.
    if (nodeOf(selected) !== node) repaint(selected);
    for (const [key, target] of all) {
      if (target.kind !== 'pod') continue;
      const slug = key.slice('pod:'.length);
      const phase = pods[slug]?.phase;
      const body = phase === undefined ? target.home : podMaterial(own(slug), phase);
      if (body === target.base.body) continue;
      target.base.body = body;
      paint(key);
    }
    // Sizes ease in `step`, which the frame loop runs once woken.
    invalidate();
  };

  // All call back at once with the current value, so a remount shows the kept selection.
  const stopSelection = stores.selection.subscribe(select);
  const stopFilter = stores.filter.subscribe(filter);
  const stopGame = game.subscribe(play);

  return {
    state: () => ({
      selected,
      focused,
      dimmed: [...dimmed].sort(),
      lit: [...lit].sort(),
      rocking: [...all].filter(([, t]) => t.kind === 'pod' && t.body.rotation.z !== 0).map(([key]) => key),
    }),
    add: (slug, body, cloneOf, grow = true) => {
      origins.set(slug, cloneOf);
      const grown = target('pod', body, edgeOf(body), podSizes.get(cloneOf));
      if (grow) grown.size = 0;
      all.set(`pod:${slug}`, grown);
      // It takes the selection, filter, and phase the stores already hold.
      select(stores.selection.get());
      filter(stores.filter.get());
      play(game.get());
    },
    move: (slug, at, turn = 0) => {
      const clone = all.get(`pod:${slug}`);
      if (!clone) return;
      clone.to = { at, turn };
      // A cube looks the same every quarter turn, so it starts from the nearest one.
      const { rotation } = clone.body;
      const ahead = rotation.y - turn;
      rotation.y = turn + ahead - Math.round(ahead / QUARTER) * QUARTER;
      invalidate();
    },
    stack: (on) => {
      for (const [slug, under] of stacked) {
        const upper = all.get(`pod:${slug}`);
        if (!upper || on.get(slug) === under) continue;
        // The one under it is gone: from here on it moves by itself, starting from where it sank to.
        const { x, z } = upper.body.position;
        upper.to ??= { at: [x, upper.base.y, z], turn: upper.body.rotation.y };
        upper.base.y -= upper.sunk;
        upper.sunk = 0;
      }
      stacked = new Map(on);
      covered = new Set(on.values());
      invalidate();
    },
    remove: (slug) => {
      const key = `pod:${slug}`;
      if (!all.delete(key)) return;
      if (selected === key) {
        selected = undefined;
        repaint(nodeOf(key));
      }
      if (focused === key) focused = undefined;
      origins.delete(slug);
      dimmed.delete(slug);
      lit.delete(slug);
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
    step: (now, reduced) => {
      let moving = false;
      const dt = last === undefined ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const [key, target] of all) {
        const { kind, body, base } = target;
        if (kind !== 'pod') continue;
        const slug = key.slice('pod:'.length);
        const state = pods[slug];
        const size = state?.size ?? 1;
        target.size = reduced ? size : target.size + (size - target.size) * Math.min(1, dt * EASE);
        if (Math.abs(size - target.size) < SETTLED) target.size = size;
        else moving = true;
        body.scale.setScalar(base.scale * target.size);
      }
      // Every size first: a pod on top stands on however much of the other is left.
      for (const [key, target] of all) {
        const { kind, body, base } = target;
        if (kind !== 'pod') continue;
        const slug = key.slice('pod:'.length);
        if (target.to) {
          const {
            at: [x, y, z],
            turn,
          } = target.to;
          const part = reduced ? 1 : Math.min(1, dt * EASE);
          const left = Math.hypot(x - body.position.x, y - base.y, z - body.position.z) * (1 - part);
          const share = left < SETTLED ? 1 : part;
          body.position.x += (x - body.position.x) * share;
          body.position.z += (z - body.position.z) * share;
          base.y += (y - base.y) * share;
          body.rotation.y += (turn - body.rotation.y) * share;
          if (share === 1) target.to = undefined;
          else moving = true;
        }
        const rocks = pods[slug]?.phase === 'CrashLoopBackOff' && !reduced;
        body.rotation.z = rocks ? Math.sin(now / ROCK.period) * ROCK.angle : 0;
        moving ||= rocks;
        const looks = {
          selected: key === selected,
          hovered: key === focused,
          lit: lit.has(slug),
          covered: covered.has(slug),
        };
        const under = all.get(`pod:${String(stacked.get(slug))}`);
        target.sunk = under ? (1 - under.size) * under.base.scale : 0;
        // A pod under another shrinks toward the deck, so it doesn't end up inside the one that sinks onto it.
        const down = looks.covered ? ((1 - target.size) * base.scale) / 2 : 0;
        body.position.y = base.y - target.sunk - down + podOffset(looks, { now, y: base.y, reduced });
        moving ||= !reduced && podBobs(looks);
      }
      // The loop sleeps now, so the frame that wakes it starts a fresh time step.
      if (!moving) last = undefined;
      return moving;
    },
    stop: () => {
      stopSelection();
      stopFilter();
      stopGame();
      for (const target of all.values()) {
        target.base.body = target.home;
        target.size = 1;
        target.body.material = target.home;
        target.body.scale.setScalar(target.base.scale);
        target.body.rotation.z = 0;
        if (target.edge && target.base.edge) target.edge.material = target.base.edge;
        target.body.castShadow = target.base.castShadow;
        if (target.kind === 'node') target.body.visible = false;
        target.body.position.y = target.base.y;
      }
      for (const material of made.values()) material.dispose();
      made.clear();
    },
  };
}
