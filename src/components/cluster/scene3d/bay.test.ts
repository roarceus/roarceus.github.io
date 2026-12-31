// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import {
  Box3,
  Group,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Points,
  Raycaster,
  Scene,
  Sprite,
  Texture,
  Vector3,
} from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { bayOf, MOUTH } from '@/lib/scene/bay';
import type { Vec3 } from '@/lib/scene/layout';
import { finish, LAYOUTS } from '@/lib/scene/test-harbor';

import { buildBay, raiseBay } from './bay';
import { BAY_COLORS, type BayPaint } from './bay-kit';
import { TOKENS, type Palette } from './palette';
import { buildSea, SEA_AT } from './sea';

import type { BufferGeometry, Material, Object3D } from 'three';

const raiseAnimals = vi.hoisted(() => vi.fn());
vi.mock('./animals', () => ({ raiseAnimals }));
const raiseAir = vi.hoisted(() => vi.fn());
vi.mock('./air', () => ({ raiseAir }));

const paint = Object.fromEntries(BAY_COLORS.map((name) => [name, '#808080'])) as BayPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;

const setup = (layout = LAYOUTS[0]?.[1], phone = false) => {
  if (!layout) throw new Error('missing');
  const sea = finish(buildSea(palette, 100, vi.fn(), (resource) => resource));
  const cluster = new Group();
  const onLand = vi.fn();
  const bay = bayOf(layout);
  const built = finish(
    buildBay({
      bay,
      sea,
      cluster,
      paint,
      glow: new Texture(),
      onLand,
      phone,
      camera: new PerspectiveCamera(),
    }),
  );
  const all: Object3D[] = [];
  const list = () => {
    all.length = 0;
    for (const root of [cluster, sea.group]) root.traverse((part) => all.push(part));
    return all;
  };
  return { bay, sea, cluster, onLand, built, list };
};
const HOME = { at: [0, 0, 30] as Vec3, heading: 0 };
const MIDDLE: Vec3 = [0, 0, 0];

describe.each(LAYOUTS)('the bay as drawn, %s', (_, layout) => {
  const { bay, cluster, built } = setup(layout);
  built.show();
  cluster.updateMatrixWorld(true);
  const caster = new Raycaster();
  const down = new Vector3(0, -1, 0);
  /** The height of what's drawn there, seen from above. */
  const height = (x: number, z: number) => {
    caster.set(new Vector3(x, 200, z), down);
    const solid = cluster.getObjectsByProperty('name', 'land');
    return caster.intersectObjects(solid, false)[0]?.point.y ?? -Infinity;
  };

  const tallest = (x: number, z: number) => {
    caster.set(new Vector3(x, 200, z), down);
    const homes = cluster.getObjectsByProperty('name', 'village');
    return caster.intersectObjects(homes, false)[0]?.point.y ?? NaN;
  };

  it('has its land where the ship and the camera find it', () => {
    let off = 0;
    let checked = 0;
    for (let angle = -3.1; angle < 3.1; angle += 0.07) {
      if (bay.land(angle) < 1) continue;
      for (const out of [6, 12, 20, 35, 60]) {
        const [x, , z] = bay.at(angle, bay.shore(angle) + out);
        off = Math.max(off, height(x, z) - bay.ground(x, z));
        checked++;
      }
      // Under water where the ship sails, up to the sand.
      const [x, , z] = bay.at(angle, bay.rim(angle));
      expect(height(x, z)).toBeLessThan(-1);
    }
    expect(checked).toBeGreaterThan(300);
    // The village's roofs too, which only the camera has to clear.
    const village = bay.homes.map(({ at: [x, , z] }) => tallest(x, z) - bay.cover(x, z));
    expect(village).toHaveLength(11);
    expect(Math.max(...village)).toBeLessThan(1);
    // The camera keeps 2 over the ground, so what's drawn may stand out by less.
    expect(off).toBeLessThan(5);
  });
});

