import { describe, expect, it } from 'vitest';
import { NO_STREAK, scored, streakText, type Outcome } from '../../../src/lib/desk/paper-ball-score';

const after = (outcomes: readonly Outcome[]) => outcomes.reduce(scored, NO_STREAK);

describe('the streak', () => {
  it('says nothing before the first throw', () => {
    expect(streakText(NO_STREAK)).toEqual({ text: '', count: null });
  });

  it('counts baskets in a row: "In the bin", then "2 in a row", "3 in a row"', () => {
    expect(streakText(after(['in']))).toEqual({ text: 'In the bin', count: null });
    expect(streakText(after(['in', 'in']))).toEqual({ text: '2 in a row', count: '2' });
    expect(streakText(after(['in', 'in', 'in']))).toEqual({ text: '3 in a row', count: '3' });
    expect(after(Array.from({ length: 12 }, (): Outcome => 'in')).inARow).toBe(12);
  });

  it('says "Missed" on a miss and starts again from none', () => {
    const missed = after(['in', 'in', 'missed']);
    expect(missed.inARow).toBe(0);
    expect(streakText(missed)).toEqual({ text: 'Missed', count: null });
    expect(streakText(scored(missed, 'in'))).toEqual({ text: 'In the bin', count: null });
  });

  it('never changes the streak it was given', () => {
    const one = after(['in']);
    scored(one, 'in');
    expect(one).toEqual({ inARow: 1, last: 'in' });
  });
});
