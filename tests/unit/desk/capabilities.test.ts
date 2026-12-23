import { describe, expect, it } from 'vitest';
import {
  DESK_MIN_WIDTH,
  SHELF_MAX_HEIGHT,
  SHELF_QUERY,
  deskMode,
  onShelf,
  type DeskSignals,
} from '../../../src/lib/desk/capabilities';

const desktop: DeskSignals = { saveData: false, reducedData: false, webgl2: true, width: 1440, height: 900, coarse: false };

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

  it('shows the shelf on phones, which needs no WebGL', () => {
    expect(deskMode({ ...desktop, width: DESK_MIN_WIDTH - 1 })).toBe('shelf');
    expect(deskMode({ ...desktop, width: 390, height: 844, coarse: true })).toBe('shelf');
    expect(deskMode({ ...desktop, width: 390, webgl2: false })).toBe('shelf');
    expect(deskMode({ ...desktop, width: 390, saveData: true })).toBe('off');
  });

  it('shows the shelf, never WebGL, on a phone held sideways: a coarse pointer and a short screen', () => {
    expect(deskMode({ ...desktop, width: 844, height: 390, coarse: true })).toBe('shelf');
    expect(deskMode({ ...desktop, width: 932, height: SHELF_MAX_HEIGHT, coarse: true })).toBe('shelf');
  });

  it('keeps the desk for a tablet on its side and a short desktop window', () => {
    expect(deskMode({ ...desktop, width: 1024, height: 768, coarse: true })).toBe('desk');
    expect(deskMode({ ...desktop, width: 932, height: SHELF_MAX_HEIGHT + 1, coarse: true })).toBe('desk');
    expect(deskMode({ ...desktop, width: 1200, height: 400, coarse: false })).toBe('desk');
  });

  it('starts the desk at tablet width', () => {
    expect(DESK_MIN_WIDTH).toBe(768);
    expect(deskMode({ ...desktop, width: DESK_MIN_WIDTH })).toBe('desk');
  });
});

describe('the shelf query', () => {
  it('says what onShelf says, as a media query the page can watch', () => {
    expect(SHELF_QUERY).toBe(`(max-width: ${DESK_MIN_WIDTH - 0.02}px), (pointer: coarse) and (max-height: ${SHELF_MAX_HEIGHT}px)`);
    expect(onShelf({ width: DESK_MIN_WIDTH - 1, height: 900, coarse: false })).toBe(true);
    expect(onShelf({ width: DESK_MIN_WIDTH, height: 900, coarse: false })).toBe(false);
    expect(onShelf({ width: 900, height: SHELF_MAX_HEIGHT, coarse: true })).toBe(true);
    expect(onShelf({ width: 900, height: SHELF_MAX_HEIGHT, coarse: false })).toBe(false);
  });
});
