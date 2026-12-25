/**
 * What the desk does when a button over an object is pointed at or focused. It
 * shows the object's label, the first one after a short wait and the rest at
 * once (CLAUDE.md), or at once for keyboard focus; and it tells the 3D scene,
 * which lifts the object and lights it, through DESK_HOVER_EVENT on the stage.
 * The label can be dismissed with Escape and stays open while the pointer is
 * on it (WCAG 1.4.13). An open panel covers the desk, so nothing is hovered
 * under it.
 */
import { placeTooltip } from '../lib/desk/tooltip-place';
import { closeTooltip, COLD, openTooltip, tooltipDelay, type TooltipState } from '../lib/desk/tooltip-timing';
import { WIPE_CLASS } from '../lib/theme-wipe';
import { DESK_PANEL_EVENT } from './desk-panel-event';
import { DESK_SIZE_EVENT } from './desk-stops';

export const DESK_HOVER_EVENT = 'desk:hover';

/** How long after a wipe the browser has to say what the pointer is over, before `:hover` is read instead. */
const HOVER_SETTLE_MS = 150;

export interface DeskHover {
  /** The stop's index in DESK_STOPS. */
  readonly stop: number;
  /** Focus has no pointer to follow, so the scene lights the object's middle. */
  readonly by: 'pointer' | 'focus';
}

const HOVER_KEY = 'deskHover';

/** The stop hovered now, for a scene that mounts while the pointer is already over one. */
export function readHover(stage: HTMLElement): DeskHover | null {
  const [stop, by] = (stage.dataset[HOVER_KEY] ?? '').split(' ');
  if (stop === undefined || stop === '' || (by !== 'pointer' && by !== 'focus')) return null;
  return { stop: Number(stop), by };
}

function stopIndex(link: HTMLElement): number {
  return Number(link.dataset['stop']);
}

/**
 * The lamp's ink wipe is a view transition, which covers the page while it plays: the browser
 * tells the pointer it left whatever it was over, and that it came back about 30 ms after the
 * wipe is gone, which replayed the hover (the label closing and opening, the object dropping
 * and lifting). The hover is held as it is while the wipe plays; after it, `settle` is told
 * what the pointer is over once: the target of the browser's first pointerover, or, where none
 * comes (the pointer left the window, or there is none), what matches `:hover` a little later.
 */
function followWipes(settle: (under: Element | null) => void): { running: () => boolean } {
  const root = document.documentElement;
  let running = root.classList.contains(WIPE_CLASS);
  let fallback = 0;
  const done = (under: Element | null) => {
    window.clearTimeout(fallback);
    document.removeEventListener('pointerover', onOver, true);
    settle(under);
  };
  const onOver = (event: PointerEvent) => done(event.target instanceof Element ? event.target : null);
  new MutationObserver(() => {
    const now = root.classList.contains(WIPE_CLASS);
    if (now === running) return;
    running = now;
    window.clearTimeout(fallback);
    document.removeEventListener('pointerover', onOver, true);
    if (running) return;
    document.addEventListener('pointerover', onOver, true);
    fallback = window.setTimeout(() => done([...document.querySelectorAll(':hover')].at(-1) ?? null), HOVER_SETTLE_MS);
  }).observe(root, { attributes: true, attributeFilter: ['class'] });
  return { running: () => running };
}

export function watchDeskHover(stage: HTMLElement): void {
  const tip = stage.querySelector<HTMLElement>('[data-desk-tip]');
  const links = [...stage.querySelectorAll<HTMLElement>('[data-stop]')];
  if (!tip) return;
  let pointed: HTMLElement | null = null;
  let focused: HTMLElement | null = null;
  let timing: TooltipState = COLD;
  let wait = 0;

  const announce = () => {
    const link = pointed ?? focused;
    const hover: DeskHover | null = link ? { stop: stopIndex(link), by: link === pointed ? 'pointer' : 'focus' } : null;
    if (hover) stage.dataset[HOVER_KEY] = `${hover.stop} ${hover.by}`;
    else delete stage.dataset[HOVER_KEY];
    stage.dispatchEvent(new CustomEvent<DeskHover | null>(DESK_HOVER_EVENT, { detail: hover }));
  };

  const textOf = (link: HTMLElement) => (link.textContent ?? '').trim();

  /** Puts the label beside `link`'s object, on the side with room for it. */
  const placeBeside = (link: HTMLElement) => {
    const box = stage.getBoundingClientRect();
    const target = link.getBoundingClientRect();
    const place = placeTooltip(
      {
        left: target.left - box.left,
        top: target.top - box.top,
        right: target.right - box.left,
        bottom: target.bottom - box.top,
      },
      { width: tip.offsetWidth, height: tip.offsetHeight },
      box,
    );
    tip.style.left = `${place.left}px`;
    tip.style.top = `${place.top}px`;
    tip.style.setProperty('--origin-x', `${place.originX}px`);
    tip.dataset['side'] = place.side;
  };

  const show = (link: HTMLElement) => {
    tip.textContent = textOf(link);
    placeBeside(link);
    tip.dataset['open'] = '';
    timing = openTooltip();
  };

  const hide = () => {
    window.clearTimeout(wait);
    if (!('open' in tip.dataset)) return;
    delete tip.dataset['open'];
    timing = closeTooltip(performance.now());
  };

  const refresh = () => {
    announce();
    window.clearTimeout(wait);
    const link = pointed ?? focused;
    if (!link) {
      hide();
      return;
    }
    const delay = link === focused && link !== pointed ? 0 : tooltipDelay(timing, performance.now());
    if (delay === 0) show(link);
    else wait = window.setTimeout(() => show(link), delay);
  };

  const wipe = followWipes((under) => {
    // The browser's own word on what the pointer is over, now the wipe is gone: the label keeps its link.
    const now = under !== null && tip.contains(under) ? pointed : (links.find((link) => under && link.contains(under)) ?? null);
    if (now === pointed) return;
    pointed = now;
    refresh();
  });

  for (const link of links) {
    link.addEventListener('pointerenter', () => {
      // Back from the label, or the pointer found again after a wipe: nothing has changed.
      if (wipe.running() || pointed === link) return;
      pointed = link;
      refresh();
    });
    link.addEventListener('pointerleave', (event) => {
      // Moving onto the label keeps it open.
      if (wipe.running() || event.relatedTarget === tip) return;
      pointed = null;
      refresh();
    });
    link.addEventListener('focus', () => {
      // A click focuses a link too; only keyboard focus shows its label.
      focused = link.matches(':focus-visible') ? link : null;
      refresh();
    });
    link.addEventListener('blur', () => {
      focused = null;
      refresh();
    });
  }
  tip.addEventListener('pointerleave', (event) => {
    if (wipe.running() || (pointed && event.relatedTarget === pointed)) return;
    pointed = null;
    refresh();
  });
  // The pointer stays over the object it clicked until it moves, but the panel now covers it.
  stage.addEventListener(DESK_PANEL_EVENT, (event) => {
    if ((event as CustomEvent<number | null>).detail === null) return;
    pointed = null;
    focused = null;
    refresh();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  // The stage changed size and its objects moved: an open label goes with its object, and a closed
  // one lets go of the place a wider stage had for it. The paper ball's label (paper-ball-throw.ts)
  // shares the element and follows its own button.
  stage.addEventListener(DESK_SIZE_EVENT, () => {
    const link = pointed ?? focused;
    if (!('open' in tip.dataset)) {
      tip.style.removeProperty('left');
      tip.style.removeProperty('top');
    } else if (link && tip.textContent === textOf(link)) placeBeside(link);
  });
}
