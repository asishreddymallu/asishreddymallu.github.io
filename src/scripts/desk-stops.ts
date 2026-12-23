/**
 * Puts each desk link over its objects, with the framing the scene's camera
 * uses, and again whenever the stage changes size. The links are the desk's
 * only input surface: the canvas under them never takes the pointer. The
 * poster under the scene moves with it, so its objects sit under the links too,
 * and so does the screen's idle glow, laid over the drawn screen.
 * Each time, it tells the scene the size it placed them for (DESK_SIZE_EVENT),
 * so the camera is framed for that same size and the links stay on what it draws.
 */
import {
  deskCamera,
  project,
  rectArea,
  screenPolygon,
  stopRect,
  type CameraPose,
  type Rect,
  type Stage,
} from '../lib/desk/framing';
import { DESK_STOPS, LAMP_LIGHT, type DeskStop } from '../lib/desk/layout';
import { currentDeskMode, DESK_MODE_EVENT } from './desk-mode-watch';
import { posterFit, posterKind } from '../lib/desk/poster';

/** Dispatched on the stage, with its size, each time the links are placed. */
export const DESK_SIZE_EVENT = 'desk:size';

/** The stage's size in CSS pixels, or null while it has none. */
export function stageSize(stage: HTMLElement): Stage | null {
  const { width, height } = stage.getBoundingClientRect();
  return width > 0 && height > 0 ? { width, height } : null;
}

function stopFor(link: HTMLElement): DeskStop {
  const stop = DESK_STOPS[Number(link.dataset['stop'])];
  if (!stop) throw new Error(`No desk stop "${link.dataset['stop']}".`);
  return stop;
}

function setRect(link: HTMLElement, { left, top, right, bottom }: Rect, layer: number): void {
  link.style.setProperty('--left', `${left}px`);
  link.style.setProperty('--top', `${top}px`);
  link.style.setProperty('--width', `${right - left}px`);
  link.style.setProperty('--height', `${bottom - top}px`);
  link.style.setProperty('--layer', String(layer));
}

/** Shows the poster for the stage's shape (the head script's guess until now), where the scene will draw. */
function placePoster(stage: HTMLElement, size: Stage, camera: CameraPose): void {
  const kind = posterKind(size);
  document.documentElement.dataset['deskPosterKind'] = kind;
  const { width, left, top } = posterFit(kind, size, camera);
  stage.style.setProperty('--poster-size', `${width}px auto`);
  stage.style.setProperty('--poster-position', `${left}px ${top}px`);
}

/** Lays the screen's idle glow (src/lib/desk/idle.ts) over the screen the scene draws. */
function placeGlow(glow: HTMLElement, size: Stage, camera: CameraPose): void {
  const corners = screenPolygon(camera, size).map(({ x, y }) => `${x}px ${y}px`);
  glow.style.clipPath = `polygon(${corners.join(', ')})`;
  glow.dataset['placed'] = '';
}

function place(stage: HTMLElement, nav: HTMLElement, links: readonly HTMLElement[], glow: HTMLElement | null): void {
  const size = stageSize(stage);
  if (!size) return;
  const camera = deskCamera(size);
  placePoster(stage, size, camera);
  if (glow) placeGlow(glow, size, camera);
  const placed = links.map((link) => ({ link, rect: stopRect(stopFor(link), camera, size) }));
  // The lamp's pool of light at night is centred where its light lands.
  const pool = project(LAMP_LIGHT.pool, camera, size);
  stage.style.setProperty('--lamp-x', `${pool.x}px`);
  stage.style.setProperty('--lamp-y', `${pool.y}px`);
  // Smaller targets stack above larger ones, so an object inside another's box stays reachable.
  [...placed]
    .sort((a, b) => rectArea(b.rect) - rectArea(a.rect))
    .forEach(({ link, rect }, layer) => setRect(link, rect, layer + 1));
  nav.dataset['placed'] = '';
  stage.dispatchEvent(new CustomEvent<Stage>(DESK_SIZE_EVENT, { detail: size }));
}

/**
 * Places the links now and whenever the stage changes size, while the page is in desk mode:
 * on the shelf the stage is only the hero, and the scene hidden under it must not be resized
 * or drawn for it. Placed again as the page comes back to the desk (desk-mode-watch.ts).
 */
export function placeDeskStops(stage: HTMLElement): void {
  const nav = stage.querySelector<HTMLElement>('[data-desk-stops]');
  if (!nav) return;
  const links = [...nav.querySelectorAll<HTMLElement>('[data-stop]')];
  const glow = stage.querySelector<HTMLElement>('[data-desk-glow]');
  const placeOnDesk = () => {
    if (currentDeskMode() === 'desk') place(stage, nav, links, glow);
  };
  new ResizeObserver(placeOnDesk).observe(stage);
  document.addEventListener(DESK_MODE_EVENT, placeOnDesk);
}
