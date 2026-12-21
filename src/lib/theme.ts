export type Theme = 'light' | 'dark';

/** Both themes, day first. */
export const THEMES: readonly Theme[] = ['light', 'dark'];

/** localStorage key. The inline no-flash script in BaseLayout uses the same key. */
export const THEME_STORAGE_KEY = 'theme';

export function parseTheme(value: unknown): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

/** The saved choice wins; otherwise follow the system setting. */
export function resolveTheme(stored: unknown, prefersDark: boolean): Theme {
  return parseTheme(stored) ?? (prefersDark ? 'dark' : 'light');
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'light' ? 'dark' : 'light';
}
