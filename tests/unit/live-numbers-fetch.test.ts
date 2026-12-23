/**
 * Fetching the live numbers at build time: each Codeforces call has a
 * timeout and one retry, calls are spaced for the API's limit, and anything
 * that goes wrong keeps the cached numbers. It never throws.
 */
import { describe, expect, it } from 'vitest';
import { CODEFORCES_HANDLE, SOLVED_RULE, type CodeforcesNumbers, type LiveNumbers } from '../../src/lib/live-numbers';
import {
  CODEFORCES_API,
  defaultFetchOptions,
  fetchCodeforces,
  refreshNumbers,
  type FetchOptions,
} from '../../src/lib/live-numbers-fetch';

const NOW = new Date('2026-12-23T00:30:00Z');

const ANSWERS: Record<string, unknown> = {
  'user.info': {
    status: 'OK',
    result: [{ handle: CODEFORCES_HANDLE, rating: 1579, rank: 'specialist', maxRating: 1683, maxRank: 'expert' }],
  },
  'user.rating': { status: 'OK', result: [{ contestId: 1 }, { contestId: 2 }] },
  'user.status': {
    status: 'OK',
    result: [{ contestId: 1, problem: { contestId: 1, index: 'A', name: 'One' }, verdict: 'OK' }],
  },
};

const CACHED: LiveNumbers = {
  codeforces: {
    handle: CODEFORCES_HANDLE,
    rating: 1600,
    rank: 'expert',
    maxRating: 1683,
    maxRank: 'expert',
    solved: 640,
    contests: 27,
    fetchedAt: '2026-12-01T00:30:00Z',
  },
};

type Reply = (method: string, attempt: number) => Response | Promise<Response>;

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** Options whose fetch answers with `reply`, recording each URL asked for and each wait. */
function options(reply: Reply = (method) => json(ANSWERS[method])) {
  const asked: string[] = [];
  const waits: number[] = [];
  const attempts = new Map<string, number>();
  const fetch: typeof globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    asked.push(`${url.pathname}${url.search}`);
    const method = url.pathname.split('/').at(-1) ?? '';
    const attempt = (attempts.get(method) ?? 0) + 1;
    attempts.set(method, attempt);
    return reply(method, attempt);
  };
  const settings: FetchOptions = {
    fetch,
    timeoutMs: 10_000,
    gapMs: 2100,
    retryMs: 3000,
    wait: async (ms) => {
      waits.push(ms);
    },
    now: () => NOW,
    solvedRule: 'problem',
  };
  return { settings, asked, waits };
}

describe('fetchCodeforces', () => {
  it('asks for the profile, the rated contests and the submissions, 2.1 s apart', async () => {
    const { settings, asked, waits } = options();
    const numbers: CodeforcesNumbers = await fetchCodeforces(settings);
    expect(asked).toEqual([
      `/api/user.info?handles=${CODEFORCES_HANDLE}`,
      `/api/user.rating?handle=${CODEFORCES_HANDLE}`,
      `/api/user.status?handle=${CODEFORCES_HANDLE}`,
    ]);
    expect(waits).toEqual([2100, 2100]);
    expect(numbers).toEqual({
      handle: CODEFORCES_HANDLE,
      rating: 1579,
      rank: 'specialist',
      maxRating: 1683,
      maxRank: 'expert',
      solved: 1,
      contests: 2,
      fetchedAt: '2026-12-23T00:30:00.000Z',
    });
    expect(CODEFORCES_API).toBe('https://codeforces.com/api');
  });

  it('asks only for the profile and the rated contests when the solved count is left out', async () => {
    const { settings, asked, waits } = options();
    const numbers = await fetchCodeforces({ ...settings, solvedRule: null });
    expect(asked).toEqual([`/api/user.info?handles=${CODEFORCES_HANDLE}`, `/api/user.rating?handle=${CODEFORCES_HANDLE}`]);
    expect(waits).toEqual([2100]);
    expect(numbers).toMatchObject({ solved: null, contests: 2 });
  });

  it('counts the solved problems as the site does, unless told otherwise', () => {
    expect(defaultFetchOptions().solvedRule).toBe(SOLVED_RULE);
  });

  it('tries a call once more after a failure, then gives up', async () => {
    const busy = options((method, attempt) =>
      method === 'user.rating' && attempt === 1 ? new Response('busy', { status: 503 }) : json(ANSWERS[method]),
    );
    await expect(fetchCodeforces(busy.settings)).resolves.toMatchObject({ contests: 2 });
    expect(busy.waits).toContain(3000);

    const down = options((method) => (method === 'user.status' ? new Response('down', { status: 503 }) : json(ANSWERS[method])));
    await expect(fetchCodeforces(down.settings)).rejects.toThrow(/user\.status.*503/);
    expect(down.asked.filter((url) => url.includes('user.status'))).toHaveLength(2);
  });

  it('treats a challenge page, an API refusal or a timeout as a failure', async () => {
    const challenge = options(() => new Response('<html>Just a moment...</html>', { status: 200 }));
    await expect(fetchCodeforces(challenge.settings)).rejects.toThrow(/user\.info/);

    const refused = options(() => json({ status: 'FAILED', comment: 'Call limit exceeded' }));
    await expect(fetchCodeforces(refused.settings)).rejects.toThrow(/Call limit exceeded/);

    const slow = options(() => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')));
    await expect(fetchCodeforces(slow.settings)).rejects.toThrow(/timed out/);
  });

  it('gives each call its own timeout', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const { settings } = options();
    const fetch: typeof globalThis.fetch = (input, init) => {
      signals.push(init?.signal);
      return settings.fetch(input, init);
    };
    await fetchCodeforces({ ...settings, fetch });
    expect(signals).toHaveLength(3);
    for (const signal of signals) expect(signal).toBeInstanceOf(AbortSignal);
  });
});

describe('refreshNumbers', () => {
  it('keeps the fresh numbers when every call answers', async () => {
    const { settings } = options();
    const refreshed = await refreshNumbers(CACHED, settings);
    expect(refreshed.fresh).toBe(true);
    expect(refreshed.numbers.codeforces).toMatchObject({ rating: 1579, contests: 2, fetchedAt: '2026-12-23T00:30:00.000Z' });
  });

  it('keeps the cached numbers, with their date, and says why, when anything fails', async () => {
    const { settings } = options(() => new Response('down', { status: 503 }));
    const refreshed = await refreshNumbers(CACHED, settings);
    expect(refreshed).toEqual({ numbers: CACHED, fresh: false, reason: expect.stringMatching(/user\.info.*503/) });
  });

  it('keeps the cached numbers when an answer would show a 0', async () => {
    const { settings } = options((method) =>
      json(method === 'user.rating' ? { status: 'OK', result: [] } : ANSWERS[method]),
    );
    const refreshed = await refreshNumbers(CACHED, settings);
    expect(refreshed.fresh).toBe(false);
    expect(refreshed.numbers).toBe(CACHED);
  });

  it('never throws, even when fetch itself does', async () => {
    const { settings } = options(() => {
      throw new TypeError('fetch failed');
    });
    await expect(refreshNumbers(CACHED, settings)).resolves.toMatchObject({ fresh: false, reason: expect.stringMatching(/fetch failed/) });
  });
});
