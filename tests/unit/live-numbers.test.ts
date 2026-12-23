/**
 * The live numbers (DESIGN.md §1): what the Codeforces API's answers are
 * read as, what is kept, how the solved problems are counted, and how the
 * page words them. The committed cache must pass the same checks.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CODEFORCES_HANDLE,
  CODEFORCES_RANKS,
  codeforcesDetail,
  codeforcesTitle,
  countSolved,
  formatAsOf,
  parseLiveNumbers,
  rankShort,
  rankTitle,
  readCodeforces,
  SOLVED_RULE,
  type CodeforcesNumbers,
} from '../../src/lib/live-numbers';

const FETCHED_AT = '2026-12-23T00:30:00Z';

/** What user.info answers for the handle, trimmed to what is read. */
const info = (fields: Record<string, unknown> = {}) => ({
  status: 'OK',
  result: [{ handle: CODEFORCES_HANDLE, rating: 1579, rank: 'specialist', maxRating: 1683, maxRank: 'expert', ...fields }],
});

/** What user.rating answers: one entry per rated contest. */
const rating = (contests: number) => ({
  status: 'OK',
  result: Array.from({ length: contests }, (_, index) => ({ contestId: 2000 + index, newRating: 1500 + index })),
});

/** A submission to problem `index` of contest `contestId`. */
const submission = (contestId: number | undefined, index: string, name: string, verdict = 'OK') => ({
  ...(contestId === undefined ? {} : { contestId }),
  problem: { ...(contestId === undefined ? {} : { contestId }), index, name },
  verdict,
});

const status = (submissions: readonly unknown[]) => ({ status: 'OK', result: submissions });

const SUBMISSIONS = [
  submission(2001, 'A', 'Two Piles'),
  submission(2001, 'A', 'Two Piles'), // solved twice: one problem
  submission(2001, 'B', 'Hard Grid', 'WRONG_ANSWER'), // never accepted
  submission(2002, 'C', 'Shared Problem'), // the same problem in a Div. 1 round...
  submission(2003, 'E', 'Shared Problem'), // ...and in its Div. 2 round
  submission(2004, 'D', 'Late Fix', 'TIME_LIMIT_EXCEEDED'),
  submission(2004, 'D', 'Late Fix'), // accepted in the end
];

const FRESH: CodeforcesNumbers = {
  handle: CODEFORCES_HANDLE,
  rating: 1579,
  rank: 'specialist',
  maxRating: 1683,
  maxRank: 'expert',
  solved: 4,
  contests: 28,
  fetchedAt: FETCHED_AT,
};

describe('readCodeforces', () => {
  it('reads the rating, the best rating, both ranks, the rated contests and the solved problems', () => {
    expect(readCodeforces({ info: info(), rating: rating(28), status: status(SUBMISSIONS) }, FETCHED_AT)).toEqual(FRESH);
  });

  it('leaves the solved count out when no submissions are asked for', () => {
    expect(readCodeforces({ info: info(), rating: rating(28), status: null }, FETCHED_AT).solved).toBeNull();
  });

  it('rejects an answer that is not OK, or is not JSON from the API at all', () => {
    const answers = { info: info(), rating: rating(28), status: status(SUBMISSIONS) };
    expect(() => readCodeforces({ ...answers, info: { status: 'FAILED', comment: 'Call limit exceeded' } }, FETCHED_AT)).toThrow(
      /user\.info.*Call limit exceeded/,
    );
    expect(() => readCodeforces({ ...answers, rating: '<html>Just a moment...</html>' }, FETCHED_AT)).toThrow(/user\.rating/);
    expect(() => readCodeforces({ ...answers, status: { status: 'OK' } }, FETCHED_AT)).toThrow(/user\.status/);
  });

  it('never keeps a 0, a missing or a made-up number', () => {
    const answers = { rating: rating(28), status: status(SUBMISSIONS) };
    for (const fields of [{ rating: 0 }, { maxRating: undefined }, { rating: 1579.5 }, { rating: -3 }, { maxRating: 9000 }, { rating: '1579' }]) {
      expect(() => readCodeforces({ ...answers, info: info(fields) }, FETCHED_AT), JSON.stringify(fields)).toThrow();
    }
    expect(() => readCodeforces({ info: info(), rating: rating(0), status: status(SUBMISSIONS) }, FETCHED_AT)).toThrow(/rated contests/);
    expect(() => readCodeforces({ info: info(), rating: rating(28), status: status([]) }, FETCHED_AT)).toThrow(/solved/);
  });

  it('rejects a best rating below the current one, an unknown rank, or another handle', () => {
    const answers = { rating: rating(28), status: status(SUBMISSIONS) };
    expect(() => readCodeforces({ ...answers, info: info({ maxRating: 1500 }) }, FETCHED_AT)).toThrow(/best rating/);
    expect(() => readCodeforces({ ...answers, info: info({ rank: 'wizard' }) }, FETCHED_AT)).toThrow(/rank/);
    expect(() => readCodeforces({ ...answers, info: info({ handle: 'tourist' }) }, FETCHED_AT)).toThrow(/handle/);
  });
});

describe('countSolved', () => {
  it('counts each problem with an accepted submission once, by its contest and letter', () => {
    expect(countSolved(SUBMISSIONS, 'problem')).toBe(4);
  });

  it('can count a problem shared by a Div. 1 and a Div. 2 round once, by its name', () => {
    expect(countSolved(SUBMISSIONS, 'name')).toBe(3);
  });

  it('counts problems that have no contest, as gym and acmsguru ones may not', () => {
    expect(countSolved([submission(undefined, 'A', 'Sguru One'), submission(undefined, 'A', 'Sguru One')], 'problem')).toBe(1);
  });

  it('rejects anything but a list of submissions', () => {
    expect(() => countSolved({ result: [] }, 'problem')).toThrow(/submissions/);
    expect(() => countSolved([{ verdict: 'OK' }], 'problem')).toThrow(/problem/);
  });
});

