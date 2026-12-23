/**
 * Waiting for the GPU without holding the page. WebGL calls only queue work
 * for the GPU, but a call that needs a result back (a shader's link status,
 * the pixels a page shows) holds the page until the GPU has done everything
 * queued before it. The desk starts up with fences instead (mount.tsx): a
 * fence goes in after the queued work, and its status is checked once a frame,
 * between tasks, until the GPU has passed it. Once it runs, a fence after each
 * frame keeps it from drawing far ahead of the GPU (framePacer).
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

/** How many drawn frames the GPU may still be working on before the scene skips drawing another. */
export const FRAMES_IN_FLIGHT = 2;

/**
 * Keeps the scene from drawing further ahead of the GPU than FRAMES_IN_FLIGHT
 * frames. A frame asked for while the GPU is that far behind is skipped (the
 * scene asks again at the next one), so the queue never grows: where the
 * browser copies each frame it shows back from the GPU (software compositing,
 * as in headless Chrome), the page would otherwise wait for every frame queued
 * while none was shown, all at once, the next time it shows the canvas.
 */
export interface FramePacer {
  /** Whether to draw now: the frame was asked for with drawNext, or the GPU is less than FRAMES_IN_FLIGHT frames behind. */
  ready(gl: FenceContext): boolean;
  /** Puts a fence after the frame just drawn, sent on to the GPU. */
  drawn(gl: FenceContext): void;
  /** The next frame is drawn however far behind the GPU is: one that must show at once. */
  drawNext(): void;
}

export function framePacer(inFlight = FRAMES_IN_FLIGHT): FramePacer {
  /** The fences of the frames the GPU may still be drawing, oldest first. */
  let fences: readonly WebGLSync[] = [];
  let mustDraw = false;
  return {
    ready(gl) {
      if (gl.isContextLost()) {
        fences = [];
        return true;
      }
      // The GPU passes fences in the order they were set, so the passed ones are the oldest.
      const firstWaiting = fences.findIndex((fence) => gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED);
      const passed = firstWaiting === -1 ? fences.length : firstWaiting;
      for (const fence of fences.slice(0, passed)) gl.deleteSync(fence);
      fences = fences.slice(passed);
      return mustDraw || fences.length < inFlight;
    },
    drawn(gl) {
      mustDraw = false;
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) return;
      fences = [...fences, fence];
      gl.flush();
    },
    drawNext() {
      mustDraw = true;
    },
  };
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
