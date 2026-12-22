/**
 * What each desk object is made of, as primitives (parts.ts) in its own
 * frame: the origin is the middle of its footprint on the desk (for wall
 * objects, the middle of its bottom edge on the wall), x across, y up, z out
 * toward the viewer. layout.ts says where each one stands.
 */
import { add, boundsOf, scale, type Vec3 } from './geometry.ts';
import { box, cylinder, partPoints, sphere, tiltX, type Part } from './parts.ts';
import { PITCH_DEGREES } from './view.ts';

const DEGREE = Math.PI / 180;

// ---- Laptop (Projects) ----

/** A 13-inch laptop, opened so its screen faces the camera. */
export const LAPTOP = {
  width: 0.29,
  baseDepth: 0.2,
  baseHeight: 0.015,
  lidHeight: 0.19,
  lidThickness: 0.008,
  /** Tilted back as far as the camera looks down, so the screen faces it. */
  lidTilt: PITCH_DEGREES,
} as const;

/** Bezel around the screen, at the sides and top, and the taller chin at the hinge. */
const BEZEL = { side: 0.013, top: 0.012, chin: 0.016 } as const;

const hinge: Vec3 = [0, LAPTOP.baseHeight, -LAPTOP.baseDepth / 2];
/** Along the lid, from the hinge to its top edge. */
const lidUp: Vec3 = [0, Math.cos(LAPTOP.lidTilt * DEGREE), -Math.sin(LAPTOP.lidTilt * DEGREE)];
export const LID_NORMAL: Vec3 = [0, Math.sin(LAPTOP.lidTilt * DEGREE), Math.cos(LAPTOP.lidTilt * DEGREE)];
const lidTurn: Vec3 = [-LAPTOP.lidTilt, 0, 0];

/** A point on the lid, in the laptop's frame: `across` from its middle, `up` from the hinge, `out` off its face. */
export function onLid(across: number, up: number, out = 0): Vec3 {
  return add(add(add(hinge, [across, 0, 0]), scale(lidUp, up)), scale(LID_NORMAL, out));
}

const SCREEN_SIZE = {
  width: LAPTOP.width - 2 * BEZEL.side,
  height: LAPTOP.lidHeight - BEZEL.top - BEZEL.chin,
} as const;
/** The screen's thickness: it stands this far off the lid, its glowing face outermost. */
const SCREEN_THICKNESS = 0.0012;

/**
 * The corners of the screen's glowing face in the laptop's frame, in turn
 * round it from the top left: where the idle glow is laid over the drawing.
 */
export function laptopScreenCorners(): Vec3[] {
  const half = SCREEN_SIZE.width / 2;
  const bottom = BEZEL.chin;
  const top = BEZEL.chin + SCREEN_SIZE.height;
  return [
    onLid(-half, top, SCREEN_THICKNESS),
    onLid(half, top, SCREEN_THICKNESS),
    onLid(half, bottom, SCREEN_THICKNESS),
    onLid(-half, bottom, SCREEN_THICKNESS),
  ];
}

export function laptopParts(): Part[] {
  const { width, baseDepth, baseHeight, lidHeight, lidThickness } = LAPTOP;
  return [
    box('laptopBody', [width, baseHeight, baseDepth], [0, baseHeight / 2, 0]),
    box('keyboard', [width - 0.028, 0.0012, 0.098], [0, baseHeight + 0.0006, -0.035]),
    box('keyboard', [0.095, 0.0012, 0.058], [0, baseHeight + 0.0006, 0.06]),
    box('laptopBody', [width, lidHeight, lidThickness], onLid(0, lidHeight / 2, -lidThickness / 2), lidTurn),
    box(
      'laptopScreen',
      [SCREEN_SIZE.width, SCREEN_SIZE.height, 0.0012],
      onLid(0, BEZEL.chin + SCREEN_SIZE.height / 2, 0.0006),
      lidTurn,
      'screen',
    ),
  ];
}

