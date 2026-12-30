/** What `frameCosts` uses of WebGL. `done` says whether the GPU has finished the nth frame it was given. */
export function fences(done: (frame: number) => boolean) {
  const kept = new Set<WebGLSync>();
  let made = 0;
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117 as const,
    SYNC_STATUS: 0x9114 as const,
    SIGNALED: 0x9119 as const,
    fenceSync: (): WebGLSync => {
      const sync: WebGLSync & { frame: number } = { frame: made++ };
      kept.add(sync);
      return sync;
    },
    getSyncParameter: (sync: WebGLSync): number =>
      done((sync as { frame: number }).frame) ? 0x9119 : 0x9118,
    deleteSync: (sync: WebGLSync | null) => {
      if (sync) kept.delete(sync);
    },
    /** How many fences nobody has deleted. */
    kept: () => kept.size,
  };
}
