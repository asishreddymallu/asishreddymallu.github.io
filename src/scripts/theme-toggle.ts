/**
 * Plain theme toggle for the Quick view. The lamp's ink wipe comes with the
 * desk (Phase 6); until then transitions are switched off while switching.
 */
import { nextTheme, parseTheme, THEME_STORAGE_KEY, type Theme } from '../lib/theme';

const root = document.documentElement;

function currentTheme(): Theme {
  return parseTheme(root.dataset['theme']) ?? 'light';
}

function applyTheme(theme: Theme): void {
  root.classList.add('theme-switching');
  root.dataset['theme'] = theme;
  // Flush styles so the no-transition rule covers this change, then lift it.
  getComputedStyle(root).color;
  requestAnimationFrame(() => root.classList.remove('theme-switching'));
}

function readSaved(): Theme | null {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null; // Storage blocked: behave as if nothing was saved.
  }
}

function save(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked (e.g. some private modes): the choice lasts for this page only.
  }
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')) {
  button.addEventListener('click', () => {
    const theme = nextTheme(currentTheme());
    applyTheme(theme);
    save(theme);
  });
}

// Follow the system setting until the visitor makes a choice.
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
  if (!readSaved()) applyTheme(event.matches ? 'dark' : 'light');
});
