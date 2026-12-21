/**
 * Plain theme toggle for the top bar and the desk lamp. The lamp's ink wipe
 * comes in Phase 6; until then transitions are switched off while switching.
 */
import { nextTheme, parseTheme, THEME_STORAGE_KEY, type Theme } from '../lib/theme';

const root = document.documentElement;

function currentTheme(): Theme {
  return parseTheme(root.dataset['theme']) ?? 'light';
}

const toggles = [...document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')];

/** The desk lamp is a pressed toggle: on (pressed) at night, off by day. */
function showLampState(theme: Theme): void {
  for (const toggle of toggles) {
    if (toggle.hasAttribute('aria-pressed')) toggle.setAttribute('aria-pressed', String(theme === 'dark'));
  }
}

function applyTheme(theme: Theme): void {
  root.classList.add('theme-switching');
  root.dataset['theme'] = theme;
  showLampState(theme);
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

showLampState(currentTheme());

for (const button of toggles) {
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
