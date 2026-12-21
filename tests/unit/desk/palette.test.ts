import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DESK_LIGHTS,
  DESK_MATERIALS,
  deskColour,
  deskLightColour,
  oklch,
  PALETTE,
  shade,
  type PaletteToken,
} from '../../../src/lib/desk/palette';
import type { Theme } from '../../../src/lib/theme';

const THEMES: readonly Theme[] = ['light', 'dark'];
const TOKENS = Object.keys(PALETTE.light) as PaletteToken[];
/** Below this OKLCH chroma a colour reads as grey, and its hue means little. */
const GREY_CHROMA = 0.04;
/** 8-bit rounding moves a hue by a little; DESIGN.md asks for the same hue. */
const HUE_TOLERANCE_DEGREES = 1.5;

const css = readFileSync(new URL('../../../src/styles/tokens.css', import.meta.url), 'utf8');

function cssToken(theme: Theme, token: PaletteToken): string | undefined {
  const rule = new RegExp(`\\[data-theme='${theme}'\\][^{]*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  return new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{6})`).exec(rule)?.[1]?.toUpperCase();
}

function hueGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % 360;
  return Math.min(gap, 360 - gap);
}

describe('palette', () => {
  for (const theme of THEMES) {
    it.each(TOKENS)(`mirrors tokens.css for --%s in the ${theme} theme`, (token) => {
      expect(PALETTE[theme][token]).toBe(cssToken(theme, token));
    });
  }
});

describe('shade', () => {
  it('leaves a colour as it is when nothing changes', () => {
    expect(shade('#2F7F7A', {})).toBe('#2F7F7A');
  });

  it('refuses what is not a #RRGGBB colour, or a negative chroma', () => {
    expect(() => shade('teal', {})).toThrow(/#2F7F7A/);
    expect(() => shade('#2F7F7A', { chroma: -1 })).toThrow(/0 or more/);
  });

  it('lightens and darkens in OKLCH lightness', () => {
    const base = oklch('#2F7F7A').l;
    expect(oklch(shade('#2F7F7A', { lightness: 0.1 })).l).toBeCloseTo(base + 0.1, 2);
    expect(oklch(shade('#2F7F7A', { lightness: -0.1 })).l).toBeCloseTo(base - 0.1, 2);
  });

  it.each(TOKENS.flatMap((token) => THEMES.map((theme) => [theme, token] as const)))(
    'keeps the hue of the %s %s token',
    (theme, token) => {
      const colour = PALETTE[theme][token];
      for (const change of [{ lightness: -0.25 }, { lightness: 0.2, chroma: 0.6 }, { chroma: 0.4 }]) {
        const shaded = shade(colour, change);
        expect(shaded).toMatch(/^#[0-9A-F]{6}$/);
        if (oklch(colour).c < GREY_CHROMA || oklch(shaded).c < GREY_CHROMA) continue;
        expect(hueGap(oklch(shaded).h, oklch(colour).h)).toBeLessThan(HUE_TOLERANCE_DEGREES);
      }
    },
  );
});

describe('desk colours', () => {
  it('derives every material from a palette token, in both themes, keeping its hue', () => {
    for (const theme of THEMES) {
      for (const [material, recipe] of Object.entries(DESK_MATERIALS[theme])) {
        const colour = deskColour(theme, material as keyof (typeof DESK_MATERIALS)['light']);
        const token = PALETTE[theme][recipe.token];
        expect(colour, material).toMatch(/^#[0-9A-F]{6}$/);
        if (oklch(token).c < GREY_CHROMA || oklch(colour).c < GREY_CHROMA) continue;
        expect(hueGap(oklch(colour).h, oklch(token).h), `${theme} ${material}`).toBeLessThan(
          HUE_TOLERANCE_DEGREES,
        );
      }
    }
  });

  it('derives every light and shadow colour from a palette token, keeping its hue', () => {
    for (const theme of THEMES) {
      for (const [light, recipe] of Object.entries(DESK_LIGHTS[theme])) {
        const colour = deskLightColour(theme, light as keyof (typeof DESK_LIGHTS)['light']);
        const token = PALETTE[theme][recipe.token];
        expect(colour, light).toMatch(/^#[0-9A-F]{6}$/);
        if (oklch(token).c < GREY_CHROMA || oklch(colour).c < GREY_CHROMA) continue;
        expect(hueGap(oklch(colour).h, oklch(token).h), `${theme} ${light}`).toBeLessThan(HUE_TOLERANCE_DEGREES);
      }
    }
    expect(Object.keys(DESK_LIGHTS.dark).toSorted()).toEqual(Object.keys(DESK_LIGHTS.light).toSorted());
  });

  it('names the same materials in both themes', () => {
    expect(Object.keys(DESK_MATERIALS.dark).toSorted()).toEqual(Object.keys(DESK_MATERIALS.light).toSorted());
  });
});
