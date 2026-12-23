/**
 * The desk's colours. Every material is a palette token from tokens.css, made
 * lighter, darker or greyer in OKLCH, so it keeps its token's hue (DESIGN.md:
 * "All tints/shades of an accent keep its hue"). Plain functions, so the
 * scene, the poster script and the tests share them without three.js.
 */
import type { Theme } from '../theme.ts';

export type PaletteToken = 'bg' | 'surface' | 'text' | 'muted' | 'lamp' | 'ball' | 'screen';
export type Palette = Readonly<Record<PaletteToken, string>>;

/** The tokens of DESIGN.md section 2, as tokens.css defines them (a test keeps them in step). */
export const PALETTE: Readonly<Record<Theme, Palette>> = {
  light: {
    bg: '#F3EEE4',
    surface: '#FFFDF8',
    text: '#1C1A17',
    muted: '#6B645A',
    lamp: '#E39B2D',
    ball: '#B23A2E',
    screen: '#2F7F7A',
  },
  dark: {
    bg: '#14120F',
    surface: '#1E1B17',
    text: '#EFE8DA',
    muted: '#A39A8B',
    lamp: '#F2A541',
    ball: '#D0533F',
    screen: '#4FA39D',
  },
};

/** OKLCH: lightness 0 to 1, chroma from 0 (grey), hue in degrees from 0 to 360. */
export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

export interface ShadeChange {
  /** Added to the OKLCH lightness, as `calc(l + n)` does in CSS. */
  readonly lightness?: number;
  /** Multiplies the OKLCH chroma: under 1 is greyer, over 1 more vivid. */
  readonly chroma?: number;
}

type Rgb = readonly [r: number, g: number, b: number];

const HEX = /^#[0-9a-f]{6}$/i;
const DEGREES_PER_RADIAN = 180 / Math.PI;
/** Floating-point slack when checking a colour fits sRGB, far below one 8-bit step. */
const GAMUT_SLACK = 1e-7;
/** Halvings of the chroma when fitting a colour into sRGB; 2^-32 of it is exact enough. */
const GAMUT_STEPS = 32;

