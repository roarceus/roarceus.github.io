import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Ray,
  Scene,
  SpotLight,
  Vector3,
  type Object3D,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { HULL } from '@/lib/scene/places';

import { TOKENS, type Palette } from './palette';
import { buildSearchlight } from './searchlight';

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
const FRAME = 1000 / 60;
/** A pointer's ray from high up to a spot. */
const at = (x: number, y: number, z: number) => {
  const origin = new Vector3(0, 60, 80);
  return new Ray(origin, new Vector3(x, y, z).sub(origin).normalize());
};

function setup({ reduced = false, ready = true } = {}) {
  const world = new Scene();
  const cluster = new Group();
  const ship = new Group();
  const hull = new Group();
  ship.add(hull);
  cluster.add(ship);
  world.add(cluster);
  const programs = [{ isReady: () => ready }];
  const renderer = { compile: vi.fn(), info: { programs } };
  const searchlight = buildSearchlight({
    ship,
    world,
    renderer: renderer as never,
    camera: new PerspectiveCamera(),
    palette,
    reduced: () => reduced,
  });
  /** A box in the harbor; no shadow, as on a phone. */
  const box = (x: number, z: number, size = 6, material = new MeshStandardMaterial()) => {
    const mesh = new Mesh(new BoxGeometry(size, size * 2, size), material);
    mesh.position.set(x, 0, z);
    cluster.add(mesh);
    world.updateMatrixWorld(true);
    return mesh;
  };
  const run = (ray: Ray | undefined, ms = 2000, boosting = false) => {
    let moves = false;
    for (let time = 0; time < ms; time += FRAME) {
      moves = searchlight.step(ray, boosting, FRAME);
      world.updateMatrixWorld(true);
    }
    return moves;
  };
  const light = cluster.children.find((part): part is SpotLight => part instanceof SpotLight);
  if (!light) throw new Error('no light');
  const named = (name: string) => {
    const part = world.getObjectByName(name);
    if (!part) throw new Error(`no ${name}`);
    return part;
  };
  const lit = () => light.target.position;
  return { world, cluster, ship, hull, searchlight, renderer, box, run, light, lit, named };
}
const shown = (...parts: Object3D[]) => parts.map(({ visible }) => visible);

