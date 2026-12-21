import { describe, expect, it } from 'vitest';
import { DESK_MIN_WIDTH, deskMode, type DeskSignals } from '../../../src/lib/desk/capabilities';

const desktop: DeskSignals = { saveData: false, reducedData: false, webgl2: true, width: 1440 };

describe('deskMode', () => {
  it('shows the live desk on a desktop that can draw it', () => {
    expect(deskMode(desktop)).toBe('desk');
  });

  it('shows only the Quick view when the visitor saves data', () => {
    expect(deskMode({ ...desktop, saveData: true })).toBe('off');
    expect(deskMode({ ...desktop, reducedData: true })).toBe('off');
  });

  it('shows only the Quick view without WebGL2', () => {
    expect(deskMode({ ...desktop, webgl2: false })).toBe('off');
  });

  it('shows the poster on phones, which need no WebGL, until the mobile shelf', () => {
    expect(deskMode({ ...desktop, width: DESK_MIN_WIDTH - 1 })).toBe('poster');
    expect(deskMode({ ...desktop, width: 390, webgl2: false })).toBe('poster');
    expect(deskMode({ ...desktop, width: 390, saveData: true })).toBe('off');
  });

  it('starts the desk at tablet width', () => {
    expect(DESK_MIN_WIDTH).toBe(768);
    expect(deskMode({ ...desktop, width: DESK_MIN_WIDTH })).toBe('desk');
  });
});
