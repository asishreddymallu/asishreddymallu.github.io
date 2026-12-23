/**
 * The guided tour (DESIGN.md §1 and §5): its five stops in order, the words on
 * each card, the controls each step shows, where the card sits beside the
 * object's close-up, and where the "Take the tour" pill sits on the stage.
 */
import { describe, expect, it } from 'vitest';
import { deskCamera, stopRect, type Rect, type Stage } from '../../src/lib/desk/framing';
import { DESK_STOPS } from '../../src/lib/desk/layout';
import { PANEL_IDS, PANEL_INSET_PX, panelCamera, panelLayout, stopOf } from '../../src/lib/desk/panels';
import { CODEFORCES_RANKS } from '../../src/lib/live-numbers';
import {
  CARD,
  cardRect,
  fillCaption,
  moveTour,
  PILL,
  pillClear,
  pillRect,
  TOUR_STEPS,
  tourControls,
  tourLabel,
} from '../../src/lib/tour';

/** The stages under the top bar at 1440 by 900, 1024 by 768 and 768 by 1024 (an upright tablet's is held short). */
const SKETCHED: readonly { readonly name: string; readonly stage: Stage }[] = [
  { name: '1440 by 900', stage: { width: 1440, height: 824 } },
  { name: '1024 by 768', stage: { width: 1024, height: 692 } },
  { name: '768 by 1024', stage: { width: 768, height: 660 } },
];
/** How much room the pill keeps from every object's hit area, in pixels. */
const PILL_CLEARANCE_PX = 8;

const intersects = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const inflate = (rect: Rect, by: number): Rect => ({
  left: rect.left - by,
  top: rect.top - by,
  right: rect.right + by,
  bottom: rect.bottom + by,
});
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/);

describe('the tour stops', () => {
  it('go from the laptop to the notebook, the trophy shelf, the calendar and the bat and ball', () => {
    expect(TOUR_STEPS.map(({ name }) => name)).toEqual(['Laptop', 'Notebook', 'Trophy shelf', 'Calendar', 'Bat and ball']);
  });

  it('each open the panel of the object they show, in the order the panels are tabbed', () => {
    expect(TOUR_STEPS.map(({ panel }) => panel)).toEqual(['projects', 'skills', 'achievements', 'experience', 'about']);
    expect(TOUR_STEPS.map(({ panel }) => panel)).toEqual(PANEL_IDS.slice(0, TOUR_STEPS.length));
    expect(TOUR_STEPS.map(({ stop }) => stop.objects)).toEqual([
      ['laptop'],
      ['notebook'],
      ['trophy-shelf'],
      ['calendar'],
      ['bat', 'ball'],
    ]);
  });

  it("know their stop's index in DESK_STOPS, which is what the scene flies to", () => {
    for (const { panel, stop, stopIndex } of TOUR_STEPS) {
      expect(DESK_STOPS[stopIndex]).toBe(stop);
      expect(stop).toBe(stopOf(panel));
    }
  });
});

