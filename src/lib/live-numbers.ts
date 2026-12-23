/**
 * The live numbers (DESIGN.md §1): Codeforces' best and current rating and
 * rank, the rated contests and the problems solved. They are fetched at build
 * time (live-numbers-fetch.ts) and kept in src/data/live-numbers.json, which
 * the build falls back to when a fetch fails. Every number is checked here
 * before it is kept or shown, so the page never shows a 0 or a made-up value.
 * Plain functions with no Node or DOM, shared by the build, the scene and the tests.
 */

export const CODEFORCES_HANDLE = 'Asish_Uchiha';

/** Codeforces' ranks, lowest first, as its API writes them. */
export const CODEFORCES_RANKS = [
  'newbie',
  'pupil',
  'specialist',
  'expert',
  'candidate master',
  'master',
  'international master',
  'grandmaster',
  'international grandmaster',
  'legendary grandmaster',
] as const;
export type CodeforcesRank = (typeof CODEFORCES_RANKS)[number];

/** How players shorten the long ranks; the rest are short enough as they are. */
const SHORT_RANKS: Partial<Record<CodeforcesRank, string>> = {
  'candidate master': 'CM',
  'international master': 'IM',
  'international grandmaster': 'IGM',
  'legendary grandmaster': 'LGM',
};

/** No one has been rated this high; a rating at or above it is a bad answer. */
const RATING_CEILING = 5000;

export interface CodeforcesNumbers {
  readonly handle: string;
  readonly rating: number;
  readonly rank: CodeforcesRank;
  readonly maxRating: number;
  readonly maxRank: CodeforcesRank;
  /** Problems with an accepted submission; null when they are not counted (SOLVED_RULE). */
  readonly solved: number | null;
  /** Rated contests taken part in. */
  readonly contests: number;
  /** When the numbers were fetched, as an ISO 8601 date and time in UTC. */
  readonly fetchedAt: string;
}

export interface LiveNumbers {
  readonly codeforces: CodeforcesNumbers;
}

/**
 * How solved problems are told apart: by contest and letter, or by name, so
 * a problem set in both a Div. 1 and a Div. 2 round counts once.
 */
export type SolvedRule = 'problem' | 'name';
/**
 * The count the site shows; null leaves the solved problems out, and they
 * are not fetched. Null, as neither rule, nor any other the API allows, gives
 * the profile's "solved for all time": 670 on 23 Dec 2026, against 648 by
 * contest and letter, 645 by name and 668 problems attempted.
 */
export const SOLVED_RULE: SolvedRule | null = null;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isRank = (value: unknown): value is CodeforcesRank =>
  typeof value === 'string' && (CODEFORCES_RANKS as readonly string[]).includes(value);

/** A whole number from 1 up to (not including) `ceiling`, or an error naming `field`. */
function count(value: unknown, field: string, ceiling = Number.POSITIVE_INFINITY): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value >= ceiling) {
    const below = Number.isFinite(ceiling) ? ` below ${ceiling}` : '';
    throw new Error(`${field} must be a whole number of 1 or more${below}, not ${JSON.stringify(value)}.`);
  }
  return value;
}

function rank(value: unknown, field: string): CodeforcesRank {
  if (!isRank(value)) throw new Error(`${field} must be a Codeforces rank, not ${JSON.stringify(value)}.`);
  return value;
}

function date(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(`${field} must be an ISO 8601 date, not ${JSON.stringify(value)}.`);
  }
  return value;
}

/** What the notes and the achievement show: the numbers, without whose they are or when they were fetched. */
export type CodeforcesStanding = Omit<CodeforcesNumbers, 'handle' | 'fetchedAt'>;

/** `value` checked as a standing, with every error naming its field. */
export function parseStanding(value: unknown): CodeforcesStanding {
  if (!isRecord(value)) throw new Error('The numbers must be an object.');
  const standing: CodeforcesStanding = {
    rating: count(value.rating, 'rating', RATING_CEILING),
    rank: rank(value.rank, 'rank'),
    maxRating: count(value.maxRating, 'maxRating', RATING_CEILING),
    maxRank: rank(value.maxRank, 'maxRank'),
    solved: value.solved === null ? null : count(value.solved, 'solved'),
    contests: count(value.contests, 'contests'),
  };
  if (standing.maxRating < standing.rating) {
    throw new Error(`The best rating (maxRating ${standing.maxRating}) is below the current one (${standing.rating}).`);
  }
  return standing;
}

/** `value` checked as the numbers the site keeps, with every error naming its field. */
function checkCodeforces(value: unknown): CodeforcesNumbers {
  if (!isRecord(value)) throw new Error('codeforces must be an object of numbers.');
  if (value.handle !== CODEFORCES_HANDLE) {
    throw new Error(`handle must be ${CODEFORCES_HANDLE}, not ${JSON.stringify(value.handle)}.`);
  }
  return { handle: CODEFORCES_HANDLE, ...parseStanding(value), fetchedAt: date(value.fetchedAt, 'fetchedAt') };
}

