/**
 * The desk's panel on the phone's shelf (DESIGN.md §6): a sheet over the whole
 * screen, revealed from the still that was tapped (or the link) by a clip that
 * opens out to the screen, and shrunk back into it 20% faster. Its grab bar
 * drags it: the sheet follows the finger down, rubber-bands going up, and when
 * let go either springs back or carries on down, keeping the finger's speed
 * (src/lib/desk/sheet.ts, src/lib/desk/spring.ts), and the panel closes. With
 * reduced motion it still follows the finger, and is put back or away at once.
 */
import type { Rect } from '../lib/desk/framing';
import { PANEL_GROW_MS, PANEL_SHRINK_MS, type PanelId } from '../lib/desk/panels';
import {
  dismisses,
  dragDistance,
  dragOffset,
  releaseVelocity,
  SHEET_FULL,
  sheetClip,
  VELOCITY_WINDOW_MS,
  type PointerSample,
} from '../lib/desk/sheet';
import { atRest, springFrame, type Spring } from '../lib/desk/spring';
import { easeOut, type DialogLayout, type Opened } from './desk-panel-layout';

/** The sheet's spring lands once within this many pixels of where it is going. */
const SETTLED_PX = 0.5;
/** A sheet that goes is sent this far past the bottom of the screen, so it leaves at speed instead of easing into the edge. */
const GONE_PAST_PX = 48;
/** On the dialog while a finger holds its grab bar. */
const DRAGGING_KEY = 'dragging';

interface SheetHooks {
  /** Closes the panel at once, the sheet having gone. */
  readonly dismiss: () => void;
  readonly reducedMotion: MediaQueryList;
}

interface Drag {
  readonly pointer: number;
  /** Where the finger would have pressed for the sheet to sit where it does, from the top of the screen. */
  readonly from: number;
  /** Where the finger has been lately. */
  readonly samples: readonly PointerSample[];
}

const sample = (event: PointerEvent): PointerSample => ({ position: event.clientY, at: event.timeStamp });

/** Rect `rect`, on the screen, as seen from the dialog's own top left corner. */
function within(rect: Rect, box: DOMRect): Rect {
  return { left: rect.left - box.left, top: rect.top - box.top, right: rect.right - box.left, bottom: rect.bottom - box.top };
}

export function sheetLayout(dialog: HTMLDialogElement, bar: HTMLElement, hooks: SheetHooks): DialogLayout {
  const root = document.documentElement;
  const frameOf = (panel: PanelId) => document.querySelector<HTMLElement>(`[data-shelf-frame="${panel}"]`);
  const stillOf = (frame: Element | null | undefined) => frame?.querySelector<HTMLElement>('[data-shelf-still]') ?? null;
  let offset = 0;
  let drag: Drag | null = null;
  let frame: number | null = null;

  /** What the sheet grows from and shrinks into: the still of the frame that opened it, else the link that did, else its own frame's still. */
  const originOf = ({ panel, trigger }: Opened): Rect | null => {
    const tapped = stillOf(trigger?.closest('[data-shelf-frame]'));
    if (tapped) return tapped.getBoundingClientRect();
    if (trigger?.isConnected && !dialog.contains(trigger)) {
      const box = trigger.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) return box;
    }
    return stillOf(frameOf(panel))?.getBoundingClientRect() ?? null;
  };

  const clipOf = (opened: Opened): string => {
    const box = dialog.getBoundingClientRect();
    const from = originOf(opened);
    const radius = parseFloat(getComputedStyle(root).getPropertyValue('--radius-panel')) || 0;
    return sheetClip(from && within(from, box), { width: box.width, height: box.height }, radius);
  };

  const setOffset = (value: number) => {
    offset = value;
    dialog.style.translate = value === 0 ? '' : `0 ${value}px`;
  };

  const stopSpring = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };

  /** Lets go of any drag and spring, leaving the sheet where it is. */
  const stopDrag = () => {
    stopSpring();
    if (drag && bar.hasPointerCapture(drag.pointer)) bar.releasePointerCapture(drag.pointer);
    drag = null;
    delete dialog.dataset[DRAGGING_KEY];
  };

  /** Springs the sheet to `target` from where it is, at `velocity`; one that is going closes the panel once it is off the screen. */
  const springTo = (target: number, velocity: number, goneAt: number | null) => {
    stopSpring();
    let spring: Spring = { value: offset, velocity };
    let last = performance.now();
    const step = (time: number) => {
      spring = springFrame(spring, target, (time - last) / 1000, SETTLED_PX);
      last = time;
      setOffset(spring.value);
      frame = null;
      if (goneAt !== null && spring.value >= goneAt) hooks.dismiss();
      else if (!atRest(spring, target)) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const release = (event: PointerEvent, cancelled: boolean) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const samples = [...drag.samples, sample(event)];
    stopDrag();
    const height = dialog.offsetHeight;
    const velocity = cancelled ? 0 : releaseVelocity(samples);
    const goes = !cancelled && dismisses(offset, velocity, height);
    if (hooks.reducedMotion.matches) {
      if (goes) hooks.dismiss();
      else setOffset(0);
      return;
    }
    if (goes) springTo(height + GONE_PAST_PX, Math.max(0, velocity), height);
    else springTo(0, velocity, null);
  };

  bar.addEventListener('pointerdown', (event) => {
    if (dialog.dataset['layout'] !== 'sheet' || !dialog.open || !event.isPrimary || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    // The press is the drag's: a mouse would otherwise start selecting text, and its next press,
    // landing on that selection, would start the browser's own drag of it and cancel this one.
    event.preventDefault();
    stopSpring();
    bar.setPointerCapture(event.pointerId);
    // Caught mid-spring, it carries on from where it is.
    drag = { pointer: event.pointerId, from: event.clientY - dragDistance(offset, dialog.offsetHeight), samples: [sample(event)] };
    dialog.dataset[DRAGGING_KEY] = '';
  });

  bar.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    setOffset(dragOffset(event.clientY - drag.from, dialog.offsetHeight));
    const now = sample(event);
    drag = { ...drag, samples: [...drag.samples.filter(({ at }) => now.at - at <= VELOCITY_WINDOW_MS), now] };
  });

  bar.addEventListener('pointerup', (event) => release(event, false));
  bar.addEventListener('pointercancel', (event) => release(event, true));

  return {
    name: 'sheet',
    toTop: false,
    // The stylesheet lays it over the whole screen (DeskPanel.astro).
    place: () => {},
    grow: (opened) =>
      dialog.animate([{ clipPath: clipOf(opened), opacity: 0 }, { clipPath: SHEET_FULL, opacity: 1 }], {
        duration: PANEL_GROW_MS,
        easing: easeOut(),
      }),
    shrink: (opened) => {
      stopDrag();
      // From wherever a growing sheet has got to.
      const now = getComputedStyle(dialog);
      const from: Keyframe = { clipPath: now.clipPath === 'none' ? SHEET_FULL : now.clipPath, opacity: now.opacity };
      return dialog.animate([from, { clipPath: clipOf(opened), opacity: 0 }], {
        duration: PANEL_SHRINK_MS,
        easing: easeOut(),
        fill: 'forwards',
      });
    },
    fallbackTrigger: (panel) => frameOf(panel)?.querySelector<HTMLElement>('[data-shelf-open]') ?? null,
    clear: () => {
      stopDrag();
      setOffset(0);
    },
  };
}
