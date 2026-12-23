/**
 * The desk's panels (DESIGN.md §5, "Open object" and "Close", and §6 on
 * phones). Each object but the lamp, and on the phone's shelf each frame,
 * opens the one dialog (DeskPanel.astro), with the object's Quick view
 * sections moved into it while it is open and put back after. Where it sits
 * and how it comes and goes is its layout's (desk-panel-layout.ts): on the
 * desk it docks beside the object and grows from it (desk-dock.ts), while the
 * scene, told through DESK_PANEL_EVENT, flies the camera there and home again;
 * on the shelf it is a sheet over the whole screen, grown from the still that
 * was tapped (desk-sheet.ts). A panel open as the page changes mode is laid
 * out again, at once, for the new one.
 *
 * Each panel has an address (/#projects; /#qa opens About at its questions):
 * a link to one opens it, so does arriving at one (DeskMode.astro holds the
 * address back, so the page does not scroll to the section first), and Back
 * and Forward follow it. On the shelf, with the sections on the page below it,
 * Back and Forward bring back only a panel that was open there, and a link
 * marked data-no-panel (the shelf's skip link) is left to the page. Esc, the
 * close button and a click beside the panel close it, and focus goes back to
 * what opened it. With reduced motion the panel comes and goes at once, and
 * the scene cuts instead of flying.
 */
import { DESK_STOPS, type DeskStop } from '../lib/desk/layout';
import { PANEL_SECTIONS, panelLink, panelOf, stopOf, type PanelId, type PanelLink } from '../lib/desk/panels';
import { dockLayout } from './desk-dock';
import { currentDeskMode, DESK_MODE_EVENT } from './desk-mode-watch';
import { announcePanel, DESK_OPEN_PANEL_EVENT, type DeskOpenRequest } from './desk-panel-event';
import type { DialogLayout, Opened } from './desk-panel-layout';
import { lockPage, unlockPage } from './desk-page-lock';
import { sheetLayout } from './desk-sheet';
import { DESK_SIZE_EVENT, stageSize } from './desk-stops';
import { jumpToTop } from './smooth-scroll';

/** On a history entry a panel's opening added, so closing that panel goes back past it. */
const HISTORY_KEY = 'deskPanel';
/** On <html>: the panel address DeskMode.astro held back as the page loaded. */
const HELD_KEY = 'deskOpen';
/** On a link to a panel's address that the page follows itself, as the shelf's skip link does. */
const NO_PANEL = 'data-no-panel';

interface Moved {
  readonly section: HTMLElement;
  /** Where the section goes back to on the page. */
  readonly mark: Comment;
}

