/**
 * What each desk object is made of, as shapes (parts.ts) in its own frame:
 * the origin is the middle of its footprint on the desk (for wall objects,
 * the middle of its bottom edge on the wall), x across, y up, z out toward the
 * viewer. layout.ts says where each one stands.
 *
 * Stylised low-poly models built in code: bevelled boxes, lathes (a profile
 * spun round an axis) and chamfered extrusions (mesh.ts). Each keeps the
 * footprint and height of the plain stand-in it replaced, so the framing and
 * the links over the desk stay where they were (framing-kept.test.ts).
 */
import { add, boundsOf, scale, type Vec2, type Vec3 } from './geometry.ts';
import { arc, ringArc, roundedRect } from './outlines.ts';
import { box, cylinder, extrusion, lathe, partPoints, sphere, tiltX, type Part, type UvRect } from './parts.ts';
import { PITCH_DEGREES } from './view.ts';

const DEGREE = Math.PI / 180;
/** Lays an outline drawn in the x-y plane flat on the desk, its depth standing up. */
const FLAT: Vec3 = [-90, 0, 0];
/** Stands an outline drawn in the x-y plane side-on: its x runs out from the wall, its depth across. */
const SIDE_ON: Vec3 = [0, -90, 0];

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
/** The base's and lid's rounded corners, and the chamfer round their edges. */
const LAPTOP_CORNER = 0.012;
const LAPTOP_EDGE = 0.0015;

const hinge: Vec3 = [0, LAPTOP.baseHeight, -LAPTOP.baseDepth / 2];
/** Along the lid, from the hinge to its top edge. */
const lidUp: Vec3 = [0, Math.cos(LAPTOP.lidTilt * DEGREE), -Math.sin(LAPTOP.lidTilt * DEGREE)];
export const LID_NORMAL: Vec3 = [0, Math.sin(LAPTOP.lidTilt * DEGREE), Math.cos(LAPTOP.lidTilt * DEGREE)];
const lidTurn: Vec3 = [-LAPTOP.lidTilt, 0, 0];

/** A point on the lid, in the laptop's frame: `across` from its middle, `up` from the hinge, `out` off its face. */
export function onLid(across: number, up: number, out = 0): Vec3 {
  return add(add(add(hinge, [across, 0, 0]), scale(lidUp, up)), scale(LID_NORMAL, out));
}

/** The screen's glowing face, inside the bezel: the project windows are drawn on it (windows.ts). */
export const LAPTOP_SCREEN_SIZE = {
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
  const half = LAPTOP_SCREEN_SIZE.width / 2;
  const bottom = BEZEL.chin;
  const top = BEZEL.chin + LAPTOP_SCREEN_SIZE.height;
  return [
    onLid(-half, top, SCREEN_THICKNESS),
    onLid(half, top, SCREEN_THICKNESS),
    onLid(half, bottom, SCREEN_THICKNESS),
    onLid(-half, bottom, SCREEN_THICKNESS),
  ];
}

/** Keys in rows across the deck: three rows of eleven, then a row with the space bar, nearest the viewer. */
const KEYS = { width: 0.0175, depth: 0.017, height: 0.0012, pitch: 0.0215, rows: 4, columns: 11, middle: -0.035 } as const;

function keyboardParts(): Part[] {
  const { width, depth, height, pitch, rows, columns, middle } = KEYS;
  const y = LAPTOP.baseHeight + height / 2;
  const column = (index: number) => (index - (columns - 1) / 2) * pitch;
  const row = (index: number) => middle + (index - (rows - 1) / 2) * pitch;
  const key = (x: number, z: number, across: number = width) => box('keyboard', [across, height, depth], [x, y, z]);
  const letters = Array.from({ length: rows - 1 }, (_, i) => Array.from({ length: columns }, (_, j) => key(column(j), row(i))));
  const front = row(rows - 1);
  /** The space bar spans every column but the two at each end. */
  const space = (columns - 5) * pitch + width;
  return [...letters.flat(), ...[0, 1, columns - 2, columns - 1].map((j) => key(column(j), front)), key(0, front, space)];
}

