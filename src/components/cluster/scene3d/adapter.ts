import { LineBasicMaterial, LineDashedMaterial, LineSegments, Mesh, MeshStandardMaterial } from 'three';

import type { Selection } from '@/lib/commands/types';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

import type { SceneObjects } from './build';
import type { Palette } from './palette';
import type { ReadableAtom } from 'nanostores';
import type { Group, Material } from 'three';

/**
 * The one bridge from the stores to the scene (stage-4 design doc §6): the selected object takes the
 * map's blue, and a skill filter dims the pods without that skill to the map's 25% and lights the ones
 * with it (4c). Only the objects whose look changes move off their shared material, onto variants made
 * here and freed by `stop`.
 * Nothing else touches three.js objects.
 */

/** The map's `[data-dimmed]` opacity. */
const DIMMED = 0.25;
/**
 * A selected pod glows, rises, and grows a little, so even a small grey one stands out at 1024x700
 * (the faint tint we tried first was easy to miss). Its phase color still shows through the glow.
 */
const POD_GLOW = 0.5;
/** How far a selected pod rises, in pod sizes, and how much it grows. */
const POD_LIFT = 0.35;
const POD_GROW = 1.15;
/** A pod the skill filter matches glows a little under the selection's strength (4c). */
const LIT_GLOW = 0.3;
/** A focused or hovered component or marker glows at this much of the selection's strength. */
const FOCUS_GLOW = 0.4;

type Kind = 'node' | 'component' | 'pod' | 'marker';
/** Selected: the full look. Focused (the keyboard list or a hover): the outline only. */
type Look = 'selected' | 'focused' | undefined;

interface Target {
  kind: Kind;
  body: Mesh;
  edge: LineSegments | undefined;
  base: { body: Material; edge: Material | undefined; castShadow: boolean; y: number; scale: number };
}

interface Stores {
  selection: ReadableAtom<Selection | undefined>;
  filter: ReadableAtom<{ skill: string } | undefined>;
}

interface Options {
  /** Defaults to `$selection` and `$sceneFilter`. */
  stores?: Stores;
  palette: Pick<Palette, 'selected' | 'accent' | 'edgeSelected' | 'componentSelected'>;
  /** Lowercased skills per pod slug, as the map's `data-skills`. */
  podSkills: ReadonlyMap<string, readonly string[]>;
  invalidate: () => void;
}

export interface SceneLink {
  /** What the scene shows now (`kind:name`), for tests and the `fixtures` hook. */
  state: () => { selected: string | undefined; focused: string | undefined; dimmed: string[]; lit: string[] };
  /** Outlines an object (the keyboard list's focus, a pointer hover); undefined clears it. */
  focus: (key: string | undefined) => void;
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
        scale: body.scale.x,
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
  { stores = { selection: $selection, filter: $sceneFilter }, palette, podSkills, invalidate }: Options,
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
      else {
        found.emissive.set(kind === 'component' ? palette.componentSelected : palette.accent);
        found.emissiveIntensity = kind === 'pod' ? POD_GLOW : 1;
      }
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
    // The selection's own glow is stronger, so it wins.
    if (glow && look !== 'selected' && part === 'body' && found instanceof MeshStandardMaterial) {
      found.emissive.set(palette.accent);
      found.emissiveIntensity = LIT_GLOW;
    }
    if (dim) {
      found.transparent = true;
      found.opacity *= DIMMED;
      found.depthWrite = false;
    }
    made.set(key, found);
    return found;
  }

  function paint(key: string): void {
    const target = all.get(key);
    if (!target) return;
    const look: Look = key === selected ? 'selected' : key === focused ? 'focused' : undefined;
    const slug = key.slice('pod:'.length);
    const dim = target.kind === 'pod' && dimmed.has(slug);
    const glow = target.kind === 'pod' && lit.has(slug);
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
    if (target.kind === 'pod') place(target, look === 'selected');
  }

  /** Lifts and grows a selected pod; puts it back otherwise. */
  function place(target: Target, on: boolean): void {
    const { y, scale } = target.base;
    target.body.position.y = on ? y + scale * POD_LIFT : y;
    target.body.scale.setScalar(on ? scale * POD_GROW : scale);
  }

  const select = (value: Selection | undefined) => {
    const key = value ? `${value.kind}:${value.name}` : undefined;
    const next = key !== undefined && all.has(key) ? key : undefined;
    if (next === selected) return;
    const previous = selected;
    selected = next;
    if (previous) paint(previous);
    if (next) paint(next);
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
    stop: () => {
      stopSelection();
      stopFilter();
      for (const target of all.values()) {
        target.body.material = target.base.body;
        if (target.edge && target.base.edge) target.edge.material = target.base.edge;
        target.body.castShadow = target.base.castShadow;
        if (target.kind === 'pod') place(target, false);
      }
      for (const material of made.values()) material.dispose();
      made.clear();
    },
  };
}