function parseHex(hex: string): Rgb {
  if (!HEX.test(hex)) throw new Error(`Expected a colour like #2F7F7A, got "${hex}".`);
  const channel = (start: number) => Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

const toLinear = (c: number) => (c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.003_130_8 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** Linear sRGB to OKLab, with Björn Ottosson's matrices. */
function linearToOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  return [
    0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
    1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
    0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
  ];
}

function oklabToLinear([lightness, a, b]: Rgb): Rgb {
  const l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
  return [
    4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
    -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
    -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
  ];
}

function oklchToLinear({ l, c, h }: Oklch): Rgb {
  const radians = h / DEGREES_PER_RADIAN;
  return oklabToLinear([l, c * Math.cos(radians), c * Math.sin(radians)]);
}

const fitsSrgb = (rgb: Rgb) => rgb.every((c) => c >= -GAMUT_SLACK && c <= 1 + GAMUT_SLACK);

/**
 * The colour itself if sRGB can show it, otherwise the most vivid colour with
 * the same lightness and hue that it can (lowering chroma, as CSS Color 4 does).
 */
function fitSrgb(colour: Oklch): Rgb {
  const linear = oklchToLinear(colour);
  if (fitsSrgb(linear)) return linear;
  let inside = 0;
  let outside = colour.c;
  for (let step = 0; step < GAMUT_STEPS; step += 1) {
    const middle = (inside + outside) / 2;
    if (fitsSrgb(oklchToLinear({ ...colour, c: middle }))) inside = middle;
    else outside = middle;
  }
  return oklchToLinear({ ...colour, c: inside });
}

function toHex(linear: Rgb): string {
  const byte = (c: number) => Math.round(toGamma(Math.min(1, Math.max(0, c))) * 255);
  return `#${linear.map((c) => byte(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** A `#RRGGBB` colour in OKLCH. */
export function oklch(hex: string): Oklch {
  const [l, a, b] = linearToOklab(parseHex(hex).map(toLinear) as unknown as Rgb);
  const h = Math.atan2(b, a) * DEGREES_PER_RADIAN;
  return { l, c: Math.hypot(a, b), h: h < 0 ? h + 360 : h };
}

/** `hex` made lighter, darker, greyer or more vivid, keeping its hue; as `#RRGGBB`. */
export function shade(hex: string, { lightness = 0, chroma = 1 }: ShadeChange): string {
  if (chroma < 0) throw new Error(`Chroma can only be scaled by 0 or more, got ${chroma}.`);
  const { l, c, h } = oklch(hex);
  return toHex(fitSrgb({ l: Math.min(1, Math.max(0, l + lightness)), c: c * chroma, h }));
}

/** `hex` glowing `factor` times as brightly, in linear light as a lit screen does, up to white; as `#RRGGBB`. */
export function glow(hex: string, factor: number): string {
  return toHex(parseHex(hex).map((c) => toLinear(c) * factor) as unknown as Rgb);
}

/**
 * What to print on paper of colour `paper` so it shows as `ink`, as `#RRGGBB`:
 * a material's colour multiplies its map in linear light, so this is `ink`
 * over `paper`, channel by channel. `ink` must be no lighter than the paper in
 * any channel; where it is, the print is white there.
 */
export function printedOn(ink: string, paper: string): string {
  const under = parseHex(paper).map(toLinear);
  return toHex(parseHex(ink).map((c, channel) => toLinear(c) / (under[channel] ?? 1)) as unknown as Rgb);
}

/** `printed` as it shows on `paper`, their product in linear light; as `#RRGGBB`. */
export function laidOn(printed: string, paper: string): string {
  const under = parseHex(paper).map(toLinear);
  return toHex(parseHex(printed).map((c, channel) => toLinear(c) * (under[channel] ?? 1)) as unknown as Rgb);
}

/** A grey of `share` in linear light (0 black, 1 white), as `#RRGGBB`: printed, it darkens paper by that share. */
export function linearGrey(share: number): string {
  return toHex([share, share, share]);
}

/** WCAG's relative luminance of a `#RRGGBB` colour, from 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(toLinear) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast ratio between two `#RRGGBB` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A desk material: which token it comes from, and how it is shaded. */
export interface MaterialRecipe extends ShadeChange {
  readonly token: PaletteToken;
}

export type DeskMaterial =
  | 'deskTop'
  | 'deskEdge'
  | 'laptopBody'
  | 'laptopScreen'
  | 'paper'
  | 'ink'
  | 'calendarHeader'
  | 'stickyNote'
  | 'notebookCover'
  | 'trophy'
  | 'shelf'
  | 'batBlade'
  | 'batGrip'
  | 'ball'
  | 'phone'
  | 'lampBody'
  | 'bulb'
  | 'bin'
  | 'paperBall'
  | 'keyboard'
  | 'rule'
  | 'seam'
  | 'tray'
  | 'phoneScreen'
  | 'lampShade';

type Materials = Readonly<Record<DeskMaterial, MaterialRecipe>>;

/**
 * Day: a honey desk under daylight. Night: the same objects a shade darker,
 * lit mostly by the lamp. Text and muted swap lightness between the themes, so
 * dark things (the phone, the grip) come from `bg` at night.
 */
export const DESK_MATERIALS: Readonly<Record<Theme, Materials>> = {
  light: {
    deskTop: { token: 'lamp', lightness: -0.12, chroma: 0.42 },
    deskEdge: { token: 'lamp', lightness: -0.26, chroma: 0.4 },
    laptopBody: { token: 'muted', lightness: 0.2 },
    laptopScreen: { token: 'screen' },
    paper: { token: 'surface' },
    ink: { token: 'text' },
    calendarHeader: { token: 'ball' },
    stickyNote: { token: 'lamp', lightness: 0.1, chroma: 0.6 },
    notebookCover: { token: 'screen', lightness: -0.12 },
    trophy: { token: 'lamp' },
    shelf: { token: 'lamp', lightness: -0.3, chroma: 0.4 },
    batBlade: { token: 'lamp', lightness: 0.06, chroma: 0.35 },
    batGrip: { token: 'text' },
    ball: { token: 'ball' },
    phone: { token: 'text', lightness: 0.04 },
    lampBody: { token: 'text', lightness: 0.08 },
    bulb: { token: 'lamp', lightness: 0.12, chroma: 0.7 },
    bin: { token: 'muted' },
    paperBall: { token: 'surface', lightness: -0.04 },
    keyboard: { token: 'text', lightness: 0.15 },
    rule: { token: 'muted', lightness: 0.12 },
    seam: { token: 'surface', lightness: -0.05 },
    tray: { token: 'text', lightness: 0.1 },
    phoneScreen: { token: 'screen', lightness: -0.34, chroma: 0.6 },
    lampShade: { token: 'lamp', lightness: -0.06 },
  },
  dark: {
    deskTop: { token: 'lamp', lightness: -0.36, chroma: 0.4 },
    deskEdge: { token: 'lamp', lightness: -0.48, chroma: 0.36 },
    laptopBody: { token: 'muted', lightness: -0.18 },
    laptopScreen: { token: 'screen' },
    paper: { token: 'text', lightness: -0.06 },
    ink: { token: 'bg' },
    calendarHeader: { token: 'ball' },
    stickyNote: { token: 'lamp', lightness: -0.02, chroma: 0.6 },
    notebookCover: { token: 'screen', lightness: -0.2 },
    trophy: { token: 'lamp' },
    shelf: { token: 'lamp', lightness: -0.5, chroma: 0.36 },
    batBlade: { token: 'lamp', lightness: -0.1, chroma: 0.35 },
    batGrip: { token: 'bg', lightness: 0.06 },
    ball: { token: 'ball' },
    phone: { token: 'bg', lightness: 0.06 },
    lampBody: { token: 'bg', lightness: 0.12 },
    bulb: { token: 'lamp', lightness: 0.1, chroma: 0.7 },
    bin: { token: 'muted', lightness: -0.22 },
    paperBall: { token: 'text', lightness: -0.08 },
    keyboard: { token: 'bg', lightness: 0.08 },
    rule: { token: 'muted', lightness: -0.1 },
    seam: { token: 'text', lightness: -0.1 },
    tray: { token: 'bg', lightness: 0.1 },
    phoneScreen: { token: 'screen', lightness: -0.42, chroma: 0.6 },
    lampShade: { token: 'lamp', lightness: -0.1 },
  },
};

function cook(theme: Theme, { token, ...change }: MaterialRecipe): string {
  return shade(PALETTE[theme][token], change);
}

/** The colour of a desk material in a theme, as `#RRGGBB`. */
export function deskColour(theme: Theme, material: DeskMaterial): string {
  return cook(theme, DESK_MATERIALS[theme][material]);
}

/** The lights over the desk, and the shadows under its objects. */
export type DeskLight = 'sun' | 'sky' | 'ground' | 'lampLight' | 'screenLight' | 'cursorGlow' | 'shadow';

/**
 * Light colours come from the same tokens: warm daylight from the paper
 * colours, the lamp's light from the lamp, and shadows a deep shade of the
 * desk they fall on (DESIGN.md: "Shadows are tinted with the colour beneath
 * them (warm), never neutral grey").
 */
export const DESK_LIGHTS: Readonly<Record<Theme, Readonly<Record<DeskLight, MaterialRecipe>>>> = {
  light: {
    sun: { token: 'surface' },
    sky: { token: 'surface' },
    ground: { token: 'lamp', lightness: -0.12, chroma: 0.42 },
    lampLight: { token: 'lamp', lightness: 0.2, chroma: 0.45 },
    screenLight: { token: 'screen', lightness: 0.1 },
    cursorGlow: { token: 'lamp', lightness: 0.12, chroma: 0.7 },
    shadow: { token: 'lamp', lightness: -0.46, chroma: 0.42 },
  },
  dark: {
    sun: { token: 'text' },
    sky: { token: 'text', lightness: -0.1 },
    ground: { token: 'lamp', lightness: -0.36, chroma: 0.4 },
    lampLight: { token: 'lamp', lightness: 0.12, chroma: 0.55 },
    screenLight: { token: 'screen', lightness: 0.1 },
    cursorGlow: { token: 'lamp', lightness: 0.08, chroma: 0.7 },
    shadow: { token: 'lamp', lightness: -0.62, chroma: 0.36 },
  },
};

/** The colour of a light or shadow over the desk in a theme, as `#RRGGBB`. */
export function deskLightColour(theme: Theme, light: DeskLight): string {
  return cook(theme, DESK_LIGHTS[theme][light]);
}
