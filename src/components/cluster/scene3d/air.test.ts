import { readFileSync } from 'node:fs';

import {
  Group,
  Mesh,
  PerspectiveCamera,
  type BufferGeometry,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { bayOf } from '@/lib/scene/bay';
import { LASTS, WAITS } from '@/lib/scene/breeze';
import { CLOUDS, HALF_WIDE } from '@/lib/scene/clouds';
import type { Vec3 } from '@/lib/scene/layout';
import { finish, LAYOUTS } from '@/lib/scene/test-harbor';

import { AIR_COLORS, buildAir, type AirPaint } from './air';
import { TOKENS, type Palette } from './palette';
import { buildSea } from './sea';

const paint = Object.fromEntries(AIR_COLORS.map((name) => [name, '#808080'])) as AirPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
const LOOK: Vec3 = [0, 10, 0];

/** What it draws, as the meshes they are. */
type Drawn = Mesh<BufferGeometry, ShaderMaterial>;
const meshes = (parts: readonly Object3D[]) => parts.filter((part): part is Drawn => part instanceof Mesh);

function setup() {
  const layout = LAYOUTS[0]?.[1];
  if (!layout) throw new Error('missing');
  const sea = finish(buildSea(palette, 100, vi.fn(), (resource) => resource));
  const cluster = new Group();
  const camera = new PerspectiveCamera(42, 1.6);
  camera.position.set(0, 25, 60);
  const flag = new Mesh();
  const markers = new Map([['certificate:cka', flag]]);
  const turn = { on: false };
  const air = buildAir({ bay: bayOf(layout), sea, cluster, camera, markers, paint, turning: () => turn.on });
  air.show();
  const [clouds = new Group()] = air.parts;
  const [streaks] = meshes(air.parts);
  if (!streaks) throw new Error('missing');
  /** Goes on for this long, a frame at a time. */
  const go = (seconds: number) => {
    for (let time = 0; time < seconds; time += 0.1) air.step(0.1, LOOK);
  };
  const place = () => clouds.children.map(({ position }) => position.toArray());
  return { turn, sea, cluster, camera, flag, air, clouds, streaks, go, place };
}
const triangles = ({ geometry }: Drawn) =>
  (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;

describe('the clouds as drawn (#371)', () => {
  it('are as wide as the rules take them for, so none reaches the sun', () => {
    const { clouds } = setup();
    expect(clouds.children).toHaveLength(CLOUDS.length);
    meshes(clouds.children).forEach(({ geometry }, i) => {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      const half = HALF_WIDE[CLOUDS[i]?.shape ?? 0];
      expect(Math.max(box?.max.x ?? 999, -(box?.min.x ?? 999))).toBeLessThanOrEqual(half);
    });
  });

  it('are cheap: each is one draw of few triangles', () => {
    const { clouds } = setup();
    for (const part of meshes(clouds.children)) expect(triangles(part)).toBeLessThan(170);
  });

  it('drift, and hold still without motion', () => {
    const { air, go, place } = setup();
    air.step(0, LOOK);
    const before = place();
    air.step(0, LOOK);
    expect(place()).toEqual(before);
    go(1);
    expect(place()).not.toEqual(before);
  });

  it('go dark with the sunset, by the very storm the sea has, and along with the sky', () => {
    const { sea, clouds } = setup();
    const [first] = meshes(clouds.children);
    expect(first?.material.uniforms.storm).toBe(sea.storm);
    expect(clouds.parent).toBe(sea.sky);
  });

  it('are gone from high up, where they would lie over the sea', () => {
    const { air, camera, clouds } = setup();
    air.step(0.1, LOOK);
    expect(clouds.visible).toBe(true);
    camera.position.y = 200;
    air.step(0.1, LOOK);
    expect(clouds.visible).toBe(false);
  });
});

describe('the breeze as drawn (#371)', () => {
  it('shows only while one blows, and moves the flags with it', () => {
    const { air, streaks, flag, go } = setup();
    expect(streaks.visible).toBe(false);
    air.plan.blow();
    expect(air.step(0.1, LOOK)).toBe(true);
    expect(streaks.visible).toBe(true);
    go(LASTS / 2);
    expect(Math.abs(flag.rotation.z)).toBeGreaterThan(0);
    go(LASTS / 2 + 0.2);
    expect(streaks.visible).toBe(false);
    expect(flag.rotation.z).toBe(0);
    expect(air.step(0.1, LOOK)).toBe(false);
  });

  it('crosses to the right of whoever looks', () => {
    const { air, camera, streaks } = setup();
    for (const [x, z] of [
      [0, 60],
      [60, 0],
      [-40, -40],
    ] as const) {
      camera.position.set(x, 25, z);
      camera.lookAt(...LOOK);
      camera.updateMatrixWorld();
      air.plan.blow();
      air.step(0.1, LOOK);
      streaks.updateMatrixWorld();
      const [from, to] = [-0.5, 0.5].map((at) =>
        streaks.localToWorld(camera.position.clone().set(at, 0, 0)).project(camera),
      );
      expect(from?.x).toBeLessThan(-0.9);
      expect(to?.x).toBeGreaterThan(0.9);
      air.step(0, LOOK);
    }
  });

  it('goes at once when motion stops, and leaves the flags straight', () => {
    const { air, streaks, flag, go } = setup();
    air.plan.blow();
    go(2);
    air.step(0, LOOK);
    expect(streaks.visible).toBe(false);
    expect(flag.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
  });

  it.each(['in a storm', 'inside a container', 'from high up', 'in the turn of the light'])(
    'starts none %s',
    (where) => {
      const { air, turn, sea, cluster, camera } = setup();
      if (where === 'in a storm') sea.storm.value = 0.3;
      else if (where === 'inside a container') cluster.visible = false;
      else if (where === 'in the turn of the light') turn.on = true;
      else camera.position.y = 200;
      let blew = false;
      for (let time = 0; time < WAITS.most * 2; time += 0.1) blew ||= air.step(0.1, LOOK);
      expect(blew).toBe(false);
    },
  );

  it('fades for a camera that has gone around it, where its curls would be rings', () => {
    const { air, camera, streaks } = setup();
    air.plan.blow();
    air.step(0.1, LOOK);
    const seen = (x: number, z: number) => {
      camera.position.set(x, 25, z);
      streaks.onBeforeRender(
        ...([undefined, undefined, camera] as unknown as Parameters<Mesh['onBeforeRender']>),
      );
      return streaks.material.uniforms.facing?.value as number;
    };
    expect(seen(0, 60)).toBe(1);
    // As far as the camera goes around in five seconds of a visitor's own looking about.
    expect(seen(15, 58)).toBe(1);
    expect(seen(60, 0)).toBe(0);
    expect(seen(45, 20)).toBeLessThan(0.5);
  });

  it('starts none while the connection is lost, though the storm is over, and one after that', () => {
    const { air } = setup();
    const blows = () => {
      let blew = false;
      for (let time = 0; time < WAITS.most * 2; time += 0.1) blew ||= air.step(0.1, LOOK);
      return blew;
    };
    air.plan.hold(true);
    expect(blows()).toBe(false);
    air.plan.hold(false);
    expect(blows()).toBe(true);
  });

  it('never catches a click', () => {
    const { streaks } = setup();
    const hits: never[] = [];
    streaks.raycast(undefined as never, hits);
    expect(hits).toEqual([]);
  });

  it('fits into what the scene has left at home', () => {
    expect(triangles(setup().streaks)).toBeLessThanOrEqual(260);
  });
});

it('frees everything it made, and takes it out', () => {
  const { air, sea, clouds, streaks } = setup();
  const made = new Set<Pick<BufferGeometry, 'addEventListener'>>();
  for (const part of [...meshes(clouds.children), streaks]) made.add(part.geometry).add(part.material);
  let freed = 0;
  for (const thing of made) thing.addEventListener('dispose', () => freed++);
  air.dispose();
  expect(freed).toBe(made.size);
  expect(sea.sky.children).toHaveLength(0);
  expect(sea.group.children).not.toContain(streaks);
});

it('has a token for every color', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  for (const name of AIR_COLORS) expect(css, name).toMatch(new RegExp(`--scene-${name}: #[0-9a-f]{6};`));
});
