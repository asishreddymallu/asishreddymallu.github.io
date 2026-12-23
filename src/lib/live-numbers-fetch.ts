/**
 * Fetches the live numbers from the Codeforces API at build time, never at
 * page load (CLAUDE.md). Each call has its own timeout and one retry, and the
 * calls are spaced for the API's limit of one every two seconds. Whatever
 * goes wrong, refreshNumbers keeps the cached numbers, with their date, and
 * says why: a build never fails and never shows a 0 for want of an answer.
 * Used by scripts/fetch-live-numbers.mjs.
 */
import {
  CODEFORCES_HANDLE,
  readCodeforces,
  SOLVED_RULE,
  type CodeforcesNumbers,
  type LiveNumbers,
  type SolvedRule,
} from './live-numbers.ts';

export const CODEFORCES_API = 'https://codeforces.com/api';

export interface FetchOptions {
  readonly fetch: typeof globalThis.fetch;
  /** How long one call may take, in milliseconds. */
  readonly timeoutMs: number;
  /** How long to wait between calls, for the API's limit. */
  readonly gapMs: number;
  /** How long to wait before trying a failed call again. */
  readonly retryMs: number;
  readonly wait: (ms: number) => Promise<void>;
  readonly now: () => Date;
  /** How the solved problems are counted; null leaves them out, and the submissions are not asked for. */
  readonly solvedRule: SolvedRule | null;
}

/** The API allows a call every 2 s; a little more keeps clear of it. */
const GAP_MS = 2100;
/** user.status answers with every submission, about 700 KB today. */
const TIMEOUT_MS = 20_000;
const RETRY_MS = 5000;

export function defaultFetchOptions(): FetchOptions {
  return {
    fetch: globalThis.fetch,
    timeoutMs: TIMEOUT_MS,
    gapMs: GAP_MS,
    retryMs: RETRY_MS,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => new Date(),
    solvedRule: SOLVED_RULE,
  };
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** One call's JSON answer, or an error naming the method; a refusal from the API counts as a failure. */
async function callOnce(method: string, query: string, { fetch, timeoutMs }: FetchOptions): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${CODEFORCES_API}/${method}?${query}`, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new Error(`${method}: ${message(error)}`);
  }
  if (!response.ok) throw new Error(`${method}: the API answered HTTP ${response.status}.`);
  let answer: unknown;
  try {
    answer = JSON.parse(await response.text());
  } catch {
    throw new Error(`${method}: the answer is not JSON (a challenge page?).`);
  }
  const { status, comment } = (answer ?? {}) as { status?: unknown; comment?: unknown };
  if (status !== 'OK') throw new Error(`${method}: ${typeof comment === 'string' ? comment : 'the API did not answer OK'}.`);
  return answer;
}

/** A call tried once more, after `retryMs`, if it fails. */
async function call(method: string, query: string, options: FetchOptions): Promise<unknown> {
  try {
    return await callOnce(method, query, options);
  } catch {
    await options.wait(options.retryMs);
    return callOnce(method, query, options);
  }
}

/** The numbers fresh from the API, checked; rejects naming the call that failed. */
export async function fetchCodeforces(options: FetchOptions): Promise<CodeforcesNumbers> {
  const handle = encodeURIComponent(CODEFORCES_HANDLE);
  const info = await call('user.info', `handles=${handle}`, options);
  await options.wait(options.gapMs);
  const rating = await call('user.rating', `handle=${handle}`, options);
  const { solvedRule } = options;
  let status: unknown = null;
  if (solvedRule !== null) {
    await options.wait(options.gapMs);
    status = await call('user.status', `handle=${handle}`, options);
  }
  return readCodeforces({ info, rating, status }, options.now().toISOString(), solvedRule ?? undefined);
}

export type Refreshed =
  | { readonly numbers: LiveNumbers; readonly fresh: true }
  | { readonly numbers: LiveNumbers; readonly fresh: false; readonly reason: string };

/** Fresh numbers, or `cached` as it is, with why, when anything fails. Never throws. */
export async function refreshNumbers(cached: LiveNumbers, options: FetchOptions): Promise<Refreshed> {
  try {
    return { numbers: { codeforces: await fetchCodeforces(options) }, fresh: true };
  } catch (error) {
    return { numbers: cached, fresh: false, reason: message(error) };
  }
}
