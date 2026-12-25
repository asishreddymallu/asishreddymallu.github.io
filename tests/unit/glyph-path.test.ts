/**
 * A glyph's outline as a short SVG path (src/lib/glyph-path.ts): whole font
 * units, an absolute first move, relative steps after it.
 */
import { describe, expect, it } from 'vitest';
import { compactPath, type PathCommand } from '../../src/lib/glyph-path';

const SQUARE: readonly PathCommand[] = [
  { type: 'M', values: [10.4, 0] },
  { type: 'L', values: [20, 0.6] },
  { type: 'Q', values: [30, 10, 40, 0] },
  { type: 'C', values: [40, -5, 30, -10, 20, -10] },
  { type: 'Z', values: [] },
  { type: 'M', values: [50, 5] },
  { type: 'L', values: [60, 5] },
  { type: 'Z', values: [] },
];

/** The absolute points a compact path passes through, read back from it. */
function pointsOf(path: string): number[][] {
  const points: number[][] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  for (const [, command = '', numbers = ''] of path.matchAll(/([MmLlQqCcZz])([^MmLlQqCcZz]*)/g)) {
    const values = (numbers.match(/-?\d+/g) ?? []).map(Number);
    if (command === 'z' || command === 'Z') {
      [x, y] = [startX, startY];
      continue;
    }
    const relative = command === command.toLowerCase();
    const pairs: number[][] = [];
    for (let index = 0; index < values.length; index += 2) {
      pairs.push([(relative ? x : 0) + (values[index] ?? 0), (relative ? y : 0) + (values[index + 1] ?? 0)]);
    }
    points.push(...pairs);
    const end = pairs.at(-1) ?? [x, y];
    [x, y] = [end[0] ?? 0, end[1] ?? 0];
    if (command === 'M' || command === 'm') [startX, startY] = [x, y];
  }
  return points;
}

describe('compactPath', () => {
  it('writes whole units, moved across, as relative steps after an absolute first move', () => {
    expect(compactPath(SQUARE, 100)).toBe('M110 0l10 1q10 9 20-1c0-5-10-10-20-10zm40 5l10 0z');
  });

  it('passes through every point of the outline, rounded, with each new outline started from where the last one closed', () => {
    const rounded = SQUARE.flatMap(({ values }) => {
      const pairs: number[][] = [];
      for (let index = 0; index < values.length; index += 2) {
        pairs.push([Math.round((values[index] ?? 0) + 100), Math.round(values[index + 1] ?? 0)]);
      }
      return pairs;
    });
    expect(pointsOf(compactPath(SQUARE, 100))).toEqual(rounded);
  });

  it('writes nothing for an outline with nothing in it, such as a space', () => {
    expect(compactPath([], 600)).toBe('');
  });
});
