/**
 * The desk's panels: which panel each object and each link opens, which side
 * of the stage a panel docks on, where it sits and where it grows from.
 */
import { describe, expect, it } from 'vitest';
import { deskCamera, stopRect, type Rect, type Stage } from '../../../src/lib/desk/framing';
import { DESK_STOPS } from '../../../src/lib/desk/layout';
import {
  freeArea,
  growOrigin,
  PANEL_GROW_MS,
  PANEL_IDS,
  PANEL_INSET_PX,
  PANEL_SECTIONS,
  PANEL_SHRINK_MS,
  panelCamera,
  panelLayout,
  panelLink,
  panelOf,
  panelRect,
  panelSide,
  stopOf,
  type PanelSide,
} from '../../../src/lib/desk/panels';

/** The stages under the top bar of a 1440 by 900 window and a 1024 by 768 one, as in the plan's sketches. */
const SKETCHED = { wide: { width: 1440, height: 824 }, small: { width: 1024, height: 692 } } as const;
/** Every shape of stage the desk shows on: those two, an upright tablet, short and wide windows. */
const STAGES: readonly Stage[] = [
  SKETCHED.wide,
  SKETCHED.small,
  { width: 768, height: 660 },
  { width: 1280, height: 644 },
  { width: 1366, height: 692 },
  { width: 1920, height: 1004 },
];
const PANEL_STOPS = DESK_STOPS.filter((stop) => stop.action.kind !== 'theme');
/** Away from each object: the panel docks right of objects left of the middle, and of the laptop in it. */
const SIDES: Readonly<Record<string, PanelSide>> = {
  Projects: 'right',
  Skills: 'left',
  Achievements: 'left',
  Experience: 'right',
  About: 'left',
  Résumé: 'right',
  Contact: 'left',
};

const size = ({ left, top, right, bottom }: Rect) => [right - left, bottom - top];

describe('which panel opens', () => {
  it('gives each object but the lamp a panel of its own, in tour order', () => {
    expect(PANEL_STOPS.map(panelOf)).toEqual([
      'projects',
      'skills',
      'achievements',
      'experience',
      'about',
      'resume',
      'contact',
    ]);
    expect(new Set(PANEL_STOPS.map(panelOf)).size).toBe(PANEL_IDS.length);
  });

  it('gives the lamp, the theme switch, no panel', () => {
    const lamp = DESK_STOPS.find(({ action }) => action.kind === 'theme');
    expect(lamp).toBeDefined();
    if (lamp) expect(panelOf(lamp)).toBeNull();
  });

  it("finds each panel's object", () => {
    for (const panel of PANEL_IDS) expect(panelOf(stopOf(panel))).toBe(panel);
  });

  it('opens each panel from its hash, and About at its questions from #qa', () => {
    for (const panel of PANEL_IDS) expect(panelLink(`#${panel}`)).toEqual({ panel, section: panel });
    expect(panelLink('#qa')).toEqual({ panel: 'about', section: 'qa' });
  });

  it('opens nothing from an empty or an unknown hash', () => {
    for (const hash of ['', '#', '#main', '#lamp', '#Projects', 'projects']) expect(panelLink(hash), hash).toBeNull();
  });

  it('shows About with Q&A, the résumé its own preview, and every other panel its one section', () => {
    expect(PANEL_SECTIONS.about).toEqual(['about', 'qa']);
    expect(PANEL_SECTIONS.resume).toEqual([]);
    for (const panel of ['projects', 'skills', 'achievements', 'experience', 'contact'] as const) {
      expect(PANEL_SECTIONS[panel]).toEqual([panel]);
    }
  });
});

