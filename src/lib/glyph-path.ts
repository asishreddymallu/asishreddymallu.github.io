/**
 * A glyph's outline as a short SVG path: whole font units (a thousandth of
 * the type's size, far under a pixel at any size it is drawn), an absolute
 * first move so outlines can be joined end to end, and relative steps after
 * it, which are shorter and repeat for repeated digits. Used by the build to
 * draw the sticky notes' numbers on the shelf (src/lib/astro/shelf-figures.ts).
 */

/** One command of an outline, absolute, as HarfBuzz gives it (glyphToJson): M, L, Q, C or Z. */
export interface PathCommand {
  readonly type: string;
  readonly values: readonly number[];
}

const join = (values: readonly number[]): string => values.join(' ').replaceAll(' -', '-');

/** `commands` moved `dx` font units across, written short. */
export function compactPath(commands: readonly PathCommand[], dx: number): string {
  let out = '';
  let [x, y] = [0, 0];
  let [startX, startY] = [0, 0];
  for (const { type, values } of commands) {
    if (type === 'Z' || type === 'z') {
      out += 'z';
      [x, y] = [startX, startY];
      continue;
    }
    const points = values.map((value, index) => Math.round(index % 2 === 0 ? value + dx : value));
    const steps = points.map((value, index) => value - (index % 2 === 0 ? x : y));
    // The first move is absolute; every later one, a new outline of the same glyph, steps from the last close.
    out += out === '' ? `M${join(points)}` : `${type.toLowerCase()}${join(steps)}`;
    [x, y] = [points.at(-2) ?? x, points.at(-1) ?? y];
    if (type === 'M') [startX, startY] = [x, y];
  }
  return out;
}