/** The live numbers as the cache or a fetch wrote them, checked; throws naming what is wrong. */
export function parseLiveNumbers(value: unknown): LiveNumbers {
  if (!isRecord(value)) throw new Error('The live numbers must be an object.');
  if (!('codeforces' in value)) throw new Error('The live numbers have no codeforces numbers.');
  return { codeforces: checkCodeforces(value.codeforces) };
}

/** The `result` of an API answer, or an error naming the method and what the API said. */
function resultOf(method: string, answer: unknown): unknown {
  if (!isRecord(answer)) throw new Error(`${method}: the answer is not the API's JSON.`);
  if (answer.status !== 'OK') {
    throw new Error(`${method}: ${typeof answer.comment === 'string' ? answer.comment : 'the API did not answer OK'}.`);
  }
  if (!('result' in answer)) throw new Error(`${method}: the answer has no result.`);
  return answer.result;
}

/**
 * Problems with an accepted submission among `submissions`, user.status's
 * result, each counted once by `rule`. A problem with no contest (gym or
 * acmsguru) is told apart by its problem set and name.
 */
export function countSolved(submissions: unknown, rule: SolvedRule): number {
  if (!Array.isArray(submissions)) throw new Error('The submissions must be a list.');
  const solved = new Set<string>();
  for (const submission of submissions as readonly unknown[]) {
    if (!isRecord(submission) || !isRecord(submission.problem)) throw new Error('A submission has no problem.');
    if (submission.verdict !== 'OK') continue;
    const { contestId, problemsetName, index, name } = submission.problem;
    const named = `${String(problemsetName ?? '')}:${String(name)}`;
    solved.add(rule === 'name' || contestId === undefined ? named : `${String(contestId)}${String(index)}`);
  }
  return solved.size;
}

/** What the API answered for user.info, user.rating and user.status (null when not asked). */
export interface CodeforcesAnswers {
  readonly info: unknown;
  readonly rating: unknown;
  readonly status: unknown;
}

/**
 * The numbers in the API's answers, fetched at `fetchedAt`, checked, the
 * solved problems told apart by `rule`; throws naming the call that was wrong.
 */
export function readCodeforces(
  { info, rating, status }: CodeforcesAnswers,
  fetchedAt: string,
  rule: SolvedRule = 'problem',
): CodeforcesNumbers {
  const users = resultOf('user.info', info);
  const user: unknown = Array.isArray(users) ? (users as readonly unknown[])[0] : undefined;
  if (!isRecord(user)) throw new Error('user.info: the answer has no user.');

  const contests = resultOf('user.rating', rating);
  if (!Array.isArray(contests)) throw new Error('user.rating: the result is not a list of contests.');
  if (contests.length === 0) throw new Error('user.rating: no rated contests, which would show a 0.');

  let solved: number | null = null;
  if (status !== null) {
    solved = countSolved(resultOf('user.status', status), rule);
    if (solved === 0) throw new Error('user.status: no solved problems, which would show a 0.');
  }

  return checkCodeforces({
    handle: user.handle,
    rating: user.rating,
    rank: user.rank,
    maxRating: user.maxRating,
    maxRank: user.maxRank,
    solved,
    contests: contests.length,
    fetchedAt,
  });
}

/** "Candidate Master" for 'candidate master'. */
export function rankTitle(rank: CodeforcesRank): string {
  return rank.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** "CM" for 'candidate master'; a short rank as it is titled. */
export function rankShort(rank: CodeforcesRank): string {
  return SHORT_RANKS[rank] ?? rankTitle(rank);
}

const plural = (amount: number, one: string, many: string): string => (amount === 1 ? one : many);

/** The Codeforces achievement's title: "Codeforces Expert", named for the best rank. */
export function codeforcesTitle({ maxRank }: Pick<CodeforcesNumbers, 'maxRank'>): string {
  return `Codeforces ${rankTitle(maxRank)}`;
}

/**
 * The Codeforces achievement's line, the best rating first: words, with
 * each number kept apart so the page can roll it (Achievements.astro).
 */
export function codeforcesDetail(numbers: CodeforcesNumbers): (string | number)[] {
  const { maxRating, maxRank, rating, rank: now, solved, contests, handle } = numbers;
  const rated = plural(contests, ' rated contest.', ' rated contests.');
  const took =
    solved === null
      ? [' Took part in ', contests, rated]
      : [' Solved ', solved, plural(solved, ' problem and took part in ', ' problems and took part in '), contests, rated];
  return [
    'Maximum rating ',
    maxRating,
    `, ${rankTitle(maxRank)}. Now `,
    rating,
    `, ${rankTitle(now)}.`,
    ...took,
    ` Handle ${handle}.`,
  ];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "23 Dec 2026": the day `iso` falls on in UTC, the same on every machine that builds the site. */
export function formatAsOf(iso: string): string {
  const when = new Date(date(iso, 'The date'));
  return `${when.getUTCDate()} ${MONTHS[when.getUTCMonth()] ?? ''} ${when.getUTCFullYear()}`;
}
