import { describe, expect, it } from 'vitest';
import { boundsOf, boxesOverlap, type Box } from '../../../src/lib/desk/geometry';
import { PAPER_BALL_RADIUS, RESUME_SHEET } from '../../../src/lib/desk/models';
import { partPoints, placePoints } from '../../../src/lib/desk/parts';
import {
  DESK_OBJECTS,
  DESK_STOPS,
  DESK_TOP,
  DESK_WIDTH,
  deskObject,
  WALL_Z,
  type DeskObject,
  type DeskObjectId,
} from '../../../src/lib/desk/layout';

/** Objects that sit on another one on purpose. */
const ATTACHED: ReadonlyArray<readonly [DeskObjectId, DeskObjectId]> = [['sticky-notes', 'laptop']];
const FORBIDDEN_DASHES = /[\u2014\u2015]/;

/** The box round each part of an object, where the object stands. */
const partBoxes = ({ parts, at, yaw }: DeskObject): Box[] =>
  parts.map((part) => boundsOf(placePoints(partPoints(part), at, yaw)));

describe('desk objects', () => {
  it('has every object on DESIGN.md’s map', () => {
    expect(DESK_OBJECTS.map(({ id }) => id).toSorted()).toEqual(
      [
        'ball',
        'bat',
        'bin',
        'calendar',
        'lamp',
        'laptop',
        'notebook',
        'paper-ball',
        'phone',
        'resume',
        'sticky-notes',
        'trophy-shelf',
      ].toSorted(),
    );
  });

  it('stands each object on the desk top, hangs it on the wall or sticks it to the laptop', () => {
    for (const { id, rests, bounds } of DESK_OBJECTS) {
      if (rests === 'desk') expect(bounds.min[1], id).toBeCloseTo(0, 6);
      else if (rests === 'wall') {
        expect(bounds.min[2], id).toBeCloseTo(WALL_Z, 2);
        expect(bounds.min[1], id).toBeGreaterThan(0);
      } else expect(boxesOverlap(bounds, deskObject('laptop').bounds), id).toBe(true);
    }
  });

  it('keeps every object on a 1.6 m desk', () => {
    expect(DESK_WIDTH).toBeCloseTo(1.6, 6);
    expect(DESK_TOP.max[0] - DESK_TOP.min[0]).toBeCloseTo(DESK_WIDTH, 6);
    for (const { id, bounds } of DESK_OBJECTS) {
      expect(bounds.min[0], id).toBeGreaterThanOrEqual(DESK_TOP.min[0]);
      expect(bounds.max[0], id).toBeLessThanOrEqual(DESK_TOP.max[0]);
      expect(bounds.min[2], id).toBeGreaterThanOrEqual(DESK_TOP.min[2]);
      expect(bounds.max[2], id).toBeLessThanOrEqual(DESK_TOP.max[2]);
    }
  });

  it('keeps objects apart, apart from the sticky notes on the laptop', () => {
    const attached = (a: DeskObjectId, b: DeskObjectId) =>
      ATTACHED.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    for (const [i, a] of DESK_OBJECTS.entries()) {
      for (const b of DESK_OBJECTS.slice(i + 1)) {
        if (attached(a.id, b.id)) continue;
        const touching = partBoxes(a).some((one) => partBoxes(b).some((other) => boxesOverlap(one, other)));
        expect(touching, `${a.id} and ${b.id}`).toBe(false);
      }
    }
  });

  it('prints the résumé on one sheet with A4’s proportions', () => {
    expect(RESUME_SHEET.depth / RESUME_SHEET.width).toBeCloseTo(Math.SQRT2, 6);
  });

  it('screws the paper ball up to 6 to 7 cm across', () => {
    expect(2 * PAPER_BALL_RADIUS).toBeGreaterThanOrEqual(0.06);
    expect(2 * PAPER_BALL_RADIUS).toBeLessThanOrEqual(0.07);
  });

  it('finds objects by id', () => {
    expect(deskObject('laptop').name).toBe('Laptop');
  });
});

describe('desk stops', () => {
  it('follows the tour: laptop, notebook, trophy shelf, calendar, bat and ball, résumé, phone, lamp', () => {
    expect(DESK_STOPS.map(({ objects }) => objects)).toEqual([
      ['laptop'],
      ['notebook'],
      ['trophy-shelf'],
      ['calendar'],
      ['bat', 'ball'],
      ['resume'],
      ['phone'],
      ['lamp'],
    ]);
  });

  it('opens what DESIGN.md’s map says each object opens', () => {
    expect(DESK_STOPS.map(({ label, action }) => [label, action])).toEqual([
      ['Projects', { kind: 'section', section: 'projects' }],
      ['Skills', { kind: 'section', section: 'skills' }],
      ['Achievements', { kind: 'section', section: 'achievements' }],
      ['Experience', { kind: 'section', section: 'experience' }],
      ['About', { kind: 'section', section: 'about' }],
      ['Résumé', { kind: 'resume' }],
      ['Contact', { kind: 'section', section: 'contact' }],
      ['Lamp', { kind: 'theme' }],
    ]);
  });

  it('leaves the sticky notes, the bin and the paper ball off the tour until their phases', () => {
    const onTour = new Set(DESK_STOPS.flatMap(({ objects }) => objects));
    expect(onTour.has('sticky-notes')).toBe(false);
    expect(onTour.has('bin')).toBe(false);
    expect(onTour.has('paper-ball')).toBe(false);
    expect(onTour.size).toBe(DESK_STOPS.flatMap(({ objects }) => objects).length);
  });

  it('writes labels without em dashes', () => {
    for (const { label } of DESK_STOPS) expect(label).not.toMatch(FORBIDDEN_DASHES);
  });
});
