import { readFileSync } from 'node:fs';

import { Group, Mesh, PerspectiveCamera, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { DOORS_S, FLIGHT_S } from '@/lib/scene/arrival';
import { CELL_COLORS, EYE, LENS, type CellPaint } from '@/lib/scene/cell';
import { drawing } from '@/lib/scene/cell-drawing';

import { buildFlight } from './flight';

const paint = Object.fromEntries(CELL_COLORS.map((name) => [name, '#808080'])) as CellPaint;
const END = DOORS_S + FLIGHT_S;
const BOX = { width: 1280, height: 800 };

function flight() {
  const hull = new Group();
  // As the ship lies at its berth: off the middle, turned, and rocking.
  hull.position.set(14, 0.1, 38);
  hull.rotation.set(0, 0.7, 0.02);
  const camera = new PerspectiveCamera(42, 1.6, 0.1, 500);
  const home = {
    position: new Vector3(0, 40, 90),
    target: new Vector3(0, 0, 4),
    middle: { cx: 640, cy: 330 },
  };
  const built = buildFlight({ hull, camera, paint, home: () => home, box: () => BOX });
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
