// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import { atom } from 'nanostores';
import {
  Box3,
  Mesh,
  ShaderLib,
  Sprite,
  Vector3,
  type Material,
  type MeshStandardMaterial,
  type PerspectiveCamera,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { seeded } from '@/lib/scene/bay';
import type { ShipAt } from '@/lib/scene/hull';
import type { Arrangement } from '@/lib/scene/layout';
import { createClock } from '@/lib/scene/motion';
import { PLUNGER } from '@/lib/scene/plunger-object';
import { finish, LAYOUTS } from '@/lib/scene/test-harbor';

import { buildScene } from './build';
import { homeView } from './camera';
import { TOKENS, type Palette } from './palette';
import { createPicker, pickable, targetBox } from './pick';
import { buildPlunger, homeLens, PLUNGER_COLORS, type PlungerPaint } from './plunger';

/** The plunger on its raft (#367). Where it drifts is in `drift.test.ts`. */

const breakable = vi.hoisted(() => ({ set: (_: boolean): void => undefined }));
vi.mock('@/lib/state/controls', () => {
  const $breakable = atom(true);
  breakable.set = (value) => {
    $breakable.set(value);
  };
  return { $breakable };
});

const css = readFileSync('src/styles/tokens.css', 'utf8');
const paint = Object.fromEntries(
  PLUNGER_COLORS.map((name) => [name, new RegExp(`--scene-${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? '']),
) as PlungerPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
const [[, layout]] = LAYOUTS as [(typeof LAYOUTS)[number]];
const middle = layout.controlPlane.position;
const newest = layout.nodes[0]?.position ?? middle;
const SHIP: ShipAt = { at: layout.ship, heading: 0 };
const SIZES: [number, number, Arrangement][] = [
  [1280, 800, 'wide'],
  [390, 844, 'upright'],
  [320, 568, 'upright'],
];

const setup = (width = 1280, height = 800, arrangement: Arrangement = 'wide') => {
  const objects = finish(buildScene(layout, 'high', palette));
  const box = { width, height };
  const insets = { top: 0, left: 0, right: 0, bottom: 0 };
  const home = () => homeView(middle, newest, box, insets, arrangement);
  const camera = homeLens(home(), box, insets, arrangement);
  const clock = createClock({ reduced: () => false });
  /** Lets the handle get where it goes. */
  const settle = () => {
    clock.step(0);
    clock.step(1000);
  };
  let frames = 0;
  const plunger = finish(
    buildPlunger({
      clock,
      draw: () => {
        frames += 1;
      },
      layout,
      objects,
      paint,
      camera,
      arrangement,
      size: () => box,
      home,
      insets: () => insets,
      random: seeded(7),
    }),
  );
  plunger.show();
  plunger.step(0, SHIP);
  objects.scene.updateMatrixWorld(true);
  const bubble = plunger.part.getObjectByName('dont-press');
  const raft = plunger.part.children.find((part) => part instanceof Mesh);
  if (!(bubble instanceof Sprite) || !raft) throw new Error('no plunger');
  // The handle moves in the raft's shader, which only a graphics card runs: this is what it's given.
  const shader = {
    uniforms: {} as Record<string, { value: number }>,
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  };
  (raft.material as MeshStandardMaterial).onBeforeCompile(shader as never, undefined as never);
  const pick = createPicker(camera, () => new Map([...pickable(objects), [plunger.part, PLUNGER]]));
  const page = (at: Vector3) => {
    const { x, y } = at.clone().project(camera);
    return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
  };
  return { objects, plunger, camera, bubble, shader, pick, page, box, settle, draws: () => frames };
};
type Setup = ReturnType<typeof setup>;
/** The bubble's width in pixels: it keeps its size from afar. */
const wide = ({ bubble, plunger, camera, box }: Setup) =>
  (bubble.scale.x * plunger.part.scale.x * box.height) / 2 / Math.tan((camera.fov * Math.PI) / 360);
const steps = ({ plunger }: Setup, seconds: number, ship = SHIP) => {
  let labels = 0;
  for (let i = 0; i < seconds * 10; i++) if (plunger.step(0.1, ship)) labels++;
  return labels;
};
/** The tower, or the raft, right between the camera and the other. */
const look = (camera: PerspectiveCamera, { x, z }: { x: number; z: number }) => {
  const away = new Vector3(middle[0] - x, 0, middle[2] - z).normalize();
  camera.position.set(middle[0] + away.x * 50, 20, middle[2] + away.z * 50);
  camera.lookAt(new Vector3(middle[0], 6, middle[2]));
  camera.updateMatrixWorld();
};

describe('the plunger (#367)', () => {
  it('has a token for each of its colors', () => {
    for (const [name, value] of Object.entries(paint)) expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('is smaller than the ship', () => {
    const { objects, plunger } = setup();
    const [raft, ship] = [plunger.part, objects.ship.group].map((thing) =>
      new Box3().copy(targetBox(thing)).getSize(new Vector3()),
    );
    expect(raft?.x).toBeLessThan((ship?.length() ?? 0) / 2);
    expect(raft?.y).toBeLessThan(ship?.y ?? 0);
  });

  it.each(SIZES)('shows at home and is picked by all of it at %i by %i', (...size) => {
    const now = setup(...size);
    const { plunger, pick, page, box } = now;
    const area = { left: 0, top: 0, ...box };
    // Big enough for a thumb.
    expect(wide(now)).toBeGreaterThanOrEqual(95.9);
    const raft = page(targetBox(plunger.part).getCenter(new Vector3()));
    expect(pick(raft.x, raft.y, area)).toBe(PLUNGER);
    const taken = plunger.covers();
    if (!taken) throw new Error('no box');
    expect(taken.left).toBeGreaterThanOrEqual(0);
    expect(taken.left + taken.width).toBeLessThanOrEqual(box.width);
    expect(taken.top).toBeGreaterThan(0);
    expect(taken.top + taken.height).toBeLessThan(box.height);
    // The bubble is the top of what it covers.
    expect(pick(taken.left + taken.width / 2, taken.top + wide(now) * 0.12, area)).toBe(PLUNGER);
    expect(raft.y).toBeLessThan(taken.top + taken.height);
  });

  it.each(SIZES)('is picked beside its stem too, between the box and the handle, at %i by %i', (...size) => {
    const now = setup(...size);
    const { plunger, pick, page, box } = now;
    const area = { left: 0, top: 0, ...box };
    // On both sides under the handle, as it rocks and turns.
    for (let i = 0; i < 40; i++) {
      steps(now, 1);
      now.objects.scene.updateMatrixWorld(true);
      for (const x of [-0.7, -0.4, 0.4, 0.7])
        for (const y of [2.1, 2.5]) {
          const at = page(plunger.part.localToWorld(new Vector3(x, y, 0)));
          expect(pick(at.x, at.y, area), `${String(x)}, ${String(y)}`).toBe(PLUNGER);
        }
      // Not all around it: the water beside the box, under the bubble, is still water.
      const off = page(plunger.part.localToWorld(new Vector3(2.8, 1.4, 0)));
      expect(pick(off.x, off.y, area)).not.toBe(PLUNGER);
    }
  });

  describe('a click on it', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      breakable.set(true);
    });
    afterEach(() => {
      vi.useRealTimers();
      breakable.set(true);
    });
    const push = ({ moved = false } = {}) => {
      const now = setup();
      const quiet = now.bubble.material.map;
      const ran: string[] = [];
      const click = () => {
        now.plunger.push(
          (command) => {
            ran.push(command);
            return Promise.resolve();
          },
          () => moved,
        );
      };
      click();
      return { ...now, ran, click, quiet, down: () => Number(now.shader.uniforms.down?.value) };
    };

    it('goes down and says so, breaks something a moment later, and comes up again', async () => {
      const { ran, bubble, quiet, click, down, settle, shader, draws } = push();
      expect(shader.vertexShader).toContain('transformed.y -= down');
      const told = bubble.material.map;
      expect(told).not.toBe(quiet);
      settle();
      expect(down()).toBeGreaterThan(0.8);
      await vi.advanceTimersByTimeAsync(1100);
      // A second click meanwhile is the same press.
      click();
      expect(ran).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(ran).toEqual(['chaos start --watch=true']);
      // The pod is broken by now, and it still says so.
      await vi.advanceTimersByTimeAsync(1500);
      expect(bubble.material.map).toBe(told);
      const drawn = draws();
      await vi.advanceTimersByTimeAsync(1000);
      settle();
      expect(bubble.material.map).toBe(quiet);
      expect(down()).toBe(0);
      expect(draws()).toBe(drawn + 1);
      // And the next press breaks the next one, though the first still fails.
      click();
      await vi.advanceTimersByTimeAsync(1300);
      expect(ran).toEqual(['chaos start --watch=true', 'chaos start --watch=true']);
    });

    it('leaves the camera with a visitor who went on to something else', async () => {
      const { ran } = push({ moved: true });
      await vi.advanceTimersByTimeAsync(1300);
      expect(ran).toEqual(['chaos start --watch=false']);
    });

    it('says when no pod is left to break, in the terminal too, and comes up again', async () => {
      const { ran, bubble, quiet, click } = push();
      const told = bubble.material.map;
      await vi.advanceTimersByTimeAsync(3500);
      breakable.set(false);
      click();
      expect(bubble.material.map).not.toBe(quiet);
      expect(bubble.material.map).not.toBe(told);
      expect(ran).toEqual(['chaos start --watch=true', 'chaos start']);
      await vi.advanceTimersByTimeAsync(3500);
      expect(ran).toHaveLength(2);
      expect(bubble.material.map).toBe(quiet);
    });

    it('does nothing more once the harbor is gone', async () => {
      const { ran, plunger } = push();
      plunger.dispose();
      await vi.advanceTimersByTimeAsync(5000);
      expect(ran).toEqual([]);
    });
  });

  it('takes two draws: with a pod failing the scene has no room for a third', () => {
    let draws = 0;
    setup().plunger.part.traverse((part) => {
      if ((part instanceof Mesh || part instanceof Sprite) && (part.material as Material).visible) draws++;
    });
    expect(draws).toBe(2);
  });

  it('floats and rocks, and is still with motion off', () => {
    const now = setup();
    const { part } = now.plunger;
    const was = part.matrix.clone();
    steps(now, 4);
    let most = 0;
    for (let i = 0; i < 40; i++) {
      steps(now, 0.1);
      most = Math.max(most, Math.abs(part.rotation.z));
    }
    expect(most).toBeGreaterThan(0.08);
    part.updateMatrix();
    expect(part.matrix.equals(was)).toBe(false);
    const still = part.matrix.clone();
    for (let i = 0; i < 50; i++) now.plunger.step(0, SHIP);
    part.updateMatrix();
    expect(part.matrix.equals(still)).toBe(true);
  });

  it('waits under the pointer or the keyboard, with a bigger bubble', () => {
    const now = setup();
    const { plunger } = now;
    const { x: before } = now.bubble.scale;
    plunger.focus(PLUNGER);
    expect(now.bubble.scale.x).toBeCloseTo(before * 1.25);
    steps(now, 3);
    const was = plunger.at();
    steps(now, 20);
    expect(Math.hypot(plunger.at().x - was.x, plunger.at().z - was.z)).toBeLessThan(0.05);
    plunger.focus('ship');
    steps(now, 20);
    expect(Math.hypot(plunger.at().x - was.x, plunger.at().z - was.z)).toBeGreaterThan(1);
  });

  it('hides its bubble behind the lighthouse, and shows it again after', () => {
    const now = setup();
    const { camera, plunger, bubble } = now;
    const home = { at: camera.position.clone(), turn: camera.quaternion.clone() };
    look(camera, plunger.at());
    steps(now, 0.2);
    // It fades.
    expect(bubble.visible).toBe(true);
    expect(bubble.material.opacity).toBeLessThan(1);
    steps(now, 1);
    expect(bubble.visible).toBe(false);
    expect(plunger.covers()).toBeUndefined();
    camera.position.copy(home.at);
    camera.quaternion.copy(home.turn);
    camera.updateMatrixWorld();
    steps(now, 1);
    expect(bubble.visible).toBe(true);
    expect(bubble.material.opacity).toBe(1);
  });

  it('asks for new places for the names only once it has moved a little', () => {
    const now = setup();
    steps(now, 1);
    const asked = steps(now, 60);
    expect(asked).toBeGreaterThan(5);
    expect(asked).toBeLessThan(90);
  });

  it('casts no shadow, since those are drawn only when something else moves', () => {
    const { plunger } = setup();
    plunger.part.traverse((part) => {
      expect(part.castShadow || part.receiveShadow).toBe(false);
    });
  });

  it('is where the ship finds it, and rocks harder from its touch', () => {
    const now = setup();
    const { plunger } = now;
    const { x, z } = plunger.at();
    const [solid] = plunger.solids();
    expect(solid).toMatchObject({ x, z });
    /** The furthest it leans in a while; `ship` says where the ship is then. */
    const leans = (seconds: number, ship: () => ShipAt) => {
      let most = 0;
      for (let i = 0; i < seconds * 10; i++) {
        plunger.step(0.1, ship());
        most = Math.max(most, Math.abs(plunger.part.rotation.z));
      }
      return most;
    };
    const calm = leans(60, () => SHIP);
    let bump = 0;
    // Its bow nudges the raft again and again.
    const hit = leans(6, () => {
      const { x, z } = plunger.at();
      return { at: [x + 8.1 + (bump++ % 2) * 0.1, 0, z], heading: Math.PI };
    });
    expect(hit).toBeGreaterThan(calm * 1.2);
  });
});
