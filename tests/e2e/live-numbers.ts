/**
 * The live numbers the e2e build shows: the committed cache,
 * src/data/live-numbers.json, as no LIVE_NUMBERS_FILE is set
 * (src/lib/astro/live-numbers.ts). The specs read them from there, so
 * refreshing the numbers (`npm run numbers`) never breaks a spec.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLiveNumbers, type CodeforcesNumbers } from '../../src/lib/live-numbers';

export const CODEFORCES: CodeforcesNumbers = parseLiveNumbers(
  JSON.parse(readFileSync(join(process.cwd(), 'src/data/live-numbers.json'), 'utf8')),
).codeforces;