describe('raiseBay', () => {
  const plan = { solids: () => [{ x: 1, z: 2, r: 3 }] };
  const settlers = { plan, show: vi.fn(), step: vi.fn(), rest: vi.fn(), dispose: vi.fn() };
  const raise = async (settled: () => void) => {
    const { sea, cluster, onLand } = setup();
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#808080' }));
    const layout = LAYOUTS[0]?.[1];
    if (!layout) throw new Error('missing');
    return raiseBay({
      layout,
      objects: { sea, cluster, onLand, glow: new Texture(), scene: new Scene(), markers: new Map() },
      renderer: { compileAsync: (part: Object3D) => Promise.resolve(part) },
      camera: new PerspectiveCamera(),
      canvas: {} as Element,
      phone: false,
      settled,
    });
  };

  beforeEach(() => {
    raiseAnimals.mockRejectedValue(new Error('offline'));
    raiseAir.mockRejectedValue(new Error('offline'));
  });

  it('gets its clouds in a frame of their own, moves them on, and frees them (#371)', async () => {
    const blow = { gust: () => 0.5 };
    const air = { plan: blow, show: vi.fn(), step: vi.fn(() => true), dispose: vi.fn() };
    raiseAir.mockResolvedValue(air);
    const settled = vi.fn();
    const bay = await raise(settled);
    expect(bay.step(0.1, HOME, MIDDLE)).toBe(false);
    await vi.waitFor(() => {
      expect(settled).toHaveBeenCalledOnce();
    });
    expect(air.show).toHaveBeenCalledOnce();
    expect(bay.plan.air).toBe(blow);
    // A breeze needs more frames than the sea does.
    expect(bay.step(0.1, HOME, MIDDLE)).toBe(true);
    expect(air.step).toHaveBeenCalledWith(0.1, MIDDLE);
    bay.dispose();
    expect(air.dispose).toHaveBeenCalledOnce();
  });

  it('has a frame drawn once the animals are there: with motion off nothing else asks for one', async () => {
    raiseAnimals.mockResolvedValue(settlers);
    const settled = vi.fn();
    const bay = await raise(settled);
    await vi.waitFor(() => {
      expect(settled).toHaveBeenCalledOnce();
    });
    expect(settlers.show).toHaveBeenCalledOnce();
    expect(bay.plan.movers()).toEqual(plan.solids());
  });

  it('tells the animals and the helm where the plunger is, though it comes after them (#367)', async () => {
    raiseAnimals.mockResolvedValue(settlers);
    const settled = vi.fn();
    const bay = await raise(settled);
    await vi.waitFor(() => {
      expect(settled).toHaveBeenCalledOnce();
    });
    const raft = () => [{ x: 4, z: 5, r: 2 }];
    bay.plan.raft = raft;
    const [given] = raiseAnimals.mock.lastCall as [{ bay: { raft?: typeof raft } }];
    expect(given.bay.raft?.()).toEqual(raft());
    expect(bay.plan.movers()).toContainEqual(raft()[0]);
  });

  it('is as still as before without them, and gives them back if it was gone first', async () => {
    raiseAnimals.mockRejectedValueOnce(new Error('offline'));
    const settled = vi.fn();
    const bay = await raise(settled);
    await vi.waitFor(() => {
      expect(raiseAnimals).toHaveBeenCalled();
    });
    expect(bay.plan.movers()).toEqual([]);
    raiseAnimals.mockResolvedValue(settlers);
    (await raise(settled)).dispose();
    await vi.waitFor(() => {
      expect(settlers.dispose).toHaveBeenCalledOnce();
    });
    expect(settled).not.toHaveBeenCalled();
  });
});

