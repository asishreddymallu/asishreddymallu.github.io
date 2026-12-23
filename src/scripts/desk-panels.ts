/**
 * The desk's panels (DESIGN.md §5, "Open object" and "Close"). Each object but
 * the lamp is a button that opens the one dialog (DeskPanel.astro), docked
 * away from the object and grown from where it is drawn (src/lib/desk/panels.ts),
 * with the object's Quick view sections moved into it while it is open and
 * put back after. The scene hears of it through DESK_PANEL_EVENT and flies the
 * camera to the object, and home again as the panel closes.
 *
 * Each panel has an address (/#projects; /#qa opens About at its questions):
 * a link to one opens it, so does arriving at one (DeskMode.astro holds the
 * address back, so the page does not scroll to the section first), and Back
 * and Forward follow it. Esc, the close button and a click beside the panel
 * close it, and focus goes back to what opened it. With reduced motion the
 * panel comes and goes at once, and the scene cuts instead of flying.
 */
import { deskCamera, stopRect } from '../lib/desk/framing';
import { DESK_STOPS, type DeskStop } from '../lib/desk/layout';
import {
  growOrigin,
  PANEL_GROW_MS,
  PANEL_SECTIONS,
  PANEL_SHRINK_MS,
  panelCamera,
  panelLayout,
  panelLink,
  panelOf,
  stopOf,
  type PanelId,
  type PanelLink,
} from '../lib/desk/panels';
import { announcePanel, DESK_OPEN_PANEL_EVENT, type DeskOpenRequest } from './desk-panel-event';
import { lockPage, unlockPage } from './desk-page-lock';
import { DESK_SIZE_EVENT, stageSize } from './desk-stops';
import { jumpToTop } from './smooth-scroll';

/** A panel grows from this scale and shrinks back to it, as popovers do (CLAUDE.md). */
const GROWN_FROM = 0.95;
/** On a history entry a panel's opening added, so closing that panel goes back past it. */
const HISTORY_KEY = 'deskPanel';
/** On <html>: the panel address DeskMode.astro held back as the page loaded. */
const HELD_KEY = 'deskOpen';

interface Moved {
  readonly section: HTMLElement;
  /** Where the section goes back to on the page. */
  readonly mark: Comment;
}

interface Shown {
  readonly link: PanelLink;
  readonly stop: DeskStop;
  /** Where focus goes when the panel closes. */
  readonly trigger: HTMLElement | null;
  readonly moved: readonly Moved[];
}

/** Whether a link leads to this page, in this tab. */
function onThisPage(link: HTMLAnchorElement): boolean {
  return (
    (link.target === '' || link.target === '_self') &&
    link.origin === location.origin &&
    link.pathname === location.pathname &&
    link.search === location.search
  );
}

/** Whether this history entry was added by a panel's opening. */
function openedHere(): boolean {
  const state: unknown = history.state;
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[HISTORY_KEY] === true;
}

/** Runs `then` once the page has loaded, or now if it has. */
function afterLoad(then: () => void): void {
  if (document.readyState === 'complete') then();
  else addEventListener('load', then, { once: true });
}

