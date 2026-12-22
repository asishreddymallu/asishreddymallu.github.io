import { describe, expect, it } from 'vitest';
import { GLOW_WAVES, glowDim, SCREEN_DIM } from '../../../src/lib/desk/idle';

const SECONDS = Array.from({ length: 2000 }, (_, i) => i * 0.05);
/** DESIGN.md section 5: "Very slow ambient motion only ... Nothing loops fast." */
const SHORTEST_PERIOD_S = 2;

describe('the idle screen glow', () => {
  it('darkens the screen by a faint share at most, and never brightens it', () => {
    for (const t of SECONDS) {
      expect(glowDim(t)).toBeGreaterThanOrEqual(0);
      expect(glowDim(t)).toBeLessThanOrEqual(SCREEN_DIM);
    }
    expect(SCREEN_DIM).toBeLessThanOrEqual(0.05);
  });

  it('shares its darkest between the waves', () => {
    const darkest = GLOW_WAVES.reduce((sum, wave) => sum + wave.darkest, 0);
    expect(darkest).toBeCloseTo(SCREEN_DIM, 10);
  });

  it('changes slowly: nothing loops fast (DESIGN.md section 5)', () => {
    for (const wave of GLOW_WAVES) expect(wave.periodS).toBeGreaterThanOrEqual(SHORTEST_PERIOD_S);
    for (const t of SECONDS) expect(Math.abs(glowDim(t + 0.1) - glowDim(t))).toBeLessThan(0.005);
  });

  it('does change over time, without visibly repeating', () => {
    const values = new Set(SECONDS.map((t) => glowDim(t).toFixed(5)));
    expect(values.size).toBeGreaterThan(100);
    const periods = GLOW_WAVES.map((wave) => wave.periodS.toFixed(3));
    expect(new Set(periods).size).toBe(GLOW_WAVES.length);
  });

  it('starts each wave part way through, as a negative CSS delay within one period', () => {
    for (const wave of GLOW_WAVES) {
      expect(wave.delayS).toBeLessThanOrEqual(0);
      expect(wave.delayS).toBeGreaterThan(-wave.periodS);
    }
  });
});
