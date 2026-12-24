import { Quaternion, Texture } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';

import { seeded } from '@/lib/scene/bay';

import { buildSplashes, MOST } from './splash';

const paint = {
  foam: '#808080',
  'splash-foam': '#808080',
  'splash-drop': '#808080',
  'splash-mist': '#808080',
};
const facing = new Quaternion();
const setup = () => {
  const owned: unknown[] = [];
  const own = <T extends { dispose: () => void }>(resource: T) => {
    owned.push(resource);
    return resource;
  };
  const water = buildSplashes({ paint, soft: new Texture(), own, random: seeded(7) });
  const [foams, rings, drops, mist] = water.parts;
  if (!foams || !rings || !drops || !mist) throw new Error('missing');
  return { water, owned, foams, rings, drops, mist };
};
let scene: ReturnType<typeof setup>;
beforeEach(() => {
  scene = setup();
});

describe('the splashes (#340)', () => {
  it('draw nothing until something breaks the water, and nothing once it is still again', () => {
    const { water } = scene;
    expect(water.step(0.03, 1, facing)).toBe(false);
    expect(water.parts.some(({ visible }) => visible)).toBe(false);
    water.splash(3, 4, 1);
    expect(water.step(0.03, 1, facing)).toBe(true);
    expect(water.parts.every(({ visible, count }) => visible && count > 0)).toBe(true);
    let seconds = 0;
    while (water.step(0.05, 1, facing)) seconds += 0.05;
    expect(seconds).toBeGreaterThan(1.5);
    expect(seconds).toBeLessThan(6);
    expect(water.parts.some(({ visible }) => visible)).toBe(false);
  });

  it('never have more out than there is room for: the oldest makes room', () => {
    const { water, rings, drops, foams, mist } = scene;
    for (let i = 0; i < 60; i++) {
      water.splash(i, 0, 1.5);
      water.blow(0, 2, 0, 0, 0.1, 0.1);
      water.step(0.02, 1, facing);
    }
    expect(foams.count).toBeLessThanOrEqual(MOST.foam);
    expect(rings.count).toBeLessThanOrEqual(MOST.rings);
    expect(drops.count).toBeGreaterThan(MOST.drops * 0.8);
    expect(drops.count).toBeLessThanOrEqual(MOST.drops);
    expect(mist.count).toBeLessThanOrEqual(MOST.mist);
  });

  it('wait for a later ring, and stop at once when motion is turned off', () => {
    const { water, rings } = scene;
    water.ring(0, 0, 1, 2, 1, 0.5, 0.5);
    water.step(0.1, 1, facing);
    expect(rings.visible).toBe(false);
    water.step(0.5, 1, facing);
    expect(rings.count).toBe(1);
    water.clear();
    expect(rings.visible).toBe(false);
    expect(water.step(0.1, 1, facing)).toBe(false);
  });

  it('breathe out as much water at 30 frames a second as at 60', () => {
    const drops = (fps: number) => {
      const { water, drops: mesh } = setup();
      for (let i = 0; i < fps * 0.8; i++) {
        water.blow(0, 2, 0, 0, 0.2, 1 / fps);
        water.step(1 / fps, 1, facing);
      }
      return mesh.count;
    };
    expect(drops(30) / drops(60)).toBeGreaterThan(0.85);
    expect(drops(30) / drops(60)).toBeLessThan(1.15);
  });

  it('give everything they made to its owner, to be freed', () => {
    // A shape, a material, and a mesh for each of the four.
    expect(new Set(scene.owned).size).toBe(12);
  });
});
