/**
 * The desk's posters: still renders of the scene that stand in for it until
 * its first frame is drawn, and on phones in its place. They are drawn by
 * scripts/generate-desk-posters.mjs and committed to public/desk/.
 *
 * The desktop poster is drawn on a 2.4:1 stage. Every landscape stage from
 * 16:10 to 2.4:1 frames the desk with the same camera (framing.ts), so there
 * the poster lines up with the live scene exactly once it fills the stage's
 * height, centred. On narrower stages the camera stands back to fit the
 * desk's width; there the poster that matches better, the wide one or the
 * phone one, is scaled and moved to match it as closely as a flat picture
 * can. Each poster carries a margin of desk copied out past its bottom and
 * sides, so a poster placed this way still covers the stage; above it is
 * wall, the page's own colour.
 */
import type { Theme } from '../theme.ts';
import { deskCamera, PORTRAIT_STAGE_HEIGHT_RATIO, projector, type CameraPose, type Stage } from './framing.ts';
import { DESK_OBJECTS } from './layout.ts';

export const POSTER_KINDS = ['desk', 'phone'] as const;
export type PosterKind = (typeof POSTER_KINDS)[number];
/** AVIF where it is supported, WebP elsewhere. */
export const POSTER_FORMATS = ['avif', 'webp'] as const;
export type PosterFormat = (typeof POSTER_FORMATS)[number];

/** The desktop poster's stage, which is also its size in pixels. */
export const DESK_POSTER: Stage = { width: 2400, height: 1000 };

/**
 * The phone poster is drawn on a stage almost as tall as it is wide, so the
 * whole desk fits across it, then cut to 4:3 from below the band the hero
 * keeps clear at the top of every stage.
 */
export const PHONE_POSTER_STAGE: Stage = { width: 1200, height: 1125 };
export const PHONE_POSTER: Stage = { width: 1200, height: 900 };
export const PHONE_POSTER_CROP = {
  left: 0,
  top: PHONE_POSTER_STAGE.height - PHONE_POSTER.height,
  width: PHONE_POSTER.width,
  height: PHONE_POSTER.height,
} as const;

/** How a poster is drawn: the stage the scene is rendered on, and the part of the render kept. */
export interface PosterRender {
  readonly stage: Stage;
  readonly cut: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
}

export const POSTER_RENDERS: Readonly<Record<PosterKind, PosterRender>> = {
  desk: { stage: DESK_POSTER, cut: { left: 0, top: 0, ...DESK_POSTER } },
  phone: { stage: PHONE_POSTER_STAGE, cut: PHONE_POSTER_CROP },
};

/** The stages a placed poster covers, by shape (width over height): an upright tablet to a phone on its side. */
export const POSTER_COVERS = { narrowest: 0.64, widest: 2.8 } as const;

/** A margin round a poster's cut, in poster pixels. */
export interface PosterPad {
  readonly top: number;
  readonly side: number;
  readonly bottom: number;
}

/**
 * The edges of each poster's cut copied outwards, in poster pixels, so a
 * placed poster covers every stage in POSTER_COVERS: wider stages show more
 * desk at the sides, taller ones more wall above and desk below. The scene's
 * wall is lit, so it is not quite the page's colour behind it.
 */
export const POSTER_PAD: Readonly<Record<PosterKind, PosterPad>> = {
  desk: { top: 128, side: 224, bottom: 96 },
  phone: { top: 720, side: 16, bottom: 336 },
};

/** A poster file's size: the part of its render kept, with its margin. */
export function posterFileSize(kind: PosterKind): Stage {
  const { width, height } = POSTER_RENDERS[kind].cut;
  const pad = POSTER_PAD[kind];
  return { width: width + 2 * pad.side, height: pad.top + height + pad.bottom };
}

/** Site path of a poster (pass through withBase). */
export function posterPath(kind: PosterKind, theme: Theme, format: PosterFormat): string {
  return `desk/poster-${kind}-${theme}.${format}`;
}

/**
 * Stages narrower than this (width over height) show the phone poster under
 * the desk, which matches their scene better than the wide one; at the switch
 * both land within 1.4% of the stage's width of it. The head script in
 * DeskMode.astro makes the same choice before first paint.
 */
export const POSTER_SWITCH_ASPECT = 1.32;

/** Which poster a stage of this size shows under the desk. */
export function posterKind({ width, height }: Stage): PosterKind {
  return width / height < POSTER_SWITCH_ASPECT ? 'phone' : 'desk';
}