describe('the words on each card', () => {
  it('are the ones the plan was approved with', () => {
    expect(TOUR_STEPS.map(({ caption }) => fillCaption(caption, 'expert'))).toEqual([
      'Each window is a project. Open one to see how it was built.',
      'Skills, each backed by the project that proves it.',
      'JEE Advanced AIR 673, Codeforces Expert, and the hackathons.',
      'What I’ve worked on, in the order it happened.',
      'Off the screen: cricket, handball, and questions people ask me.',
    ]);
  });

  it('name the best Codeforces rank the live numbers show', () => {
    const trophies = TOUR_STEPS.find(({ panel }) => panel === 'achievements')?.caption ?? '';
    expect(fillCaption(trophies, 'master')).toBe('JEE Advanced AIR 673, Codeforces Master, and the hackathons.');
    expect(fillCaption(trophies, 'candidate master')).toBe('JEE Advanced AIR 673, Codeforces Candidate Master, and the hackathons.');
  });

  it('shorten a rank as Codeforces players do where its full name would make the sentence too long', () => {
    const trophies = TOUR_STEPS.find(({ panel }) => panel === 'achievements')?.caption ?? '';
    expect(fillCaption(trophies, 'international grandmaster')).toBe('JEE Advanced AIR 673, Codeforces IGM, and the hackathons.');
    expect(fillCaption(trophies, 'legendary grandmaster')).toBe('JEE Advanced AIR 673, Codeforces LGM, and the hackathons.');
  });

  it('leave a caption that names no rank as it is', () => {
    expect(fillCaption('Skills, each backed by the project that proves it.', 'expert')).toBe(
      'Skills, each backed by the project that proves it.',
    );
  });

  it('are one sentence, or two short ones, with no dashes, whatever the rank', () => {
    for (const rank of CODEFORCES_RANKS)
      for (const { caption: written } of TOUR_STEPS) {
        const caption = fillCaption(written, rank);
        const parts = sentences(caption);
        expect(parts.length, caption).toBeLessThanOrEqual(2);
        for (const part of parts) {
          expect(part, caption).toMatch(/[.!?]$/);
          expect(part.length, caption).toBeLessThanOrEqual(70);
        }
        expect(caption, caption).not.toMatch(/[\u2013\u2014{}]/);
      }
  });
});

describe('the step count', () => {
  it('reads "n of 5", from the first step to the last', () => {
    expect(TOUR_STEPS.map((_, index) => tourLabel(index))).toEqual(['1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5']);
  });
});

describe('stepping through the tour', () => {
  it('goes on to the next step, and ends after the last', () => {
    expect([0, 1, 2, 3].map((index) => moveTour(index, 'next'))).toEqual([1, 2, 3, 4]);
    expect(moveTour(4, 'next')).toBeNull();
  });

  it('goes back a step, and stays on the first', () => {
    expect([4, 3, 2, 1].map((index) => moveTour(index, 'back'))).toEqual([3, 2, 1, 0]);
    expect(moveTour(0, 'back')).toBe(0);
  });
});

describe('the controls on each step', () => {
  it('show no Back on the first step', () => {
    expect(tourControls(0).back).toBe(false);
    for (const index of [1, 2, 3, 4]) expect(tourControls(index).back).toBe(true);
  });

  it('say Next until the last step, which says Finish', () => {
    expect([0, 1, 2, 3, 4].map((index) => tourControls(index).next)).toEqual(['Next', 'Next', 'Next', 'Next', 'Finish']);
  });

  it('offer "Get in touch" on the last step only', () => {
    expect([0, 1, 2, 3, 4].map((index) => tourControls(index).contact)).toEqual([false, false, false, false, true]);
  });

  it('offer Open, named for the panel, on every step', () => {
    expect(TOUR_STEPS.map((_, index) => tourControls(index).open)).toEqual([
      'Open Projects',
      'Open Skills',
      'Open Achievements',
      'Open Experience',
      'Open About',
    ]);
  });
});

