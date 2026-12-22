/**
 * Waiting for the GPU without holding the page. WebGL calls only queue work
 * for the GPU, but a call that needs a result back (a shader's link status,
 * the pixels a page shows) holds the page until the GPU has done everything
 * queued before it. The desk starts up with fences instead (mount.tsx): a
 * fence goes in after the queued work, and its status is checked once a frame,
 * between tasks, until the GPU has passed it.
 */

/** What a fence needs of a WebGL 2 context. */
export type FenceContext = Pick<
  WebGL2RenderingContext,
  | 'fenceSync'
  | 'getSyncParameter'
  | 'deleteSync'
  | 'flush'
  | 'isContextLost'
  | 'SYNC_GPU_COMMANDS_COMPLETE'
  | 'SYNC_STATUS'
  | 'SIGNALED'
>;

/** How often a fence is checked, in milliseconds: about once a frame. */
export const FENCE_CHECK_MS = 16;

/** Resolves once the GPU has done all the work queued on `gl` so far, or the context is lost. */
export function gpuCaughtUp(gl: FenceContext): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  // Sent on now, so the GPU works through the queue while the page waits.
  gl.flush();
  if (!fence) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
        gl.deleteSync(fence);
        resolve();
        return;
      }
      setTimeout(check, FENCE_CHECK_MS);
    };
    // WebGL 2 changes a fence's status only between tasks, so the first check waits for a later one.
    setTimeout(check, FENCE_CHECK_MS);
  });
}

/** Resolves in a task of its own, so the work before and after it run as two shorter tasks. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** What checkPrograms needs of a three.js shader program (its WebGLProgram). */
export interface CheckedProgram {
  getUniforms(): unknown;
}

/**
 * Has three.js check each shader program in a task of its own. The first time
 * a program is used, three.js asks the GPU for its link status and uniforms,
 * which holds the page until the GPU has linked it; left to the first frame,
 * every program's wait would land in that frame's one task.
 */
export async function checkPrograms(programs: readonly CheckedProgram[]): Promise<void> {
  for (const program of programs) {
    program.getUniforms();
    await nextTask();
  }
}