interface Shown extends Opened {
  readonly link: PanelLink;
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

/** Whether `element` is on the page and drawn, so focus can go to it. */
const shownOnPage = (element: HTMLElement | null): element is HTMLElement =>
  element?.isConnected === true && element.getClientRects().length > 0;

export function watchDeskPanels(stage: HTMLElement): void {
  const dialog = stage.querySelector<HTMLDialogElement>('dialog[data-desk-dialog]');
  const body = dialog?.querySelector<HTMLElement>('[data-desk-dialog-body]');
  const bar = dialog?.querySelector<HTMLElement>('[data-desk-dialog-bar]');
  const resume = dialog?.querySelector<HTMLElement>('[data-desk-resume]');
  const closer = dialog?.querySelector<HTMLElement>('[data-desk-close]');
  if (!dialog || !body || !bar || !resume || !closer) return;
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let shown: Shown | null = null;
  let growing: Animation | null = null;
  let closing: Animation | null = null;

  const dock = dockLayout(stage, dialog);
  // A sheet dragged off the screen has gone already: the panel closes at once.
  const sheet = sheetLayout(dialog, bar, { dismiss: () => close(false, false), reducedMotion });
  const layoutFor = (): DialogLayout => (currentDeskMode() === 'shelf' ? sheet : dock);
  let layout = layoutFor();
  /** Only the desk and the shelf have panels: in 'off' mode (widened where there is no WebGL2) links and history are the page's. */
  const panelsHere = () => currentDeskMode() === 'desk' || currentDeskMode() === 'shelf';

  /** Lays the dialog out with `next` for `stop`, taking the last layout's work off it. */
  const lay = (next: DialogLayout, stop: DeskStop) => {
    if (next !== layout) layout.clear();
    layout = next;
    dialog.dataset['layout'] = next.name;
    next.place(stop);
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
    const { moved, trigger, panel } = shown;
    shown = null;
    growing?.cancel();
    growing = null;
    closing?.cancel();
    closing = null;
    if (dialog.open) dialog.close();
    layout.clear();
    for (const { section, mark } of moved) mark.replaceWith(section);
    resume.hidden = true;
    dialog.removeAttribute('aria-labelledby');
    unlockPage();
    if (!giveFocusBack) return;
    // What opened it, if the page still shows it; else what opens it in this layout. On the desk the
    // page is at its top, every object in view; on the shelf a frame further down is brought into view.
    const back = shownOnPage(trigger) ? trigger : layout.fallbackTrigger(panel);
    back?.focus({ preventScroll: layout.toTop });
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
    const next = layoutFor();
    if (next.toTop) jumpToTop();
    lockPage();
    lay(next, stop);
    const moved = moveIn(link.panel);
    resume.hidden = link.panel !== 'resume';
    // Named by its first section's heading (Section.astro's `<id>-title`), or the résumé's.
    dialog.setAttribute('aria-labelledby', `${PANEL_SECTIONS[link.panel][0] ?? 'resume'}-title`);
    shown = { link, stop, panel: link.panel, trigger, moved };
    dialog.showModal();
    showSection(link);
    if (addEntry) history.pushState({ [HISTORY_KEY]: true }, '', `#${link.section}`);
    announcePanel(stage, DESK_STOPS.indexOf(stop));
    if (animate && !reducedMotion.matches) {
      growing = layout.grow(shown);
      growing.onfinish = () => {
        growing = null;
      };
    }
  };

  /** Closes the panel, shrinking it back into what opened it unless `animate` is false or motion is reduced. */
  function close(byHistory: boolean, animate: boolean): void {
    if (!shown || closing) return;
    if (!byHistory) leaveAddress();
    announcePanel(stage, null);
    if (!animate || reducedMotion.matches) {
      finish(true);
      return;
    }
    // Read from wherever a growing panel has got to, before its growing stops.
    closing = layout.shrink(shown);
    growing?.cancel();
    growing = null;
    closing.onfinish = () => finish(true);
  }

  for (const object of stage.querySelectorAll<HTMLElement>('[data-stop][aria-haspopup="dialog"]')) {
    const stop = DESK_STOPS[Number(object.dataset['stop'])];
    const panel = stop ? panelOf(stop) : null;
    if (!panel) continue;
    object.addEventListener('click', () => open({ panel, section: panel }, object, true, true));
  }

  // A link to a panel's section, such as the hero's "Get in touch" or a shelf frame's "Open", opens the panel.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || !panelsHere()) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement) || !onThisPage(link) || link.hasAttribute(NO_PANEL)) return;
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

  // Back and Forward, and an address typed in: show the panel the address names, or none. On
  // the shelf only a panel that was open there comes back: its sections are on the page below.
  addEventListener('popstate', () => {
    const link = panelsHere() ? panelLink(location.hash) : null;
    if (link && (currentDeskMode() !== 'shelf' || openedHere())) open(link, null, false, true);
    else close(true, true);
  });

  stage.addEventListener(DESK_SIZE_EVENT, () => {
    if (shown && !closing) layout.place(shown.stop);
  });

  // The page changed mode with a panel open: lay it out again for the new one, at once, or close
  // it where the new mode has no panels.
  document.addEventListener(DESK_MODE_EVENT, () => {
    if (shown && !panelsHere()) {
      close(false, false);
      return;
    }
    const next = layoutFor();
    if (!shown || next === layout) return;
    growing?.cancel();
    growing = null;
    if (closing) {
      finish(true);
      return;
    }
    if (next.toTop) jumpToTop();
    lay(next, shown.stop);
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
