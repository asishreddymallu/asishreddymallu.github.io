/**
 * The desk's panel on the desk (DESIGN.md §5): docked on the side of the stage
 * away from its object (src/lib/desk/panels.ts), grown from where the object
 * is drawn, and shrunk back into its close-up beside the panel as it closes,
 * while the scene flies the camera there and home again.
 */
import { deskCamera, stopRect } from '../lib/desk/framing';
import { DESK_STOPS, type DeskStop } from '../lib/desk/layout';
import { growOrigin, PANEL_GROW_MS, PANEL_SHRINK_MS, panelCamera, panelLayout, stopOf, type PanelId } from '../lib/desk/panels';
import { easeOut, type DialogLayout } from './desk-panel-layout';
import { stageSize } from './desk-stops';

/** A panel grows from this scale and shrinks back to it, as popovers do (CLAUDE.md). */
const GROWN_FROM = 0.95;
const HIDDEN: Keyframe = { opacity: 0, transform: `scale(${GROWN_FROM})` };

export function dockLayout(stage: HTMLElement, dialog: HTMLDialogElement): DialogLayout {
  const objects = [...stage.querySelectorAll<HTMLElement>('[data-stop][aria-haspopup="dialog"]')];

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

  return {
    name: 'dock',
    toTop: true,
    place,
    grow: () => dialog.animate([HIDDEN, { opacity: 1, transform: 'none' }], { duration: PANEL_GROW_MS, easing: easeOut() }),
    shrink: ({ stop }) => {
      // From wherever a growing panel has got to.
      const now = getComputedStyle(dialog);
      const from: Keyframe = { opacity: now.opacity, transform: now.transform };
      shrinkToObject(stop);
      return dialog.animate([from, HIDDEN], { duration: PANEL_SHRINK_MS, easing: easeOut(), fill: 'forwards' });
    },
    fallbackTrigger: (panel: PanelId) => {
      const stop = stopOf(panel);
      return objects.find((object) => DESK_STOPS[Number(object.dataset['stop'])] === stop) ?? null;
    },
    clear: () => {
      for (const name of ['--panel-left', '--panel-top', '--panel-width', '--panel-height', '--grow-x', '--grow-y']) {
        dialog.style.removeProperty(name);
      }
    },
  };
}