describe('where a card sits', () => {
  for (const { name, stage } of SKETCHED) {
    it(`is in the panel's column, on the panel's side, beside the object's close-up, at ${name}`, () => {
      const camera = deskCamera(stage);
      for (const { stop } of TOUR_STEPS) {
        const { side, panel } = panelLayout(stopRect(stop, camera, stage), stage);
        const card = cardRect(stop, stage, CARD.maxHeight);
        const at = `${stop.label} at ${name}`;
        expect(card.right - card.left, at).toBe(Math.min(CARD.width, panel.right - panel.left));
        expect(card.bottom - card.top, at).toBe(CARD.maxHeight);
        // Inside the column the panel would take, against the stage's edge on its side.
        expect(card.left, at).toBeGreaterThanOrEqual(panel.left);
        expect(card.right, at).toBeLessThanOrEqual(panel.right);
        expect(side === 'left' ? card.left : card.right, at).toBe(side === 'left' ? panel.left : panel.right);
        // Centred up and down in the column, and inside the stage's insets.
        expect((card.top + card.bottom) / 2, at).toBeCloseTo((panel.top + panel.bottom) / 2, 6);
        expect(card.top, at).toBeGreaterThanOrEqual(PANEL_INSET_PX);
        expect(card.bottom, at).toBeLessThanOrEqual(stage.height - PANEL_INSET_PX);
        // The camera shows the object where the card is not.
        const object = stopRect(stop, panelCamera(stop, camera, stage), stage);
        expect(intersects(card, object), at).toBe(false);
      }
    });
  }

  it('is as tall as it is asked to be, kept inside the stage', () => {
    const stage = SKETCHED[2]?.stage ?? { width: 768, height: 660 };
    const stop = TOUR_STEPS[0]?.stop ?? stopOf('projects');
    const tall = cardRect(stop, stage, stage.height * 2);
    expect(tall.top).toBeGreaterThanOrEqual(PANEL_INSET_PX);
    expect(tall.bottom).toBeLessThanOrEqual(stage.height - PANEL_INSET_PX);
  });
});

describe('where the "Take the tour" pill sits', () => {
  for (const { name, stage } of SKETCHED) {
    it(`is bottom centre of the stage, clear of every object's hit area, at ${name}`, () => {
      const pill = pillRect(stage);
      expect(pill.right - pill.left).toBe(PILL.width);
      expect(pill.bottom - pill.top).toBe(PILL.height);
      expect((pill.left + pill.right) / 2).toBe(stage.width / 2);
      expect(pill.bottom).toBe(stage.height - PILL.bottom);
      const camera = deskCamera(stage);
      for (const stop of DESK_STOPS) {
        expect(intersects(inflate(pill, PILL_CLEARANCE_PX), stopRect(stop, camera, stage)), `${stop.label} at ${name}`).toBe(
          false,
        );
      }
    });
  }

  it('is at least as tall as a comfortable touch target', () => {
    expect(PILL.height).toBeGreaterThanOrEqual(44);
  });
});

describe('whether the pill has room on a stage', () => {
  /** A landscape window's stage: the viewport less the 76 px top bar. */
  const under = (width: number, height: number): Stage => ({ width, height: height - 76 });
  const hitsAnObject = (stage: Stage): boolean => {
    const camera = deskCamera(stage);
    return DESK_STOPS.some((stop) => intersects(pillRect(stage), stopRect(stop, camera, stage)));
  };

  it('has room at the three sketched windows', () => {
    for (const { stage } of SKETCHED) expect(pillClear(stage)).toBe(true);
  });

  it('has room in ordinary laptop and desktop windows, even a short one', () => {
    for (const [width, height] of [
      [1280, 720],
      [1366, 657],
      [1280, 600],
      [1024, 600],
      [1920, 937],
      [2560, 1300],
    ] as const) {
      expect(pillClear(under(width, height)), `${width} by ${height}`).toBe(true);
    }
  });

  it('has none where the Contact phone stands in its place: a phone held sideways, a very short window', () => {
    for (const [width, height] of [
      [844, 390],
      [932, 430],
      [960, 540],
      [1200, 500],
    ] as const) {
      expect(pillClear(under(width, height)), `${width} by ${height}`).toBe(false);
      expect(hitsAnObject(under(width, height)), `${width} by ${height}`).toBe(true);
    }
  });

  it('says so exactly when the pill would sit on an object', () => {
    for (const width of [768, 900, 1100, 1440, 2200]) {
      for (const height of [300, 400, 480, 500, 520, 560, 700]) {
        const stage = { width, height };
        expect(pillClear(stage), `${width} by ${height}`).toBe(!hitsAnObject(stage));
      }
    }
  });

  it('has room on every stage 800 px wide or more that is at least 520 px tall: every window but the very shortest', () => {
    for (const width of [800, 850, 1000, 1366, 1920, 2560, 3440]) {
      expect(pillClear({ width, height: 520 }), `${width} wide`).toBe(true);
    }
  });
});
