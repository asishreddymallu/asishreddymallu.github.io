/**
 * The desk's panels: each object but the lamp opens one, a paper sheet docked
 * on the side of the stage away from the object, grown from where the object
 * is drawn. Pure maths and names: desk-panels.ts opens the dialog with them,
 * the scene flies its camera to the free area beside the panel, and the tests
 * check both.
 */
import { closeUpCamera, deskCamera, pointsRect, stopRect, type CameraPose, type Rect, type Stage } from './framing.ts';
import { DESK_STOPS, LAPTOP_SCREEN, type DeskStop } from './layout.ts';

/** One panel per object, in tour order; each is also the hash that opens it. */
export const PANEL_IDS = ['projects', 'skills', 'achievements', 'experience', 'about', 'resume', 'contact'] as const;
export type PanelId = (typeof PANEL_IDS)[number];

/** What a link opens: a panel, and the section in it to show first. */
export interface PanelLink {
  readonly panel: PanelId;
  readonly section: string;
}

/** The Quick view sections each panel shows (the résumé shows its own preview). */
export const PANEL_SECTIONS: Readonly<Record<PanelId, readonly string[]>> = {
  projects: ['projects'],
  skills: ['skills'],
  achievements: ['achievements'],
  experience: ['experience'],
  about: ['about', 'qa'],
  resume: [],
  contact: ['contact'],
};

/** Sections that open a panel named after another, by element id. */
const INNER_SECTIONS: ReadonlyMap<string, PanelId> = new Map(
  PANEL_IDS.flatMap((panel) => PANEL_SECTIONS[panel].filter((id) => id !== panel).map((id) => [id, panel] as const)),
);

/** How long a panel takes to grow from its object (CLAUDE.md: UI motion under 300 ms). */
export const PANEL_GROW_MS = 280;
/** And to shrink back into it: 20% faster, so it leaves faster than it came. */
export const PANEL_SHRINK_MS = PANEL_GROW_MS * 0.8;

/** How far a panel stands in from the stage's edges, in pixels. */
export const PANEL_INSET_PX = 16;
/** A panel's width: this share of the stage, kept between a narrow and a wide sheet, in pixels. */
const PANEL_WIDTH = { min: 448, share: 0.4, max: 576 } as const;
/**
 * Objects whose middle sits left of this share of the stage dock their panel
 * on the right: the laptop, centred, keeps the left of the stage in view.
 */
const DOCK_RIGHT_BELOW = 0.55;

export type PanelSide = 'left' | 'right';

/** Where a panel docks for one object: its side, its rect, and the free area beside it, all on the stage. */
export interface PanelLayout {
  readonly side: PanelSide;
  readonly panel: Rect;
  readonly free: Rect;
}

const isPanelId = (id: string): id is PanelId => (PANEL_IDS as readonly string[]).includes(id);

/** The panel `stop` opens, or null for the lamp, which switches the theme instead. */
export function panelOf(stop: DeskStop): PanelId | null {
  switch (stop.action.kind) {
    case 'section':
      return stop.action.section;
    case 'resume':
      return 'resume';
    case 'theme':
      return null;
  }
}

/** The stop whose object opens `panel`. */
export function stopOf(panel: PanelId): DeskStop {
  const stop = DESK_STOPS.find((candidate) => panelOf(candidate) === panel);
  if (!stop) throw new Error(`No desk stop opens the "${panel}" panel.`);
  return stop;
}

/** The panel a location hash opens, such as "#projects", or "#qa" for About at its questions; null for any other. */
export function panelLink(hash: string): PanelLink | null {
  if (!hash.startsWith('#')) return null;
  const section = hash.slice(1);
  if (isPanelId(section)) return { panel: section, section };
  const panel = INNER_SECTIONS.get(section);
  return panel ? { panel, section } : null;
}

/** The side of the stage a panel docks on: away from the object (`object`, its rect on the stage). */
export function panelSide(object: Rect, stage: Stage): PanelSide {
  return (object.left + object.right) / 2 < DOCK_RIGHT_BELOW * stage.width ? 'right' : 'left';
}

/** Where a panel sits on the stage: full height, inset from the edges, on its side. */
export function panelRect(stage: Stage, side: PanelSide): Rect {
  const width = Math.min(PANEL_WIDTH.max, Math.max(PANEL_WIDTH.min, PANEL_WIDTH.share * stage.width));
  const top = PANEL_INSET_PX;
  const bottom = stage.height - PANEL_INSET_PX;
  return side === 'left'
    ? { left: PANEL_INSET_PX, top, right: PANEL_INSET_PX + width, bottom }
    : { left: stage.width - PANEL_INSET_PX - width, top, right: stage.width - PANEL_INSET_PX, bottom };
}

/** The part of the stage beside `panel`, full height, where the close-up shows its object. */
export function freeArea(stage: Stage, panel: Rect): Rect {
  const onRight = panel.left + panel.right > stage.width;
  return onRight
    ? { left: 0, top: 0, right: panel.left, bottom: stage.height }
    : { left: panel.right, top: 0, right: stage.width, bottom: stage.height };
}

/** The panel for an object drawn at `object` (its rect on the stage), and the area it leaves free. */
export function panelLayout(object: Rect, stage: Stage): PanelLayout {
  const side = panelSide(object, stage);
  const panel = panelRect(stage, side);
  return { side, panel, free: freeArea(stage, panel) };
}

/** Where a panel grows from and shrinks back into: its object's middle, from the panel's top left corner. */
export function growOrigin(object: Rect, panel: Rect): { readonly x: number; readonly y: number } {
  return { x: (object.left + object.right) / 2 - panel.left, y: (object.top + object.bottom) / 2 - panel.top };
}

/** Where the camera looks while `stop`'s panel is open: at its object, close up, in the area beside the panel. */
export function panelCamera(stop: DeskStop, desk: CameraPose, stage: Stage): CameraPose {
  const { free } = panelLayout(stopRect(stop, desk, stage), stage);
  return closeUpCamera(stop, desk, stage, free);
}

/**
 * How tall the laptop's screen is drawn in the Projects close-up on `stage`,
 * in CSS pixels, which decides how much its windows and the sticky notes say
 * (Desk.tsx); the shelf's still is drawn on a stage of its own (shelf-notes.ts).
 */
export function projectsScreenPx(stage: Stage): number {
  const { top, bottom } = pointsRect(LAPTOP_SCREEN.corners, panelCamera(stopOf('projects'), deskCamera(stage), stage), stage);
  return bottom - top;
}