/**
 * The top bar's height in rem (--topbar-height in src/styles/tokens.css): the
 * head script takes it off the window's height to find the stage's before the
 * page is laid out.
 */
export const TOPBAR_REM = 4.75;

/** Where a poster file goes on a stage, in CSS pixels: its width and its top left corner. */
export interface PosterFit {
  readonly width: number;
  readonly left: number;
  readonly top: number;
}

const POINTS = DESK_OBJECTS.flatMap(({ outline }) => outline);

/**
 * Scales and moves a poster so the objects on it land where the live scene
 * draws them on `stage`: the least-squares fit over every object's outline.
 * `camera` is the stage's own (deskCamera), if already worked out.
 */
export function posterFit(kind: PosterKind, stage: Stage, camera: CameraPose = deskCamera(stage)): PosterFit {
  const { stage: drawnOn, cut } = POSTER_RENDERS[kind];
  const onPoster = projector(deskCamera(drawnOn), drawnOn);
  const onStage = projector(camera, stage);
  const pad = POSTER_PAD[kind];
  // Where each point is in the file: in the cut, inside the margin round it.
  const pairs = POINTS.map((point) => {
    const { x, y } = onPoster(point);
    return { drawn: { x: x - cut.left + pad.side, y: y - cut.top + pad.top }, live: onStage(point) };
  });
  const count = pairs.length;
  const drawnX = pairs.reduce((sum, { drawn }) => sum + drawn.x, 0) / count;
  const drawnY = pairs.reduce((sum, { drawn }) => sum + drawn.y, 0) / count;
  const liveX = pairs.reduce((sum, { live }) => sum + live.x, 0) / count;
  const liveY = pairs.reduce((sum, { live }) => sum + live.y, 0) / count;
  let along = 0;
  let spread = 0;
  for (const { drawn, live } of pairs) {
    along += (drawn.x - drawnX) * (live.x - liveX) + (drawn.y - drawnY) * (live.y - liveY);
    spread += (drawn.x - drawnX) ** 2 + (drawn.y - drawnY) ** 2;
  }
  const scale = along / spread;
  return {
    width: posterFileSize(kind).width * scale,
    left: liveX - scale * drawnX,
    top: liveY - scale * drawnY,
  };
}

/** CSS background-size and background-position that place a poster. */
export interface PosterPlacement {
  readonly size: string;
  readonly position: string;
}

/**
 * The background-position that puts the top of a poster's cut at the top of
 * a box its cut fills the height of: the share of the spare height above it.
 */
function cutAtTop(kind: PosterKind): string {
  const { top, bottom } = POSTER_PAD[kind];
  return `50% ${(100 * top) / (top + bottom)}%`;
}

/**
 * Where the desktop poster goes before the stage is measured: its cut fills
 * the stage's height, centred, which is exact on every stage from 16:10 up.
 */
export const DESK_POSTER_COVER: PosterPlacement = {
  size: `auto ${(100 * posterFileSize('desk').height) / DESK_POSTER.height}%`,
  position: cutAtTop('desk'),
};

/** Where the phone poster goes in its 4:3 box on a phone: its cut fills the box. */
export const PHONE_POSTER_COVER: PosterPlacement = {
  size: `${(100 * posterFileSize('phone').width) / PHONE_POSTER.width}% auto`,
  position: cutAtTop('phone'),
};

/** An upright tablet's stage, held to its height ratio: the shape the phone poster's placement on the desk is fitted to. */
const UPRIGHT_TABLET_STAGE: Stage = { width: 768, height: Math.round(768 * PORTRAIT_STAGE_HEIGHT_RATIO) };

/** posterFit on `stage` as background-size and background-position, which scale with any stage. */
function placementFor(kind: PosterKind, stage: Stage): PosterPlacement {
  const fit = posterFit(kind, stage);
  const file = posterFileSize(kind);
  const height = (fit.width * file.height) / file.width;
  const atX = (100 * fit.left) / (stage.width - fit.width);
  const atY = (100 * fit.top) / (stage.height - height);
  return { size: `${(100 * fit.width) / stage.width}% auto`, position: `${atX}% ${atY}%` };
}

/**
 * Where the phone poster goes on an upright desk stage before the stage is
 * measured: fitted to an upright tablet, within 1.4% of posterFit on every
 * stage the phone poster is shown on, and covering it.
 */
export const PHONE_POSTER_ON_DESK: PosterPlacement = /* @__PURE__ */ placementFor('phone', UPRIGHT_TABLET_STAGE);
