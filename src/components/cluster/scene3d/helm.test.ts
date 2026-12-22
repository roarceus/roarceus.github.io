// @vitest-environment happy-dom
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';
import { createSailor } from '@/lib/scene/sail';
import { LAYOUTS } from '@/lib/scene/test-harbor';

import { startHelm, type Helm } from './helm';

/** The element, dock, or layout that has to be there. */
const sure = <T>(value: T | null | undefined): T => {
  if (value == null) throw new Error('missing');
  return value;
};
const layout = sure(LAYOUTS[0]?.[1]);
const FRAME = 1000 / 60;

let helm: Helm | undefined;
let reduced = false;
beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
});
afterEach(() => {
  helm?.stop();
  helm = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

function setup() {
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
  document.body.append(canvas);
  const camera = new PerspectiveCamera(42, 800 / 600, 0.1, 1000);
  const controls = { target: new Vector3(0, 0, 0), enableRotate: true };
  camera.position.set(0, 60, 120);
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
  const sailor = createSailor(layout);
  const on = { dock: vi.fn(), docked: vi.fn(), leave: vi.fn(), wake: vi.fn() };
  const started = startHelm({
    canvas,
    camera,
    controls,
    layout,
    ship: sailor,
    distance: 49,
    reduced: () => reduced,
    ...on,
  });
  helm = started;
  let now = 0;
  /** Draws for this many ms, as the scene's loop does; the last answer. */
  const run = (ms: number) => {
    let moves = false;
    for (let time = 0; time < ms; time += FRAME) {
      now += FRAME;
      vi.advanceTimersByTime(FRAME);
      moves = started.step(now);
      sailor.step(FRAME, reduced);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    }
    return moves;
  };
  return { canvas, camera, controls, sailor, run, helm: started, ...on };
}

const key = (type: 'keydown' | 'keyup', name: string, target: Element = document.body, init = {}) => {
  const code = name.length === 1 ? `Key${name.toUpperCase()}` : name;
  const event = new KeyboardEvent(type, { key: name, code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const pointer = (type: string, canvas: Element, x: number, y: number, pointerId = 1) => {
  canvas.dispatchEvent(
    Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, button: 0, pointerId }),
  );
};
const went = (from: Vec3, to: Vec3) => ({ x: to[0] - from[0], z: to[2] - from[2] });

describe('steering by keys', () => {
  it.each([
    ['d', 'x', 1],
    ['ArrowRight', 'x', 1],
    ['a', 'x', -1],
    ['ArrowLeft', 'x', -1],
    ['s', 'z', 1],
    ['ArrowDown', 'z', 1],
  ] as const)('%s sails that way on the screen until it is let go', (name, axis, sign) => {
    const { sailor, run, wake } = setup();
    const start = sailor.at();
    key('keydown', name);
    expect(wake).toHaveBeenCalled();
    expect(run(800)).toBe(true);
    expect(went(start, sailor.at())[axis] * sign).toBeGreaterThan(4);
    key('keyup', name);
    expect(run(5000)).toBe(false);
  });

  it('keeps arrows from scrolling the page, and leaves modified keys to the browser', () => {
    const { sailor, run } = setup();
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(true);
    key('keyup', 'ArrowDown');
    const start = sailor.at();
    expect(key('keydown', 'd', document.body, { ctrlKey: true }).defaultPrevented).toBe(false);
    run(500);
    expect(sailor.at()).toEqual(start);
  });

  it.each(['input', 'textarea', 'select'])('never steers while a %s has focus', (tag) => {
    const { sailor, run, leave } = setup();
    const field = document.body.appendChild(document.createElement(tag));
    const start = sailor.at();
    for (const name of ['d', 'w', 'ArrowDown', 'e'])
      expect(key('keydown', name, field).defaultPrevented).toBe(false);
    run(500);
    expect(sailor.at()).toEqual(start);
    // Esc still leaves the helm from there, and nothing else happens.
    expect(key('keydown', 'Escape', field).defaultPrevented).toBe(true);
    expect(leave).toHaveBeenCalledOnce();
  });

  it('leaves arrows to the object list and the cards, where WASD still steers', () => {
    const { sailor, run } = setup();
    document.body.insertAdjacentHTML('beforeend', '<div role="toolbar"><button>pod</button></div>');
    const button = sure(document.querySelector('button'));
    const start = sailor.at();
    expect(key('keydown', 'ArrowRight', button).defaultPrevented).toBe(false);
    run(300);
    expect(sailor.at()).toEqual(start);
    key('keydown', 'd', button);
    run(300);
    expect(sailor.at()).not.toEqual(start);
  });

  it('stops for a field that takes focus, and for a window that loses it, with a key still down', () => {
    const { sailor, run } = setup();
    const field = document.body.appendChild(document.createElement('input'));
    for (const stop of [
      () => {
        field.focus();
      },
      () => window.dispatchEvent(new Event('blur')),
    ]) {
      key('keydown', 'd');
      run(300);
      stop();
      expect(run(4000)).toBe(false);
      const { 0: x } = sailor.at();
      run(300);
      expect(sailor.at()[0]).toBe(x);
      field.blur();
    }
  });

  it('takes focus out of the prompt when it starts and when the scene is pressed', () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    const { canvas } = setup();
    expect(document.activeElement).not.toBe(field);
    field.focus();
    pointer('pointerdown', canvas, 10, 10);
    expect(document.activeElement).not.toBe(field);
  });

  it('leaves Esc to whoever used it first, and to a form', () => {
    const { leave } = setup();
    document.body.insertAdjacentHTML('beforeend', '<form><input /></form><p></p>');
    expect(key('keydown', 'Escape', sure(document.querySelector('form input'))).defaultPrevented).toBe(false);
    const list = document.querySelector('p') as Element;
    list.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    key('keydown', 'Escape', list);
    expect(leave).not.toHaveBeenCalled();
  });
});

describe('steering by holding', () => {
  it('sails toward a held pointer and says so, so letting go picks nothing', () => {
    const { canvas, sailor, run, helm: at } = setup();
    const start = sailor.at();
    pointer('pointerdown', canvas, 700, 560);
    expect(at.holding()).toBe(false);
    run(1500);
    expect(at.holding()).toBe(true);
    expect(went(start, sailor.at()).x).toBeGreaterThan(5);
    pointer('pointerup', canvas, 700, 560);
    expect(at.holding()).toBe(false);
    expect(run(4000)).toBe(false);
  });

  it('does nothing on a quick click', () => {
    const { canvas, sailor, run, helm: at } = setup();
    const start = sailor.at();
    pointer('pointerdown', canvas, 700, 560);
    run(60);
    expect(at.holding()).toBe(false);
    pointer('pointerup', canvas, 700, 560);
    run(1000);
    expect(sailor.at()).toEqual(start);
  });

  it('follows the pointer from the first move, and sails for the sky above the water too', () => {
    const { canvas, sailor, run, helm: at } = setup();
    pointer('pointerdown', canvas, 400, 300);
    pointer('pointermove', canvas, 20, 300);
    expect(at.holding()).toBe(true);
    const start = sailor.at();
    run(600);
    expect(went(start, sailor.at()).x).toBeLessThan(-3);
    pointer('pointermove', canvas, 400, 1);
    const middle = sailor.at();
    run(1200);
    expect(went(middle, sailor.at()).z).toBeLessThan(-3);
  });

  it.each(['pointercancel', 'a second finger'])('stops on %s', (what) => {
    const { canvas, run, helm: at } = setup();
    pointer('pointerdown', canvas, 700, 560);
    run(500);
    if (what === 'pointercancel') pointer(what, canvas, 700, 560);
    else pointer('pointerdown', canvas, 300, 300, 2);
    expect(at.holding()).toBe(what !== 'pointercancel');
    expect(run(4000)).toBe(false);
  });
});

describe('docking', () => {
  const near = () => {
    const all = setup();
    const dock = sure(layout.docks.northeastern);
    // By hand to near the dock: hold a key at a time.
    for (let i = 0; i < 40 && all.dock.mock.lastCall?.[0] !== 'northeastern'; i++) {
      const [x, , z] = all.sailor.at();
      const name =
        Math.abs(dock[0] - x) > Math.abs(dock[2] - z) ? (dock[0] < x ? 'a' : 'd') : dock[2] < z ? 'w' : 's';
      key('keydown', name);
      all.run(250);
      key('keyup', name);
    }
    expect(all.dock.mock.lastCall).toEqual(['northeastern']);
    return { ...all, at: dock };
  };

  it('parks at the dock in reach on E, and only then says it docked', () => {
    const { sailor, run, docked, at } = near();
    key('keydown', 'e');
    run(100);
    expect(docked).not.toHaveBeenCalled();
    run(4000);
    expect(sailor.at()).toEqual(at);
    expect(docked).toHaveBeenCalledExactlyOnceWith('northeastern');
  });

  it('gives the helm back when the visitor steers on the way in', () => {
    const { sailor, run, docked, helm: held, dock } = near();
    held.dock();
    run(100);
    key('keydown', 's');
    run(1500);
    key('keyup', 's');
    run(4000);
    expect(docked).not.toHaveBeenCalled();
    expect(sailor.at()).not.toEqual(layout.docks.northeastern);
    expect(dock.mock.calls.length).toBeGreaterThan(1);
  });

  it('does nothing on E with no dock in reach', () => {
    const { run, docked } = setup();
    key('keydown', 'e');
    run(3000);
    expect(docked).not.toHaveBeenCalled();
  });
});

describe('the camera', () => {
  const angle = (camera: PerspectiveCamera, target: Vector3) => {
    const { x, y, z } = camera.position.clone().sub(target).normalize();
    return [x, y, z];
  };

  it('comes closer and follows the ship without turning', () => {
    const { camera, controls, sailor, run } = setup();
    const before = angle(camera, controls.target);
    key('keydown', 'd');
    run(2500);
    key('keyup', 'd');
    run(5000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(49, 0);
    expect(controls.target.distanceTo(new Vector3(...sailor.at()))).toBeLessThan(0.1);
    angle(camera, controls.target).forEach((part, i) => {
      expect(part).toBeCloseTo(before[i] ?? 0, 3);
    });
  });

  it('leaves the zoom to the visitor once it is there', () => {
    const { camera, controls, run } = setup();
    run(3000);
    camera.position.sub(controls.target).multiplyScalar(2).add(controls.target);
    run(1000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(98, 0);
  });

  it('stops coming closer once two fingers zoom', () => {
    const { canvas, camera, controls, run } = setup();
    run(200);
    pointer('pointerdown', canvas, 300, 300, 1);
    pointer('pointerdown', canvas, 500, 300, 2);
    const before = camera.position.distanceTo(controls.target);
    expect(before).toBeGreaterThan(60);
    run(1000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(before, 1);
  });

  it('is there at once under reduced motion, where the ship still sails', () => {
    reduced = true;
    const { camera, controls, sailor, run } = setup();
    run(FRAME);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(49);
    const start = sailor.at();
    key('keydown', 'd');
    run(500);
    expect(sailor.at()).not.toEqual(start);
    expect(controls.target.distanceTo(new Vector3(...sailor.at()))).toBeCloseTo(0);
  });

  it('turns with a drag again after the helm is left', () => {
    const { controls, helm: at, sailor, run } = setup();
    expect(controls.enableRotate).toBe(false);
    at.stop();
    expect(controls.enableRotate).toBe(true);
    const start = sailor.at();
    key('keydown', 'd');
    run(300);
    expect(sailor.at()).toEqual(start);
  });
});
