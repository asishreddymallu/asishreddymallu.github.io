/**
 * Fetches the live numbers from the Codeforces API (src/lib/live-numbers-fetch.ts).
 *
 *   npm run numbers                                 refresh the committed cache, src/data/live-numbers.json,
 *                                                   then run `npm run posters` so the desk's posters match it
 *   node scripts/fetch-live-numbers.mjs --out FILE  write the numbers this build uses to FILE (the deploy
 *                                                   workflow), leaving the committed cache as it is
 *
 * It never fails for want of an answer: when a call fails, or an answer would show a 0, it keeps the
 * cached numbers, with their date, and says why (as a warning on GitHub Actions).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { defaultFetchOptions, refreshNumbers } from '../src/lib/live-numbers-fetch.ts';
import { parseLiveNumbers } from '../src/lib/live-numbers.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cachePath = join(root, 'src/data/live-numbers.json');

const { values } = parseArgs({ options: { out: { type: 'string' } } });
const outPath = values.out === undefined ? cachePath : resolve(values.out);

const cached = parseLiveNumbers(JSON.parse(await readFile(cachePath, 'utf8')));
const refreshed = await refreshNumbers(cached, defaultFetchOptions());
const { codeforces } = refreshed.numbers;

if (refreshed.fresh) {
  console.info(
    `Live numbers: max ${codeforces.maxRating} ${codeforces.maxRank}, now ${codeforces.rating} ${codeforces.rank}, ` +
      `${codeforces.solved ?? 'uncounted'} solved, ${codeforces.contests} rated contests.`,
  );
} else {
  const kept = `Kept the cached numbers from ${codeforces.fetchedAt}: ${refreshed.reason}`;
  console.warn(process.env.GITHUB_ACTIONS === 'true' ? `::warning title=Live numbers::${kept}` : kept);
}

if (refreshed.fresh || outPath !== cachePath) {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(refreshed.numbers, null, 2)}\n`);
  console.info(`Wrote ${outPath}.`);
}
