/**
 * The night's focus light (DESIGN.md §5): at night, a soft light on the object
 * the camera visits for a panel or a tour step, as if the lamp were turned to
 * it. It fades in once the camera has landed, ease-out, and out 20% faster as
 * the camera leaves; it moves to the next object only once it is dark, so it
 * never slides across the desk; and it cuts where motion is reduced or the
 * view itself was cut. Pure: the scene (FocusLight in Desk.tsx) steps it with
 * its frames and draws frames only while it fades.
 */
import { cubicBezier } from './flight.ts';
import { add, boxCentre, boxCorners, dot, normalize, sub, type Vec3 } from './geometry.ts';
import { stopBounds } from './glow.ts';
import type { DeskStop } from './layout.ts';

/** How long it takes to come up once the camera has landed, in milliseconds. */
export const FOCUS_IN_MS = 280;
/** How long it takes to go: 20% faster, so it leaves faster than it came. */
export const FOCUS_OUT_MS = FOCUS_IN_MS * 0.8;
/** How bright it is when up, in candela: it falls off with the square of the distance, as the lamp's does. */
export const FOCUS_CANDELA = 1.1;
/** How softly the cone's edge fades: wholly, so it reads as a glow rather than a stage spot. */
export const FOCUS_PENUMBRA = 1;

/** Where it shines from, from the middle of the object: above it, and towards the viewer. */
const FOCUS_FROM: Vec3 = [0, 0.5, 0.4];
/** How much wider than the object the cone is, so its soft edge falls past the object. */
const CONE_MARGIN = 1.35;
/** The widest the cone opens, short of a right angle. */
const WIDEST_CONE = 1.3;

/** DESIGN.md's ease-out (tokens.css), for both ways: the panel grows and shrinks on it too. */
const easeOut = cubicBezier(0.23, 1, 0.32, 1);

/** The light's fade: which stop it lights, and its level going from `from` to `to`. */
export interface FocusFade {
  /** The stop it lights, by its index in DESK_STOPS, or null before it has lit one. */
  readonly stop: number | null;
  readonly from: number;
  readonly to: number;
  /** How long the fade takes, in milliseconds, and how far into it the light is. */
  readonly ms: number;
  readonly elapsed: number;
}

/** Dark, lighting nothing, at rest. */
export const FOCUS_OFF: FocusFade = { stop: null, from: 0, to: 0, ms: 0, elapsed: 0 };

/** How far up it is, from 0 to 1. */
export function focusLevel({ from, to, ms, elapsed }: FocusFade): number {
  if (ms <= 0 || elapsed >= ms) return to;
  return from + (to - from) * easeOut(elapsed / ms);
}

export const focusSettled = ({ ms, elapsed }: FocusFade): boolean => elapsed >= ms;

/** The fade `ms` milliseconds on, stopping where it ends. */
export function stepFocus(fade: FocusFade, ms: number): FocusFade {
  return { ...fade, elapsed: Math.min(fade.ms, fade.elapsed + Math.max(0, ms)) };
}

function resting(stop: number | null, level: number): FocusFade {
  return { stop, from: level, to: level, ms: 0, elapsed: 0 };
}

/**
 * The light aimed at `want`: the stop the camera has landed at, at night, or
 * null. It comes up on that stop, from wherever it is, if it lights that stop
 * already or is dark; otherwise it goes down where it is first. Each fade
 * takes the share of its time that is left to go. `instant` cuts to the end.
 */
export function aimFocus(fade: FocusFade, want: number | null, instant: boolean): FocusFade {
  if (instant) return want === null ? resting(fade.stop, 0) : resting(want, 1);
  const level = focusLevel(fade);
  const up = want !== null && (want === fade.stop || level === 0);
  const stop = up ? want : fade.stop;
  const to = up ? 1 : 0;
  if (stop === fade.stop && to === fade.to) return fade;
  const ms = (to === 1 ? FOCUS_IN_MS : FOCUS_OUT_MS) * Math.abs(to - level);
  return { stop, from: level, to, ms, elapsed: 0 };
}

/** Where the light sits for a stop, where it points, and how wide its cone opens (its half-angle, in radians). */
export interface FocusAim {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly angle: number;
}

/** Above the stop's objects and in front of them, pointing at their middle, its cone round all of them. */
export function focusAim(stop: DeskStop): FocusAim {
  const bounds = stopBounds(stop);
  const target = boxCentre(bounds);
  const position = add(target, FOCUS_FROM);
  const axis = normalize(sub(target, position));
  const widest = Math.max(
    ...boxCorners(bounds).map((corner) => Math.acos(Math.min(1, dot(axis, normalize(sub(corner, position)))))),
  );
  return { position, target, angle: Math.min(WIDEST_CONE, widest * CONE_MARGIN) };
}