// ---- Sticky notes (live numbers, later): stuck to the lid's right edge, half on the bezel ----

const NOTE_SIZE = 0.075;
const NOTES = [
  { across: 0.152, up: 0.137, spin: 4 },
  { across: 0.147, up: 0.066, spin: -3 },
] as const;

/** In the laptop's frame, as the notes ride on its lid. */
export function stickyNoteParts(): Part[] {
  return NOTES.map(({ across, up, spin }) =>
    box('stickyNote', [NOTE_SIZE, NOTE_SIZE, 0.001], onLid(across, up, 0.0045), [-LAPTOP.lidTilt, 0, spin]),
  );
}

// ---- Notebook (Skills): closed, with an elastic band ----

export function notebookParts(): Part[] {
  const [width, height, depth] = [0.15, 0.02, 0.21];
  const cover = 0.002;
  return [
    box('notebookCover', [width, cover, depth], [0, cover / 2, 0]),
    box('paper', [width - 0.008, height - 2 * cover, depth - 0.008], [0.002, height / 2, 0]),
    box('notebookCover', [width, cover, depth], [0, height - cover / 2, 0]),
    box('notebookCover', [0.006, height, depth], [-width / 2 + 0.003, height / 2, 0]),
    // The elastic band, standing just proud of the covers.
    box('ink', [0.006, height + 0.0003, depth + 0.0006], [width / 2 - 0.022, (height + 0.0003) / 2, 0]),
  ];
}

// ---- Trophy shelf (Achievements): a plank on two brackets, two cups and a plaque ----

function cup(at: Vec3, size: number): Part[] {
  const [x, y, z] = at;
  const base = 0.012 * size;
  const stem = 0.022 * size;
  const bowl = 0.033 * size;
  return [
    box('shelf', [0.042 * size, base, 0.034 * size], [x, y + base / 2, z]),
    cylinder('trophy', { radiusTop: 0.006 * size, radiusBottom: 0.009 * size, height: stem }, [x, y + base + stem / 2, z]),
    cylinder(
      'trophy',
      { radiusTop: 0.026 * size, radiusBottom: 0.011 * size, height: bowl },
      [x, y + base + stem + bowl / 2, z],
    ),
  ];
}

export function trophyShelfParts(): Part[] {
  const plankTop = 0.059;
  const middle = 0.045;
  return [
    box('shelf', [0.012, 0.045, 0.06], [-0.09, 0.0225, 0.03]),
    box('shelf', [0.012, 0.045, 0.06], [0.09, 0.0225, 0.03]),
    box('shelf', [0.24, 0.014, 0.09], [0, 0.052, middle]),
    ...cup([0, plankTop, middle], 1),
    ...cup([-0.075, plankTop, middle], 0.78),
    box('shelf', [0.052, 0.058, 0.008], [0.077, plankTop + 0.029, 0.028], [-8, 0, 0]),
    cylinder('trophy', { radiusTop: 0.015, radiusBottom: 0.015, height: 0.003 }, [0.077, plankTop + 0.031, 0.0335], [82, 0, 0]),
  ];
}

// ---- Wall calendar (Experience): a month on paper under a red header ----

export function calendarParts(): Part[] {
  const [width, height] = [0.14, 0.18];
  const header = 0.036;
  const rows = [0.03, 0.056, 0.082, 0.108];
  const columns = [-0.045, -0.015, 0.015, 0.045];
  return [
    box('paper', [width, height, 0.003], [0, height / 2, 0.0015]),
    box('calendarHeader', [width, header, 0.004], [0, height - header / 2, 0.002]),
    ...rows.map((y) => box('rule', [width - 0.022, 0.0016, 0.0008], [0, y, 0.0034])),
    ...columns.map((x) => box('rule', [0.0016, 0.1, 0.0008], [x, 0.069, 0.0034])),
    cylinder('lampBody', { radiusTop: 0.004, radiusBottom: 0.004, height: 0.012 }, [-0.035, height, 0.004]),
    cylinder('lampBody', { radiusTop: 0.004, radiusBottom: 0.004, height: 0.012 }, [0.035, height, 0.004]),
  ];
}