export function laptopParts(): Part[] {
  const { width, baseDepth, baseHeight, lidHeight, lidThickness } = LAPTOP;
  const lid = roundedRect(width, lidHeight, LAPTOP_CORNER, 3).map(([x, y]): Vec2 => [x, y + lidHeight / 2]);
  const barrel = 0.0055;
  return [
    extrusion('laptopBody', roundedRect(width, baseDepth, LAPTOP_CORNER, 3), baseHeight, [0, baseHeight / 2, 0], {
      chamfer: LAPTOP_EDGE,
      turn: FLAT,
    }),
    ...keyboardParts(),
    box('rule', [0.095, 0.0008, 0.058], [0, baseHeight + 0.0004, 0.06]),
    // The hinge: a dark barrel along the back edge, where the lid turns.
    cylinder('keyboard', { radiusTop: barrel, radiusBottom: barrel, height: width - 0.05, segments: 12 }, add(hinge, [0, -0.0015, 0.003]), {
      turn: [0, 0, 90],
    }),
    extrusion('laptopBody', lid, lidThickness, onLid(0, 0, -lidThickness / 2), { chamfer: LAPTOP_EDGE, turn: lidTurn }),
    // Black glass over the lid's face, with the screen set in it.
    extrusion('keyboard', roundedRect(width - 0.008, lidHeight - 0.008, LAPTOP_CORNER - 0.004, 2), 0.0006, onLid(0, lidHeight / 2, 0.0003), {
      turn: lidTurn,
    }),
    box(
      'laptopScreen',
      [LAPTOP_SCREEN_SIZE.width, LAPTOP_SCREEN_SIZE.height, SCREEN_THICKNESS],
      onLid(0, BEZEL.chin + LAPTOP_SCREEN_SIZE.height / 2, SCREEN_THICKNESS / 2),
      { turn: lidTurn, glow: 'screen' },
    ),
  ];
}

// ---- Sticky notes (the live numbers, src/lib/desk/notes.ts): stuck to the lid's right edge, half on the bezel ----

/** A note's side, in metres. */
export const NOTE_SIZE = 0.075;
/** A note's thickness, in metres: its printed face is half this in front of its middle. */
export const NOTE_THICKNESS = 0.001;
const NOTES = [
  { across: 0.152, up: 0.137, spin: 4 },
  { across: 0.147, up: 0.066, spin: -3 },
] as const;

/** Where each note's face is on the notes' drawing (StickyNotes.tsx): its left half, then its right. */
export const NOTE_SHEETS: readonly UvRect[] = [
  [0, 0, 0.5, 1],
  [0.5, 0, 1, 1],
];

/** In the laptop's frame, as the notes ride on its lid; each printed with its sheet of the notes' drawing. */
export function stickyNoteParts(): Part[] {
  return NOTES.map(({ across, up, spin }, index) => {
    const print = NOTE_SHEETS[index];
    const turn: Vec3 = [-LAPTOP.lidTilt, 0, spin];
    return box('stickyNote', [NOTE_SIZE, NOTE_SIZE, NOTE_THICKNESS], onLid(across, up, 0.0045), print ? { turn, print } : { turn });
  });
}

// ---- Notebook (Skills): closed, with a label and an elastic band ----

const NOTEBOOK = { width: 0.15, height: 0.02, depth: 0.21, cover: 0.002, corner: 0.008 } as const;

export function notebookParts(): Part[] {
  const { width, height, depth, cover, corner } = NOTEBOOK;
  const outline = roundedRect(width, depth, corner, 2);
  const spine = height / 2;
  return [
    extrusion('notebookCover', outline, cover, [0, cover / 2, 0], { turn: FLAT }),
    box('paper', [width - 0.008, height - 2 * cover, depth - 0.008], [0.002, height / 2, 0]),
    extrusion('notebookCover', outline, cover, [0, height - cover / 2, 0], { turn: FLAT }),
    // The spine, rounded where the covers meet.
    cylinder(
      'notebookCover',
      { radiusTop: spine, radiusBottom: spine, height: depth - 2 * corner, segments: 12 },
      [-width / 2 + spine, height / 2, 0],
      { turn: [90, 0, 0] },
    ),
    box('paper', [0.07, 0.0004, 0.04], [-0.012, height + 0.0002, -0.055]),
    // The elastic band, standing just proud of the covers.
    box('ink', [0.006, height + 0.0003, depth + 0.0006], [width / 2 - 0.022, (height + 0.0003) / 2, 0]),
  ];
}

// ---- Trophy shelf (Achievements): a plank on two brackets, two cups and a plaque ----

const PLANK = { width: 0.24, thickness: 0.014, depth: 0.09, top: 0.059, middle: 0.045 } as const;
/**
 * A bracket seen side-on, as [out from the wall, up]: a wooden block under
 * the plank, its lower front edge rounded. It fills the stand-in's box, whose
 * lower front corner sets where the shelf's link ends below.
 */
