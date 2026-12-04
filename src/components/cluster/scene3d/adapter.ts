import { LineBasicMaterial, LineDashedMaterial, LineSegments, Mesh, MeshStandardMaterial } from 'three';

import type { Selection } from '@/lib/commands/types';
import { podBobs, podOffset } from '@/lib/scene/motion';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

import type { SceneObjects } from './build';
import type { Palette } from './palette';
import type { ReadableAtom } from 'nanostores';
import type { Group, Material } from 'three';

/**
 * The one bridge from the stores to the scene (stage-4 design doc §6), with the concept's looks: a
 * selected node (or a selected pod's node) takes the selection blue, a selected pod lifts, and a skill
 * filter lights the pods with that skill and fades the rest. Only the objects whose look changes move
 * off their shared material, onto variants made here and freed by `stop`. Nothing else touches three.js
 * objects.
 */

/** What the skill filter leaves of the pods without that skill. */
const DIMMED = 0.12;
/** A focused or hovered component or marker glows at this much of the selection's strength. */
const FOCUS_GLOW = 0.4;

type Kind = 'node' | 'component' | 'pod' | 'marker';
/** Selected: the full look. Focused (the keyboard list or a hover): the outline only. */
type Look = 'selected' | 'focused' | undefined;

interface Target {
  kind: Kind;
  body: Mesh;
  edge: LineSegments | undefined;
  base: { body: Material; edge: Material | undefined; castShadow: boolean; y: number };
}

interface Stores {
  selection: ReadableAtom<Selection | undefined>;
  filter: ReadableAtom<{ skill: string } | undefined>;
}

interface Options {
  /** Defaults to `$selection` and `$sceneFilter`. */
  stores?: Stores;
  palette: Pick<Palette, 'selected' | 'accent' | 'edgeSelected' | 'componentSelected' | 'lit'>;
  /** Each pod's node; undefined for one still waiting for a node. */
  podNodes: ReadonlyMap<string, string | undefined>;
  /** Lowercased skills per pod slug, as the map's `data-skills`. */
  podSkills: ReadonlyMap<string, readonly string[]>;
  invalidate: () => void;
}

export interface SceneLink {
  /** What the scene shows now (`kind:name`), for tests and the `fixtures` hook. */
  state: () => { selected: string | undefined; focused: string | undefined; dimmed: string[]; lit: string[] };
  /** Outlines an object (the keyboard list's focus, a pointer hover); undefined clears it. */
  focus: (key: string | undefined) => void;
  /** Puts every pod at its height for a frame's time; returns whether one keeps moving. */
  step: (now: number, reduced: boolean) => boolean;
  stop: () => void;
}

const edgeOf = (parent: Group | Mesh) =>
  parent.children.find((child): child is LineSegments => child instanceof LineSegments);

function targets(objects: Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'>) {
  const found = new Map<string, Target>();
  const add = (key: string, kind: Kind, body: Mesh | undefined, edge: LineSegments | undefined) => {
    if (!body) return;
    found.set(key, {
      kind,
      body,
      edge,
      base: {
        body: body.material as Material,
        edge: edge?.material as Material,
        castShadow: body.castShadow,
        y: body.position.y,
      },
    });
  };
  for (const [name, group] of objects.nodes) {
    add(
      `node:${name}`,
      'node',
      group.children.find((child): child is Mesh => child instanceof Mesh),
      edgeOf(group),
    );
  }
  for (const [name, mesh] of objects.components) add(`component:${name}`, 'component', mesh, undefined);
  for (const [slug, mesh] of objects.pods) add(`pod:${slug}`, 'pod', mesh, edgeOf(mesh));
  for (const [key, mesh] of objects.markers) add(key, 'marker', mesh, undefined);
  return found;
}

export function connectScene(
  objects: Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'>,
  {
    stores = { selection: $selection, filter: $sceneFilter },
    palette,
    podNodes,
    podSkills,
    invalidate,
  }: Options,
): SceneLink {
  const all = targets(objects);
  const made = new Map<string, Material>();
  let selected: string | undefined;
  let focused: string | undefined;
  let dimmed = new Set<string>();
  let lit = new Set<string>();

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
      (found instanceof LineBasicMaterial || found instanceof LineDashedMaterial)
    ) {
      // The concept's selected edge is its own blue; a focus outline keeps the accent.
      found.color.set(look === 'selected' ? palette.edgeSelected : palette.accent);
      if (kind === 'pod') found.opacity = 1;
    }
    if (look === 'selected' && part === 'body' && found instanceof MeshStandardMaterial) {
      if (kind === 'node') found.color.set(palette.selected);
      else found.emissive.set(kind === 'component' ? palette.componentSelected : palette.accent);
    }
    // Nodes and pods have edges to outline; components and markers glow a little instead.
    if (
      look === 'focused' &&
      part === 'body' &&
      (kind === 'component' || kind === 'marker') &&
      found instanceof MeshStandardMaterial
    ) {
      found.emissive.set(palette.accent);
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
    // A focused node or pod changes only its edge: its body stays on the shared material.
    const outlined = look === 'focused' && (target.kind === 'node' || target.kind === 'pod');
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

  /** The key of the node a pod key runs on. */
  function nodeOf(key: string | undefined): string | undefined {
    const node = key?.startsWith('pod:') ? podNodes.get(key.slice('pod:'.length)) : undefined;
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
      for (const [slug, skills] of podSkills) (skills.includes(value.skill) ? nextLit : next).add(slug);
    }
    const differs = (a: Set<string>, b: Set<string>) =>
      [...a, ...b].filter((slug) => a.has(slug) !== b.has(slug));
    const changed = new Set([...differs(dimmed, next), ...differs(lit, nextLit)]);
    dimmed = next;
    lit = nextLit;
    for (const slug of changed) paint(`pod:${slug}`);
    if (changed.size > 0) invalidate();
  };

  // Both call back at once with the current value, so a remount shows the kept selection.
  const stopSelection = stores.selection.subscribe(select);
  const stopFilter = stores.filter.subscribe(filter);

  return {
    state: () => ({ selected, focused, dimmed: [...dimmed].sort(), lit: [...lit].sort() }),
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
      for (const [key, { kind, body, base }] of all) {
        if (kind !== 'pod') continue;
        const slug = key.slice('pod:'.length);
        const state = {
          selected: key === selected,
          hovered: key === focused,
          lit: lit.has(slug),
          pending: podNodes.get(slug) === undefined,
        };
        body.position.y = base.y + podOffset(state, { now, x: body.position.x, y: base.y, reduced });
        moving ||= !reduced && podBobs(state);
      }
      return moving;
    },
    stop: () => {
      stopSelection();
      stopFilter();
      for (const target of all.values()) {
        target.body.material = target.base.body;
        if (target.edge && target.base.edge) target.edge.material = target.base.edge;
        target.body.castShadow = target.base.castShadow;
        target.body.position.y = target.base.y;
      }
      for (const material of made.values()) material.dispose();
      made.clear();
    },
  };
}
