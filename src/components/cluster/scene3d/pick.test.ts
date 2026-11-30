import {
  BoxGeometry,
  Group,
  LineSegments,
  EdgesGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { startPicking, type PickSurface } from './pick';

import type { SceneObjects } from './build';

const box = new BoxGeometry(1, 1, 1);
const material = new MeshBasicMaterial();

/** A pod at the origin seen from straight above, filling the middle of a 100x100 box at (10, 20). */
function setup() {
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const pod = new Mesh(box, material);
  const node = new Group();
  // The node's platform sits far off to the side; its edges must never win a pick.
  const platform = new Mesh(box, material);
  platform.position.set(3, 0, 0);
  node.add(platform, new LineSegments(new EdgesGeometry(box)));
  for (const object of [pod, node, platform]) object.updateMatrixWorld();
  const objects: Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'> = {
    nodes: new Map([['mastercontrol', node]]),
    components: new Map(),
    pods: new Map([['asktrace', pod]]),
    markers: new Map(),
  };
  const surface = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 100 }),
    style: { cursor: '' },
  }) satisfies PickSurface;
  const onPick = vi.fn<(key: string | undefined) => void>();
  const onHover = vi.fn<(key: string | undefined) => void>();
  const stop = startPicking(surface, camera, objects, { onPick, onHover });
  return { surface, onPick, onHover, stop };
}

const pointer = (type: string, clientX: number, clientY: number, button = 0, pointerId = 1) =>
  Object.assign(new Event(type), { clientX, clientY, button, pointerId });

function click(surface: EventTarget, from: [number, number], to = from) {
  surface.dispatchEvent(pointer('pointerdown', ...from));
  surface.dispatchEvent(pointer('pointerup', ...to));
}

describe('startPicking', () => {
  it('picks the object under a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('pod:asktrace');
  });

  it('counts a small wobble as a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [63, 73]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('pod:asktrace');
  });

  it('ignores a drag', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [80, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('reports a click on empty ground as no object', () => {
    const { surface, onPick } = setup();
    click(surface, [15, 25]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it('finds the node from its platform mesh', () => {
    const { surface, onPick } = setup();
    // x = 3 at 10 units away with a 38 degree fov sits about 87% of the way to the right edge.
    click(surface, [10 + 50 + 0.87 * 50 * 0.99, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('node:mastercontrol');
  });

  it('ignores other buttons and a pointer up without a pointer down', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('shows a pointer cursor over objects and reports hover changes once', () => {
    const { surface, onHover } = setup();
    surface.dispatchEvent(pointer('pointermove', 60, 70));
    surface.dispatchEvent(pointer('pointermove', 61, 70));
    expect(surface.style.cursor).toBe('pointer');
    surface.dispatchEvent(pointer('pointermove', 15, 25));
    expect(surface.style.cursor).toBe('');
    expect(onHover.mock.calls).toEqual([['pod:asktrace'], [undefined]]);
  });

  it('clears the hover when the pointer leaves', () => {
    const { surface, onHover } = setup();
    surface.dispatchEvent(pointer('pointermove', 60, 70));
    surface.dispatchEvent(new Event('pointerleave'));
    expect(onHover).toHaveBeenLastCalledWith(undefined);
    expect(surface.style.cursor).toBe('');
  });

  it('picks nothing from a two-finger gesture, even when one finger stays still', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 0, 1));
    surface.dispatchEvent(pointer('pointerdown', 80, 70, 0, 2));
    surface.dispatchEvent(pointer('pointerup', 80, 70, 0, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 0, 1));
    expect(onPick).not.toHaveBeenCalled();
    // The next single tap picks again.
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('pod:asktrace');
  });

  it('picks only on the pointer up of the pointer that went down', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 0, 1));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 0, 7));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('picks nothing after a cancelled pointer', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70));
    surface.dispatchEvent(pointer('pointercancel', 60, 70));
    surface.dispatchEvent(pointer('pointerup', 60, 70));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('stops listening when stopped', () => {
    const { surface, onPick, stop } = setup();
    stop();
    click(surface, [60, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });
});
