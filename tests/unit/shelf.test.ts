/**
 * The words on the phone's shelf (DESIGN.md §6): a frame per object that
 * opens a panel, in tour order, each with its name and a caption.
 */
import { describe, expect, it } from 'vitest';
import { shelfCopy } from '../../src/data/shelf';
import { tourCopy } from '../../src/data/tour';
import { SHELF_PANELS } from '../../src/lib/desk/shelf';

const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/);

describe("the shelf's frames", () => {
  it('show every object that opens a panel, in tour order', () => {
    expect(shelfCopy.map(({ panel }) => panel)).toEqual(SHELF_PANELS);
  });

  it("use the tour's words for the objects the tour visits", () => {
    expect(shelfCopy.slice(0, tourCopy.length)).toEqual(tourCopy);
  });

  it('name the last two and say what they open, in the words the plan was approved with', () => {
    expect(shelfCopy.slice(tourCopy.length)).toEqual([
      {
        panel: 'resume',
        name: 'Printed résumé',
        caption: 'One page: education, projects and results, to read here or download.',
      },
      { panel: 'contact', name: 'Phone', caption: 'Email, LinkedIn, GitHub and Codeforces, all in one place.' },
    ]);
  });

  it('say one sentence, or two short ones, with no dashes', () => {
    for (const { caption } of shelfCopy) {
      const parts = sentences(caption);
      expect(parts.length, caption).toBeLessThanOrEqual(2);
      for (const part of parts) {
        expect(part, caption).toMatch(/[.!?]$/);
        expect(part.length, caption).toBeLessThanOrEqual(70);
      }
      expect(caption, caption).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
