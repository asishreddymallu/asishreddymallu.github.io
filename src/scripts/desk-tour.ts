/**
 * The guided tour (DESIGN.md §1 and §5). The "Take the tour" pill on the desk
 * opens a caption card (DeskTour.astro) and sends the camera to the laptop, the
 * notebook, the trophy shelf, the calendar and the bat and ball in turn, through
 * the same event and the same close-ups the panels use (desk-panel-event.ts).
 * The card sits in the column the object's panel would take (src/lib/tour.ts),
 * so "Open" grows that panel into the view the camera already has.
 *
 * Next, Back and the arrow keys step; Esc, Skip tour and Finish end it, and the
 * camera flies home and focus goes to the pill. Nothing advances by itself.
 * The page is held still and focus stays in the card while it is open. With
 * reduced motion the card comes and goes at once, and the scene cuts.
 */
import type { DeskMode } from '../lib/desk/capabilities';
import { PANEL_GROW_MS, PANEL_SHRINK_MS, type PanelId } from '../lib/desk/panels';
import { cardRect, moveTour, pillClear, TOUR_STEPS, tourControls, tourLabel, type TourMove } from '../lib/tour';
import { lockPage, unlockPage } from './desk-page-lock';
import { announcePanel, DESK_OPEN_PANEL_EVENT, readPanel, type DeskOpenRequest } from './desk-panel-event';
import { DESK_MODE_EVENT } from './desk-mode-watch';
import { DESK_SIZE_EVENT, stageSize } from './desk-stops';
import { jumpToTop } from './smooth-scroll';

/** The card grows from this scale and shrinks back to it, as the panel does (CLAUDE.md). */
const GROWN_FROM = 0.95;
/** A step's words slide in this far, from the direction of travel. */
const SLIDE_PX = 12;
const SLIDE_MS = 200;
/** The card's move to its next place, when the next object is on the other side. */
const MOVE_MS = 240;

interface Placed {
  readonly left: number;
  readonly top: number;
}

/** Each step's sentence as the page wrote it, with the live numbers' rank in (DeskTour.astro). */
function captionsOf(dialog: HTMLElement): readonly string[] {
  const captions: unknown = JSON.parse(dialog.dataset.tourCaptions ?? '[]');
  if (!Array.isArray(captions) || captions.length !== TOUR_STEPS.length || !captions.every((text) => typeof text === 'string')) {
    throw new Error('The tour card has no sentence for each step (data-tour-captions).');
  }
  return captions as string[];
}

