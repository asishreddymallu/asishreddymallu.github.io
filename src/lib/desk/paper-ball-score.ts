/**
 * The paper ball's score (DESIGN.md §1): baskets in a row, said in words by
 * the bin. A miss says so and starts the count again. Kept for the visit only.
 */

export type Outcome = 'in' | 'missed';

export interface Streak {
  /** Baskets since the last miss. */
  readonly inARow: number;
  /** How the last throw ended, or null before the first. */
  readonly last: Outcome | null;
}

export const NO_STREAK: Streak = { inARow: 0, last: null };

/** The streak after a throw that ended `outcome`. */
export function scored(streak: Streak, outcome: Outcome): Streak {
  return { inARow: outcome === 'in' ? streak.inARow + 1 : 0, last: outcome };
}

export interface StreakText {
  /** What the chip says: empty before the first throw. */
  readonly text: string;
  /** The number in it, which rolls as it changes, or null where it has none. */
  readonly count: string | null;
}

export function streakText({ inARow, last }: Streak): StreakText {
  if (last === null) return { text: '', count: null };
  if (last === 'missed') return { text: 'Missed', count: null };
  if (inARow === 1) return { text: 'In the bin', count: null };
  return { text: `${inARow} in a row`, count: String(inARow) };
}
