import { describe, expect, it } from 'vitest';
import { nextTheme, parseTheme, resolveTheme } from '../../src/lib/theme';

describe('parseTheme', () => {
  it('accepts the two known themes', () => {
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });

  it('rejects anything else, including tampered storage', () => {
    expect(parseTheme(null)).toBeNull();
    expect(parseTheme('')).toBeNull();
    expect(parseTheme('Dark')).toBeNull();
    expect(parseTheme('<script>')).toBeNull();
  });
});

describe('resolveTheme', () => {
  it('prefers the saved choice', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('falls back to the system preference', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
    expect(resolveTheme('garbage', true)).toBe('dark');
  });
});

describe('nextTheme', () => {
  it('flips between light and dark', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
  });
});