const BRACKET_ROUND = 0.01;
const BRACKET: Vec2[] = [[0, 0], ...arc([0.06 - BRACKET_ROUND, BRACKET_ROUND], BRACKET_ROUND, 270, 360, 3), [0.06, 0.045], [0, 0.045]];

function bracket(x: number): Part {
  return extrusion('shelf', BRACKET, 0.012, [x, 0, 0], { chamfer: 0.001, turn: SIDE_ON });
}

/** A cup's profile above its plinth, as [radius, height]: a foot, a stem with a knop, a bowl hollowed out. */
const CUP: Vec2[] = [
  [0, 0],
  [0.013, 0],
  [0.006, 0.006],
  [0.0045, 0.012],
  [0.007, 0.0155],
  [0.0045, 0.019],
  [0.006, 0.022],
  [0.016, 0.026],
  [0.023, 0.034],
  [0.026, 0.045],
  [0.026, 0.055],
  [0.0235, 0.055],
  [0.0235, 0.046],
  [0.0205, 0.035],
  [0.013, 0.029],
  [0, 0.028],
];

/** A cup on a wooden plinth, `size` times the big one, with a handle at each side. */
function cup(at: Vec3, size: number): Part[] {
  const [x, y, z] = at;
  const plinth = 0.012 * size;
  const top = y + plinth;
  const handle = ringArc(0.012 * size, 0.0085 * size, -75, 75, 4);
  const handleAt = (side: number): Vec3 => [x + side * 0.021 * size, top + 0.043 * size, z];
  return [
    box('shelf', [0.042 * size, plinth, 0.034 * size], [x, y + plinth / 2, z], { bevel: 0.001 }),
    lathe('trophy', CUP.map(([radius, height]): Vec2 => [radius * size, height * size]), [x, top, z], { segments: 10 }),
    extrusion('trophy', handle, 0.003 * size, handleAt(1)),
    extrusion('trophy', handle, 0.003 * size, handleAt(-1), { turn: [0, 180, 0] }),
  ];
}

export function trophyShelfParts(): Part[] {
  const { width, thickness, depth, top, middle } = PLANK;
  return [
    bracket(-0.09),
    bracket(0.09),
    box('shelf', [width, thickness, depth], [0, top - thickness / 2, middle], { bevel: 0.0015 }),
    ...cup([0, top, middle], 1),
    ...cup([-0.075, top, middle], 0.78),
    // A plaque leaning on the wall, a medal on it.
    box('shelf', [0.052, 0.058, 0.008], [0.077, top + 0.029, 0.028], { turn: [-8, 0, 0], bevel: 0.0015 }),
    cylinder('trophy', { radiusTop: 0.015, radiusBottom: 0.015, height: 0.003, segments: 16 }, [0.077, top + 0.031, 0.0335], {
      turn: [82, 0, 0],
    }),
  ];
}

// ---- Wall calendar (Experience): a month on paper under a red header, on two wire rings ----

export function calendarParts(): Part[] {
  const [width, height] = [0.14, 0.18];
  const header = 0.036;
  const rows = [0.03, 0.056, 0.082, 0.108];
  const columns = [-0.045, -0.015, 0.015, 0.045];
  /** A wire ring seen side-on, open below where it passes through the paper. */
  const ring = ringArc(0.0045, 0.0033, -50, 230, 6);
  return [
    box('paper', [width, height, 0.003], [0, height / 2, 0.0015]),
    box('calendarHeader', [width, header, 0.004], [0, height - header / 2, 0.002]),
    ...rows.map((y) => box('rule', [width - 0.022, 0.0016, 0.0008], [0, y, 0.0034])),
    ...columns.map((x) => box('rule', [0.0016, 0.1, 0.0008], [x, 0.069, 0.0034])),
    ...[-0.035, 0.035].map((x) => extrusion('lampBody', ring, 0.0016, [x, height, 0.0045], { turn: SIDE_ON })),
  ];
}

// ---- Cricket bat and ball (About): a souvenir bat leaning on the wall ----

/** The blade's thickness: its face toward the viewer. */
const BLADE_THICKNESS = 0.035;
/** The blade's face, from the toe up: rounded toe corners, straight edges, square shoulders. */
const BLADE: Vec2[] = [
  [-0.039, 0],
  [0.039, 0],
  [0.0425, 0.005],
  [0.0425, 0.188],
  [0.039, 0.196],
  [0.0115, 0.2],
  [-0.0115, 0.2],
  [-0.039, 0.196],
  [-0.0425, 0.188],
  [-0.0425, 0.005],
];
/** The splice: the darker V on the face where the handle is set into the blade. */
const SPLICE: Vec2[] = [
  [-0.01, 0.199],
  [0, 0.165],
  [0.01, 0.199],
];
/** The rubber grip, from just inside the shoulders to the handle's rounded end. */
const GRIP: Vec2[] = [
  [0, 0.198],
  [0.0125, 0.198],
  [0.013, 0.202],
  [0.013, 0.298],
  [0.0115, 0.304],
  [0, 0.304],
];