describe('where a panel sits', () => {
  it('is 576 by 792 on a 1440 by 900 window and 448 by 660 on a 1024 by 768 one', () => {
    for (const side of ['left', 'right'] as const) {
      expect(size(panelRect(SKETCHED.wide, side))).toEqual([576, 792]);
      expect(size(panelRect(SKETCHED.small, side))).toEqual([448, 660]);
    }
  });

  it(`stands ${PANEL_INSET_PX} px in from the stage's edges on its side, at the top and at the bottom`, () => {
    for (const stage of STAGES) {
      const left = panelRect(stage, 'left');
      const right = panelRect(stage, 'right');
      expect(left.left).toBe(PANEL_INSET_PX);
      expect(right.right).toBe(stage.width - PANEL_INSET_PX);
      for (const rect of [left, right]) {
        expect(rect.top).toBe(PANEL_INSET_PX);
        expect(rect.bottom).toBe(stage.height - PANEL_INSET_PX);
      }
    }
  });

  it('docks each panel away from its object, on the same side at every size', () => {
    for (const stage of STAGES) {
      const camera = deskCamera(stage);
      for (const stop of PANEL_STOPS) {
        const side = panelSide(stopRect(stop, camera, stage), stage);
        expect(side, `${stop.label} at ${stage.width} by ${stage.height}`).toBe(SIDES[stop.label]);
      }
    }
  });

  it('leaves the rest of the stage free, beside the panel', () => {
    for (const stage of STAGES) {
      const left = panelRect(stage, 'left');
      const right = panelRect(stage, 'right');
      expect(freeArea(stage, right)).toEqual({ left: 0, top: 0, right: right.left, bottom: stage.height });
      expect(freeArea(stage, left)).toEqual({ left: left.right, top: 0, right: stage.width, bottom: stage.height });
    }
  });
});

describe("a panel's layout", () => {
  it('docks the panel on its side, with the free area beside it', () => {
    for (const stage of STAGES) {
      const camera = deskCamera(stage);
      for (const stop of PANEL_STOPS) {
        const object = stopRect(stop, camera, stage);
        const { side, panel, free } = panelLayout(object, stage);
        expect(side, stop.label).toBe(SIDES[stop.label]);
        expect(panel, stop.label).toEqual(panelRect(stage, side));
        expect(free, stop.label).toEqual(freeArea(stage, panel));
      }
    }
  });

  it("leaves each object's middle in the free area on stages 1024 px wide and wider", () => {
    for (const stage of STAGES.filter(({ width }) => width >= SKETCHED.small.width)) {
      const camera = deskCamera(stage);
      for (const stop of PANEL_STOPS) {
        const object = stopRect(stop, camera, stage);
        const { free } = panelLayout(object, stage);
        const middle = (object.left + object.right) / 2;
        expect(middle, `${stop.label} at ${stage.width} by ${stage.height}`).toBeGreaterThan(free.left);
        expect(middle, `${stop.label} at ${stage.width} by ${stage.height}`).toBeLessThan(free.right);
      }
    }
  });
});

describe('the camera while a panel is open', () => {
  /** Rounding the close-up's solver may leave, in pixels. */
  const PIXEL_SLACK = 1e-3;

  it.each(Object.values(SKETCHED))('draws each object in the free area beside its panel at $width by $height', (stage) => {
    const desk = deskCamera(stage);
    for (const stop of PANEL_STOPS) {
      const { panel, free } = panelLayout(stopRect(stop, desk, stage), stage);
      const drawn = stopRect(stop, panelCamera(stop, desk, stage), stage);
      const at = `${stop.label} at ${stage.width} by ${stage.height}`;
      expect(drawn.left, at).toBeGreaterThanOrEqual(free.left - PIXEL_SLACK);
      expect(drawn.right, at).toBeLessThanOrEqual(free.right + PIXEL_SLACK);
      expect(drawn.top, at).toBeGreaterThanOrEqual(free.top - PIXEL_SLACK);
      expect(drawn.bottom, at).toBeLessThanOrEqual(free.bottom + PIXEL_SLACK);
      expect(drawn.right <= panel.left || drawn.left >= panel.right, at).toBe(true);
    }
  });
});

describe('where a panel grows from', () => {
  it("is its object's middle, measured from the panel's top left corner", () => {
    const panel = { left: 848, top: 16, right: 1424, bottom: 808 };
    const object = { left: 558, top: 400, right: 882, bottom: 720 };
    expect(growOrigin(object, panel)).toEqual({ x: 720 - 848, y: 560 - 16 });
  });

  it('grows in 280 ms and shrinks back 20% faster', () => {
    expect(PANEL_GROW_MS).toBe(280);
    expect(PANEL_SHRINK_MS).toBe(PANEL_GROW_MS * 0.8);
  });
});
