/**
 * The desk at night, as the committed night posters show it: the lamp's pool
 * lies on the front of the desk, so the laptop is the brightest object there,
 * well above the résumé beside the lamp. Each object is measured over the
 * rectangle round its outline on the poster (framing.ts), where the poster
 * script drew it (scripts/generate-desk-posters.mjs).
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { deskCamera, objectRect, type Rect } from '../../../src/lib/desk/framing';
import { DESK_OBJECTS, type DeskObjectId } from '../../../src/lib/desk/layout';
import { POSTER_KINDS, POSTER_PAD, POSTER_RENDERS, posterPath, type PosterKind } from '../../../src/lib/desk/poster';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** How much brighter than the résumé's area the laptop's is at night, at least. */
const LAPTOP_OVER_RESUME = 1.25;
const CHANNEL_MAX = 255;

/** How bright an sRGB channel (0 to 255) is, on a linear scale from 0 to 1. */
function linear(channel: number): number {
  const value = channel / CHANNEL_MAX;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** The relative luminance of an sRGB pixel, from 0 to 1 (WCAG). */
function luminance(red: number, green: number, blue: number): number {
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** The mean luminance of each object's rectangle on a kind's night poster. */
async function nightLuminance(kind: PosterKind): Promise<ReadonlyMap<DeskObjectId, number>> {
  const { stage, cut } = POSTER_RENDERS[kind];
  const pad = POSTER_PAD[kind];
  const camera = deskCamera(stage);
  const { data, info } = await sharp(join(ROOT, 'public', posterPath(kind, 'dark', 'webp')))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  /** The mean over a rectangle on the render, in the file's pixels: past its pad, less the cut. */
  const meanOver = ({ left, top, right, bottom }: Rect): number => {
    const toFileX = (x: number) => Math.round(x - cut.left + pad.side);
    const toFileY = (y: number) => Math.round(y - cut.top + pad.top);
    let sum = 0;
    let count = 0;
    for (let y = toFileY(top); y < toFileY(bottom); y += 1) {
      for (let x = toFileX(left); x < toFileX(right); x += 1) {
        const at = (y * info.width + x) * info.channels;
        sum += luminance(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
        count += 1;
      }
    }
    return sum / count;
  };
  return new Map(DESK_OBJECTS.map(({ id }) => [id, meanOver(objectRect(id, camera, stage))]));
}

describe('the desk at night', () => {
  it.each(POSTER_KINDS)(
    `lights the laptop most, ${LAPTOP_OVER_RESUME} times as bright as the résumé or more, on the %s poster`,
    async (kind) => {
      const lit = await nightLuminance(kind);
      const measured = JSON.stringify(Object.fromEntries([...lit].map(([id, value]) => [id, value.toFixed(4)])));
      const [brightest] = [...lit].sort(([, a], [, b]) => b - a);
      expect(brightest?.[0], measured).toBe('laptop');
      expect((lit.get('laptop') ?? 0) / (lit.get('resume') ?? Number.POSITIVE_INFINITY), measured).toBeGreaterThanOrEqual(
        LAPTOP_OVER_RESUME,
      );
    },
  );
});
