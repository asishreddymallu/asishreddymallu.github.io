import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkPrograms,
  FENCE_CHECK_MS,
  gpuCaughtUp,
  nextTask,
  type CheckedProgram,
  type FenceContext,
} from '../../../src/lib/desk/gpu';

/** The GPU passes the fence on this check, counted from 1. */
const PASSED_ON_CHECK = 3;
/** Enough promise callbacks in a row to settle an async function that a task resumed. */
const PROMISE_HOPS = 10;

interface FakeGpu {
  readonly gl: FenceContext;
  /** What the context was asked to do, in order. */
  readonly calls: string[];
  readonly checks: () => number;
  readonly lose: () => void;
}

/** A WebGL 2 context whose GPU passes a fence on its `passedOn`th check. */
function fakeGpu({ passedOn = PASSED_ON_CHECK, lost = false } = {}): FakeGpu {
  const calls: string[] = [];
  const fence = {} as WebGLSync;
  let checks = 0;
  let contextLost = lost;
  const gl: FenceContext = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    SYNC_STATUS: 0x9114,
    SIGNALED: 0x9119,
    fenceSync: () => {
      calls.push('fence');
      return contextLost ? null : fence;
    },
    flush: () => {
      calls.push('flush');
    },
    getSyncParameter: () => {
      checks += 1;
      return checks >= passedOn ? 0x9119 : 0x9118;
    },
    deleteSync: (sync) => {
      calls.push(sync === fence ? 'delete' : 'delete another');
    },
    isContextLost: () => contextLost,
  };
  return {
    gl,
    calls,
    checks: () => checks,
    lose: () => {
      contextLost = true;
    },
  };
}

/** Whether `promise` has settled once the tasks due by now have run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

describe('waiting for the GPU', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sets a fence after the work already queued and sends it on to the GPU', () => {
    const { gl, calls } = fakeGpu();
    void gpuCaughtUp(gl);
    expect(calls).toEqual(['fence', 'flush']);
  });

  it('never checks the fence in the task that set it', async () => {
    const { gl, checks } = fakeGpu();
    const caughtUp = gpuCaughtUp(gl);
    expect(checks()).toBe(0);
    expect(await settled(caughtUp)).toBe(false);
  });

  it('checks once a frame, and resolves once the GPU has passed the fence', async () => {
    const { gl, calls, checks } = fakeGpu();
    const caughtUp = gpuCaughtUp(gl);
    for (let check = 1; check < PASSED_ON_CHECK; check += 1) {
      await vi.advanceTimersByTimeAsync(FENCE_CHECK_MS);
      expect(checks()).toBe(check);
      expect(await settled(caughtUp)).toBe(false);
    }
    await vi.advanceTimersByTimeAsync(FENCE_CHECK_MS);
    expect(await settled(caughtUp)).toBe(true);
    expect(calls.at(-1)).toBe('delete');
  });

  it('resolves at once when the context is already lost', async () => {
    const { gl, checks } = fakeGpu({ lost: true });
    expect(await settled(gpuCaughtUp(gl))).toBe(true);
    expect(checks()).toBe(0);
  });

  it('stops waiting when the context is lost on the way', async () => {
    const gpu = fakeGpu({ passedOn: Number.POSITIVE_INFINITY });
    const caughtUp = gpuCaughtUp(gpu.gl);
    await vi.advanceTimersByTimeAsync(FENCE_CHECK_MS);
    expect(await settled(caughtUp)).toBe(false);
    gpu.lose();
    await vi.advanceTimersByTimeAsync(FENCE_CHECK_MS);
    expect(await settled(caughtUp)).toBe(true);
    expect(gpu.calls.at(-1)).toBe('delete');
  });
});

describe('checking shader programs', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Programs that count how many of them three.js has checked. */
  function programs(count: number): { readonly list: readonly CheckedProgram[]; readonly checked: () => number } {
    let checked = 0;
    const list = Array.from({ length: count }, () => ({
      getUniforms: () => {
        checked += 1;
        return {};
      },
    }));
    return { list, checked: () => checked };
  }

  /**
   * Runs just the task due next, then the promise callbacks it queued. The
   * async timer helpers would also run the task those callbacks queue.
   */
  async function runNextTask(): Promise<void> {
    vi.advanceTimersToNextTimer();
    for (let hop = 0; hop < PROMISE_HOPS; hop += 1) await Promise.resolve();
  }

  it('checks the first program in the task that asks, and each next one in a task of its own', async () => {
    const { list, checked } = programs(3);
    void checkPrograms(list);
    expect(checked()).toBe(1);
    await runNextTask();
    expect(checked()).toBe(2);
    await runNextTask();
    expect(checked()).toBe(3);
  });

  it('resolves only after the task of the last check has ended', async () => {
    const { list } = programs(2);
    let done = false;
    void checkPrograms(list).then(() => {
      done = true;
    });
    await runNextTask();
    expect(done).toBe(false);
    await runNextTask();
    expect(done).toBe(true);
  });
});

describe('a new task', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves only after the task that asked for it has ended', async () => {
    let resolved = false;
    void nextTask().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(true);
  });
});