describe('buildBay', () => {
  it('has the bottle where it floats before the next frame is drawn, so nothing else loses a click (#400)', () => {
    const { bay, built } = setup();
    built.show();
    const { x, z } = new Vector3().setFromMatrixPosition(built.bottle.matrixWorld);
    const [atX, , atZ] = bay.finds.bottle.at;
    expect(Math.hypot(x - atX, z - atZ)).toBeLessThan(1);
  });

  it('is hidden until its shaders are ready, then fades in and hides for a room with the harbor', () => {
    const { cluster, sea, built, list } = setup();
    const before = list().length;
    expect(cluster.children).toHaveLength(0);
    built.show();
    expect(list().length).toBeGreaterThan(before + 10);
    const materials = new Set(
      list().flatMap((part) =>
        part instanceof Mesh || part instanceof Sprite || part instanceof Points
          ? [part.material as Material]
          : [],
      ),
    );
    const uniforms: { value: number }[] = [];
    for (const material of materials) {
      const shader = {
        uniforms: {} as Record<string, { value: number }>,
        vertexShader: '',
        fragmentShader: '#include <clipping_planes_fragment>',
      };
      material.onBeforeCompile(shader as never, undefined as never);
      if (shader.uniforms.shown) uniforms.push(shader.uniforms.shown);
    }
    // All but the harbor's own sea and sky.
    expect(uniforms.length).toBe(materials.size - 2);
    for (const uniform of uniforms) expect(uniform.value).toBe(0);
    built.fade(1);
    for (const uniform of uniforms) expect(uniform.value).toBe(1);
    expect(sea.group.children).toContain(sea.sky);
  });

  it('leaves the harbor its sea and sky while the view is there, however far out the ship is', () => {
    const { bay, sea, built } = setup();
    const before = sea.water.position.clone();
    built.show();
    built.step(0.1, { at: bay.spot(2.4, 0.9), heading: 0 }, MIDDLE);
    expect(sea.water.position.distanceTo(before)).toBe(0);
  });

  it('takes the sea and the sky along with a view far out, and leaves them at home', () => {
    const { bay, sea, built } = setup();
    const [x, y, z] = sea.water.position.toArray();
    built.show();
    built.step(0.1, HOME, MIDDLE);
    expect(sea.water.position.toArray()).toEqual([x, y, z]);
    const at = bay.spot(1, 0.9);
    built.step(0.1, { at, heading: 0 }, at);
    const moved = sea.water.position.clone().sub(new Vector3(x, y, z));
    expect(moved.length()).toBeGreaterThan(40);
    // By whole cells, and the waves stay where they were.
    expect(moved.x / sea.cell).toBeCloseTo(Math.round(moved.x / sea.cell));
    expect(sea.drift.value.distanceTo(moved)).toBeCloseTo(0);
    expect(sea.sky.position.distanceTo(moved)).toBeLessThan(sea.cell);
  });

  it('takes the sky and the sun along smoothly, never in steps', () => {
    const { bay, sea, built } = setup();
    built.show();
    const [x, y, z] = bay.spot(1, 0.9);
    built.step(0.1, HOME, [x, y, z]);
    let steps = 0;
    for (let i = 1; i <= 60; i++) {
      const [sky, water] = [sea.sky.position.clone(), sea.water.position.clone()];
      built.step(0.1, HOME, [x - i * 0.25, y, z]);
      expect(sea.sky.position.distanceTo(sky)).toBeGreaterThan(0.05);
      expect(sea.sky.position.distanceTo(sky)).toBeLessThan(0.3);
      expect(built.sky.position.distanceTo(sea.sky.position)).toBe(0);
      if (sea.water.position.distanceTo(water) > 0) steps++;
    }
    expect(steps).toBeGreaterThan(1);
    expect(steps).toBeLessThan(20);
  });

  it('has the sun on the horizon, half up, with no water behind it', () => {
    const { bay, built } = setup();
    built.show();
    built.step(0.1, HOME, MIDDLE);
    built.sky.updateWorldMatrix(true, true);
    const [sun = new Group()] = built.sky.children;
    const box = new Box3().setFromObject(sun);
    // The sea ends 560 from its middle: what's left behind the sun is thinner than a line.
    const far = Math.hypot(sun.position.x - SEA_AT[0], sun.position.z - SEA_AT[2]);
    expect(far).toBeGreaterThan(545);
    expect(far).toBeLessThan(560);
    expect(box.max.y / (box.max.y - box.min.y)).toBeCloseTo(0.5, 1);
    expect(bay.at(MOUTH.at, 1, 0)[0] * sun.position.x).toBeGreaterThan(0);
  });

  it('has no gap in the wide sea, out to the horizon', () => {
    const { sea, built } = setup();
    built.show();
    // Where a side belongs to one triangle only the sea ends: that may only be under the harbor's and at the horizon.
    const sides = new Map<string, { far: number; count: number }>();
    sea.water.traverse((part) => {
      if (part === sea.water || !(part instanceof Mesh)) return;
      const geometry = part.geometry as BufferGeometry;
      const [position, index] = [geometry.getAttribute('position'), geometry.getIndex()];
      const corner = (i: number) => {
        const n = index?.getX(i) ?? i;
        return [position.getX(n), position.getZ(n)] as const;
      };
      for (let i = 0; i < (index?.count ?? position.count); i++) {
        const [a, b] = [corner(i), corner(i % 3 === 2 ? i - 2 : i + 1)];
        const key = [a, b]
          .map((spot) => spot.map((v) => Math.round(v * 20)).join())
          .sort()
          .join(' ');
        const far = Math.min(Math.hypot(...a), Math.hypot(...b));
        sides.set(key, { far, count: (sides.get(key)?.count ?? 0) + 1 });
      }
    });
    const ends = [...sides.values()].filter(({ count }) => count === 1).map(({ far }) => Math.round(far));
    expect(new Set(ends)).toEqual(new Set([Math.round(sea.radius - 9), 560]));
  });

  it('holds still without motion', () => {
    const { built, list } = setup();
    built.show();
    built.step(0, HOME, MIDDLE);
    const places = () => list().map((part) => [...part.position.toArray(), part.rotation.y]);
    const before = places();
    built.step(0, HOME, MIDDLE);
    expect(places()).toEqual(before);
    built.step(0.5, HOME, MIDDLE);
    expect(places()).not.toEqual(before);
  });

  it('has fewer trees on a phone', () => {
    const trees = (phone: boolean) => {
      const { cluster, built } = setup(undefined, phone);
      built.show();
      const woods = cluster.children
        .flatMap((part) => (part instanceof Group ? part.children : []))
        .filter((part) => part instanceof InstancedMesh);
      // In pieces, so the ones behind the camera aren't drawn.
      expect(woods.length).toBeGreaterThan(5);
      return woods.reduce((sum, wood) => sum + wood.count, 0);
    };
    expect(trees(true)).toBeLessThan(trees(false) * 0.6);
  });

  it('frees everything it made, and takes it out', () => {
    const { cluster, sea, built, list } = setup();
    const own = new Set(list());
    built.show();
    const freed = new Set<unknown>();
    const made = new Set<unknown>();
    for (const part of list()) {
      if (own.has(part)) continue;
      if (!(part instanceof Mesh || part instanceof Points || part instanceof Sprite)) continue;
      const things: Pick<Material, 'addEventListener'>[] =
        part instanceof Sprite ? [part.material] : [part.geometry as never, part.material as Material];
      for (const thing of things) {
        made.add(thing);
        thing.addEventListener('dispose', () => freed.add(thing));
      }
    }
    built.step(0.1, HOME, [400, 0, 0]);
    built.dispose();
    expect(freed.size).toBe(made.size);
    expect(cluster.children).toHaveLength(0);
    expect(new Set(list())).toEqual(own);
    expect(sea.sky.position.length()).toBe(0);
    expect(sea.drift.value.length()).toBe(0);
  });

  it('has a token for every color', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8');
    for (const name of BAY_COLORS) expect(css, name).toMatch(new RegExp(`--scene-${name}: #[0-9a-f]{6};`));
  });
});
