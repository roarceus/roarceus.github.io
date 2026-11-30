import { Mesh, Raycaster, Vector2 } from 'three';

import type { SceneObjects } from './build';
import type { Camera, Object3D } from 'three';

/**
 * Picking (design doc stage-4 §6): a pointer up close to its pointer down is a click, and the object
 * under it is reported by key (`kind:id`, as on the map). A longer move is a camera drag and picks
 * nothing. The caller turns a key into a command; this module never touches the stores.
 */

/** How far a pointer may move between down and up and still count as a click, in CSS pixels. */
const CLICK_SLOP = 5;

/** What picking needs from the canvas: events, its box, and its cursor. */
export interface PickSurface extends EventTarget {
  getBoundingClientRect: () => Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
  style: { cursor: string };
}

interface Handlers {
  /** A click: the object's key, or undefined for empty ground. */
  onPick: (key: string | undefined) => void;
  /** The object under the pointer changed. */
  onHover: (key: string | undefined) => void;
}

type Pickable = Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'>;

/** Every pickable root with its key. */
export function pickable(objects: Pickable): Map<Object3D, string> {
  const keys = new Map<Object3D, string>();
  for (const [name, group] of objects.nodes) keys.set(group, `node:${name}`);
  for (const [name, mesh] of objects.components) keys.set(mesh, `component:${name}`);
  for (const [slug, mesh] of objects.pods) keys.set(mesh, `pod:${slug}`);
  for (const [key, mesh] of objects.markers) keys.set(mesh, key);
  return keys;
}

interface PointerLike {
  clientX: number;
  clientY: number;
  button?: number;
  pointerId: number;
}

/** Starts picking on `surface`; returns a function that stops it. */
export function startPicking(
  surface: PickSurface,
  camera: Camera,
  objects: Pickable,
  { onPick, onHover }: Handlers,
): () => void {
  const keys = pickable(objects);
  const targets = [...keys.keys()];
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  /** The pointers down now, by id: more than one is a gesture. */
  const active = new Set<number>();
  let down: { id: number; x: number; y: number } | undefined;
  let hovered: string | undefined;

  const keyAt = ({ clientX, clientY }: PointerLike): string | undefined => {
    const box = surface.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return undefined;
    ndc.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // Meshes only: edges and lines have a wide hit threshold and would steal picks from what's behind.
    const hit = raycaster.intersectObjects(targets, true).find(({ object }) => object instanceof Mesh);
    for (let object: Object3D | null = hit?.object ?? null; object; object = object.parent) {
      const key = keys.get(object);
      if (key !== undefined) return key;
    }
    return undefined;
  };

  const hover = (key: string | undefined) => {
    surface.style.cursor = key === undefined ? '' : 'pointer';
    if (key === hovered) return;
    hovered = key;
    onHover(key);
  };

  const onDown = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.add(pointer.pointerId);
    // A second finger makes it a gesture (pinch, two-finger pan): no finger of it picks.
    const single = active.size === 1 && pointer.button === 0;
    down = single ? { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY } : undefined;
  };
  const onUp = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.delete(pointer.pointerId);
    const start = down;
    if (start?.id !== pointer.pointerId) return;
    down = undefined;
    if (pointer.button !== 0) return;
    if (Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y) > CLICK_SLOP) return;
    onPick(keyAt(pointer));
  };
  const onMove = (event: Event) => {
    hover(keyAt(event as unknown as PointerLike));
  };
  const onCancel = (event: Event) => {
    active.delete((event as unknown as PointerLike).pointerId);
    down = undefined;
  };
  const onLeave = () => {
    down = undefined;
    hover(undefined);
  };

  surface.addEventListener('pointerdown', onDown);
  surface.addEventListener('pointerup', onUp);
  surface.addEventListener('pointermove', onMove);
  surface.addEventListener('pointerleave', onLeave);
  surface.addEventListener('pointercancel', onCancel);
  return () => {
    surface.removeEventListener('pointercancel', onCancel);
    surface.removeEventListener('pointerdown', onDown);
    surface.removeEventListener('pointerup', onUp);
    surface.removeEventListener('pointermove', onMove);
    surface.removeEventListener('pointerleave', onLeave);
    surface.style.cursor = '';
  };
}
