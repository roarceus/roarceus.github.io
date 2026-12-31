// @vitest-environment happy-dom
import { Object3D, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { sceneLayout } from '@/lib/scene/layout';
import { SNAPSHOT } from '@/lib/scene/test-harbor';

import { buildScene, type SceneObjects } from './build';
import { LANDMARK_COLORS } from './landmark-kit';
import { buildLandmarks } from './landmarks';
import { TOKENS, type Palette } from './palette';
import { compileInParts, inParts } from './parts';

/** Work of so many ms a part, on a clock that only the work moves, and each pause by the next of `waits`. */
function work(costs: number[], waits: number[] = []) {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const log: string[] = [];
  function* parts(): Generator<undefined, string> {
    for (const cost of costs) {
      now += cost;
      log.push(`${String(cost)} ms`);
      yield;
    }
    return 'built';
  }
  vi.stubGlobal(
    'MessageChannel',
    class {
      port1 = { onmessage: () => undefined, close: vi.fn() };
      port2 = {
        postMessage: () => {
          log.push('pause');
          now += waits.shift() ?? 0;
          queueMicrotask(this.port1.onmessage);
        },
      };
    },
  );
  return { parts, log };
}

describe('inParts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lets the page in first, once a few milliseconds of work are done, and not after every small part', async () => {
    const { parts, log } = work([2, 2, 2, 9, 1]);
    await expect(inParts(parts())).resolves.toBe('built');
    expect(log).toEqual(['pause', '2 ms', '2 ms', '2 ms', 'pause', '9 ms', 'pause', '1 ms']);
  });

  /** As on a new page, which has seen no pause yet. */
  const fresh = async () => {
    vi.resetModules();
    return (await import('./parts')).inParts;
  };

  it('works for longer where every pause is long, since WebKit fits a whole frame into each', async () => {
    const { parts, log } = work([9, 9, 9, 9, 9], [25, 25]);
    await (
      await fresh()
    )(parts());
    expect(log).toEqual(['pause', '9 ms', '9 ms', '9 ms', '9 ms', 'pause', '9 ms']);
  });

  it('keeps to small steps once any pause on the page was short', async () => {
    const { parts, log } = work([6, 6], [1, 40, 40, 40, 40, 40]);
    const build = await fresh();
    await build(parts());
    log.length = 0;
    await build(parts());
    expect(log).toEqual(['pause', '6 ms', 'pause', '6 ms', 'pause']);
  });

  it('waits after each part for what it is told to (#411)', async () => {
    const { parts, log } = work([2, 2]);
    await inParts(parts(), () => {
      log.push('wait');
      return Promise.resolve();
    });
    expect(log).toEqual(['pause', '2 ms', 'wait', '2 ms', 'wait']);
  });

  it('fails with the part that failed', async () => {
    // eslint-disable-next-line require-yield -- it fails before its first part is done
    function* broken(): Generator<undefined, string> {
      throw new Error('no memory');
    }
    await expect(inParts(broken())).rejects.toThrow('no memory');
  });
});

describe('compileInParts', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const parts = [new Object3D(), new Object3D()];

  it('makes the shaders of a part at a time, with the lights of the whole scene, and waits for all', async () => {
    const ready: (() => void)[] = [];
    const compileAsync = vi.fn(
      (part: Object3D) =>
        new Promise<Object3D>((resolve) => {
          ready.push(() => {
            resolve(part);
          });
        }),
    );
    const done = vi.fn();
    void compileInParts({ compileAsync }, parts, camera, scene).then(done);
    await vi.waitFor(() => {
      expect(compileAsync.mock.calls).toEqual(parts.map((part) => [part, camera, scene]));
    });
    ready[0]?.();
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();
    ready[1]?.();
    await vi.waitFor(() => {
      expect(done).toHaveBeenCalledOnce();
    });
  });

  it('makes none for a scene that is gone', async () => {
    const compileAsync = vi.fn((part: Object3D) => Promise.resolve(part));
    await compileInParts({ compileAsync }, parts, camera, scene, () => false);
    expect(compileAsync).not.toHaveBeenCalled();
  });
});

describe('what the harbor is built from (#383)', () => {
  const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
  const layout = sceneLayout(SNAPSHOT);
  /** All its parts, and how many there were. */
  const count = <T>(parts: Generator<undefined, T>) => {
    for (let made = 1; ; made++) {
      const part = parts.next();
      if (part.done) return { made, value: part.value };
    }
  };

  it('gives the page a turn after every island, and after what stands on each', () => {
    const { made, value } = count<SceneObjects>(buildScene(layout, 'high', palette));
    expect(made).toBeGreaterThan(layout.nodes.length);
    const paint = Object.fromEntries(LANDMARK_COLORS.map((name) => [name, '#808080'])) as Parameters<
      typeof buildLandmarks
    >[3];
    expect(count(buildLandmarks(layout, SNAPSHOT.nodes, value, paint, true)).made).toBeGreaterThan(
      layout.nodes.length,
    );
  });
});
