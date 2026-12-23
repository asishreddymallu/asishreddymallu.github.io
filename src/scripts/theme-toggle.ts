/**
 * The theme switch, for the top bar and the desk lamp (DESIGN.md §5, "Theme").
 * Pressing either spreads the new theme from that control as a growing circle,
 * a view transition (the circle is src/lib/theme-wipe.ts, drawn by base.css).
 * Inside the transition the desk scene draws its new lighting and says so
 * (desk-theme-event.ts), so the wipe never shows the new colours over the old
 * lighting. Where the browser has no view transitions, or motion is reduced,
 * the theme swaps at once. The system's setting is followed, without a wipe,
 * until the visitor makes a choice.
 */
import { nextTheme, parseTheme, THEME_STORAGE_KEY, type Theme } from '../lib/theme';
import { shouldWipe, WIPE_CLASS, wipeOrigin, wipeVars } from '../lib/theme-wipe';
import { DESK_THEME_DRAWN_EVENT } from './desk-theme-event';

/** The longest the wipe waits for the scene: it draws in the task that changes the theme, so this only guards a scene that never answers. */
const SCENE_WAIT_MS = 150;

const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function currentTheme(): Theme {
  return parseTheme(root.dataset['theme']) ?? 'light';
}

const toggles = [...document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')];
/** The theme the latest press chose, which the page reaches inside its transition: a quick second press flips back from it. */
let chosen = currentTheme();
/** The wipe that is playing, if any. */
let wipe: ViewTransition | null = null;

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

/**
 * Resolves once the desk scene has drawn the theme just applied, or at once where there is no live
 * scene: none was started, or the page is on the shelf, where the scene is hidden and draws nothing.
 */
function sceneDrawn(): Promise<void> {
  const stage = document.querySelector<HTMLElement>('[data-desk]');
  const onDesk = document.documentElement.dataset['deskMode'] === 'desk';
  if (!onDesk || stage?.dataset['deskState'] !== 'ready') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      document.removeEventListener(DESK_THEME_DRAWN_EVENT, done);
      resolve();
    };
    const timer = setTimeout(done, SCENE_WAIT_MS);
    document.addEventListener(DESK_THEME_DRAWN_EVENT, done);
  });
}

/** Switches to `theme` with a circle spreading from `source`, and lets go of the wipe's properties when it is over. */
function wipeTo(theme: Theme, source: HTMLElement): void {
  // A second press while a wipe plays: that one jumps to its end, and this one starts from the control.
  wipe?.skipTransition();
  const vars = wipeVars(wipeOrigin(source.getBoundingClientRect()), { width: innerWidth, height: innerHeight });
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.classList.add(WIPE_CLASS);
  const transition = document.startViewTransition(async () => {
    // Listening before the change, which the scene answers in a microtask.
    const drawn = sceneDrawn();
    applyTheme(theme);
    await drawn;
  });
  wipe = transition;
  const clear = () => {
    if (wipe !== transition) return;
    wipe = null;
    root.classList.remove(WIPE_CLASS);
    for (const name of Object.keys(vars)) root.style.removeProperty(name);
  };
  // A wipe cut short by the next press rejects `ready`; nothing waits on it.
  transition.ready.catch(() => undefined);
  transition.finished.then(clear, clear);
}

/** Makes `theme` the page's, with a wipe from `source` where the browser and the visitor's settings allow it. */
function change(theme: Theme, source: HTMLElement): void {
  save(theme);
  const supported = typeof document.startViewTransition === 'function';
  if (shouldWipe({ supported, reducedMotion: reducedMotion.matches })) wipeTo(theme, source);
  else applyTheme(theme);
}

showLampState(chosen);

for (const button of toggles) {
  button.addEventListener('click', () => {
    chosen = nextTheme(chosen);
    change(chosen, button);
  });
}

// Follow the system setting until the visitor makes a choice.
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
  if (readSaved()) return;
  chosen = event.matches ? 'dark' : 'light';
  applyTheme(chosen);
});
