/**
 * The shelf's stills look around a little (DESIGN.md §6): once the visitor
 * turns tilt on, each still moves inside its frame with the phone's tilt, as
 * if seen through a window; without tilt, a finger dragged sideways across a
 * frame nudges its still, which springs back when let go. Pure maths for
 * src/scripts/desk-tilt.ts: never more than TILT_MAX_PX either way.
 *
 * The tilt is measured from which way is up as the phone sees it (upOf), not
 * from the sensor's beta and gamma themselves: those turn over by half a turn
 * as a phone on its side passes upright, and near upright a small roll swings
 * gamma a long way. Up moves smoothly however the phone turns.
 */
import { rubberBand } from './sheet.ts';

/** The furthest a still moves inside its frame, either way, in CSS pixels. */
export const TILT_MAX_PX = 8;

/** How long tilt waits for the phone's first reading before taking it that the phone cannot tell, in milliseconds. */
export const NO_READING_MS = 1000;

/** How far a still moves for each degree the phone turns from how it was held: 20 degrees for the whole way. */
const PX_PER_DEGREE = TILT_MAX_PX / 20;

/** The phone's tilt, in degrees, as DeviceOrientationEvent gives it: front to back (beta) and side to side (gamma). */
export interface Tilt {
  readonly beta: number;
  readonly gamma: number;
}

/**
 * Which way is up, as the phone sees it: a unit vector in its own axes, x to the right of its
 * screen held upright, y up the screen and z out of it.
 */
export interface Up {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** How the screen is tilted, in degrees: its right edge down (across), and its top edge up (down). */
export interface ScreenTilt {
  readonly across: number;
  readonly down: number;
}

/** Where a still sits inside its frame, in CSS pixels. */
export interface Offset {
  readonly x: number;
  readonly y: number;
}

const DEGREES = 180 / Math.PI;
const clamp = (value: number) => Math.min(TILT_MAX_PX, Math.max(-TILT_MAX_PX, value));
/** An angle in degrees, the short way round: from -180 up to 180. */
const shortWay = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Up, for the phone held at `tilt`: the sensor turns it by beta about its x axis, then gamma about its y axis. */
export function upOf({ beta, gamma }: Tilt): Up {
  const b = beta / DEGREES;
  const g = gamma / DEGREES;
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
}

/** `share` of the way from `from` to `to`, still a direction: lets the rest pose follow a new grip. */
export function upTowards(from: Up, to: Up, share: number): Up {
  const x = towards(from.x, to.x, share);
  const y = towards(from.y, to.y, share);
  const z = towards(from.z, to.z, share);
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

/**
 * The screen's tilt for `up`, turned with the screen (`angle`, screen.orientation's) on its side:
 * across, how far its right edge is below level; down, how far its top edge has come up from
 * flat, round the screen's own across axis, which keeps going past upright.
 */
export function screenTilt(up: Up, angle: number): ScreenTilt {
  const turn = angle / DEGREES;
  // Up along the screen's own right and top edges, as it shows the page.
  const right = up.x * Math.cos(turn) - up.y * Math.sin(turn);
  const top = up.x * Math.sin(turn) + up.y * Math.cos(turn);
  return { across: Math.asin(Math.min(1, Math.max(-1, -right))) * DEGREES, down: Math.atan2(top, up.z) * DEGREES };
}

/** Where a still sits for the phone held with `now` up, `rest` up to begin with, its screen turned by `angle`. */
export function stillOffset(now: Up, rest: Up, angle: number): Offset {
  const tilted = screenTilt(now, angle);
  const held = screenTilt(rest, angle);
  return {
    x: clamp((tilted.across - held.across) * PX_PER_DEGREE),
    y: clamp(shortWay(tilted.down - held.down) * PX_PER_DEGREE),
  };
}

/** `share` of the way from `from` to `to`: for smoothing readings, and letting the rest pose follow a new grip. */
export function towards(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** Where a still sits under a finger `dx` pixels sideways from where it pressed: less and less, never TILT_MAX_PX. */
export function nudgeOffset(dx: number): number {
  return Math.sign(dx) * rubberBand(Math.abs(dx), TILT_MAX_PX);
}
