// @vitest-environment happy-dom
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

import { doubleClicks, pickable, startPicking, type PickSurface } from './pick';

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
  const onPick =
    vi.fn<(key: string | undefined, at: { x: number; y: number }, when: number, count: number) => void>();
  const onHover = vi.fn<(key: string | undefined) => void>();
  const targets = { keys: pickable(objects) };
  const stop = startPicking(surface, camera, () => targets.keys, { onPick, onHover });
  return { surface, onPick, onHover, stop, targets, pod, node };
}

const pointer = (type: string, clientX: number, clientY: number, button = 0, pointerId = 1) =>
  Object.assign(new Event(type), { clientX, clientY, button, pointerId });

function click(surface: EventTarget, from: [number, number], to = from) {
  surface.dispatchEvent(pointer('pointerdown', ...from));
  surface.dispatchEvent(pointer('pointerup', ...to));
}

describe('startPicking', () => {
  it('picks from the objects that show now: inside a pod, only the room', () => {
    const { surface, onPick, targets, pod } = setup();
    const container = new Mesh(box, material);
    container.updateMatrixWorld();
    targets.keys = new Map([[container, 'room:container']]);
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'room:container',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
    expect(pod.parent).toBeNull();
  });

  it('says where the click was, in the page', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      { x: 60, y: 70 },
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("says when the click happened, not when it was handled, and the browser's count of clicks", () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70));
    const up = pointer('pointerup', 60, 70);
    Object.defineProperty(up, 'timeStamp', { value: 1234 });
    Object.defineProperty(up, 'detail', { value: 2 });
    surface.dispatchEvent(up);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('pod:asktrace', { x: 60, y: 70 }, 1234, 2);
  });

  it('picks the object under a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('counts a small wobble as a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [63, 73]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('ignores a drag', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [80, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('reports a click on empty ground as no object', () => {
    const { surface, onPick } = setup();
    click(surface, [15, 25]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      undefined,
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('finds the node from its platform mesh', () => {
    const { surface, onPick } = setup();
    // x = 3 at 10 units away with a 38 degree fov sits about 87% of the way to the right edge.
    click(surface, [10 + 50 + 0.87 * 50 * 0.99, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'node:mastercontrol',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("picks the pod under an island's crane, not the island (#307)", () => {
    const { surface, onPick, node } = setup();
    const jib = new Mesh(box, material);
    jib.position.set(0, 4, 0);
    node.add(jib);
    node.updateMatrixWorld(true);
    click(surface, [60, 70]);
    expect(onPick.mock.calls[0]?.[0]).toBe('pod:asktrace');
  });

  it('lets a click through a pod the crane took away (#308)', () => {
    const { surface, onPick, pod } = setup();
    pod.visible = false;
    click(surface, [60, 70]);
    expect(onPick.mock.calls[0]?.[0]).toBeUndefined();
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
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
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

  // The pick opens the phone's details window under the finger, and the tap's own click would land on it.
  it("cancels a tap's click, which would land on what the pick opened (#266)", () => {
    const { surface, stop } = setup();
    const end = () => {
      const event = new Event('touchend', { cancelable: true });
      surface.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(end()).toBe(true);
    stop();
    expect(end()).toBe(false);
  });

  it('stops listening when stopped', () => {
    const { surface, onPick, stop } = setup();
    stop();
    click(surface, [60, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe('doubleClicks', () => {
  const at = (x: number, y: number) => ({ x, y });

  it('is a double click on the first object when the same spot is clicked again within 350 ms', () => {
    const isDouble = doubleClicks();
    expect(isDouble('pod:asktrace', 1000, at(50, 50))).toBeUndefined();
    expect(isDouble('pod:asktrace', 1349, at(52, 49))).toBe('pod:asktrace');
  });

  it("takes the browser's own count of a double click, however late a busy page handles it", () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50), 1);
    expect(isDouble('node:northeastern', 900, at(50, 50), 2)).toBe('pod:asktrace');
  });

  it('keeps the first object when the camera moved it from under the second click', () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50));
    expect(isDouble('node:northeastern', 120, at(50, 50))).toBe('pod:asktrace');
  });

  it('is not one after 350 ms, somewhere else, on nothing, or for a third click', () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50));
    expect(isDouble('pod:asktrace', 350, at(50, 50))).toBeUndefined();
    expect(isDouble('pod:asktrace', 400, at(80, 50))).toBeUndefined();
    isDouble(undefined, 1000, at(10, 10));
    expect(isDouble(undefined, 1010, at(10, 10))).toBeUndefined();
    isDouble('pod:asktrace', 2000, at(50, 50));
    expect(isDouble('pod:asktrace', 2100, at(50, 50))).toBe('pod:asktrace');
    expect(isDouble('pod:asktrace', 2200, at(50, 50))).toBeUndefined();
  });
});
