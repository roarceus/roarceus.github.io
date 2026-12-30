// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import {
  Box3,
  Color,
  Euler,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  type BufferAttribute,
} from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT as DATA } from '@/lib/commands/fixtures';
import { boothPlace } from '@/lib/scene/booth-place';
import { sceneLayout } from '@/lib/scene/layout';
import { finish, SNAPSHOT } from '@/lib/scene/test-harbor';
import { $booth } from '@/lib/state/booth';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { BOOTH_KEY, buildBooth } from './booth';
import { BOOTH_COLORS, deck, ITEMS, lights, stand, type BoothPaint } from './booth-parts';
import { buildScene } from './build';
import { setLens } from './camera';
import { TOKENS, type Palette } from './palette';
import { createPicker, pickable, targetBox } from './pick';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const paint = Object.fromEntries(
  BOOTH_COLORS.map((name) => [
    `booth-${name}`,
    new RegExp(`--scene-booth-${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? '',
  ]),
) as BoothPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;

const setup = (phone = false) => {
  const layout = sceneLayout(SNAPSHOT);
  const objects = finish(buildScene(layout, 'high', palette));
  const booth = finish(buildBooth({ layout, objects, paint, shadows: true, phone }));
  if (!booth) throw new Error('no booth');
  booth.show();
  objects.scene.updateMatrixWorld(true);
  const keys = new Map([...pickable(objects), ...booth.keys]);
  const camera = new PerspectiveCamera();
  const [width, height] = phone ? [390, 844] : [1280, 800];
  setLens(camera, width / height, phone ? 'upright' : 'wide');
  const { position, target } = booth.view();
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const pick = createPicker(camera, () => keys);
  /** What a click on the middle of a thing picks, or on a spot of the booth. */
  const at = (key: string, spot?: [number, number, number]) => {
    const root = [...keys].find(([, name]) => name === key)?.[0];
    if (!root) throw new Error(key);
    const middle = spot
      ? booth.part.localToWorld(new Vector3(...spot))
      : targetBox(root).getCenter(new Vector3());
    const { x, y } = middle.project(camera);
    return pick(((x + 1) / 2) * width, ((1 - y) / 2) * height, { left: 0, top: 0, width, height });
  };
  return { layout, objects, booth, camera, at };
};

beforeEach(() => {
  $snapshot.set({ status: 'ready', data: DATA });
  $booth.set(undefined);
});

describe('the booth (#344)', () => {
  it('has a token for each of its colors, and none is red, which means failing', () => {
    for (const [name, value] of Object.entries(paint)) {
      expect(value, name).toMatch(/^#/);
      const { h, s } = new Color(value).getHSL({ h: 0, s: 0, l: 0 });
      // My own mouth is no light.
      if (name !== 'booth-mouth') expect(s > 0.45 && (h < 0.03 || h > 0.95), name).toBe(false);
    }
  });

  it('stands on its deck, and in nothing else of its island', () => {
    const { layout, objects, booth } = setup();
    const deck = boothPlace(layout)?.deck;
    if (!deck) throw new Error('no deck');
    const local = (point: Vector3) => {
      const [dx, dz] = [point.x - deck.at[0], point.z - deck.at[2]];
      return {
        across: Math.abs(dx * Math.cos(deck.angle) - dz * Math.sin(deck.angle)) - deck.width / 2,
        along: Math.abs(dx * Math.sin(deck.angle) + dz * Math.cos(deck.angle)) - deck.length / 2,
      };
    };
    const point = new Vector3();
    const each = (mesh: Mesh, check: (at: Vector3) => void) => {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++)
        check(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    };
    const own = new Set<unknown>();
    booth.part.traverse((part) => own.add(part));
    booth.part.traverse((part) => {
      if (!(part instanceof Mesh) || part.userData.decor === true) return;
      each(part as Mesh, (spot) => {
        // The awning goes a little further than the deck.
        const { across, along } = local(spot);
        expect(Math.max(across, along), part.name).toBeLessThan(0.3);
      });
    });
    objects.nodes.get('personal')?.traverse((part) => {
      if (!(part instanceof Mesh) || own.has(part)) return;
      each(part as Mesh, (spot) => {
        if (spot.y < 1.3) return;
        const { across, along } = local(spot);
        expect(Math.max(across, along), `${part.name} at ${spot.toArray().join()}`).toBeGreaterThan(0);
      });
    });
  });

  it('has nothing hanging in the air', () => {
    const boxes = [...deck(), ...stand(), ...lights()].map(
      ({ geometry, color, at = [0, 0, 0], turn = [0, 0, 0] }) => {
        const box = new Box3().setFromBufferAttribute(
          geometry
            .clone()
            .applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)))
            .getAttribute('position') as BufferAttribute,
        );
        return {
          name: `${color} at ${at.join()}`,
          box: box.translate(new Vector3(...at)).expandByScalar(0.03),
        };
      },
    );
    // From the first plank on: whatever touches something that's held up is held up too.
    const held = new Set(boxes.slice(0, 1));
    for (const { box } of held) for (const other of boxes) if (box.intersectsBox(other.box)) held.add(other);
    expect(boxes.filter((part) => !held.has(part)).map(({ name }) => name)).toEqual([]);
  });

  it('has no two surfaces in the same place, which would flicker', () => {
    // Boxes on all sides, and the ends of posts and cans; what's tilted meets nothing flat.
    const parts = [...deck(), ...stand(), ...Object.values(ITEMS).flatMap((item) => item())]
      .filter(({ geometry, turn = [0, 0, 0] }) => !turn.some(Boolean) && /Box|Cylinder/.test(geometry.type))
      .map(({ geometry, color, at = [0, 0, 0] }) => {
        geometry.computeBoundingBox();
        const box = (geometry.boundingBox ?? new Box3()).clone().translate(new Vector3(...at));
        return { color, box, round: geometry.type.startsWith('Cylinder'), name: `${color} at ${at.join()}` };
      });
    const flat = (['x', 'y', 'z'] as const).flatMap((axis) =>
      (['min', 'max'] as const).flatMap((side) =>
        parts.flatMap((a, i) =>
          parts.slice(i + 1).flatMap((b) => {
            // Nobody sees what's underneath, and the same color can't flicker.
            if (a.color === b.color || (axis === 'y' && side === 'min')) return [];
            if (axis !== 'y' && (a.round || b.round)) return [];
            if (Math.abs(a.box[side][axis] - b.box[side][axis]) > 0.004) return [];
            const shared = a.box.clone().intersect(b.box);
            const over = (['x', 'y', 'z'] as const).filter((other) => other !== axis);
            return over.every((other) => shared.max[other] - shared.min[other] > 0.01)
              ? [`${a.name} and ${b.name}, ${side} ${axis}`]
              : [];
          }),
        ),
      ),
    );
    expect(flat).toEqual([]);
  });

  it.each([false, true])('picks each thing on its counter, and me, phone: %s', (phone) => {
    const { at } = setup(phone);
    for (const key of ['booth:postcard', 'booth:resume', 'booth:github', 'booth:linkedin', 'booth:now'])
      expect(at(key), key).toBe(key);
    expect(at(BOOTH_KEY, [0, 2.6, 0.3])).toBe(BOOTH_KEY);
  });

  it('shows what was picked, and opens my links in new tabs', () => {
    const { booth } = setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    for (const view of ['postcard', 'resume', 'now'] as const) {
      booth.pick(`booth:${view}`);
      expect($booth.get()).toBe(view);
    }
    booth.pick(BOOTH_KEY);
    expect($booth.get()).toBe('hello');
    // Past the stall.
    booth.pick('node:personal');
    booth.pick(undefined);
    expect($booth.get()).toBe('hello');
    expect(open).not.toHaveBeenCalled();
    booth.pick('booth:github');
    booth.pick('booth:linkedin');
    expect(open.mock.calls).toEqual([
      [DATA.profile.links.github, '_blank', 'noopener'],
      [DATA.profile.links.linkedin, '_blank', 'noopener'],
    ]);
  });

  it('puts away what is in the way at the counter, and brings it back', () => {
    const { objects, booth } = setup();
    const hi = booth.part.getObjectByName('say-hi');
    const outline = objects.outlines.get('personal');
    booth.visit(true);
    expect([hi?.visible, outline?.material.visible]).toEqual([false, false]);
    booth.visit(false);
    expect([hi?.visible, outline?.material.visible]).toEqual([true, true]);
  });

  it('shows from every side, and is gone only zoomed far out, where the harbor has no triangles to spare', () => {
    const { booth } = setup();
    booth.fade(1);
    // By how far the camera is from what it turns around: at home it's 64, and the booth up to 140 away.
    expect([booth.look(64), booth.part.visible]).toEqual([false, true]);
    // The shadow goes with it, so the scene draws them again.
    expect([booth.look(150), booth.part.visible]).toEqual([true, false]);
    expect([booth.look(150), booth.part.visible]).toEqual([false, false]);
    expect([booth.look(64), booth.part.visible]).toEqual([true, true]);
  });

  it('is in its place from the moment it is there, before a frame is drawn', () => {
    const layout = sceneLayout(SNAPSHOT);
    const objects = finish(buildScene(layout, 'high', palette));
    objects.scene.updateMatrixWorld(true);
    const booth = finish(buildBooth({ layout, objects, paint, shadows: true, phone: false }));
    if (!booth) throw new Error('no booth');
    booth.show();
    const camera = new PerspectiveCamera();
    camera.position.set(0, 26, 60);
    camera.lookAt(0, 5, 0);
    camera.updateMatrixWorld();
    // In the middle of the scene its bubble would cover most of this picture.
    const pick = createPicker(camera, () => new Map([...pickable(objects), ...booth.keys]));
    for (const y of [100, 200, 300])
      expect(pick(200, y, { left: 0, top: 0, width: 400, height: 400 })).not.toBe(BOOTH_KEY);
  });

  it('picks nothing on its counter while it is hidden', () => {
    const { booth, at } = setup();
    booth.part.visible = false;
    for (const key of ['booth:postcard', 'booth:now']) expect(at(key), key).not.toMatch(/^(booth|service):/);
  });

  it('is picked by its bubble, while that shows', () => {
    const { booth, camera, at } = setup();
    // From an island's view, where it's bigger than the stall and over it.
    camera.position.sub(booth.view().target).setLength(70).add(booth.view().target);
    camera.lookAt(booth.view().target);
    camera.updateMatrixWorld();
    const bubble: [number, number, number] = [0, 6.6, 0.6];
    expect(at(BOOTH_KEY, bubble)).toBe(BOOTH_KEY);
    booth.visit(true);
    expect(at(BOOTH_KEY, bubble)).not.toBe(BOOTH_KEY);
  });

  it('waves now and then, and stands still without time', () => {
    const { booth } = setup();
    const arm = booth.part.getObjectByName('wave');
    const seen = Array.from({ length: 70 }, () => {
      booth.step(0.1);
      return arm?.rotation.z ?? 0;
    });
    expect(Math.max(...seen.map(Math.abs))).toBeGreaterThan(0.1);
    expect(seen.filter((turn) => turn === 0).length).toBeGreaterThan(40);
    const before = arm?.rotation.z;
    booth.step(0);
    expect(arm?.rotation.z).toBe(before);
    // Its shadow would lag behind.
    arm?.parent?.traverse((part) => {
      expect(part.castShadow).toBe(false);
    });
  });

  it('looks at the counter from the water, over the ship', () => {
    const { layout, booth } = setup();
    const { position, target } = booth.view();
    expect(position.distanceTo(target)).toBeGreaterThan(8);
    expect(position.distanceTo(target)).toBeLessThan(11);
    const [x, , z] = layout.docks.personal ?? [0, 0, 0];
    expect(Math.hypot(position.x - x, position.z - z)).toBeGreaterThan(6);
    expect(new Box3().setFromObject(booth.part).containsPoint(position)).toBe(false);
  });

  it('is nowhere without its island', () => {
    const layout = sceneLayout({
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.filter(({ name }) => name !== 'personal'),
    });
    const objects = finish(buildScene(layout, 'high', palette));
    expect(finish(buildBooth({ layout, objects, paint, shadows: false, phone: false }))).toBeUndefined();
  });
});