// ---- Cricket bat and ball (About): a souvenir bat leaning on the wall ----

export const BAT = { blade: [0.085, 0.2, 0.035] as Vec3, handleLength: 0.104, handleRadius: 0.0115, gripRadius: 0.013 };

function uprightBat(): Part[] {
  const [, bladeLength] = BAT.blade;
  const grip = 0.075;
  return [
    box('batBlade', BAT.blade, [0, bladeLength / 2, 0]),
    cylinder(
      'batBlade',
      { radiusTop: BAT.handleRadius, radiusBottom: BAT.handleRadius, height: BAT.handleLength },
      [0, bladeLength + BAT.handleLength / 2, 0],
    ),
    cylinder(
      'batGrip',
      { radiusTop: BAT.gripRadius, radiusBottom: BAT.gripRadius, height: grip },
      [0, bladeLength + BAT.handleLength - grip / 2, 0],
    ),
  ];
}

/** Lowered or raised so the lowest point rests on y = 0. */
function restOnDesk(parts: readonly Part[]): Part[] {
  const lowest = boundsOf(parts.flatMap(partPoints)).min[1];
  return parts.map((piece) => ({ ...piece, at: add(piece.at, [0, -lowest, 0]) }));
}

/** How far a part set reaches behind its origin (toward −z). */
const reachBehind = (parts: readonly Part[]) => -boundsOf(parts.flatMap(partPoints)).min[2];

/** The bat, its toe on the desk `reach` in front of the wall, tilted back until its handle touches the wall. */
export function leaningBatParts(reach: number): Part[] {
  let upright = 0;
  let flat = 80;
  for (let step = 0; step < 50; step += 1) {
    const middle = (upright + flat) / 2;
    if (reachBehind(tiltX(uprightBat(), -middle)) < reach) upright = middle;
    else flat = middle;
  }
  return restOnDesk(tiltX(uprightBat(), -upright));
}

export const BALL_RADIUS = 0.037;

export function ballParts(): Part[] {
  return [
    sphere('ball', BALL_RADIUS, [0, BALL_RADIUS, 0]),
    // The seam: a pale band round the middle, tilted.
    cylinder(
      'seam',
      { radiusTop: BALL_RADIUS + 0.0003, radiusBottom: BALL_RADIUS + 0.0003, height: 0.004 },
      [0, BALL_RADIUS, 0],
      [70, 20, 0],
    ),
  ];
}

// ---- Printed résumé (Résumé PDF): one sheet in a low tray ----

/**
 * A4's proportions (1 : √2) at 18.5 cm across. A full 21 cm sheet draws at
 * about 250 px at 1440 x 900 even in the furthest free corner of the desk, so
 * the sheet is scaled down to read as a small prop beside the laptop.
 */
export const RESUME_SHEET = { width: 0.185, depth: 0.185 * Math.SQRT2 } as const;
const TRAY = { rim: 0.005, clearance: 0.004, height: 0.016, floor: 0.004 } as const;

export function resumeParts(): Part[] {
  const { rim, clearance, height, floor } = TRAY;
  const width = RESUME_SHEET.width + 2 * (rim + clearance);
  const depth = RESUME_SHEET.depth + 2 * (rim + clearance);
  const side = width / 2 - rim / 2;
  const end = depth / 2 - rim / 2;
  const sheetTop = floor + 0.0006;
  const lines = [0.13, 0.15, 0.14, 0.12, 0.15, 0.1, 0.14];
  const top = -RESUME_SHEET.depth / 2;
  return [
    box('tray', [width, floor, depth], [0, floor / 2, 0]),
    box('tray', [rim, height, depth], [-side, height / 2, 0]),
    box('tray', [rim, height, depth], [side, height / 2, 0]),
    box('tray', [width, height, rim], [0, height / 2, -end]),
    box('tray', [width, height * 0.55, rim], [0, (height * 0.55) / 2, end]),
    box('paper', [RESUME_SHEET.width, 0.0006, RESUME_SHEET.depth], [0, floor + 0.0003, 0]),
    // The name, then lines of text.
    box('ink', [0.085, 0.0002, 0.007], [-0.035, sheetTop + 0.0001, top + 0.028]),
    ...lines.map((length, i) =>
      box('rule', [length, 0.0002, 0.003], [-0.0775 + length / 2, sheetTop + 0.0001, top + 0.055 + i * 0.024]),
    ),
  ];
}