export function watchDeskTour(stage: HTMLElement): void {
  const pill = stage.querySelector<HTMLElement>('[data-desk-tour-start]');
  const dialog = stage.querySelector<HTMLDialogElement>('dialog[data-desk-tour]');
  const part = (name: string) => dialog?.querySelector<HTMLElement>(`[data-tour-${name}]`) ?? null;
  const story = part('story');
  const count = part('count');
  const title = part('title');
  const caption = part('caption');
  const opener = part('open');
  const openLabel = part('open-label');
  const back = part('back');
  const next = part('next');
  const skip = part('skip');
  const contact = part('contact');
  if (!pill || !dialog || !story || !count || !title || !caption) return;
  if (!opener || !openLabel || !back || !next || !skip || !contact) return;
  const captions = captionsOf(dialog);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const easeOut = () => getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'ease-out';
  const hidden: Keyframe = { opacity: 0, transform: `scale(${GROWN_FROM})` };
  let active = false;
  let index = 0;
  let placed: Placed = { left: 0, top: 0 };
  let growing: Animation | null = null;
  let moving: Animation | null = null;
  let closing: Animation | null = null;

  /** Where the card grows from and shrinks into: the pill, as a point on the card. */
  const aimAtPill = () => {
    const at = pill.getBoundingClientRect();
    dialog.style.setProperty('--grow-x', `${at.left + at.width / 2 - placed.left}px`);
    dialog.style.setProperty('--grow-y', `${at.top + at.height / 2 - placed.top}px`);
  };

  /** Leaves the pill out where it would sit on an object: a stage too short for it (a phone held sideways). */
  const fitPill = () => {
    const size = stageSize(stage);
    if (size) pill.hidden = !pillClear(size);
  };

  /** Docks the card for the step on the stage as it is now: its column's width first, then its own height. */
  const place = () => {
    const size = stageSize(stage);
    const step = TOUR_STEPS[index];
    if (!size || !step) return;
    const box = stage.getBoundingClientRect();
    const column = cardRect(step.stop, size, 0);
    dialog.style.setProperty('--tour-width', `${column.right - column.left}px`);
    const rect = cardRect(step.stop, size, dialog.offsetHeight);
    placed = { left: box.left + rect.left, top: box.top + rect.top };
    dialog.style.setProperty('--tour-left', `${placed.left}px`);
    dialog.style.setProperty('--tour-top', `${placed.top}px`);
    aimAtPill();
  };

  const cancelMotion = () => {
    for (const animation of [growing, moving, closing]) animation?.cancel();
    growing = null;
    moving = null;
    closing = null;
  };

  /** Shows a step's words and controls, docks the card, and sends the camera to the object. */
  const show = (to: number, direction: -1 | 0 | 1) => {
    const step = TOUR_STEPS[to];
    if (!step) return;
    const focused = document.activeElement;
    const from = placed;
    const controls = tourControls(to);
    index = to;
    count.textContent = tourLabel(to);
    title.textContent = step.name;
    caption.textContent = captions[to] ?? '';
    openLabel.textContent = controls.open;
    next.textContent = controls.next;
    back.hidden = !controls.back;
    contact.hidden = !controls.contact;
    if ((focused === back && !controls.back) || (focused === contact && !controls.contact)) {
      next.focus({ preventScroll: true });
    }
    cancelMotion();
    place();
    announcePanel(stage, step.stopIndex);
    if (direction === 0 || reducedMotion.matches) return;
    const dx = from.left - placed.left;
    const dy = from.top - placed.top;
    if (dx !== 0 || dy !== 0) {
      moving = dialog.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: easeOut(),
      });
    }
    story.animate(
      [
        { opacity: 0, transform: `translateX(${direction * SLIDE_PX}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: SLIDE_MS, easing: easeOut() },
    );
  };

  const start = () => {
    if (active || stage.dataset['deskState'] !== 'ready' || readPanel(stage) !== null || !stageSize(stage)) return;
    active = true;
    jumpToTop();
    lockPage();
    dialog.showModal();
    show(0, 0);
    next.focus({ preventScroll: true });
    if (reducedMotion.matches) return;
    growing = dialog.animate([hidden, { opacity: 1, transform: 'none' }], { duration: PANEL_GROW_MS, easing: easeOut() });
    growing.onfinish = () => {
      growing = null;
    };
  };

  /** Puts the page back as it was before the tour, with focus on the pill if `giveFocusBack`. */
  const finish = (giveFocusBack: boolean) => {
    if (!active) return;
    active = false;
    cancelMotion();
    if (dialog.open) dialog.close();
    unlockPage();
    fitPill();
    if (giveFocusBack) pill.focus({ preventScroll: true });
  };

  /** Ends the tour: the camera flies home and the card shrinks into the pill, unless `animate` is false or motion is reduced. */
  const end = (animate: boolean) => {
    if (!active || closing) return;
    announcePanel(stage, null);
    if (!animate || reducedMotion.matches) {
      finish(true);
      return;
    }
    // From wherever a growing card has got to.
    const now = getComputedStyle(dialog);
    const from: Keyframe = { opacity: now.opacity, transform: now.transform };
    cancelMotion();
    aimAtPill();
    closing = dialog.animate([from, hidden], { duration: PANEL_SHRINK_MS, easing: easeOut(), fill: 'forwards' });
    closing.onfinish = () => finish(true);
  };

  /** Ends the tour into a panel: the camera stays where it is, and the panel's close gives focus to the pill. */
  const openPanel = (panel: PanelId) => {
    if (!active || closing) return;
    active = false;
    cancelMotion();
    dialog.close();
    unlockPage();
    stage.dispatchEvent(new CustomEvent<DeskOpenRequest>(DESK_OPEN_PANEL_EVENT, { detail: { panel, trigger: pill } }));
  };

  const go = (move: TourMove) => {
    if (!active || closing) return;
    const to = moveTour(index, move);
    if (to !== null && to !== index) show(to, move === 'next' ? 1 : -1);
  };

  /** Tab and Shift+Tab go round the card's own controls. */
  const keepFocusIn = (event: KeyboardEvent) => {
    const controls = [...dialog.querySelectorAll<HTMLElement>('button, a[href]')].filter((control) => !control.hidden);
    const edge = event.shiftKey ? controls[0] : controls.at(-1);
    const across = event.shiftKey ? controls.at(-1) : controls[0];
    if (edge && across && document.activeElement === edge) {
      event.preventDefault();
      across.focus({ preventScroll: true });
    }
  };

  pill.addEventListener('click', start);
  skip.addEventListener('click', () => end(true));
  back.addEventListener('click', () => go('back'));
  next.addEventListener('click', () => {
    if (moveTour(index, 'next') === null) end(true);
    else go('next');
  });
  opener.addEventListener('click', () => {
    const step = TOUR_STEPS[index];
    if (step) openPanel(step.panel);
  });
  contact.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The page-wide link handler would give focus back to this link, which is closed by then.
    event.preventDefault();
    openPanel('contact');
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') keepFocusIn(event);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(event.key === 'ArrowRight' ? 'next' : 'back');
    }
  });

  // Esc. The browser lets a page hold the dialog open for its exit only after a fresh user action.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    end(event.cancelable);
  });

  // The browser closed the dialog itself, say on a second Esc while it shrinks: finish at once.
  dialog.addEventListener('close', () => {
    if (dialog.open || !active) return;
    if (!closing) announcePanel(stage, null);
    finish(true);
  });

  // The pill is left alone while the card is open: it shrinks back into it, and it is fitted again when the tour ends.
  stage.addEventListener(DESK_SIZE_EVENT, () => {
    if (!active) fitPill();
    else if (!closing) place();
  });
  fitPill();

  // The scene went away under the tour: there is nothing left to fly to.
  new MutationObserver(() => {
    if (active && stage.dataset['deskState'] !== 'ready') end(false);
  }).observe(stage, { attributes: true, attributeFilter: ['data-desk-state'] });

  // The window narrowed to a phone's, or a phone turned on its side: the desk is hidden, so the tour
  // ends at once, with no flight home, and focus is not sent to the pill the shelf hides.
  document.addEventListener(DESK_MODE_EVENT, (event) => {
    if (!active || (event as CustomEvent<DeskMode>).detail === 'desk') return;
    announcePanel(stage, null);
    finish(false);
  });
}
