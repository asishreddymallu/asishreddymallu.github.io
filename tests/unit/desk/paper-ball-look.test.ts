import { describe, expect, it } from 'vitest';
import { deskCamera, deskSlab } from '../../../src/lib/desk/framing';
import { add, boundsOf, type Vec3 } from '../../../src/lib/desk/geometry';
import { deskObject, objectPoints } from '../../../src/lib/desk/layout';
import { PAPER_BALL_RADIUS as R } from '../../../src/lib/desk/models';
import { BIN, HOME } from '../../../src/lib/desk/paper-ball';
import { BALL_RADIUS, BIN_SIZE, blobShadow } from '../../../src/lib/desk/paper-ball-look';

const STAGE = { width: 1440, height: 824 };
const DESK = deskSlab(STAGE, deskCamera(STAGE));

describe('the bin and the ball, as the desk builds them', () => {
  it('reads the ball’s radius from its sphere', () => {
    expect(BALL_RADIUS).toBe(R);
  });

  it('reads the bin’s walls, rim and floor from its profile', () => {
    expect(BIN_SIZE).toEqual({
      footRadius: 0.045,
      wallRadius: 0.0535,
      wallTop: 0.1,
      rimRadius: 0.055,
      rimTop: 0.105,
      mouthRadius: 0.0515,
      innerFootRadius: 0.0425,
      floor: 0.004,
    });
    const bin = deskObject('bin');
    const { min, max } = boundsOf(objectPoints(bin));
    expect(max[1] - bin.at[1]).toBeCloseTo(BIN_SIZE.rimTop, 9);
    expect((max[0] - min[0]) / 2).toBeCloseTo(BIN_SIZE.rimRadius, 3);
    expect(BIN_SIZE.mouthRadius).toBeLessThan(BIN_SIZE.wallRadius);
    expect(BIN_SIZE.floor).toBeLessThan(BIN_SIZE.wallTop);
  });
});

describe('blobShadow', () => {
  const open: Vec3 = [0.1, R, 0.2];

  it('lies on the desk under a ball away from home, darkest when the ball sits on the desk', () => {
    const resting = blobShadow(open, DESK);
    expect(resting).not.toBeNull();
    expect(resting?.at[0]).toBe(open[0]);
    expect(resting?.at[2]).toBe(open[2]);
    expect(resting?.at[1]).toBeGreaterThan(0);
    expect(resting?.at[1]).toBeLessThan(0.002);
    expect(resting?.strength).toBeCloseTo(1, 6);
  });

  it('grows wider and fainter as the ball rises', () => {
    const low = blobShadow(add(open, [0, 0.02, 0]), DESK);
    const high = blobShadow(add(open, [0, 0.2, 0]), DESK);
    expect(low && high).toBeTruthy();
    if (!low || !high) return;
    expect(high.width).toBeGreaterThan(low.width);
    expect(high.strength).toBeLessThan(low.strength);
    expect(high.strength).toBeGreaterThan(0);
  });

  it('is not drawn over the bin, past the desk top, or once the ball has fallen below it', () => {
    expect(blobShadow(add(BIN.at, [0, 0.2, 0]), DESK)).toBeNull();
    expect(blobShadow(add(BIN.at, [0.05, 0.12, 0]), DESK)).toBeNull();
    expect(blobShadow([DESK.max[0] + 0.01, R, 0.1], DESK)).toBeNull();
    expect(blobShadow([0.1, R, DESK.max[2] + 0.01], DESK)).toBeNull();
    expect(blobShadow([0.1, -0.02, 0.1], DESK)).toBeNull();
    expect(blobShadow(HOME, DESK)).not.toBeNull();
  });
});