// ---- Phone (Contact): face up ----

export function phoneParts(): Part[] {
  const [width, height, depth] = [0.07, 0.009, 0.145];
  return [
    box('phone', [width, height, depth], [0, height / 2, 0]),
    box('phoneScreen', [width - 0.006, 0.0008, depth - 0.01], [0, height + 0.0004, 0]),
  ];
}

// ---- Desk lamp (theme): an arm lamp whose shade leans over the desk, along its +x ----

const LAMP = {
  base: { radius: 0.06, height: 0.016 },
  arm: 0.0065,
  joint: 0.011,
  elbow: [-0.035, 0.2] as const,
  head: [0.125, 0.262] as const,
  /** The shade points this many degrees up from straight down, toward +x: across to the front of the desk. */
  shadeLean: 60,
  shade: { radiusTop: 0.022, radiusBottom: 0.056, height: 0.075 },
  bulb: 0.016,
} as const;

/** A thin rod from `from` to `to` in the lamp's x-y plane. */
function rod(from: readonly [number, number], to: readonly [number, number]): Part {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const lean = Math.atan2(dx, dy) / DEGREE;
  return cylinder(
    'lampBody',
    { radiusTop: LAMP.arm, radiusBottom: LAMP.arm, height: length },
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0],
    [0, 0, -lean],
  );
}

/** Straight down the shade, toward +x: where its light goes. */
export const LAMP_AIM: Vec3 = [Math.sin(LAMP.shadeLean * DEGREE), -Math.cos(LAMP.shadeLean * DEGREE), 0];
const headPoint: Vec3 = [LAMP.head[0], LAMP.head[1], 0];
/** The bulb, in the lamp's frame: the light source at night. */
export const LAMP_BULB: Vec3 = add(headPoint, scale(LAMP_AIM, 0.032));

export function lampParts(): Part[] {
  const { base, joint, elbow, head, shade } = LAMP;
  const baseTop: readonly [number, number] = [0, base.height];
  const shadeCentre = add(headPoint, scale(LAMP_AIM, shade.height / 2 + 0.008));
  return [
    cylinder('lampBody', { radiusTop: base.radius - 0.004, radiusBottom: base.radius, height: base.height }, [0, base.height / 2, 0]),
    rod(baseTop, elbow),
    sphere('lampBody', joint, [elbow[0], elbow[1], 0]),
    rod(elbow, head),
    sphere('lampBody', joint, headPoint),
    cylinder('lampShade', { ...shade, open: true }, shadeCentre, [0, 0, LAMP.shadeLean]),
    sphere('bulb', LAMP.bulb, LAMP_BULB, { glow: 'bulb' }),
  ];
}

// ---- Bin and paper ball (easter egg, later) ----

export function binParts(): Part[] {
  const height = 0.105;
  return [
    cylinder('bin', { radiusTop: 0.054, radiusBottom: 0.045, height, open: true }, [0, height / 2, 0]),
    cylinder('bin', { radiusTop: 0.045, radiusBottom: 0.045, height: 0.003 }, [0, 0.0015, 0]),
  ];
}

/** A screwed-up sheet, 6 cm across. */
export const PAPER_BALL_RADIUS = 0.03;

export function paperBallParts(): Part[] {
  return [sphere('paperBall', PAPER_BALL_RADIUS, [0, PAPER_BALL_RADIUS, 0], { crumpled: true, turn: [20, 35, 0] })];
}
