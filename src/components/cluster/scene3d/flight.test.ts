import { readFileSync } from 'node:fs';

import { Group, Mesh, PerspectiveCamera, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { DOORS_S, FLIGHT_S } from '@/lib/scene/arrival';
import { CELL_COLORS, EYE, LENS, type CellPaint } from '@/lib/scene/cell';
import { drawing } from '@/lib/scene/cell-drawing';
import { sceneLayout, type Arrangement } from '@/lib/scene/layout';
import { createSailor } from '@/lib/scene/sail';
import { SNAPSHOT } from '@/lib/scene/test-harbor';

import { homeView } from './camera';
import { buildFlight } from './flight';

const paint = Object.fromEntries(CELL_COLORS.map((name) => [name, '#808080'])) as CellPaint;
const END = DOORS_S + FLIGHT_S;
const BOX = { width: 1280, height: 800 };

const LAYOUT = sceneLayout(SNAPSHOT);

function flight(box = BOX, arrangement: Arrangement = 'wide') {
  const hull = new Group();
  // As the ship lies at its berth: pointing at the sunset, and rocking.
  hull.position.set(LAYOUT.ship[0], 0.1, LAYOUT.ship[2]);
  hull.rotation.set(0, createSailor(LAYOUT).heading(), 0.02);
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 500);
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  const newest = LAYOUT.nodes[0]?.position ?? LAYOUT.ship;
  const view = homeView(LAYOUT.controlPlane.position, newest, box, none, arrangement);
  const home = { ...view, middle: { cx: box.width / 2, cy: box.height / 2 - 70 } };
  const built = buildFlight({ hull, camera, paint, home: () => home, box: () => box });
  return { hull, camera, home, built };
}
/** Which way the camera looks. */
const looking = (camera: PerspectiveCamera) => camera.getWorldDirection(new Vector3());

describe('the flight out of the container', () => {
  it('starts at the visitor, looking at the closed doors, with their lens', () => {
    const { hull, camera, built } = flight();
    expect(built.step(0)).toBe(true);
    const eye = hull.children[0]?.localToWorld(new Vector3(...EYE)) ?? new Vector3();
    expect(camera.position.distanceTo(eye)).toBeLessThan(1e-6);
    expect(camera.fov).toBe(LENS);
    // Drawn in the middle, as the page's own picture of it is.
    expect(camera.view).toMatchObject({ offsetX: 0, offsetY: 0 });
  });

  it('waits for the doors, then ends exactly on the home view', () => {
    const { camera, home, built } = flight();
    built.step(0);
    const start = camera.position.clone();
    built.step(DOORS_S);
    expect(camera.position.distanceTo(start)).toBeLessThan(1e-6);
    expect(built.step(END - 0.01)).toBe(true);
    expect(built.step(END)).toBe(false);
    expect(camera.position.distanceTo(home.position)).toBeLessThan(1e-6);
    expect(looking(camera).distanceTo(home.target.clone().sub(home.position).normalize())).toBeLessThan(1e-6);
    expect(camera.fov).toBeCloseTo(42);
    expect(camera.view).toMatchObject({ offsetX: 0, offsetY: 70 });
  });

  it('moves smoothly: no jump in place or direction between two frames', () => {
    const { camera, built } = flight();
    built.step(0);
    let [place, way] = [camera.position.clone(), looking(camera)];
    for (let t = 1 / 60; t <= END; t += 1 / 60) {
      built.step(t);
      expect(camera.position.distanceTo(place), String(t)).toBeLessThan(4);
      expect(looking(camera).angleTo(way), String(t)).toBeLessThan(0.12);
      [place, way] = [camera.position.clone(), looking(camera)];
    }
  });

  it.each([
    ['a desk', BOX, 'wide', 0.2],
    ['a phone on its side', { width: 812, height: 375 }, 'wide', 0.2],
    // It looks at the newest island there, not at the sunset, so it turns that far, one way.
    ['an upright phone', { width: 375, height: 812 }, 'upright', 0.75],
  ] as const)(
    'goes up and back to home in one move, and never turns back, on %s (#343)',
    (_, box, arrangement, most) => {
      const { camera, home, built } = flight(box, arrangement);
      const yaw = () => Math.atan2(looking(camera).x, -looking(camera).z);
      built.step(DOORS_S);
      const [start, from] = [yaw(), camera.position.clone()];
      const end = Math.atan2(home.target.x - home.position.x, home.position.z - home.target.z);
      expect(Math.abs(end - start)).toBeLessThan(most);
      let [turned, high, clear] = [0, camera.position.y, false];
      for (let t = DOORS_S; t <= END; t += 1 / 60) {
        built.step(t);
        const share = (yaw() - start) / (end - start || 1);
        expect(share, String(t)).toBeGreaterThan(turned - 0.01);
        turned = Math.max(turned, share);
        expect(camera.position.y, String(t)).toBeGreaterThan(high - 0.05);
        high = Math.max(high, camera.position.y);
        // Out of the doors, then away from the ship, and never back toward it.
        clear ||= camera.position.distanceTo(from) > 12;
        if (clear) expect(camera.position.distanceTo(from), String(t)).toBeGreaterThan(11);
      }
    },
  );

  it('never dips to the water', () => {
    const { camera, built } = flight();
    for (let t = 0; t <= END; t += 1 / 60) {
      built.step(t);
      expect(camera.position.y).toBeGreaterThan(2);
    }
  });

  it('takes the container off the ship and frees it', () => {
    const { hull, built } = flight();
    const geometries: BufferGeometry[] = [];
    hull.traverse((object) => {
      if (object instanceof Mesh) geometries.push(object.geometry as BufferGeometry);
    });
    const freed = vi.fn();
    for (const geometry of geometries) geometry.addEventListener('dispose', freed);
    expect(geometries.length).toBeGreaterThan(0);
    built.dispose();
    expect(hull.children).toEqual([]);
    expect(freed).toHaveBeenCalledTimes(geometries.length);
  });
});

it("turns the page's locks as far as the 3D ones", () => {
  // The CSP blocks style attributes, so the page's CSS has the numbers.
  const css = readFileSync('src/components/cluster/Arrival.astro', 'utf8');
  const [outer = 0, inner = 0] = [...css.matchAll(/--turned: (-0\.\d+)/g)].map((match) => Number(match[1]));
  const shares = drawing(paint).rods.map(({ share }) => share);
  [outer, inner, inner, outer].forEach((share, i) => {
    expect(share).toBeCloseTo(shares[i] ?? 0, 2);
  });
  const names = css.match(/--turned: (-0\.\d+)/g);
  expect(names).toHaveLength(2);
});
