/**
 * What the desk's panel (src/scripts/desk-panels.ts) asks of a layout: where
 * the dialog sits and how it comes and goes. Two lay it out: on the desk it
 * docks beside its object and grows from it (desk-dock.ts); on the phone's
 * shelf it is a sheet over the whole screen, grown from the still that was
 * tapped (desk-sheet.ts). The panel itself, its sections, its address and
 * focus, are the same in both.
 */
import type { DeskStop } from '../lib/desk/layout';
import type { PanelId } from '../lib/desk/panels';

/** The panel open now: its object's stop, its id, and what opened it. */
export interface Opened {
  readonly stop: DeskStop;
  readonly panel: PanelId;
  /** What focus goes back to as it closes, and what it grows from. */
  readonly trigger: HTMLElement | null;
}

export interface DialogLayout {
  /** Put on the dialog as `data-layout`, which DeskPanel.astro styles. */
  readonly name: 'dock' | 'sheet';
  /** Whether the page goes to its top as a panel opens, so the stage it docks on is in view. */
  readonly toTop: boolean;
  /** Places the dialog for its stop: as it opens, and again whenever the stage changes size. */
  place(stop: DeskStop): void;
  /** Grows the panel in from what opened it. */
  grow(opened: Opened): Animation;
  /** Shrinks the panel, from wherever it has got to, back into what opened it, held there once done. */
  shrink(opened: Opened): Animation;
  /** What focus goes back to when nothing on the page opened the panel, as when its address did. */
  fallbackTrigger(panel: PanelId): HTMLElement | null;
  /** Takes off everything the layout put on the dialog. */
  clear(): void;
}

/** The site's ease-out curve, from its tokens. */
export function easeOut(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'ease-out';
}
