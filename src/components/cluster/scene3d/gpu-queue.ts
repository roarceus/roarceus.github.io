const LOOK_MS = 8;
/** A driver that never answers holds nothing up for longer. */
const MOST_MS = 5000;

/**
 * Waits until the graphics are done with all they were sent, without holding up the page (#411). Without
 * `KHR_parallel_shader_compile`, as in software graphics, three.js can't ask whether a shader is ready, and its first question
 * about one stands still until the whole line before it is done: seconds, with a few frames in it.
 */
export async function afterQueue(
  gl: Pick<
    WebGL2RenderingContext,
    | 'fenceSync'
    | 'flush'
    | 'getSyncParameter'
    | 'deleteSync'
    | 'SYNC_GPU_COMMANDS_COMPLETE'
    | 'SYNC_STATUS'
    | 'SIGNALED'
  >,
): Promise<void> {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  gl.flush();
  const from = performance.now();
  do {
    // Not frames: a hidden tab has none.
    await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
  } while (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - from < MOST_MS);
  gl.deleteSync(sync);
}