function uprightBat(): Part[] {
  return [
    extrusion('batBlade', BLADE, BLADE_THICKNESS, [0, 0, 0], { chamfer: 0.003 }),
    extrusion('shelf', SPLICE, 0.0006, [0, 0, BLADE_THICKNESS / 2 + 0.0003]),
    lathe('batGrip', GRIP, [0, 0, 0], { segments: 12 }),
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
/** The seam: a raised band round the ball, its inner edge sunk inside the ball. */
const SEAM: Vec2[] = [
  [BALL_RADIUS - 0.0015, -0.0021],
  [BALL_RADIUS + 0.0002, -0.0017],
  [BALL_RADIUS + 0.0002, 0.0017],
  [BALL_RADIUS - 0.0015, 0.0021],
];

export function ballParts(): Part[] {
  return [
    sphere('ball', BALL_RADIUS, [0, BALL_RADIUS, 0]),
    // Tilted so the seam crosses the face the camera sees.
    lathe('seam', SEAM, [0, BALL_RADIUS, 0], { turn: [0, -30, 75] }),
  ];
}

// ---- Printed résumé (Résumé PDF): one sheet in a low tray ----

/**
 * A4's proportions (1 : √2) at 18.5 cm across. A full 21 cm sheet draws at
 * about 250 px at 1440 x 900 even in the furthest free corner of the desk, so
 * the sheet is scaled down to read as a small prop beside the laptop.
 */
export const RESUME_SHEET = { width: 0.185, depth: 0.185 * Math.SQRT2 } as const;
const TRAY = { rim: 0.005, clearance: 0.004, height: 0.016, floor: 0.004, bevel: 0.0015 } as const;

export function resumeParts(): Part[] {
  const { rim, clearance, height, floor, bevel } = TRAY;
  const width = RESUME_SHEET.width + 2 * (rim + clearance);
  const depth = RESUME_SHEET.depth + 2 * (rim + clearance);
  const side = width / 2 - rim / 2;
  const end = depth / 2 - rim / 2;
  const sheetTop = floor + 0.0006;
  const lines = [0.13, 0.15, 0.14, 0.12, 0.15, 0.1, 0.14];
  const top = -RESUME_SHEET.depth / 2;
  return [
    box('tray', [width, floor, depth], [0, floor / 2, 0]),
    box('tray', [rim, height, depth], [-side, height / 2, 0], { bevel }),
    box('tray', [rim, height, depth], [side, height / 2, 0], { bevel }),
    box('tray', [width, height, rim], [0, height / 2, -end], { bevel }),
    box('tray', [width, height * 0.55, rim], [0, (height * 0.55) / 2, end], { bevel }),
    box('paper', [RESUME_SHEET.width, 0.0006, RESUME_SHEET.depth], [0, floor + 0.0003, 0]),
    // The name, then lines of text.
    box('ink', [0.085, 0.0002, 0.007], [-0.035, sheetTop + 0.0001, top + 0.028]),
    ...lines.map((length, i) =>
      box('rule', [length, 0.0002, 0.003], [-0.0775 + length / 2, sheetTop + 0.0001, top + 0.055 + i * 0.024]),
    ),
  ];
}

// ---- Phone (Contact): face up ----

const PHONE = { width: 0.07, depth: 0.145, height: 0.009, corner: 0.009 } as const;

export function phoneParts(): Part[] {
  const { width, depth, height, corner } = PHONE;
  return [
    extrusion('phone', roundedRect(width, depth, corner, 3), height, [0, height / 2, 0], { chamfer: 0.0015, turn: FLAT }),
    extrusion('phoneScreen', roundedRect(width - 0.006, depth - 0.008, corner - 0.003, 3), 0.0008, [0, height + 0.0004, 0], {
      turn: FLAT,
    }),
  ];
}

// ---- Desk lamp (theme): an arm lamp whose shade leans over the desk, along its +x ----

const LAMP = {
  /** Each arm is two thin rods, either side of the lamp's middle. */
  rod: { radius: 0.003, apart: 0.007 },
  /** The pivots the arms turn on, across the lamp. */
  knuckle: { radius: 0.009, length: 0.024 },
  foot: [0, 0.026] as const,
  elbow: [-0.035, 0.2] as const,
  head: [0.125, 0.262] as const,
  /** The shade points this many degrees up from straight down, toward +x: across to the front of the desk. */
  shadeLean: 60,
  /** From the head to the middle of the shade, along where it points. */
  shadeReach: 0.0455,
} as const;

/** The base: a weighted dome with a collar the arm stands in. */
const LAMP_BASE: Vec2[] = [
  [0, 0],
  [0.06, 0],
  [0.06, 0.004],
  [0.056, 0.009],
  [0.045, 0.014],
  [0.02, 0.016],
  [0.011, 0.0165],
  [0.011, 0.024],
  [0, 0.024],
];
/**
 * The shade about its middle, its narrow end up toward the head: a tulip
 * with a wall, flaring open toward the desk, inside the cone it replaced.
 */
const SHADE: Vec2[] = [
  [0, 0.0435],
  [0.009, 0.0435],
  [0.009, 0.039],
  [0.022, 0.0375],
  [0.03, 0.012],
  [0.042, -0.02],
  [0.056, -0.0375],
  [0.0535, -0.0375],
  [0.0395, -0.02],
  [0.0275, 0.011],
  [0.02, 0.034],
  [0, 0.035],
];
/** The bulb about its middle, its glass toward the shade's mouth. */
const BULB: Vec2[] = [
  [0, -0.016],
  [0.008, -0.014],
  [0.014, -0.008],
  [0.016, 0],
  [0.013, 0.008],
  [0.007, 0.013],
  [0.007, 0.02],
  [0, 0.02],
];

/** Twin rods from `from` to `to` in the lamp's x-y plane. */
function rods(from: readonly [number, number], to: readonly [number, number]): Part[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const lean = Math.atan2(dx, dy) / DEGREE;
  const { radius, apart } = LAMP.rod;
  return [-apart, apart].map((z) =>
    cylinder(
      'lampBody',
      { radiusTop: radius, radiusBottom: radius, height: length, segments: 8 },
      [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, z],
      { turn: [0, 0, -lean] },
    ),
  );
}

/** A pivot across the arm, along z. */
function knuckle([x, y]: readonly [number, number]): Part {
  const { radius, length } = LAMP.knuckle;
  return cylinder('lampBody', { radiusTop: radius, radiusBottom: radius, height: length, segments: 12 }, [x, y, 0], {
    turn: [90, 0, 0],
  });
}

/** Straight down the shade, toward +x: where its light goes. */
export const LAMP_AIM: Vec3 = [Math.sin(LAMP.shadeLean * DEGREE), -Math.cos(LAMP.shadeLean * DEGREE), 0];
const headPoint: Vec3 = [LAMP.head[0], LAMP.head[1], 0];
/** The bulb, in the lamp's frame: the light source at night. */
export const LAMP_BULB: Vec3 = add(headPoint, scale(LAMP_AIM, 0.032));

export function lampParts(): Part[] {
  const { foot, elbow, head } = LAMP;
  const shadeTurn: Vec3 = [0, 0, LAMP.shadeLean];
  return [
    lathe('lampBody', LAMP_BASE, [0, 0, 0], { segments: 16 }),
    knuckle(foot),
    ...rods(foot, elbow),
    knuckle(elbow),
    ...rods(elbow, head),
    knuckle(head),
    lathe('lampShade', SHADE, add(headPoint, scale(LAMP_AIM, LAMP.shadeReach)), { segments: 16, turn: shadeTurn }),
    lathe('bulb', BULB, LAMP_BULB, { segments: 12, turn: shadeTurn, glow: 'bulb' }),
  ];
}

// ---- Bin and paper ball (the easter egg: src/lib/desk/paper-ball.ts; paper-ball-look.ts reads the bin's sizes from this wall) ----

/** The bin's wall, out along the floor, up the outside to a rolled rim and back down inside. */
const BIN: Vec2[] = [
  [0, 0],
  [0.045, 0],
  [0.0535, 0.1],
  [0.055, 0.1015],
  [0.054, 0.105],
  [0.0515, 0.105],
  [0.0425, 0.004],
  [0, 0.004],
];

export function binParts(): Part[] {
  return [lathe('bin', BIN, [0, 0, 0], { segments: 16 })];
}

/** A screwed-up sheet, 6 cm across. */
export const PAPER_BALL_RADIUS = 0.03;

export function paperBallParts(): Part[] {
  return [sphere('paperBall', PAPER_BALL_RADIUS, [0, PAPER_BALL_RADIUS, 0], { crumpled: true, turn: [20, 35, 0] })];
}
