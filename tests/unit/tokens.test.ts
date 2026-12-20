import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The colour tokens from DESIGN.md section 2. This table is the contract:
// tokens.css must define exactly these values for each theme.
const DESIGN_TOKENS = {
  light: {
    '--bg': '#F3EEE4',
    '--surface': '#FFFDF8',
    '--text': '#1C1A17',
    '--muted': '#6B645A',
    '--lamp': '#E39B2D',
    '--ball': '#B23A2E',
    '--screen': '#2F7F7A',
  },
  dark: {
    '--bg': '#14120F',
    '--surface': '#1E1B17',
    '--text': '#EFE8DA',
    '--muted': '#A39A8B',
    '--lamp': '#F2A541',
    '--ball': '#D0533F',
    '--screen': '#4FA39D',
  },
} as const;

type Theme = keyof typeof DESIGN_TOKENS;

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

/** Returns the body of the rule whose selector list contains `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}[^{]*\\{([^}]*)\\}`).exec(css);
  if (!match?.[1]) throw new Error(`No rule found for ${selector}`);
  return match[1];
}

function readToken(theme: Theme, name: string): string | undefined {
  const body = ruleBody(`[data-theme='${theme}']`);
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(body);
  return match?.[1]?.toUpperCase();
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('design tokens', () => {
  for (const theme of Object.keys(DESIGN_TOKENS) as Theme[]) {
    describe(`${theme} theme`, () => {
      for (const [name, value] of Object.entries(DESIGN_TOKENS[theme])) {
        it(`defines ${name} as ${value}`, () => {
          expect(readToken(theme, name)).toBe(value);
        });
      }

      it('keeps muted text at 4.5:1 or more on the page background', () => {
        const tokens = DESIGN_TOKENS[theme];
        expect(contrast(tokens['--muted'], tokens['--bg'])).toBeGreaterThanOrEqual(4.5);
      });

      it('keeps body text at 7:1 or more on surfaces', () => {
        const tokens = DESIGN_TOKENS[theme];
        expect(contrast(tokens['--text'], tokens['--surface'])).toBeGreaterThanOrEqual(7);
      });
    });
  }

  it('uses the light theme as the default on :root', () => {
    expect(css).toMatch(/:root,\s*\[data-theme='light'\]/);
  });

  it('defines the 8 px spacing scale from DESIGN.md', () => {
    const steps = [4, 8, 12, 16, 24, 32, 48, 64, 96, 128];
    for (const px of steps) {
      expect(css).toContain(`: ${px / 16}rem;`);
    }
  });

  it('defines both radii (6 px controls, 14 px panels)', () => {
    expect(css).toMatch(/--radius-control:\s*6px/);
    expect(css).toMatch(/--radius-panel:\s*14px/);
  });
});
