/**
 * Numbers roll like an odometer (CLAUDE.md, DESIGN.md §5): each digit on its
 * own wheel, turning up when the number rises and down when it falls,
 * 280 ms with the site's ease-out, the wheels that move 30 ms apart from the
 * left. Pure maths, shared by the page's numbers, whose wheels are drawn at
 * build time (src/components/quick/Achievements.astro), and the desk's sticky
 * notes (src/lib/desk/notes.ts).
 */
import { cubicBezier, type Easing } from './desk/flight.ts';

/** How long one wheel takes to turn, in milliseconds: under 300 ms, as UI motion is. */
export const ROLL_MS = 280;
/** How far behind the wheel on its left each moving wheel starts. */
export const WHEEL_STAGGER_MS = 30;
/** The site's ease-out, --ease-out in tokens.css. */
export const ROLL_EASE: Easing = /* @__PURE__ */ cubicBezier(0.23, 1, 0.32, 1);

const DIGITS = 10;

/** One digit's wheel: the digit it starts on, how far it turns (down when negative), and when it starts. */
export interface Wheel {
  readonly from: number;
  readonly steps: number;
  readonly delayMs: number;
}

/**
 * The wheels that turn `from` into `to`, two numbers written in digits:
 * null when they are not the same length, or not digits, as no odometer
 * could turn one into the other (the caller fades instead).
 */
export function wheels(from: string, to: string): Wheel[] | null {
  if (from.length !== to.length || !/^\d+$/.test(from) || !/^\d+$/.test(to)) return null;
  const up = Number(to) >= Number(from);
  let moving = 0;
  return [...to].map((digit, index) => {
    const start = Number(from[index]);
    const end = Number(digit);
    const turn = up ? (end - start + DIGITS) % DIGITS : (end - start - DIGITS) % DIGITS;
    // A wheel that stays put turns 0, not -0.
    const steps = turn === 0 ? 0 : turn;
    const delayMs = moving * WHEEL_STAGGER_MS;
    if (steps !== 0) moving += 1;
    return { from: start, steps, delayMs };
  });
}

/** One wheel of a number rolling up from 0, as the page draws it: the digits it passes, top to bottom, how far its strip moves up (a percentage of its own height) and when it starts. */
export interface Strip {
  readonly digits: readonly number[];
  readonly shiftPercent: number;
  readonly delayMs: number;
}

/** The strips that roll `figure`, written in digits, up from 0; null for anything else. */
export function stripsFromZero(figure: string): Strip[] | null {
  const turning = wheels('0'.repeat(figure.length), figure);
  if (turning === null) return null;
  return turning.map(({ from, steps, delayMs }) => ({
    digits: Array.from({ length: steps + 1 }, (_, step) => (from + step) % DIGITS),
    // The strip stops with its last digit in the wheel's window.
    shiftPercent: steps === 0 ? 0 : (-100 * steps) / (steps + 1),
    delayMs,
  }));
}

/** How long the wheels take: one turn after the last moving wheel starts, or 0 when none moves. */
export function rollMs(turning: readonly Wheel[]): number {
  const delays = turning.filter(({ steps }) => steps !== 0).map(({ delayMs }) => delayMs);
  return delays.length === 0 ? 0 : Math.max(...delays) + ROLL_MS;
}

/** Where a wheel is `elapsedMs` after the roll starts, in digits: from its first digit to its last, eased. */
export function wheelAt({ from, steps, delayMs }: Wheel, elapsedMs: number, ease: Easing = ROLL_EASE): number {
  const progress = Math.min(1, Math.max(0, (elapsedMs - delayMs) / ROLL_MS));
  return from + steps * ease(progress);
}

/** What a wheel at `position` shows: the digit in the window, the next one below it, and how far it has moved on (0 to 1). */
export function digitsAt(position: number): { digit: number; next: number; offset: number } {
  const wrapped = ((position % DIGITS) + DIGITS) % DIGITS;
  const digit = Math.floor(wrapped);
  return { digit, next: (digit + 1) % DIGITS, offset: wrapped - digit };
}