export function watchDeskPanels(stage: HTMLElement): void {
  const dialog = stage.querySelector<HTMLDialogElement>('dialog[data-desk-dialog]');
  const body = dialog?.querySelector<HTMLElement>('[data-desk-dialog-body]');
  const bar = dialog?.querySelector<HTMLElement>('[data-desk-dialog-bar]');
  const resume = dialog?.querySelector<HTMLElement>('[data-desk-resume]');
  const closer = dialog?.querySelector<HTMLElement>('[data-desk-close]');
  if (!dialog || !body || !bar || !resume || !closer) return;
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const objects = [...stage.querySelectorAll<HTMLElement>('[data-stop][aria-haspopup="dialog"]')];
  let shown: Shown | null = null;
  let growing: Animation | null = null;
  let closing: Animation | null = null;

  const objectOf = (stop: DeskStop): HTMLElement | null =>
    objects.find((object) => DESK_STOPS[Number(object.dataset['stop'])] === stop) ?? null;
  const easeOut = () => getComputedStyle(root).getPropertyValue('--ease-out').trim() || 'ease-out';
  const hidden: Keyframe = { opacity: 0, transform: `scale(${GROWN_FROM})` };

  const setOrigin = ({ x, y }: { readonly x: number; readonly y: number }) => {
    dialog.style.setProperty('--grow-x', `${x}px`);
    dialog.style.setProperty('--grow-y', `${y}px`);
  };

  /** Docks the panel for `stop` on the stage as it is now, growing from the object. */
  const place = (stop: DeskStop) => {
    const size = stageSize(stage);
    if (!size) return;
    const box = stage.getBoundingClientRect();
    const object = stopRect(stop, deskCamera(size), size);
    const { panel } = panelLayout(object, size);
    dialog.style.setProperty('--panel-left', `${box.left + panel.left}px`);
    dialog.style.setProperty('--panel-top', `${box.top + panel.top}px`);
    dialog.style.setProperty('--panel-width', `${panel.right - panel.left}px`);
    dialog.style.setProperty('--panel-height', `${panel.bottom - panel.top}px`);
    setOrigin(growOrigin(object, panel));
  };

  /** Shrinks back to where the object is drawn now: its close-up beside the panel, once the scene shows it. */
  const shrinkToObject = (stop: DeskStop) => {
    const size = stageSize(stage);
    if (!size) return;
    const camera = deskCamera(size);
    const object = stopRect(stop, camera, size);
    const { panel } = panelLayout(object, size);
    const drawn = stage.dataset['deskState'] === 'ready' ? stopRect(stop, panelCamera(stop, camera, size), size) : object;
    setOrigin(growOrigin(drawn, panel));
  };

  /** Moves a panel's sections off the page into the dialog, leaving a mark where each goes back. */
  const moveIn = (panel: PanelId): Moved[] =>
    PANEL_SECTIONS[panel].flatMap((id) => {
      const section = document.getElementById(id);
      if (!section || body.contains(section)) return [];
      const mark = document.createComment(` ${id} `);
      section.replaceWith(mark);
      body.insertBefore(section, resume);
      return [{ section, mark }];
    });

  /** Scrolls the panel to the section a link names, under the bar, or to its top. */
  const showSection = ({ panel, section }: PanelLink) => {
    const target = section === panel ? null : document.getElementById(section);
    dialog.scrollTop = target && dialog.contains(target) ? target.offsetTop - bar.offsetHeight : 0;
  };

  /** Takes the panel's address off the history: back past it if its opening added it, else out of the URL. */
  const leaveAddress = () => {
    if (openedHere()) history.back();
    else history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  };

  /** Puts everything back as it was before the panel opened, and focus on what opened it. */
  const finish = (giveFocusBack: boolean) => {
    if (!shown) return;
    const { moved, trigger } = shown;
    shown = null;
    growing?.cancel();
    growing = null;
    closing?.cancel();
    closing = null;
    if (dialog.open) dialog.close();
    for (const { section, mark } of moved) mark.replaceWith(section);
    resume.hidden = true;
    dialog.removeAttribute('aria-labelledby');
    unlockPage();
    if (giveFocusBack && trigger?.isConnected) trigger.focus({ preventScroll: true });
  };

  const open = (link: PanelLink, trigger: HTMLElement | null, addEntry: boolean, animate: boolean) => {
    if (shown && !closing && shown.link.panel === link.panel) {
      showSection(link);
      return;
    }
    // Another panel, or this one on its way out: swap at once, without handing focus back.
    if (shown) finish(false);
    if (!stageSize(stage)) return;
    const stop = stopOf(link.panel);
    jumpToTop();
    lockPage();
    place(stop);
    const moved = moveIn(link.panel);
    resume.hidden = link.panel !== 'resume';
    // Named by its first section's heading (Section.astro's `<id>-title`), or the résumé's.
    dialog.setAttribute('aria-labelledby', `${PANEL_SECTIONS[link.panel][0] ?? 'resume'}-title`);
    shown = { link, stop, trigger: trigger ?? objectOf(stop), moved };
    dialog.showModal();
    showSection(link);
    if (addEntry) history.pushState({ [HISTORY_KEY]: true }, '', `#${link.section}`);
    announcePanel(stage, DESK_STOPS.indexOf(stop));
    if (animate && !reducedMotion.matches) {
      growing = dialog.animate([hidden, { opacity: 1, transform: 'none' }], {
        duration: PANEL_GROW_MS,
        easing: easeOut(),
      });
      growing.onfinish = () => {
        growing = null;
      };
    }
  };

  /** Closes the panel, shrinking it into its object unless `animate` is false or motion is reduced. */
  const close = (byHistory: boolean, animate: boolean) => {
    if (!shown || closing) return;
    if (!byHistory) leaveAddress();
    announcePanel(stage, null);
    if (!animate || reducedMotion.matches) {
      finish(true);
      return;
    }
    // From wherever a growing panel has got to.
    const now = getComputedStyle(dialog);
    const from: Keyframe = { opacity: now.opacity, transform: now.transform };
    growing?.cancel();
    growing = null;
    shrinkToObject(shown.stop);
    closing = dialog.animate([from, hidden], { duration: PANEL_SHRINK_MS, easing: easeOut(), fill: 'forwards' });
    closing.onfinish = () => finish(true);
  };

  for (const object of objects) {
    const stop = DESK_STOPS[Number(object.dataset['stop'])];
    const panel = stop ? panelOf(stop) : null;
    if (!panel) continue;
    object.addEventListener('click', () => open({ panel, section: panel }, object, true, true));
  }

  // A link to a panel's section, such as the hero's "Get in touch", opens the panel.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement) || !onThisPage(link)) return;
    const target = panelLink(link.hash);
    if (!target) return;
    event.preventDefault();
    open(target, link, true, true);
  });

  // The tour's "Open" and "Get in touch": the panel grows in from the camera's own view, so nothing flies.
  stage.addEventListener(DESK_OPEN_PANEL_EVENT, (event) => {
    const { panel, trigger } = (event as CustomEvent<DeskOpenRequest>).detail;
    open({ panel, section: panel }, trigger, true, true);
  });

  closer.addEventListener('click', () => close(false, true));

  // Esc. The browser lets a page hold the dialog open for its exit only after a fresh user action.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close(false, event.cancelable);
  });

  // The browser closed the dialog itself, say on a second Esc while it shrinks: finish at once.
  dialog.addEventListener('close', () => {
    if (dialog.open || !shown) return;
    if (!closing) {
      leaveAddress();
      announcePanel(stage, null);
    }
    finish(true);
  });

  // A click beside the panel (on its see-through backdrop), pressed and let go there.
  const beside = (event: MouseEvent) => {
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    return x < box.left || x > box.right || y < box.top || y > box.bottom;
  };
  let pressedBeside = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressedBeside = beside(event);
  });
  dialog.addEventListener('click', (event) => {
    if (pressedBeside && beside(event)) close(false, true);
    pressedBeside = false;
  });

  // Back and Forward, and an address typed in: show the panel the address names, or none.
  addEventListener('popstate', () => {
    const link = panelLink(location.hash);
    if (link) open(link, null, false, true);
    else close(true, true);
  });

  stage.addEventListener(DESK_SIZE_EVENT, () => {
    if (shown && !closing) place(shown.stop);
  });

  // Arriving at a panel's address: open it as the page shows, then put the address back.
  const held = root.dataset[HELD_KEY];
  delete root.dataset[HELD_KEY];
  const arrived = held === undefined ? null : panelLink(`#${held}`);
  if (arrived) {
    open(arrived, null, false, false);
    afterLoad(() => {
      if (shown?.link === arrived) history.replaceState(history.state, '', `#${arrived.section}`);
    });
  }
}
