/**
 * The live numbers the build shows (src/lib/live-numbers.ts). On GitHub
 * Actions the deploy workflow fetches them for each build and names the
 * file in LIVE_NUMBERS_FILE, after the unit tests have checked it; anywhere
 * else, or if that file is missing or wrong, the build shows the committed
 * cache, the numbers the desk's posters were drawn with. It never fails the
 * build. Covered by the e2e tests, as the rest of this folder is.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import committed from '../../data/live-numbers.json';
import { parseLiveNumbers, type LiveNumbers } from '../live-numbers';

const cached = parseLiveNumbers(committed);

/** The committed cache: what the desk's posters show, and the scene's first frame with them. */
export function posterNumbers(): LiveNumbers {
  return cached;
}

/** The freshest numbers this build has: the fetched file if it is there and passes, else the cache. */
export function liveNumbers(): LiveNumbers {
  const file = process.env.LIVE_NUMBERS_FILE;
  if (file === undefined || file === '') return cached;
  try {
    return parseLiveNumbers(JSON.parse(readFileSync(resolve(file), 'utf8')));
  } catch (error) {
    console.warn(`Live numbers: kept the cached ones, as ${file} could not be used: ${error instanceof Error ? error.message : String(error)}`);
    return cached;
  }
}
