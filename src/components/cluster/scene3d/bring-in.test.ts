import { Mesh, MeshBasicMaterial, Object3D, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { bringIn } from './bring-in';

describe('bringIn (#411)', () => {
  /** Meshes with the given programs, all in one part. */
  const partOf = (...programs: string[]) => {
    const part = new Object3D();
    for (const name of programs) {
      const mesh = new Mesh(undefined, new MeshBasicMaterial({ name }));
      mesh.name = name;
      part.add(mesh);
    }
    return part;
  };
  const shown = (part: Object3D) =>
    part.children.filter(({ layers }) => layers.isEnabled(0)).map(({ name }) => name);
  const setup = () => {
    const scene = new Scene();
    return { scene, coming: bringIn(scene, ({ name }) => name) };
  };

  it('shows the first meshes of two new programs a frame, and at once what needs none', () => {
    const { scene, coming } = setup();
    coming.know(partOf('stone'));
    const part = partOf('stone', 'grass', 'grass', 'fog', 'glass');
    coming.hold(part);
    scene.add(part);
    expect(shown(part)).toEqual(['stone']);
    expect(coming.next()).toBe(true);
    expect(shown(part)).toEqual(['stone', 'grass', 'grass', 'fog']);
    expect(coming.next()).toBe(true);
    expect(shown(part)).toEqual(['stone', 'grass', 'grass', 'fog', 'glass']);
    expect(coming.next()).toBe(false);
    const later = partOf('glass');
    coming.hold(later);
    expect(shown(later)).toEqual(['glass']);
  });

  it('leaves a part alone until it is in the scene', () => {
    const { scene, coming } = setup();
    const part = partOf('grass');
    coming.hold(part);
    expect(coming.next()).toBe(false);
    expect(shown(part)).toEqual([]);
    scene.add(part);
    coming.next();
    expect(shown(part)).toEqual(['grass']);
  });

  it('says when all that is in the scene has been drawn, so a fade starts only then', () => {
    const { scene, coming } = setup();
    const start = vi.fn();
    coming.after(start);
    expect(start).toHaveBeenCalledOnce();
    const part = partOf('grass', 'fog', 'glass');
    coming.hold(part);
    scene.add(part);
    coming.after(start);
    coming.next();
    expect(start).toHaveBeenCalledOnce();
    coming.next();
    // The frame with the last of it comes first.
    expect(start).toHaveBeenCalledOnce();
    coming.next();
    expect(start).toHaveBeenCalledTimes(2);
  });
});
