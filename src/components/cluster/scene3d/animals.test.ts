import { readFileSync } from 'node:fs';

import { Group, Mesh, PerspectiveCamera, Raycaster, Texture, Vector3, Vector4 } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { bayOf, seeded } from '@/lib/scene/bay';
import type { Vec3 } from '@/lib/scene/layout';
import { finish, LAYOUTS } from '@/lib/scene/test-harbor';
import { SIZE } from '@/lib/scene/whale';

import {
  ANIMAL_COLORS,
  boatParts,
  buildAnimals,
  dolphinParts,
  sealParts,
  whaleParts,
  type AnimalPaint,
} from './animals';
import { buildBay } from './bay';
import { BAY_COLORS, type BayPaint } from './bay-kit';
import { homeView } from './camera';
import { merged } from './geometry';
import { TOKENS, type Palette } from './palette';
import { buildSea } from './sea';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const paint = Object.fromEntries(
  ANIMAL_COLORS.map((name) => [name, new RegExp(`--scene-${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? '']),
) as AnimalPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
const layout = LAYOUTS[0]?.[1];
if (!layout) throw new Error('missing');
const bay = bayOf(layout);
const HOME = { at: layout.ship, heading: 0 };

const setup = () => {
  const cluster = new Group();
  const sea = { bulge: { value: new Vector4(0, 0, 0, 1) } };
  const camera = new PerspectiveCamera(42, 1.6, 0.1, 900);
  // As at home on a desk.
  const { position, target } = homeView(
    layout.controlPlane.position,
    layout.nodes[0]?.position ?? layout.ship,
    { width: 1280, height: 800 },
    { top: 110, right: 0, bottom: 180, left: 0 },
    'wide',
  );
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  const deps = { layout, bay, sea, cluster, camera, paint, glow: new Texture(), onLand: vi.fn() };
  const animals = finish(buildAnimals({ ...deps, random: seeded(5) }));
  animals.show();
  return { cluster, sea, camera, animals };
};
const meshes = (root: Group) => {
  const found: Mesh[] = [];
  root.traverse((part) => part instanceof Mesh && found.push(part as Mesh));
  return found;
};

describe('the animals as drawn (#340)', () => {
  it('have a token for each of their colors', () => {
    for (const [name, value] of Object.entries(paint)) expect(value, name).toMatch(/^#/);
  });

  it('are made of enough faces to look like themselves, and no more than the view has room for', () => {
    const faces = (parts: Parameters<typeof merged>[0]) => merged(parts).getAttribute('position').count / 3;
    expect(faces(whaleParts(paint))).toBeLessThan(2500);
    expect(faces(sealParts(paint, paint['seal-gray']))).toBeLessThan(1300);
    expect(faces(dolphinParts(paint))).toBeLessThan(600);
    expect(faces(boatParts(paint))).toBeLessThan(500);
  });

  it('cast no shadow: they are idle motion, which never redraws one', () => {
    const { cluster } = setup();
    expect(meshes(cluster).some(({ castShadow }) => castShadow)).toBe(false);
  });

  it('lie on their rocks, not in them or over them', () => {
    const { animals } = setup();
    const sea = finish(buildSea(palette, 100, vi.fn(), (resource) => resource));
    const cluster = new Group();
    const land = finish(
      buildBay({
        bay,
        sea,
        cluster,
        paint: Object.fromEntries(BAY_COLORS.map((name) => [name, '#808080'])) as BayPaint,
        glow: new Texture(),
        onLand: vi.fn(),
        phone: false,
        camera: new PerspectiveCamera(),
      }),
    );
    land.show();
    cluster.updateMatrixWorld(true);
    const down = new Vector3(0, -1, 0);
    for (const { at } of animals.plan.seals.all.slice(0, 7)) {
      const [hit] = new Raycaster(new Vector3(at.x, 9, at.z), down).intersectObjects(meshes(cluster), false);
      // Its belly is this far under its middle, whichever way the rock leans.
      expect(Math.abs((hit?.point.y ?? 0) - at.y), `at ${String(at.x)}`).toBeLessThan(0.3);
    }
  });

  it('bend the whale along its line, and swell the water before it comes up', () => {
    const { cluster, sea, animals } = setup();
    animals.step(0.03, HOME, 60);
    expect(Array.from({ length: 40 }).some(() => animals.plan.whale.call())).toBe(true);
    let swelled = 0;
    let top = 0;
    const point = new Vector3();
    while (animals.plan.whale.up()) {
      expect(animals.step(1 / 30, HOME, 60)).toBe(true);
      if (!animals.plan.whale.up()) break;
      swelled = Math.max(swelled, sea.bulge.value.z);
      const { x, z, turn } = animals.plan.whale.line();
      cluster.updateMatrixWorld(true);
      const [whale] = meshes(cluster);
      const position = whale?.geometry.getAttribute('position');
      if (!whale || !position) throw new Error('missing');
      for (let i = 0; i < position.count; i += 97) {
        point.fromBufferAttribute(position, i).applyMatrix4(whale.matrixWorld);
        // Its flippers and flukes go this far to its sides, and no part of it further.
        const aside = (point.x - x) * Math.sin(turn) + (point.z - z) * Math.cos(turn);
        expect(Math.abs(aside)).toBeLessThan(7.5 * SIZE);
        top = Math.max(top, point.y);
      }
    }
    expect(swelled).toBeGreaterThan(1);
    expect(sea.bulge.value.z).toBe(0);
    expect(top).toBeGreaterThan(2);
    expect(top).toBeLessThan(9);
  });

  it('come up in the view only, not lost in the haze, and in a different spot each time', () => {
    const { camera, animals } = setup();
    animals.step(0.03, HOME, 60);
    const spots = new Set<string>();
    for (let i = 0; i < 150; i++) {
      animals.plan.whale.rest();
      if (!animals.plan.whale.call()) continue;
      const { x, z, turn } = animals.plan.whale.line();
      const at: Vec3 = [x + Math.cos(turn) * 8 * SIZE, 0, z - Math.sin(turn) * 8 * SIZE];
      const seen = new Vector3(...at).project(camera);
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThan(0.86);
      expect(seen.z).toBeLessThan(1);
      expect(Math.hypot(at[0] - camera.position.x, at[2] - camera.position.z)).toBeLessThan(211);
      spots.add(`${at[0].toFixed()},${at[2].toFixed()}`);
    }
    expect(spots.size).toBeGreaterThan(20);
  });

  it('go at once with motion off, and fade out from far away', () => {
    const { cluster, sea, animals } = setup();
    const [group] = cluster.children;
    animals.step(0.03, HOME, 60);
    while (!animals.plan.whale.call()) continue;
    for (let i = 0; i < 60; i++) animals.step(1 / 30, HOME, 60);
    animals.rest();
    expect(animals.step(0, HOME, 60)).toBe(false);
    expect(group?.visible).toBe(true);
    expect(meshes(cluster)[0]?.visible).toBe(false);
    expect(sea.bulge.value.z).toBe(0);
    animals.step(0.03, HOME, 160);
    expect(group?.visible).toBe(false);
    animals.step(0.03, HOME, 100);
    expect(group?.visible).toBe(true);
    cluster.visible = false;
    while (!animals.plan.whale.call()) continue;
    expect(animals.step(0.03, HOME, 60)).toBe(false);
  });

  it('leave nothing behind', () => {
    const { cluster, animals } = setup();
    animals.dispose();
    expect(cluster.children).toHaveLength(0);
  });
});
