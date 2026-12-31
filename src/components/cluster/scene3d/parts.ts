import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

/**
 * Work for this long at most, give or take a part, before the page gets a turn. Longer where even the quickest turn is
 * long: WebKit fits a whole frame into each (16 to 40 ms), so with small steps the harbor came half a second later. In
 * Chrome some are long too, but half of them take under 3 ms.
 */
const SLICE_MS = { most: 5, slowTurns: 30 };
const SLOW_TURN_MS = 10;
/** The quickest turn on this page so far. */
let quickest = Infinity;

/** The page's turn. Not a timer: browsers stretch those to 4 ms once they follow each other, and to a second in a hidden tab. */
const turn = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });

/**
 * Builds something part by part, and lets the page breathe in between (#383): built at once, the scene and what comes to
 * it later held up clicks and typing for up to a tenth of a second each.
 */
export async function inParts<T>(
  parts: Generator<undefined, T>,
  /** Waited for after each part, for work that goes on elsewhere (#411). */
  settle?: () => Promise<void>,
): Promise<T> {
  // Whatever asks for it has just worked too.
  let since = -Infinity;
  for (;;) {
    const now = performance.now();
    // Before the first turn it takes one anyway.
    if (now - since >= (quickest < SLOW_TURN_MS ? SLICE_MS.most : SLICE_MS.slowTurns)) {
      await turn();
      since = performance.now();
      quickest = Math.min(quickest, since - now);
    }
    const part = parts.next();
    if (part.done) return part.value;
    if (settle) await settle();
  }
}

/**
 * Has the shaders of `parts` made, off the main thread where the browser can, and waits until they are. All of them at once
 * held the page up for 50 to 60 ms. It stops for a scene that isn't `live` any more.
 */
export async function compileInParts(
  renderer: Pick<WebGLRenderer, 'compileAsync'>,
  parts: readonly Object3D[],
  camera: Camera,
  /** It has the lights, which the shaders depend on. */
  scene: Scene,
  live: () => boolean = () => true,
): Promise<void> {
  const made: Promise<unknown>[] = [];
  await inParts(
    (function* () {
      for (const part of parts) {
        if (!live()) return;
        made.push(renderer.compileAsync(part, camera, scene));
        yield;
      }
    })(),
  );
  await Promise.all(made);
}
