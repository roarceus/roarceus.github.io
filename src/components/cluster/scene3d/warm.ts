import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

/** What the scene is made ready by, a part at a time: its children, and the cluster's. */
export const partsOf = (scene: Scene, cluster: Object3D) =>
  scene.children.flatMap((part) => (part === cluster ? cluster.children : [part]));

/**
 * Draws each part that shows once, in one pixel, so what the canvas has now stays (#383). The first frame of all, which hands
 * the GPU everything there is, held the page up for 60 to 80 ms. It stops once the scene isn't `live` any more.
 */
export function* drawParts(
  renderer: Pick<WebGLRenderer, 'render' | 'setScissor' | 'setScissorTest'> & {
    shadowMap: Pick<WebGLRenderer['shadowMap'], 'needsUpdate'>;
  },
  all: readonly Object3D[],
  camera: Camera,
  scene: Scene,
  live: () => boolean,
): Generator<undefined, void> {
  // Without a light it would be other shaders.
  const parts = all.filter((part) => part.visible && !('isLight' in part));
  renderer.setScissor(0, 0, 1, 1);
  for (const part of parts) {
    if (!live()) return;
    const others = parts.filter((other) => other !== part && other.visible);
    for (const other of others) other.visible = false;
    renderer.setScissorTest(true);
    // Without a shadow map three.js uploads an empty one of its own, and never frees it.
    renderer.shadowMap.needsUpdate = true;
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setScissorTest(false);
      for (const other of others) other.visible = true;
    }
    yield;
  }
}
