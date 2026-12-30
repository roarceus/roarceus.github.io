import { AmbientLight, Group, Mesh, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { drawParts, partsOf } from './warm';

const setup = () => {
  const scene = new Scene();
  const cluster = new Group();
  const [sea, island, barge, light] = [new Group(), new Mesh(), new Mesh(), new AmbientLight()];
  barge.visible = false;
  cluster.add(island, barge);
  scene.add(sea, light, cluster);
  const camera = new PerspectiveCamera();
  /** What each frame showed. */
  const frames: unknown[][] = [];
  /** Whether it drew the shadows too. */
  const shadows: boolean[] = [];
  const renderer = {
    setScissor: vi.fn(),
    setScissorTest: vi.fn(),
    shadowMap: { needsUpdate: false },
    render: vi.fn(() => {
      shadows.push(renderer.shadowMap.needsUpdate);
      renderer.shadowMap.needsUpdate = false;
      frames.push([sea, light, cluster, island, barge].filter(({ visible }) => visible));
    }),
  };
  return { scene, cluster, sea, island, barge, light, camera, renderer, frames, shadows };
};
const count = (parts: Generator<undefined, unknown>) => {
  let made = 0;
  while (!parts.next().done) made++;
  return made;
};

describe('getting the first frame ready (#383)', () => {
  it('draws a part at a time in one pixel, always with the lights, and leaves all as it was', () => {
    const { scene, cluster, sea, island, barge, light, camera, renderer, frames, shadows } = setup();
    const parts = drawParts(renderer, partsOf(scene, cluster), camera, scene, () => true);
    parts.next();
    // Between two parts the page may do anything, so it finds the scene whole.
    expect([sea, light, cluster, island].every(({ visible }) => visible)).toBe(true);
    expect(barge.visible).toBe(false);
    expect(count(parts)).toBe(1);
    expect(frames).toEqual([
      [sea, light, cluster],
      [light, cluster, island],
    ]);
    // Without a shadow map three.js uploads an empty one of its own, and never frees it.
    expect(shadows).toEqual([true, true]);
    expect(renderer.setScissor).toHaveBeenCalledWith(0, 0, 1, 1);
    expect(renderer.setScissorTest.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(barge.visible).toBe(false);
  });

  it('does nothing more for a scene that is gone', () => {
    const { scene, cluster, camera, renderer } = setup();
    expect(count(drawParts(renderer, partsOf(scene, cluster), camera, scene, () => false))).toBe(0);
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it('puts it all back when a frame fails', () => {
    const { scene, cluster, sea, island, camera, renderer } = setup();
    renderer.render.mockImplementation(() => {
      throw new Error('lost');
    });
    expect(() => drawParts(renderer, partsOf(scene, cluster), camera, scene, () => true).next()).toThrow(
      'lost',
    );
    expect([sea, island].every(({ visible }) => visible)).toBe(true);
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(false);
  });
});
