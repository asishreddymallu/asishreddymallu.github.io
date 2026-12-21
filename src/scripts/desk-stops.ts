/**
 * Puts each desk link over its objects, with the framing the scene's camera
 * uses, and again whenever the stage changes size. The links are the desk's
 * only input surface: the canvas under them never takes the pointer. The
 * poster under the scene moves with it, so its objects sit under the links too.
 */
import { deskCamera, project, rectArea, stopRect, type CameraPose, type Rect, type Stage } from '../lib/desk/framing';
import { DESK_STOPS, LAMP_LIGHT, type DeskStop } from '../lib/desk/layout';
import { posterFit, posterKind } from '../lib/desk/poster';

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

function place(stage: HTMLElement, nav: HTMLElement, links: readonly HTMLElement[]): void {
  const { width, height } = stage.getBoundingClientRect();
  if (width === 0 || height === 0) return;
  const size = { width, height };
  const camera = deskCamera(size);
  placePoster(stage, size, camera);
  const placed = links.map((link) => ({ link, rect: stopRect(stopFor(link), camera, size) }));
  // The lamp's pool of light at night is centred on its bulb.
  const bulb = project(LAMP_LIGHT.bulb, camera, size);
  stage.style.setProperty('--lamp-x', `${bulb.x}px`);
  stage.style.setProperty('--lamp-y', `${bulb.y}px`);
  // Smaller targets stack above larger ones, so an object inside another's box stays reachable.
  [...placed]
    .sort((a, b) => rectArea(b.rect) - rectArea(a.rect))
    .forEach(({ link, rect }, layer) => setRect(link, rect, layer + 1));
  nav.dataset['placed'] = '';
}

export function placeDeskStops(stage: HTMLElement): void {
  const nav = stage.querySelector<HTMLElement>('[data-desk-stops]');
  if (!nav) return;
  const links = [...nav.querySelectorAll<HTMLElement>('[data-stop]')];
  new ResizeObserver(() => place(stage, nav, links)).observe(stage);
}
