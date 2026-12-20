import { describe, expect, it } from 'vitest';
import { formatMonth, formatPeriod } from '../../src/lib/dates';

describe('formatMonth', () => {
  it('shows a bare year as is', () => {
    expect(formatMonth('2026')).toBe('2026');
  });

  it('shows a year-month as a short month and year', () => {
    expect(formatMonth('2026-12')).toBe('Dec 2026');
    expect(formatMonth('2026-01')).toBe('Jan 2026');
  });

  it('rejects anything that is not YYYY or YYYY-MM', () => {
    expect(() => formatMonth('2026-13')).toThrow(/YYYY/);
    expect(() => formatMonth('Dec 2026')).toThrow(/YYYY/);
  });
});

describe('formatPeriod', () => {
  it('shows a single point in time', () => {
    expect(formatPeriod({ start: '2026-12' })).toBe('Dec 2026');
  });

  it('joins a range with "to" (no dashes in UI copy)', () => {
    expect(formatPeriod({ start: '2026-01', end: '2026-03' })).toBe('Jan 2026 to Mar 2026');
  });

  it('marks an expected end date', () => {
    expect(formatPeriod({ start: '2025', end: '2029', expected: true })).toBe(
      '2025 to 2029 (expected)',
    );
  });

  it('collapses a range that starts and ends together', () => {
    expect(formatPeriod({ start: '2026', end: '2026' })).toBe('2026');
  });
});