describe('parseLiveNumbers', () => {
  it('reads numbers it wrote', () => {
    expect(parseLiveNumbers(JSON.parse(JSON.stringify({ codeforces: FRESH })))).toEqual({ codeforces: FRESH });
  });

  it('keeps a solved count left out as left out', () => {
    expect(parseLiveNumbers({ codeforces: { ...FRESH, solved: null } }).codeforces.solved).toBeNull();
  });

  it('rejects zeros, gaps and dates that are not dates, naming the field', () => {
    expect(() => parseLiveNumbers({ codeforces: { ...FRESH, contests: 0 } })).toThrow(/contests/);
    expect(() => parseLiveNumbers({ codeforces: { ...FRESH, solved: 0 } })).toThrow(/solved/);
    expect(() => parseLiveNumbers({ codeforces: { ...FRESH, fetchedAt: 'yesterday' } })).toThrow(/fetchedAt/);
    expect(() => parseLiveNumbers({ codeforces: { ...FRESH, maxRank: 'Expert' } })).toThrow(/maxRank/);
    expect(() => parseLiveNumbers({})).toThrow(/codeforces/);
    expect(() => parseLiveNumbers(null)).toThrow();
  });

  // No rule the API allows gives the profile's "solved for all time" (670 on 23 Dec 2026, against 648 by
  // contest and letter, 645 by name and 668 attempted), so the site leaves the solved count out.
  it('leaves the solved count out, as no count from the API matches the profile', () => {
    expect(SOLVED_RULE).toBeNull();
  });

  it('passes the committed cache, which the build falls back to, with a solved count only if the site counts one', () => {
    const committed: unknown = JSON.parse(readFileSync(new URL('../../src/data/live-numbers.json', import.meta.url), 'utf8'));
    const { codeforces } = parseLiveNumbers(committed);
    expect(codeforces.handle).toBe(CODEFORCES_HANDLE);
    expect(codeforces.maxRating).toBeGreaterThanOrEqual(codeforces.rating);
    expect(codeforces.solved === null).toBe(SOLVED_RULE === null);
  });

  // The workflow fetches into .cache/ before the unit tests, which hold the numbers it builds with to the same checks.
  const fetched = new URL('../../.cache/live-numbers.json', import.meta.url);
  it.runIf(existsSync(fetched))('passes the numbers this run fetched, which the build is about to use', () => {
    const { codeforces } = parseLiveNumbers(JSON.parse(readFileSync(fetched, 'utf8')));
    expect(codeforces.handle).toBe(CODEFORCES_HANDLE);
    expect(codeforces.maxRating).toBeGreaterThanOrEqual(codeforces.rating);
    expect(codeforces.solved === null).toBe(SOLVED_RULE === null);
  });
});

describe('the words for a rank', () => {
  it('titles every Codeforces rank', () => {
    expect(rankTitle('expert')).toBe('Expert');
    expect(rankTitle('candidate master')).toBe('Candidate Master');
    expect(CODEFORCES_RANKS.map(rankTitle)).toContain('Legendary Grandmaster');
  });

  it('has a short form for the long ones, as Codeforces players write them', () => {
    expect(rankShort('international grandmaster')).toBe('IGM');
    expect(rankShort('candidate master')).toBe('CM');
    expect(rankShort('expert')).toBe('Expert');
    for (const rank of CODEFORCES_RANKS) expect(rankShort(rank).length, rank).toBeLessThanOrEqual(rankTitle(rank).length);
  });
});

describe('the Codeforces achievement', () => {
  const text = (parts: readonly (string | number)[]) => parts.join('');

  it('is titled with the best rank', () => {
    expect(codeforcesTitle(FRESH)).toBe('Codeforces Expert');
    expect(codeforcesTitle({ ...FRESH, maxRank: 'candidate master' })).toBe('Codeforces Candidate Master');
  });

  it('leads with the best rating, then the current one, the solved problems and the rated contests', () => {
    const parts = codeforcesDetail({ ...FRESH, solved: 648 });
    expect(parts.filter((part) => typeof part === 'number')).toEqual([1683, 1579, 648, 28]);
    expect(text(parts)).toBe(
      'Maximum rating 1683, Expert. Now 1579, Specialist. Solved 648 problems and took part in 28 rated contests. Handle Asish_Uchiha.',
    );
  });

  it('leaves the solved problems out when they are not counted', () => {
    expect(text(codeforcesDetail({ ...FRESH, solved: null }))).toBe(
      'Maximum rating 1683, Expert. Now 1579, Specialist. Took part in 28 rated contests. Handle Asish_Uchiha.',
    );
  });

  it('counts one of a thing as one', () => {
    expect(text(codeforcesDetail({ ...FRESH, solved: 1, contests: 1 }))).toContain('Solved 1 problem and took part in 1 rated contest.');
  });
});

describe('formatAsOf', () => {
  it('shows the day the numbers were fetched, in UTC', () => {
    expect(formatAsOf('2026-12-23T00:30:00Z')).toBe('23 Dec 2026');
    expect(formatAsOf('2027-01-05T23:59:59Z')).toBe('5 Jan 2027');
  });

  it('rejects a date it cannot read', () => {
    expect(() => formatAsOf('soon')).toThrow(/date/);
  });
});
