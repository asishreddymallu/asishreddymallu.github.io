/**
 * One three.js material per desk material, repainted when the theme changes.
 * Colours come from src/lib/desk/palette.ts; here is only how each surface
 * takes the light.
 */
import { MeshStandardMaterial } from 'three';
import { DESK_OBJECTS } from '../../../lib/desk/layout';
import { DESK_MATERIALS, deskColour, type DeskMaterial } from '../../../lib/desk/palette';
import type { Theme } from '../../../lib/theme';

export type DeskMaterials = Readonly<Record<DeskMaterial, MeshStandardMaterial>>;

const NAMES = Object.keys(DESK_MATERIALS.light) as DeskMaterial[];

/** Paper and wood are matt; the cups and the phone catch a highlight. */
const ROUGHNESS: Partial<Record<DeskMaterial, number>> = {
  laptopBody: 0.45,
  /** Matt, so only its own light shows: no lamp or window glints on it. */
  laptopScreen: 1,
  keyboard: 0.6,
  trophy: 0.32,
  ball: 0.5,
  phone: 0.35,
  phoneScreen: 0.2,
  lampBody: 0.45,
  lampShade: 0.5,
  bulb: 0.4,
};
const MATT = 0.85;

/** Every shape is closed (hollow ones, the lamp's shade and the bin, have walls), so one side is enough. */
export function createMaterials(): DeskMaterials {
  const entries = NAMES.map((name) => {
    const material = new MeshStandardMaterial({ roughness: ROUGHNESS[name] ?? MATT, metalness: 0 });
    return [name, material] as const;
  });
  return Object.fromEntries(entries) as Record<DeskMaterial, MeshStandardMaterial>;
}

/** Materials of the parts that glow, the laptop's screen and the lamp's bulb: their colour is also their light. */
const GLOWING: ReadonlySet<DeskMaterial> = new Set(
  DESK_OBJECTS.flatMap(({ parts }) => parts)
    .filter(({ glow }) => glow !== undefined)
    .map(({ material }) => material),
);

/**
 * The screen makes its own light, so no lamp or window shows on it. Lit from
 * outside, its gloss caught the light in front of it as a bright spot.
 */
const SELF_LIT: ReadonlySet<DeskMaterial> = new Set<DeskMaterial>(['laptopScreen']);
const UNLIT = '#000000';
/**
 * The screen's colours are drawn on it, the project windows on its teal
 * (ScreenWindows.tsx): it glows white through that drawing, so what is drawn
 * is what shows.
 */
const DRAWN: ReadonlySet<DeskMaterial> = new Set<DeskMaterial>(['laptopScreen']);
const WHITE = '#FFFFFF';

/** Colours for the theme. How brightly the bulb glows is up to Lights.tsx. */
export function paintMaterials(materials: DeskMaterials, theme: Theme): void {
  for (const name of NAMES) {
    const colour = deskColour(theme, name);
    materials[name].color.set(SELF_LIT.has(name) ? UNLIT : colour);
    if (GLOWING.has(name)) materials[name].emissive.set(DRAWN.has(name) ? WHITE : colour);
  }
}

export function disposeMaterials(materials: DeskMaterials): void {
  for (const material of Object.values(materials)) material.dispose();
}
