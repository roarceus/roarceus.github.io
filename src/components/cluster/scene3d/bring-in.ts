import type { Material, Object3D } from 'three';

/**
 * New programs a frame: each takes software graphics about 0.1 s here, and twice that on CI. With two, the longest frame was
 * hardly shorter, and the whole harbor came a second later.
 */
const A_FRAME = 4;

/**
 * Brings in what joins the harbor a few shader programs a frame (#411). Software graphics make a program when something is
 * first drawn with it, and the bay came with eleven: that one frame held the page up for 1.4 s here and about 4 s on CI.
 * What waits is left out by its layer, so nothing that sets `visible` can bring it in early.
 */
export function bringIn(scene: Object3D, programOf: (material: Material) => unknown) {
  const known = new Set<unknown>();
  const waiting = new Map<unknown, Object3D[]>();
  let then: (() => void)[] = [];
  const each = (part: Object3D, found: (program: unknown, thing: Object3D) => void) => {
    part.traverse((thing: Object3D & { material?: Material | Material[] }) => {
      for (const material of [thing.material ?? []].flat()) {
        const program = programOf(material);
        if (program !== undefined && !known.has(program)) found(program, thing);
      }
    });
  };
  const here = (thing: Object3D) => {
    let top = thing;
    while (top.parent) top = top.parent;
    return top === scene;
  };
  const due = () => [...waiting.keys()].filter((program) => waiting.get(program)?.some(here));
  return {
    /** Was drawn already. */
    know: (part: Object3D) => {
      each(part, (program) => known.add(program));
    },
    /** Will join the scene: what needs new programs waits for its turn. */
    hold: (part: Object3D) => {
      each(part, (program, thing) => {
        thing.layers.disable(0);
        waiting.set(program, [...(waiting.get(program) ?? []), thing]);
      });
    },
    /** Before each frame; true when more waits, so another has to follow. */
    next: (): boolean => {
      const programs = due();
      for (const program of programs.slice(0, A_FRAME)) {
        known.add(program);
        for (const thing of waiting.get(program) ?? []) thing.layers.enable(0);
        waiting.delete(program);
      }
      if (programs.length > A_FRAME) return true;
      const now = then;
      then = [];
      for (const start of now) start();
      return false;
    },
    /** Runs `start` with the frame that has the last of what joined. What the clock gets then begins one frame later. */
    after: (start: () => void) => {
      if (due().length > 0) then.push(start);
      else start();
    },
  };
}