describe('the searchlight (#329)', () => {
  it('is dark until the pointer steers, and lights the water it points at', () => {
    const { run, light, lit, named } = setup();
    expect(run(undefined)).toBe(false);
    expect(light.intensity).toBe(0);
    expect(shown(named('haze'), named('pool'))).toEqual([false, false]);
    run(at(20, 0, 10));
    expect(light.intensity).toBeGreaterThan(0);
    expect(shown(named('haze'), named('pool'))).toEqual([true, true]);
    expect(lit().distanceTo(new Vector3(20, 0, 10))).toBeLessThan(0.1);
    expect(named('pool').position.x).toBeCloseTo(20, 0);
  });

  it('lights an island where the pointer is on it, also with no shadows (a phone)', () => {
    const { box, run, lit, named, light } = setup();
    run(at(20, 0, 10));
    const onWater = light.intensity;
    box(30, 0);
    // On the side that faces the ship.
    run(at(27, 2, 2));
    expect(lit().distanceTo(new Vector3(27, 2, 2))).toBeLessThan(0.1);
    // Dark water would only turn green in as much light as land takes.
    expect(light.intensity).toBeGreaterThan(onWater * 2);
    expect(named('pool').visible).toBe(false);
  });

  it('stops at the first thing in its way', () => {
    const { box, run, lit, named } = setup();
    box(15, 0);
    run(at(40, 0, 0));
    expect(lit().x).toBeCloseTo(12, 0);
    expect(named('pool').visible).toBe(false);
  });

  it('goes through the ship, glows, see-through things, and what is hidden', () => {
    const { box, run, lit, hull } = setup();
    hull.add(new Mesh(new BoxGeometry(4, 20, 4), new MeshStandardMaterial()));
    box(12, 0, 4, new MeshStandardMaterial({ transparent: true }));
    box(16, 0, 4, new MeshBasicMaterial() as never);
    box(20, 0, 4).visible = false;
    box(24, 0, 4).userData.decor = true;
    run(at(40, 0, 0));
    expect(lit().x).toBeCloseTo(40, 0);
  });

  it('reaches only so far over the water, also toward the sky', () => {
    const { run, lit } = setup();
    for (const spot of [at(400, 0, 0), at(400, 200, 80)]) {
      run(spot);
      expect(Math.hypot(lit().x, lit().z)).toBeLessThan(75);
      expect(lit().x).toBeGreaterThan(40);
      expect(lit().y).toBe(0);
    }
  });

  it('swings over with some weight, then rests', () => {
    const { run, lit } = setup();
    run(at(20, 0, 10));
    expect(run(at(-20, 0, 10), FRAME)).toBe(true);
    expect(lit().x).toBeGreaterThan(0);
    expect(run(at(-20, 0, 10))).toBe(false);
    expect(lit().x).toBeCloseTo(-20, 0);
  });

  it('fades out once let go, and starts from the next spot', () => {
    const { run, light, lit, named } = setup();
    run(at(20, 0, 10));
    const full = light.intensity;
    expect(run(undefined, FRAME)).toBe(true);
    expect(light.intensity).toBeGreaterThan(0);
    expect(light.intensity).toBeLessThan(full);
    expect(run(undefined)).toBe(false);
    expect(light.intensity).toBe(0);
    expect(named('haze').visible).toBe(false);
    run(at(-20, 0, 10), FRAME);
    expect(lit().x).toBeCloseTo(-20, 0);
  });

  it('is there at once, and gone at once, under reduced motion', () => {
    const { run, light, lit } = setup({ reduced: true });
    expect(run(at(20, 0, 10), FRAME)).toBe(false);
    const full = light.intensity;
    expect(run(at(-20, 0, 10), FRAME)).toBe(false);
    expect(lit().x).toBeCloseTo(-20, 0);
    expect(light.intensity).toBeCloseTo(full);
    expect(run(undefined, FRAME)).toBe(false);
    expect(light.intensity).toBe(0);
  });

  it('is brighter with a boost', () => {
    const { run, light } = setup();
    run(at(20, 0, 10));
    const plain = light.intensity;
    run(at(20, 0, 10), 500, true);
    expect(light.intensity).toBeGreaterThan(plain * 1.2);
  });

  it('turns the lamp to the spot, whichever way the ship lies, within the hull', () => {
    const { ship, run, named, world } = setup();
    ship.position.set(5, 0, -3);
    ship.rotation.y = 2;
    world.updateMatrixWorld(true);
    run(at(20, 0, 10));
    const lamp = named('lamp');
    const from = lamp.getWorldPosition(new Vector3());
    const front = lamp.localToWorld(new Vector3(1, 0, 0)).sub(from);
    const way = new Vector3(20, 0, 10).sub(from).normalize();
    expect(front.dot(way)).toBeGreaterThan(0.999);
    const { x, z } = ship.worldToLocal(from);
    expect(Math.abs(x) + 1).toBeLessThan(HULL.stern);
    expect(Math.abs(z) + 1).toBeLessThan(HULL.beam / 2);
  });

  it('prepares its shaders first, so taking the helm never stalls a frame', () => {
    let ready = false;
    const { run, light, renderer, searchlight } = setup();
    expect(renderer.compile).toHaveBeenCalledOnce();
    expect(light.visible).toBe(false);
    renderer.info.programs[0] = { isReady: () => ready };
    searchlight.step(undefined, false, FRAME);
    expect(light.visible).toBe(false);
    ready = true;
    run(undefined, FRAME);
    expect(light.visible).toBe(true);
  });

  it('takes everything along when it stops', () => {
    const { world, cluster, hull, searchlight, run } = setup();
    run(at(20, 0, 10));
    const freed = vi.fn();
    const own: Object3D[] = [];
    world.traverse((part) => {
      if (part instanceof Mesh) {
        own.push(part);
        for (const resource of [part.geometry, part.material] as Mesh['geometry'][])
          resource.addEventListener('dispose', freed);
      }
    });
    expect(own.length).toBeGreaterThan(3);
    searchlight.stop();
    expect(cluster.children).toHaveLength(1);
    expect(hull.children).toHaveLength(0);
    expect(freed.mock.calls.length).toBeGreaterThanOrEqual(own.length);
  });
});
